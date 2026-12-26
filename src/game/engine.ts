import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import {
  DEFAULT_BINDINGS,
  SPAWN_POINTS,
  type AudioVolumes,
  type CameraMode,
  type CarPaintId,
  type GameMode,
  type GraphicsPreset,
  type Interactable,
  type KeyBindings,
  type PersistentSettings,
  type PhotoFilter,
  type SpawnId,
  type StampSpot,
  type TimeOfDay,
  type VehicleId,
  type WeatherMode,
} from './types';
import { loadSettings, saveSettings } from './settings';
import { createProceduralTextures } from './textures';
import { SkySystem, TIME_ORDER } from './sky';
import { buildWorld, type WorldObjects } from './worldBuilder';
import { Supercar } from './car';
import { Character } from './character';
import { ParticleSystem } from './particles';
import { TrafficSystem } from './traffic';
import { AmbientLife } from './ambientLife';
import { AudioEngine } from './audio';
import { GameUI } from './ui';
import {
  SHRINE_BELL_POS,
  createInitialStamps,
  createStaticInteractables,
  getAreaLabel,
  getDistanceToStream,
  getHeightAt,
  roadSamples,
} from './worldData';

const CHECKPOINT_INDICES = [15, 68, 120, 175, 232, 285];

export class AkaneDriveEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;

  private readonly sky: SkySystem;
  private readonly world: WorldObjects;
  private readonly car: Supercar;
  private readonly character: Character;
  private readonly particles: ParticleSystem;
  private readonly traffic: TrafficSystem;
  private readonly ambient: AmbientLife;
  private readonly audio: AudioEngine;
  private readonly ui: GameUI;

  private readonly settings: PersistentSettings;

  private mode: GameMode = 'loading';
  private prevModeBeforePause: GameMode = 'driving';
  private prevModeBeforePhoto: GameMode = 'driving';
  private loadProgress = 0.25;
  private loadLabel = 'Generating procedural textures…';

  private cameraMode: CameraMode = 'chase';
  private photoFilter: PhotoFilter = 'none';
  private photoLetterbox = true;
  private photoVignette = true;
  private listeningBindKey: keyof KeyBindings | null = null;

  private readonly stamps: StampSpot[] = createInitialStamps();
  private readonly interactables: Interactable[] = createStaticInteractables();
  private activeInteractable: Interactable | null = null;
  private activeBench: Interactable | null = null;

  // Optional Touge Checkpoint Time-Trial
  private checkpointActive = false;
  private checkpointIndex = 0;
  private checkpointTimeSec = 0;
  private readonly checkpointGate: THREE.Mesh;

  // Drift & Telemetry
  private driftScore = 0;
  private driftCombo = 1.0;
  private driftTotal = 0;
  private driftBannerTimer = 0;
  private fpsSmoothed = 60;
  private autoTimeTimer = 0;
  private saveAccum = 0;

  // Feedback
  private bellSwingVel = 0;
  private bellSwingAngle = 0;
  private toastText: string | null = null;
  private toastJp: string | null = null;
  private toastTimer = 0;
  private vendingFlashTimer = 0;
  private vendingFlashId: string | null = null;

  // Camera rig
  private camYaw = Math.PI;
  private camPitch = 0.22;
  private camDist = 7.4;
  private camRoll = 0;
  private readonly camPosCur = new THREE.Vector3(96, 4.2, 26);
  private readonly camLookCur = new THREE.Vector3(94, 1.5, 18);
  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();
  private dragging = false;
  private lastPtrX = 0;
  private lastPtrY = 0;

  private readonly keys = new Set<string>();
  private rafId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private uiAccum = 0;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.canvas = canvas;
    this.settings = loadSettings();
    this.driftTotal = this.settings.totalDriftScore;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.12, 950);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.24,
      0.5,
      0.92
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.ui = new GameUI(uiRoot, {
      onStartDrive: () => this.startDrive(false),
      onContinue: () => this.startDrive(true),
      onResume: () => this.resumeFromPause(),
      onReturnToTitle: () => { this.mode = 'title'; this.emitSnapshot(); },
      onSetTime: (t) => this.setTimeOfDay(t),
      onToggleAutoTime: () => this.toggleAutoTime(),
      onSetWeather: (w) => this.setWeather(w),
      onSetVehicle: (v) => this.setVehicle(v),
      onSetPaint: (p) => this.setPaint(p),
      onSetCamera: (c) => this.setCameraMode(c),
      onSetGraphics: (g) => this.setGraphics(g),
      onSetVolume: (k, v) => this.setVolume(k, v),
      onStartRebind: (k) => { this.listeningBindKey = k; this.emitSnapshot(); },
      onResetBindings: () => { this.settings.bindings = { ...DEFAULT_BINDINGS }; saveSettings(this.settings); this.emitSnapshot(); },
      onSpawnAt: (id) => this.spawnAt(id),
      onToggleCheckpointTrial: () => this.toggleCheckpointTrial(),
      onToggleRadio: () => this.toggleRadio(),
      onToggleMute: () => this.toggleMute(),
      onTogglePause: () => this.togglePause(),
      onTogglePhoto: () => this.togglePhotoMode(),
      onToggleFullscreen: () => this.toggleFullscreen(),
      onResetCar: () => this.resetCar(),
      onSetPhotoFilter: (f) => { this.photoFilter = f; this.audio.playUiClick(); },
      onToggleLetterbox: () => { this.photoLetterbox = !this.photoLetterbox; this.audio.playUiClick(); },
      onToggleVignette: () => { this.photoVignette = !this.photoVignette; this.audio.playUiClick(); },
      onSavePhoto: () => this.capturePhotoPNG(),
    });

    // Build procedural world synchronously in chunks
    const textures = createProceduralTextures();
    this.sky = new SkySystem(this.renderer, this.scene);
    this.world = buildWorld(textures);
    this.scene.add(this.world.root);

    this.car = new Supercar(textures);
    this.car.setVehicle(this.settings.vehicleId, false);
    this.car.setPaint(this.settings.paintId);
    this.car.odometerKm = this.settings.odometerKm;
    this.scene.add(this.car.root);
    this.scene.add(this.car.skidGroup);

    // Restore collected stamps
    for (const st of this.stamps) {
      if (this.settings.collectedStamps.includes(st.id)) {
        st.collected = true;
        const r = this.world.stampRings.get(st.id);
        if (r) r.visible = false;
      }
    }

    this.character = new Character();
    this.scene.add(this.character.root);

    this.particles = new ParticleSystem(textures);
    this.scene.add(this.particles.group);

    this.traffic = new TrafficSystem();
    this.traffic.signalLightMeshes = this.world.signalLightMeshes;
    this.scene.add(this.traffic.root);

    this.ambient = new AmbientLife();
    this.scene.add(this.ambient.root);

    // Glowing cyan arch ring for optional Touge Checkpoint Time Trial
    this.checkpointGate = new THREE.Mesh(
      new THREE.TorusGeometry(4.6, 0.14, 10, 32, Math.PI),
      new THREE.MeshBasicMaterial({ color: 0x38e2ff, transparent: true, opacity: 0.78 })
    );
    this.checkpointGate.visible = false;
    this.scene.add(this.checkpointGate);

    this.audio = new AudioEngine();
    this.audio.applyVolumes(this.settings.volumes);

    this.applyGraphics(this.settings.graphics);
    this.applyAtmosphere();
    this.bindEvents();

    // Smooth loading reveal
    this.loadProgress = 1.0;
    this.loadLabel = 'Ready';
    this.emitSnapshot();
    setTimeout(() => {
      this.mode = 'title';
      this.emitSnapshot();
    }, 320);

    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  private getWetness(): number {
    if (this.settings.weather === 'heavy_rain') return 1.0;
    if (this.settings.weather === 'light_rain') return 0.58;
    if (this.settings.weather === 'fog') return 0.22;
    return 0.0;
  }

  private applyGraphics(preset: GraphicsPreset): void {
    this.settings.graphics = preset;
    const dprCap = preset === 'low' ? 1.0 : preset === 'medium' ? 1.25 : preset === 'high' ? 1.75 : 2.0;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.composer.setSize(window.innerWidth, window.innerHeight);
    this.bloomPass.enabled = preset !== 'low';
    this.sky.applyShadowQuality(preset);
    this.traffic.setGraphicsQuality(preset);
    this.ambient.setGraphicsQuality(preset);
    this.particles.setGraphicsQuality(preset);
    saveSettings(this.settings);
  }

  private applyAtmosphere(): void {
    const p = this.sky.apply(this.settings.timeOfDay, this.settings.weather, this.scene, this.renderer);
    this.bloomPass.strength = p.bloomStrength;
    this.bloomPass.threshold = p.bloomThreshold;
  }

  private startDrive(keepProgress: boolean): void {
    this.audio.unlock();
    this.audio.playUiClick();
    this.audio.playDoorThud();
    if (!keepProgress) {
      this.car.resetToSpawn();
    }
    this.settings.hasSavedSession = true;
    saveSettings(this.settings);
    this.mode = 'driving';
    this.camYaw = this.car.yaw;
    this.emitSnapshot();
  }

  private resumeFromPause(): void {
    this.audio.playUiClick();
    this.mode = this.prevModeBeforePause === 'paused' ? 'driving' : this.prevModeBeforePause;
    this.emitSnapshot();
  }

  private togglePause(): void {
    if (this.mode === 'loading' || this.mode === 'title') return;
    if (this.mode === 'photo') { this.togglePhotoMode(); return; }
    this.audio.unlock();
    this.audio.playUiClick();
    if (this.mode === 'paused') {
      this.resumeFromPause();
    } else {
      this.prevModeBeforePause = this.mode;
      this.mode = 'paused';
      this.listeningBindKey = null;
      this.emitSnapshot();
    }
  }

  private setTimeOfDay(t: TimeOfDay): void {
    this.audio.unlock();
    this.audio.playUiClick();
    this.settings.timeOfDay = t;
    saveSettings(this.settings);
    this.applyAtmosphere();
    this.emitSnapshot();
  }

  private toggleAutoTime(): void {
    this.settings.autoTimeCycle = !this.settings.autoTimeCycle;
    saveSettings(this.settings);
    this.emitSnapshot();
  }

  private setWeather(w: WeatherMode): void {
    this.audio.unlock();
    this.audio.playUiClick();
    this.settings.weather = w;
    saveSettings(this.settings);
    this.applyAtmosphere();
    this.emitSnapshot();
  }

  private setVehicle(v: VehicleId): void {
    this.audio.unlock();
    this.audio.playUiClick();
    this.car.setVehicle(v, true);
    this.settings.vehicleId = v;
    this.settings.paintId = this.car.paintId;
    saveSettings(this.settings);
    this.showToast(`Selected ${this.car.spec.name}`, this.car.spec.jp);
    this.emitSnapshot();
  }

  private setPaint(p: CarPaintId): void {
    this.audio.unlock();
    this.audio.playUiClick();
    this.car.setPaint(p);
    this.settings.paintId = p;
    saveSettings(this.settings);
    this.emitSnapshot();
  }

  private setCameraMode(c: CameraMode): void {
    this.audio.unlock();
    this.audio.playUiClick();
    this.cameraMode = c;
    this.emitSnapshot();
  }

  private setGraphics(g: GraphicsPreset): void {
    this.audio.unlock();
    this.audio.playUiClick();
    this.applyGraphics(g);
    this.showToast(`Graphics: ${g.toUpperCase()}`, '画質設定');
    this.emitSnapshot();
  }

  private setVolume(k: keyof AudioVolumes, val: number): void {
    this.settings.volumes[k] = THREE.MathUtils.clamp(val, 0, 1);
    this.audio.applyVolumes(this.settings.volumes);
    saveSettings(this.settings);
  }

  private toggleRadio(): void {
    this.audio.unlock();
    this.audio.radioOn = !this.audio.radioOn;
    this.audio.playUiClick();
    this.showToast(this.audio.radioOn ? 'City-Pop Radio ON' : 'Radio OFF', 'ラジオ');
    this.emitSnapshot();
  }

  private toggleMute(): void {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.muted);
    this.emitSnapshot();
  }

  private toggleFullscreen(): void {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      void document.exitFullscreen?.().catch(() => {});
    }
  }

  private togglePhotoMode(): void {
    if (this.mode === 'title' || this.mode === 'loading') return;
    this.audio.unlock();
    this.audio.playUiClick();
    if (this.mode === 'photo') {
      this.mode = this.prevModeBeforePhoto;
      this.camRoll = 0;
    } else {
      this.prevModeBeforePhoto = this.mode === 'paused' ? 'driving' : this.mode;
      this.mode = 'photo';
      const target = this.getFocusPos();
      this.camDist = Math.max(5.5, this.camera.position.distanceTo(target));
      this.camYaw = Math.atan2(this.camera.position.x - target.x, this.camera.position.z - target.z);
    }
    this.emitSnapshot();
  }

  private spawnAt(id: SpawnId): void {
    const sp = SPAWN_POINTS.find((p) => p.id === id) || SPAWN_POINTS[0];
    this.car.resetToPoint(sp.x, sp.z, sp.yaw);
    this.character.sitting = false;
    this.character.root.visible = false;
    this.mode = 'driving';
    this.camYaw = sp.yaw;
    this.showToast(`Spawned at ${sp.name}`, sp.jp);
    this.emitSnapshot();
  }

  private resetCar(): void {
    this.spawnAt('town');
  }

  private toggleCheckpointTrial(): void {
    this.audio.unlock();
    this.audio.playUiClick();
    this.checkpointActive = !this.checkpointActive;
    if (this.checkpointActive) {
      this.checkpointIndex = 0;
      this.checkpointTimeSec = 0;
      this.placeCheckpointGate();
      this.showToast('Touge Loop Trial Started!', 'タイムトライアル開始');
    } else {
      this.checkpointGate.visible = false;
      this.showToast('Trial Stopped', '中止');
    }
    this.emitSnapshot();
  }

  private placeCheckpointGate(): void {
    const s = roadSamples[CHECKPOINT_INDICES[this.checkpointIndex]];
    this.checkpointGate.position.set(s.x, s.y + 0.1, s.z);
    this.checkpointGate.rotation.set(0, Math.atan2(s.tx, s.tz), 0);
    this.checkpointGate.visible = true;
  }

  private showToast(en: string, jp: string): void {
    this.toastText = en;
    this.toastJp = jp;
    this.toastTimer = 3.0;
  }

  private collectStamp(id: string): void {
    const st = this.stamps.find((s) => s.id === id);
    if (!st || st.collected) return;
    st.collected = true;
    if (!this.settings.collectedStamps.includes(id)) {
      this.settings.collectedStamps.push(id);
      saveSettings(this.settings);
    }
    const ring = this.world.stampRings.get(id);
    if (ring) ring.visible = false;
    this.audio.playShrineBell();
    this.showToast(`Stamp Collected: ${st.name}`, `御朱印・${st.jp}`);
  }

  private handleInteract(): void {
    this.audio.unlock();
    if (this.mode === 'driving') {
      if (Math.abs(this.car.speed) < 6.0) {
        const doorPos = this.car.getDriverDoorPosition();
        this.character.spawnAt(doorPos.x, doorPos.z, this.car.yaw + Math.PI * 0.5);
        this.mode = 'foot';
        this.camYaw = this.car.yaw + Math.PI;
        this.camPitch = 0.22;
        this.camDist = 5.4;
        this.audio.playDoorThud();
        this.emitSnapshot();
      } else {
        this.showToast('Slow down to exit vehicle', '停車してください');
      }
      return;
    }

    if (this.mode === 'sitting') {
      this.character.sitting = false;
      this.activeBench = null;
      this.mode = 'foot';
      this.emitSnapshot();
      return;
    }

    if (this.mode === 'foot' && this.activeInteractable) {
      const it = this.activeInteractable;
      if (it.kind === 'car') {
        this.character.root.visible = false;
        this.mode = 'driving';
        this.audio.playDoorThud();
      } else if (it.kind === 'shrine_bell') {
        this.bellSwingVel = 5.5;
        this.audio.playShrineBell();
        this.particles.triggerShrineBurst(
          SHRINE_BELL_POS.x,
          getHeightAt(SHRINE_BELL_POS.x, SHRINE_BELL_POS.z) + 2.8,
          SHRINE_BELL_POS.z
        );
        if (it.stampId) this.collectStamp(it.stampId);
      } else if (it.kind === 'vending') {
        this.audio.playVendingDispense();
        this.car.boostMeter = 1.0;
        this.vendingFlashId = it.id;
        this.vendingFlashTimer = 1.4;
        this.showToast('Hot coffee! Boost refilled', 'あったか〜い珈琲');
      } else if (it.kind === 'bench') {
        this.activeBench = it;
        this.character.sitting = true;
        this.character.x = it.x;
        this.character.z = it.z;
        this.character.y = getHeightAt(it.x, it.z);
        this.character.yaw = Math.atan2((it.lookAtX ?? 0) - it.x, (it.lookAtZ ?? 0) - it.z);
        this.mode = 'sitting';
        this.showToast('Relaxing… move any key to stand', '一休み');
      }
      this.emitSnapshot();
    }
  }

  private capturePhotoPNG(): void {
    this.audio.playShutter();
    const flash = document.getElementById('shutter-flash');
    if (flash) {
      flash.classList.add('flash');
      setTimeout(() => flash.classList.remove('flash'), 60);
    }
    this.composer.render();
    const w = this.canvas.width;
    const h = this.canvas.height;
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    const ctx = out.getContext('2d')!;
    ctx.filter =
      this.photoFilter === 'warm'
        ? 'sepia(0.24) saturate(1.22) contrast(1.06)'
        : this.photoFilter === 'film'
        ? 'contrast(1.12) saturate(0.86) brightness(0.98) hue-rotate(-6deg)'
        : this.photoFilter === 'noir'
        ? 'grayscale(1) contrast(1.25) brightness(0.95)'
        : 'none';
    ctx.drawImage(this.canvas, 0, 0, w, h);
    ctx.filter = 'none';
    if (this.photoVignette) {
      const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.68);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(8,10,18,0.58)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    if (this.photoLetterbox) {
      const barH = Math.round(h * 0.105);
      ctx.fillStyle = '#06080d';
      ctx.fillRect(0, 0, w, barH);
      ctx.fillRect(0, h - barH, w, barH);
    }
    ctx.fillStyle = 'rgba(245, 240, 230, 0.72)';
    ctx.font = `600 ${Math.max(14, Math.round(h * 0.022))}px "Segoe UI", sans-serif`;
    ctx.textAlign = 'right';
    ctx.fillText('AKANE DRIVE  茜ドライブ', w - 28, h - (this.photoLetterbox ? Math.round(h * 0.04) : 24));
    const link = document.createElement('a');
    link.download = `akane-drive-${Date.now()}.png`;
    link.href = out.toDataURL('image/png');
    link.click();
    this.showToast('Postcard saved!', '写真を保存しました');
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    this.canvas.addEventListener('pointerdown', this.onPtrDown);
    window.addEventListener('pointermove', this.onPtrMove);
    window.addEventListener('pointerup', this.onPtrUp);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: true });
  }

  private onResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;

    // Key-rebinding capture mode
    if (this.listeningBindKey) {
      e.preventDefault();
      if (code !== 'Escape') {
        this.settings.bindings[this.listeningBindKey] = code;
        saveSettings(this.settings);
      }
      this.listeningBindKey = null;
      this.emitSnapshot();
      return;
    }

    if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
      e.preventDefault();
    }
    this.audio.unlock();
    const first = !this.keys.has(code);
    this.keys.add(code);
    if (!first) return;

    const b = this.settings.bindings;
    if (this.mode === 'title' && (code === 'Enter' || code === 'Space')) {
      this.startDrive(false);
      return;
    }

    if (code === b.pause || code === 'KeyP') this.togglePause();
    else if (code === b.fullscreen) this.toggleFullscreen();
    else if (code === b.radio) this.toggleRadio();
    else if (code === b.photo) this.togglePhotoMode();
    else if (code === b.reset && this.mode !== 'title' && this.mode !== 'photo') this.resetCar();
    else if (code === b.camera && this.mode === 'driving') {
      const order: CameraMode[] = ['chase', 'close', 'hood', 'cockpit', 'cinematic', 'orbit'];
      this.setCameraMode(order[(order.indexOf(this.cameraMode) + 1) % order.length]);
    } else if (code === b.signalLeft && this.mode === 'driving') {
      this.car.toggleTurnSignal('left');
    } else if (code === b.signalRight && this.mode === 'driving') {
      this.car.toggleTurnSignal('right');
    } else if ((code === b.interact || code === 'KeyF') && this.mode !== 'photo' && this.mode !== 'title' && this.mode !== 'paused') {
      this.handleInteract();
    } else if (this.mode === 'sitting' && (code === b.accelerate || code === b.brake || code === b.left || code === b.right)) {
      this.character.sitting = false;
      this.activeBench = null;
      this.mode = 'foot';
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onPtrDown = (e: PointerEvent): void => {
    this.audio.unlock();
    this.dragging = true;
    this.lastPtrX = e.clientX;
    this.lastPtrY = e.clientY;
  };

  private onPtrMove = (e: PointerEvent): void => {
    if (!this.dragging) return;
    const dx = e.clientX - this.lastPtrX;
    const dy = e.clientY - this.lastPtrY;
    this.lastPtrX = e.clientX;
    this.lastPtrY = e.clientY;
    this.camYaw -= dx * 0.0055;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.0045, -0.05, 0.92);
  };

  private onPtrUp = (): void => { this.dragging = false; };

  private onWheel = (e: WheelEvent): void => {
    if (this.mode === 'foot' || this.mode === 'photo' || this.cameraMode === 'orbit') {
      this.camDist = THREE.MathUtils.clamp(this.camDist + e.deltaY * 0.006, 2.8, 18);
    }
  };

  private pollGamepad(): { throttle: number; brake: number; steer: number; handbrake: boolean; boost: boolean } | null {
    const pads = navigator.getGamepads?.();
    if (!pads) return null;
    const gp = pads.find((p) => p && p.connected);
    if (!gp) return null;
    const dead = (v: number) => (Math.abs(v) < 0.14 ? 0 : v);
    const steer = dead(gp.axes[0] ?? 0);
    const rt = gp.buttons[7]?.value ?? 0;
    const lt = gp.buttons[6]?.value ?? 0;
    return {
      throttle: rt,
      brake: lt,
      steer,
      handbrake: Boolean(gp.buttons[0]?.pressed),
      boost: Boolean(gp.buttons[5]?.pressed),
    };
  }

  private getFocusPos(): THREE.Vector3 {
    if (this.mode === 'foot' || this.mode === 'sitting') {
      return this.tmpVecA.set(this.character.x, this.character.y + 1.15, this.character.z);
    }
    return this.tmpVecA.set(this.car.x, this.car.y + 0.95, this.car.z);
  }

  private loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const rawDt = (now - this.lastTime) * 0.001;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.fpsSmoothed = THREE.MathUtils.lerp(this.fpsSmoothed, 1 / Math.max(rawDt, 0.001), 0.08);

    const isPaused = this.mode === 'paused' || this.mode === 'loading';
    const isPhoto = this.mode === 'photo';
    const simDt = isPaused ? 0 : isPhoto ? dt * 0.08 : dt;
    this.elapsed += simDt;

    // Optional Auto Time-of-Day Cycle (every 42 seconds shifts cleanly to next preset)
    if (this.settings.autoTimeCycle && !isPaused && !isPhoto) {
      this.autoTimeTimer += simDt;
      if (this.autoTimeTimer > 42) {
        this.autoTimeTimer = 0;
        const idx = (TIME_ORDER.indexOf(this.settings.timeOfDay) + 1) % TIME_ORDER.length;
        this.settings.timeOfDay = TIME_ORDER[idx];
        this.applyAtmosphere();
      }
    }

    const b = this.settings.bindings;
    const drivingActive = this.mode === 'driving';
    const gp = drivingActive ? this.pollGamepad() : null;

    const throttle = drivingActive
      ? Math.max(this.keys.has(b.accelerate) || this.keys.has('ArrowUp') ? 1 : 0, gp?.throttle ?? 0)
      : 0;
    const brake = drivingActive
      ? Math.max(this.keys.has(b.brake) || this.keys.has('ArrowDown') ? 1 : 0, gp?.brake ?? 0)
      : 0;
    const steerKey =
      (this.keys.has(b.right) || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has(b.left) || this.keys.has('ArrowLeft') ? 1 : 0);
    const steer = drivingActive ? (Math.abs(gp?.steer ?? 0) > Math.abs(steerKey) ? gp!.steer : steerKey) : 0;
    const handbrake = drivingActive && (this.keys.has(b.handbrake) || Boolean(gp?.handbrake));
    const boost = drivingActive && (this.keys.has(b.boost) || this.keys.has('ShiftRight') || Boolean(gp?.boost));

    const wetness = this.getWetness();
    const isNightLike = this.settings.timeOfDay === 'night' || this.settings.timeOfDay === 'bluehour';

    if (!isPaused && !isPhoto) {
      this.traffic.update(simDt, this.car.x, this.car.z, this.car.speed, isNightLike, this.sky.lampFactor);
      this.ambient.update(simDt, this.elapsed, isNightLike);

      this.car.update(
        simDt,
        this.elapsed,
        { throttle, brake, steer, handbrake, boost },
        drivingActive,
        this.sky.lampFactor,
        wetness,
        this.particles,
        this.traffic.cars
      );

      if (this.car.lastImpactStrength > 0.1) this.audio.playCollision(this.car.lastImpactStrength);
      if (this.car.justShifted) this.audio.playShiftPop();

      // Drift scoring
      if (drivingActive && this.car.isDrifting) {
        this.driftScore += Math.min(Math.abs(this.car.lateralSpeed) * 24, 180) * simDt;
        this.driftCombo = Math.min(5.0, this.driftCombo + simDt * 0.35);
        this.driftBannerTimer = 1.6;
      } else if (this.driftBannerTimer > 0) {
        this.driftBannerTimer -= dt;
        if (this.driftBannerTimer <= 0) {
          this.driftTotal += Math.round(this.driftScore * this.driftCombo);
          this.settings.totalDriftScore = this.driftTotal;
          this.driftScore = 0;
          this.driftCombo = 1.0;
        }
      }

      // Checkpoint Time Trial
      if (this.checkpointActive && drivingActive) {
        this.checkpointTimeSec += simDt;
        const gs = roadSamples[CHECKPOINT_INDICES[this.checkpointIndex]];
        if (Math.hypot(this.car.x - gs.x, this.car.z - gs.z) < 7.5) {
          this.audio.playUiClick();
          this.checkpointIndex++;
          if (this.checkpointIndex >= CHECKPOINT_INDICES.length) {
            const finishSec = this.checkpointTimeSec;
            const isBest = this.settings.bestLapSec === null || finishSec < this.settings.bestLapSec;
            if (isBest) {
              this.settings.bestLapSec = finishSec;
              saveSettings(this.settings);
            }
            this.showToast(`Loop Complete: ${finishSec.toFixed(1)}s${isBest ? ' (NEW BEST!)' : ''}`, '完走');
            this.audio.playShrineBell();
            this.checkpointActive = false;
            this.checkpointGate.visible = false;
          } else {
            this.placeCheckpointGate();
          }
        }
      }
    }

    if (this.mode === 'foot' || this.mode === 'sitting') {
      const mForward = (this.keys.has(b.accelerate) ? 1 : 0) - (this.keys.has(b.brake) ? 1 : 0);
      const mRight = (this.keys.has(b.right) ? 1 : 0) - (this.keys.has(b.left) ? 1 : 0);
      const sprint = this.keys.has(b.boost) || this.keys.has('ShiftRight');
      const jump = this.keys.has(b.handbrake);
      if (this.keys.has('ArrowLeft')) this.camYaw += 1.9 * dt;
      if (this.keys.has('ArrowRight')) this.camYaw -= 1.9 * dt;
      this.character.update(simDt, this.elapsed, { moveX: mRight, moveZ: mForward, sprint, jump, camYaw: this.camYaw }, this.car, this.particles);
      if (this.character.justStepped) this.audio.playFootstep();
    }

    // Scenic stamps
    const px = this.mode === 'foot' || this.mode === 'sitting' ? this.character.x : this.car.x;
    const pz = this.mode === 'foot' || this.mode === 'sitting' ? this.character.z : this.car.z;
    if (drivingActive || this.mode === 'foot') {
      for (const st of this.stamps) {
        if (!st.collected && Math.hypot(px - st.x, pz - st.z) < st.radius) {
          this.collectStamp(st.id);
        }
      }
    }

    // Interactables
    this.activeInteractable = null;
    if (this.mode === 'foot') {
      let bestDist = Infinity;
      const carDist = Math.hypot(this.character.x - this.car.x, this.character.z - this.car.z);
      if (carDist < 4.2) {
        bestDist = carDist;
        this.activeInteractable = { id: 'car', kind: 'car', label: 'Enter Vehicle', x: this.car.x, y: this.car.y + 1, z: this.car.z, radius: 4.2 };
      }
      for (const it of this.interactables) {
        const d = Math.hypot(this.character.x - it.x, this.character.z - it.z);
        if (d < it.radius && d < bestDist) {
          bestDist = d;
          this.activeInteractable = it;
        }
      }
    }

    // Bell swing & vending flash
    this.bellSwingVel += (-this.bellSwingAngle * 24 - this.bellSwingVel * 2.2) * dt;
    this.bellSwingAngle += this.bellSwingVel * dt;
    this.world.shrineBellGroup.rotation.x = this.bellSwingAngle;

    if (this.vendingFlashTimer > 0 && this.vendingFlashId) {
      this.vendingFlashTimer -= dt;
      const v = this.world.vendingLightMap.get(this.vendingFlashId);
      if (v) {
        const pulse = this.vendingFlashTimer > 0 ? 1 + Math.sin(this.elapsed * 28) * 0.65 : 1;
        v.screenMat.emissiveIntensity = 0.92 * pulse;
        v.light.intensity = 3.6 * pulse + this.sky.lampFactor * 3.0;
      }
    }

    const focus = this.getFocusPos();
    this.sky.update(this.elapsed, focus.x, focus.y, focus.z);
    this.world.update(this.elapsed, this.sky.lampFactor, wetness);
    this.particles.update(
      simDt,
      this.elapsed,
      focus.x,
      focus.y,
      focus.z,
      this.settings.weather,
      this.car.x - Math.sin(this.car.yaw) * 2.2,
      this.car.y + 0.5,
      this.car.z - Math.cos(this.car.yaw) * 2.2,
      Math.abs(this.car.speed)
    );

    this.audio.update(
      dt,
      drivingActive,
      this.car.rpm,
      throttle,
      Math.abs(this.car.speed),
      this.car.isBoosting,
      this.car.lateralSpeed,
      this.car.isDrifting,
      this.car.surface,
      this.car.signalBlink,
      this.settings.timeOfDay,
      this.settings.weather,
      getDistanceToStream(px, pz),
      isPaused
    );

    this.updateCamera(dt, focus);
    if (this.toastTimer > 0) this.toastTimer = Math.max(0, this.toastTimer - dt);

    // Periodic autosave of odometer & drift score
    this.saveAccum += simDt;
    if (this.saveAccum >= 10) {
      this.saveAccum = 0;
      this.settings.odometerKm = this.car.odometerKm;
      saveSettings(this.settings);
    }

    this.composer.render();

    this.uiAccum += dt;
    if (this.uiAccum >= 0.05) {
      this.uiAccum = 0;
      this.emitSnapshot();
    }
  };

  private updateCamera(dt: number, focus: THREE.Vector3): void {
    const k = Math.min(1, dt * 6.5);

    if (this.mode === 'title' || this.mode === 'loading') {
      const ang = Math.PI * 0.68 + Math.sin(this.elapsed * 0.16) * 0.24;
      const dist = 8.4;
      const camX = this.car.x + Math.sin(ang) * dist;
      const camY = this.car.y + 2.15 + Math.sin(this.elapsed * 0.25) * 0.18;
      const camZ = this.car.z + Math.cos(ang) * dist;
      this.camera.position.set(camX, camY, camZ);
      const fx = this.car.x - camX;
      const fz = this.car.z - camZ;
      const flen = Math.hypot(fx, fz) || 1;
      const leftX = fz / flen;
      const leftZ = -fx / flen;
      this.camera.lookAt(this.car.x + leftX * 2.1, this.car.y + 1.0, this.car.z + leftZ * 2.1);
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 50, k);
      this.camera.updateProjectionMatrix();
      return;
    }

    if (this.mode === 'sitting' && this.activeBench) {
      const sway = Math.sin(this.elapsed * 0.22) * 1.4;
      this.tmpVecB.set((this.activeBench.camPosX ?? this.character.x) + sway, this.activeBench.camPosY ?? this.character.y + 2.0, this.activeBench.camPosZ ?? this.character.z + 3.5);
      this.camPosCur.lerp(this.tmpVecB, Math.min(1, dt * 2.2));
      this.camLookCur.set(this.activeBench.lookAtX ?? focus.x, this.activeBench.lookAtY ?? focus.y, this.activeBench.lookAtZ ?? focus.z);
      this.camera.position.copy(this.camPosCur);
      this.camera.lookAt(this.camLookCur);
      return;
    }

    if (this.mode === 'photo') {
      if (this.keys.has('KeyQ')) this.camRoll = THREE.MathUtils.clamp(this.camRoll - dt * 0.9, -0.45, 0.45);
      if (this.keys.has('KeyE')) this.camRoll = THREE.MathUtils.clamp(this.camRoll + dt * 0.9, -0.45, 0.45);
      const px = focus.x + Math.sin(this.camYaw) * Math.cos(this.camPitch) * this.camDist;
      const py = Math.max(getHeightAt(focus.x, focus.z) + 0.6, focus.y + Math.sin(this.camPitch) * this.camDist + 0.8);
      const pz = focus.z + Math.cos(this.camYaw) * Math.cos(this.camPitch) * this.camDist;
      this.camera.position.lerp(this.tmpVecB.set(px, py, pz), Math.min(1, dt * 10));
      this.camera.lookAt(focus);
      this.camera.rotation.z += this.camRoll;
      return;
    }

    if (this.mode === 'foot') {
      const fx = focus.x + Math.sin(this.camYaw) * Math.cos(this.camPitch) * this.camDist;
      const pz = focus.z + Math.cos(this.camYaw) * Math.cos(this.camPitch) * this.camDist;
      const fy = Math.max(getHeightAt(fx, pz) + 0.65, focus.y + Math.sin(this.camPitch) * this.camDist + 0.8);
      this.camPosCur.lerp(this.tmpVecB.set(fx, fy, pz), Math.min(1, dt * 9));
      this.camLookCur.lerp(focus, Math.min(1, dt * 12));
      this.camera.position.copy(this.camPosCur);
      this.camera.lookAt(this.camLookCur);
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 54, k);
      this.camera.updateProjectionMatrix();
      return;
    }

    // 6 Driving Camera Modes
    const speedRatio = Math.min(1, Math.abs(this.car.speed) / 40);
    if (this.cameraMode === 'cockpit') {
      this.car.getCockpitWorldPos(this.tmpVecB);
      this.camera.position.copy(this.tmpVecB);
      this.camera.lookAt(
        this.tmpVecB.x + Math.sin(this.car.yaw) * 18,
        this.tmpVecB.y - 0.35,
        this.tmpVecB.z + Math.cos(this.car.yaw) * 18
      );
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 64 + speedRatio * 6, k);
      this.camera.updateProjectionMatrix();
      return;
    }

    if (this.cameraMode === 'hood') {
      this.camera.position.set(this.car.x + Math.sin(this.car.yaw) * 1.15, this.car.y + 1.15, this.car.z + Math.cos(this.car.yaw) * 1.15);
      this.camera.lookAt(this.car.x + Math.sin(this.car.yaw) * 20, this.car.y + 1.0, this.car.z + Math.cos(this.car.yaw) * 20);
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 60 + speedRatio * 10 + (this.car.isBoosting ? 5 : 0), k);
      this.camera.updateProjectionMatrix();
      return;
    }

    if (this.cameraMode === 'cinematic') {
      const ang = this.car.yaw + Math.PI * 0.8 + Math.sin(this.elapsed * 0.4) * 0.85;
      const dist = 7.6 + Math.sin(this.elapsed * 0.25) * 1.4;
      const cx = this.car.x + Math.sin(ang) * dist;
      const cz = this.car.z + Math.cos(ang) * dist;
      const cy = Math.max(getHeightAt(cx, cz) + 1.0, this.car.y + 2.0 + Math.cos(this.elapsed * 0.3) * 0.65);
      this.camPosCur.lerp(this.tmpVecB.set(cx, cy, cz), Math.min(1, dt * 4.5));
      this.camLookCur.lerp(focus, Math.min(1, dt * 8));
      this.camera.position.copy(this.camPosCur);
      this.camera.lookAt(this.camLookCur);
      return;
    }

    if (this.cameraMode === 'orbit') {
      const ox = this.car.x + Math.sin(this.camYaw) * Math.cos(this.camPitch) * this.camDist;
      const oz = this.car.z + Math.cos(this.camYaw) * Math.cos(this.camPitch) * this.camDist;
      const oy = Math.max(getHeightAt(ox, oz) + 0.8, this.car.y + Math.sin(this.camPitch) * this.camDist + 1.2);
      this.camPosCur.lerp(this.tmpVecB.set(ox, oy, oz), Math.min(1, dt * 8));
      this.camLookCur.lerp(focus, Math.min(1, dt * 10));
      this.camera.position.copy(this.camPosCur);
      this.camera.lookAt(this.camLookCur);
      return;
    }

    // Chase & Close Rear
    const isClose = this.cameraMode === 'close';
    const desiredBack = (isClose ? 5.1 : 6.9) + speedRatio * 1.3 + (this.car.isBoosting ? 1.1 : 0);
    const lookAheadYaw = this.car.yaw + this.car.steerAngle * -0.22;
    const cx = this.car.x - Math.sin(lookAheadYaw) * desiredBack;
    const cz = this.car.z - Math.cos(lookAheadYaw) * desiredBack;
    const cy = Math.max(getHeightAt(cx, cz) + 1.0, this.car.y + (isClose ? 1.85 : 2.55) + speedRatio * 0.22);

    this.camPosCur.lerp(this.tmpVecB.set(cx, cy, cz), Math.min(1, dt * (isClose ? 8.5 : 6.8)));
    this.camLookCur.lerp(
      this.tmpVecA.set(this.car.x + Math.sin(this.car.yaw) * 4.5, this.car.y + (isClose ? 0.92 : 1.05), this.car.z + Math.cos(this.car.yaw) * 4.5),
      Math.min(1, dt * 10)
    );
    this.camera.position.copy(this.camPosCur);
    this.camera.lookAt(this.camLookCur);
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, (isClose ? 58 : 54) + speedRatio * 11 + (this.car.isBoosting ? 6.5 : 0), Math.min(1, dt * 5.5));
    this.camera.updateProjectionMatrix();
  }

  private emitSnapshot(): void {
    const px = this.mode === 'foot' || this.mode === 'sitting' ? this.character.x : this.car.x;
    const pz = this.mode === 'foot' || this.mode === 'sitting' ? this.character.z : this.car.z;
    const area = getAreaLabel(px, pz);

    let promptText: string | null = null;
    if (this.mode === 'foot' && this.activeInteractable) promptText = this.activeInteractable.label;
    else if (this.mode === 'driving' && Math.abs(this.car.speed) < 3.2) promptText = 'Step Out';
    else if (this.mode === 'sitting') promptText = 'Stand Up';

    this.ui.sync({
      mode: this.mode,
      loadProgress: this.loadProgress,
      loadLabel: this.loadLabel,
      speedKmh: Math.abs(this.car.speed) * 3.6,
      gear: this.car.getGearLabel(),
      rpmRatio: this.car.rpm,
      boost: this.car.boostMeter,
      surface: this.car.surface,
      turnSignal: this.car.turnSignal,
      signalBlink: this.car.signalBlink,
      headlightsOn: this.sky.headlightsOn,
      isDrifting: this.car.isDrifting,
      driftScore: this.driftScore,
      driftCombo: this.driftCombo,
      driftTotal: this.driftTotal,
      driftBannerTimer: this.driftBannerTimer,
      odometerKm: this.car.odometerKm,
      fps: this.fpsSmoothed,
      timeOfDay: this.settings.timeOfDay,
      weather: this.settings.weather,
      autoTimeCycle: this.settings.autoTimeCycle,
      vehicleId: this.car.vehicleId,
      carPaint: this.car.paintId,
      cameraMode: this.cameraMode,
      graphics: this.settings.graphics,
      volumes: this.settings.volumes,
      bindings: this.settings.bindings,
      listeningBindKey: this.listeningBindKey,
      radioOn: this.audio.radioOn,
      muted: this.audio.muted,
      hasSavedSession: this.settings.hasSavedSession,
      promptText,
      toastText: this.toastText,
      toastJp: this.toastJp,
      toastTimer: this.toastTimer,
      stamps: this.stamps,
      stampsCollected: this.stamps.filter((s) => s.collected).length,
      checkpointActive: this.checkpointActive,
      checkpointIndex: this.checkpointIndex,
      checkpointTotal: CHECKPOINT_INDICES.length,
      checkpointTimeSec: this.checkpointTimeSec,
      bestLapSec: this.settings.bestLapSec,
      photoFilter: this.photoFilter,
      photoLetterbox: this.photoLetterbox,
      photoVignette: this.photoVignette,
      playerX: this.character.x,
      playerZ: this.character.z,
      carX: this.car.x,
      carZ: this.car.z,
      carYaw: this.car.yaw,
      inCar: this.mode === 'driving',
      areaName: area.name,
      areaJp: area.jp,
      trafficDots: this.traffic.getMinimapDots(),
      trafficLightRed: this.traffic.signalIsRed,
    });
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.canvas.removeEventListener('pointerdown', this.onPtrDown);
    window.removeEventListener('pointermove', this.onPtrMove);
    window.removeEventListener('pointerup', this.onPtrUp);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.sky.dispose();
    this.audio.dispose();
    this.renderer.dispose();
  }
}
