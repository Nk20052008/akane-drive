import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import type {
  CameraMode,
  CarPaintId,
  GameMode,
  GameSnapshot,
  Interactable,
  PhotoFilter,
  StampSpot,
  TimeOfDay,
  WeatherMode,
} from './types';
import { createProceduralTextures } from './textures';
import { SkySystem } from './sky';
import { buildWorld, type WorldObjects } from './worldBuilder';
import { Supercar } from './car';
import { Character } from './character';
import { ParticleSystem } from './particles';
import { AudioEngine } from './audio';
import { GameUI } from './ui';
import {
  SHRINE_BELL_POS,
  createInitialStamps,
  createStaticInteractables,
  getAreaLabel,
  getDistanceToStream,
  getHeightAt,
  getNearestRoad,
  ROAD_HALF_WIDTH,
} from './worldData';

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
  private readonly audio: AudioEngine;
  private readonly ui: GameUI;

  // Game state
  private mode: GameMode = 'title';
  private prevModeBeforePhoto: GameMode = 'driving';
  private timeOfDay: TimeOfDay = 'golden';
  private weather: WeatherMode = 'sakura';
  private cameraMode: CameraMode = 'chase';
  private drawerOpen = false;
  private photoFilter: PhotoFilter = 'none';
  private photoLetterbox = true;
  private photoVignette = true;

  private readonly stamps: StampSpot[] = createInitialStamps();
  private readonly interactables: Interactable[] = createStaticInteractables();
  private activeInteractable: Interactable | null = null;
  private activeBench: Interactable | null = null;

  // Drift scoring
  private driftScore = 0;
  private driftCombo = 1.0;
  private driftTotal = 0;
  private driftBannerTimer = 0;

  // Bell swing & toast feedback
  private bellSwingVel = 0;
  private bellSwingAngle = 0;
  private toastText: string | null = null;
  private toastJp: string | null = null;
  private toastTimer = 0;
  private vendingFlashTimer = 0;
  private vendingFlashId: string | null = null;

  // Camera rig state
  private camYaw = Math.PI;
  private camPitch = 0.24;
  private camDist = 7.4;
  private camRoll = 0;
  private readonly camPosCur = new THREE.Vector3(96, 4.2, 26);
  private readonly camLookCur = new THREE.Vector3(92, 1.5, 18);
  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();
  private dragging = false;
  private lastPtrX = 0;
  private lastPtrY = 0;

  // Input state
  private readonly keys = new Set<string>();
  private rafId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private uiAccum = 0;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.canvas = canvas;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true, // clean PNG capture in Photo Mode
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.25, 920);

    // Post-processing pipeline with selective bloom
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.34,
      0.55,
      0.9
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    // Build all procedural assets & world systems
    const textures = createProceduralTextures();
    this.sky = new SkySystem(this.renderer, this.scene);
    this.world = buildWorld(textures);
    this.scene.add(this.world.root);

    this.car = new Supercar(textures);
    this.scene.add(this.car.root);
    this.scene.add(this.car.skidGroup);

    this.character = new Character();
    this.scene.add(this.character.root);

    this.particles = new ParticleSystem(textures);
    this.scene.add(this.particles.group);

    this.audio = new AudioEngine();

    this.ui = new GameUI(uiRoot, {
      onStartDrive: () => this.startDrive(),
      onSetTime: (t) => this.setTimeOfDay(t),
      onSetWeather: (w) => this.setWeather(w),
      onSetPaint: (p) => this.setPaint(p),
      onSetCamera: (c) => this.setCameraMode(c),
      onToggleRadio: () => this.toggleRadio(),
      onToggleMute: () => this.toggleMute(),
      onToggleDrawer: () => this.toggleDrawer(),
      onTogglePhoto: () => this.togglePhotoMode(),
      onResetCar: () => this.resetCar(),
      onSetPhotoFilter: (f) => {
        this.photoFilter = f;
        this.audio.playUiClick();
      },
      onToggleLetterbox: () => {
        this.photoLetterbox = !this.photoLetterbox;
        this.audio.playUiClick();
      },
      onToggleVignette: () => {
        this.photoVignette = !this.photoVignette;
        this.audio.playUiClick();
      },
      onSavePhoto: () => this.capturePhotoPNG(),
    });

    this.applyAtmosphere();
    this.bindEvents();
    this.emitSnapshot();

    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  private applyAtmosphere(): void {
    const p = this.sky.apply(this.timeOfDay, this.weather, this.scene, this.renderer);
    this.bloomPass.strength = p.bloomStrength;
    this.bloomPass.threshold = p.bloomThreshold;
  }

  private startDrive(): void {
    this.audio.unlock();
    this.audio.playUiClick();
    this.audio.playDoorThud();
    this.mode = 'driving';
    this.camYaw = this.car.yaw;
    this.emitSnapshot();
  }

  private setTimeOfDay(t: TimeOfDay): void {
    this.audio.unlock();
    this.audio.playUiClick();
    this.timeOfDay = t;
    this.applyAtmosphere();
    this.emitSnapshot();
  }

  private setWeather(w: WeatherMode): void {
    this.audio.unlock();
    this.audio.playUiClick();
    this.weather = w;
    this.applyAtmosphere();
    this.emitSnapshot();
  }

  private setPaint(p: CarPaintId): void {
    this.audio.unlock();
    this.audio.playUiClick();
    this.car.setPaint(p);
    this.emitSnapshot();
  }

  private setCameraMode(c: CameraMode): void {
    this.audio.unlock();
    this.audio.playUiClick();
    this.cameraMode = c;
    this.emitSnapshot();
  }

  private toggleRadio(): void {
    this.audio.unlock();
    this.audio.radioOn = !this.audio.radioOn;
    this.audio.playUiClick();
    this.showToast(this.audio.radioOn ? 'City-Pop Radio ON' : 'Radio OFF', this.audio.radioOn ? 'ラジオ ON' : 'ラジオ OFF');
    this.emitSnapshot();
  }

  private toggleMute(): void {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.muted);
    this.emitSnapshot();
  }

  private toggleDrawer(): void {
    if (this.mode === 'title' || this.mode === 'photo') return;
    this.audio.unlock();
    this.audio.playUiClick();
    this.drawerOpen = !this.drawerOpen;
    this.emitSnapshot();
  }

  private togglePhotoMode(): void {
    if (this.mode === 'title') return;
    this.audio.unlock();
    this.audio.playUiClick();
    if (this.mode === 'photo') {
      this.mode = this.prevModeBeforePhoto;
      this.camRoll = 0;
    } else {
      this.prevModeBeforePhoto = this.mode;
      this.mode = 'photo';
      this.drawerOpen = false;
      const target = this.getFocusPos();
      this.camDist = Math.max(5.5, this.camera.position.distanceTo(target));
      this.camYaw = Math.atan2(this.camera.position.x - target.x, this.camera.position.z - target.z);
    }
    this.emitSnapshot();
  }

  private resetCar(): void {
    this.audio.unlock();
    this.audio.playUiClick();
    this.car.resetToSpawn();
    if (this.mode === 'foot' || this.mode === 'sitting') {
      this.character.sitting = false;
      this.character.root.visible = false;
      this.mode = 'driving';
    }
    this.showToast('Returned to Town Main Street', 'リセット');
    this.emitSnapshot();
  }

  private showToast(en: string, jp: string): void {
    this.toastText = en;
    this.toastJp = jp;
    this.toastTimer = 3.2;
  }

  private collectStamp(id: string): void {
    const st = this.stamps.find((s) => s.id === id);
    if (!st || st.collected) return;
    st.collected = true;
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
        this.showToast('Slow down to exit car', '停車してください');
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
        else this.showToast('The suzu bell echoes across the valley', '鈴の音');
      } else if (it.kind === 'vending') {
        this.audio.playVendingDispense();
        this.car.boostMeter = 1.0;
        this.vendingFlashId = it.id;
        this.vendingFlashTimer = 1.4;
        this.showToast('Hot coffee! Supercar Boost refilled', 'あったか〜い珈琲');
      } else if (it.kind === 'bench') {
        this.activeBench = it;
        this.character.sitting = true;
        this.character.x = it.x;
        this.character.z = it.z;
        this.character.y = getHeightAt(it.x, it.z);
        this.character.yaw = Math.atan2((it.lookAtX ?? 0) - it.x, (it.lookAtZ ?? 0) - it.z);
        this.mode = 'sitting';
        this.showToast('Relaxing... move any key to stand', '一休み');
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

    // Ensure fresh frame rendered
    this.composer.render();
    const w = this.canvas.width;
    const h = this.canvas.height;
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    const ctx = out.getContext('2d')!;

    if (this.photoFilter === 'warm') ctx.filter = 'sepia(0.24) saturate(1.22) contrast(1.06)';
    else if (this.photoFilter === 'film') ctx.filter = 'contrast(1.12) saturate(0.86) brightness(0.98) hue-rotate(-6deg)';
    else if (this.photoFilter === 'noir') ctx.filter = 'grayscale(1) contrast(1.25) brightness(0.95)';
    else ctx.filter = 'none';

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

    // Subtle postcard watermark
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
    if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
      e.preventDefault();
    }
    this.audio.unlock();
    const firstPress = !this.keys.has(code);
    this.keys.add(code);

    if (!firstPress) return;

    if (this.mode === 'title' && (code === 'Enter' || code === 'Space')) {
      this.startDrive();
      return;
    }

    if (code === 'Tab') this.toggleDrawer();
    else if (code === 'KeyM') this.toggleRadio();
    else if (code === 'KeyP') this.togglePhotoMode();
    else if (code === 'KeyR' && this.mode !== 'title' && this.mode !== 'photo') this.resetCar();
    else if (code === 'KeyC' && this.mode === 'driving') {
      const order: CameraMode[] = ['chase', 'bumper', 'orbit'];
      const next = order[(order.indexOf(this.cameraMode) + 1) % order.length];
      this.setCameraMode(next);
    } else if ((code === 'KeyE' || code === 'KeyF') && this.mode !== 'photo' && this.mode !== 'title') {
      this.handleInteract();
    } else if (this.mode === 'sitting' && (code === 'KeyW' || code === 'KeyA' || code === 'KeyS' || code === 'KeyD')) {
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

  private onPtrUp = (): void => {
    this.dragging = false;
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.mode === 'foot' || this.mode === 'photo' || this.cameraMode === 'orbit') {
      this.camDist = THREE.MathUtils.clamp(this.camDist + e.deltaY * 0.006, 2.8, 18);
    }
  };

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

    const isPhoto = this.mode === 'photo';
    const simDt = isPhoto ? dt * 0.08 : dt;
    this.elapsed += simDt;

    // 1. Update Supercar Physics
    const drivingActive = this.mode === 'driving';
    const throttle = drivingActive && (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ? 1 : 0;
    const brake = drivingActive && (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ? 1 : 0;
    const steerLeft = drivingActive && (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) ? 1 : 0;
    const steerRight = drivingActive && (this.keys.has('KeyD') || this.keys.has('ArrowRight')) ? 1 : 0;
    const steer = steerRight - steerLeft;
    const handbrake = drivingActive && this.keys.has('Space');
    const boost = drivingActive && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'));

    if (!isPhoto) {
      this.car.update(
        simDt,
        this.elapsed,
        { throttle, brake, steer, handbrake, boost },
        drivingActive,
        this.sky.lampFactor,
        this.weather === 'rain',
        this.particles
      );
    }

    if (this.car.justShifted) this.audio.playShiftPop();

    // Drift score & combo tracking
    if (drivingActive && this.car.isDrifting) {
      const rate = Math.min(Math.abs(this.car.lateralSpeed) * 24, 180);
      this.driftScore += rate * simDt;
      this.driftCombo = Math.min(5.0, this.driftCombo + simDt * 0.35);
      this.driftBannerTimer = 1.6;
    } else if (this.driftBannerTimer > 0) {
      this.driftBannerTimer -= dt;
      if (this.driftBannerTimer <= 0) {
        this.driftTotal += Math.round(this.driftScore * this.driftCombo);
        this.driftScore = 0;
        this.driftCombo = 1.0;
      }
    }

    // 2. Update Articulated Character (On-Foot / Sitting)
    if (this.mode === 'foot' || this.mode === 'sitting') {
      const mForward = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
      const mRight = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
      const sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
      const jump = this.keys.has('Space');

      if (this.keys.has('ArrowLeft')) this.camYaw += 1.9 * dt;
      if (this.keys.has('ArrowRight')) this.camYaw -= 1.9 * dt;

      this.character.update(
        simDt,
        this.elapsed,
        { moveX: mRight, moveZ: mForward, sprint, jump, camYaw: this.camYaw },
        this.car,
        this.particles
      );
      if (this.character.justStepped) this.audio.playFootstep();
    }

    // 3. Check Scenic Passport Stamps
    const px = this.mode === 'foot' || this.mode === 'sitting' ? this.character.x : this.car.x;
    const pz = this.mode === 'foot' || this.mode === 'sitting' ? this.character.z : this.car.z;
    if (this.mode !== 'title' && !isPhoto) {
      for (const st of this.stamps) {
        if (!st.collected && Math.hypot(px - st.x, pz - st.z) < st.radius) {
          this.collectStamp(st.id);
        }
      }
    }

    // 4. Find nearest interactable prompt
    this.activeInteractable = null;
    if (this.mode === 'foot') {
      let bestDist = Infinity;
      const carDist = Math.hypot(this.character.x - this.car.x, this.character.z - this.car.z);
      if (carDist < 4.2) {
        bestDist = carDist;
        this.activeInteractable = {
          id: 'car',
          kind: 'car',
          label: 'Enter Car',
          x: this.car.x,
          y: this.car.y + 1,
          z: this.car.z,
          radius: 4.2,
        };
      }
      for (const it of this.interactables) {
        const d = Math.hypot(this.character.x - it.x, this.character.z - it.z);
        if (d < it.radius && d < bestDist) {
          bestDist = d;
          this.activeInteractable = it;
        }
      }
    }

    // 5. Shrine Bell swing + Vending light flash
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

    // 6. Update Sky, World, Particles & Audio
    const focus = this.getFocusPos();
    this.sky.update(this.elapsed, focus.x, focus.y, focus.z);
    this.world.update(this.elapsed, this.sky.lampFactor, this.weather === 'rain');
    this.particles.update(
      simDt,
      this.elapsed,
      focus.x,
      focus.y,
      focus.z,
      this.weather,
      this.car.x - Math.sin(this.car.yaw) * 2.2,
      this.car.y + 0.5,
      this.car.z - Math.cos(this.car.yaw) * 2.2,
      Math.abs(this.car.speed)
    );

    const streamDist = getDistanceToStream(px, pz);
    this.audio.update(
      dt,
      this.mode === 'driving',
      this.car.rpm,
      throttle,
      this.car.isBoosting,
      this.car.lateralSpeed,
      this.car.isDrifting,
      this.timeOfDay,
      this.weather,
      streamDist
    );

    // 7. Camera Rig Update
    this.updateCamera(dt, focus);

    if (this.toastTimer > 0) this.toastTimer = Math.max(0, this.toastTimer - dt);

    // 8. Render Frame
    this.composer.render();

    // 9. Throttled HUD sync (~20Hz for buttery DOM perf)
    this.uiAccum += dt;
    if (this.uiAccum >= 0.05) {
      this.uiAccum = 0;
      this.emitSnapshot();
    }
  };

  private updateCamera(dt: number, focus: THREE.Vector3): void {
    const k = Math.min(1, dt * 6.5);

    if (this.mode === 'title') {
      // Hero composition: offset look target left of car so car sits cleanly on the right third away from title text
      const ang = Math.PI * 0.68 + Math.sin(this.elapsed * 0.16) * 0.24;
      const dist = 8.4;
      const camX = this.car.x + Math.sin(ang) * dist;
      const camY = this.car.y + 2.15 + Math.sin(this.elapsed * 0.25) * 0.18;
      const camZ = this.car.z + Math.cos(ang) * dist;
      this.camera.position.set(camX, camY, camZ);
      // Forward vector from camera to car in XZ plane
      const fx = this.car.x - camX;
      const fz = this.car.z - camZ;
      const flen = Math.hypot(fx, fz) || 1;
      // Camera-left normal in XZ: (fz, -fx)
      const leftX = fz / flen;
      const leftZ = -fx / flen;
      this.camera.lookAt(this.car.x + leftX * 2.1, this.car.y + 1.0, this.car.z + leftZ * 2.1);
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 50, k);
      this.camera.updateProjectionMatrix();
      return;
    }

    if (this.mode === 'sitting' && this.activeBench) {
      // Serene slow-panning scenic camera
      const sway = Math.sin(this.elapsed * 0.22) * 1.4;
      this.tmpVecB.set(
        (this.activeBench.camPosX ?? this.character.x) + sway,
        this.activeBench.camPosY ?? this.character.y + 2.0,
        this.activeBench.camPosZ ?? this.character.z + 3.5
      );
      this.camPosCur.lerp(this.tmpVecB, Math.min(1, dt * 2.2));
      this.camLookCur.set(
        this.activeBench.lookAtX ?? focus.x,
        this.activeBench.lookAtY ?? focus.y,
        this.activeBench.lookAtZ ?? focus.z
      );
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
      const terrainFloor = getHeightAt(fx, pz) + 0.65;
      const fy = Math.max(terrainFloor, focus.y + Math.sin(this.camPitch) * this.camDist + 0.8);
      this.camPosCur.lerp(this.tmpVecB.set(fx, fy, pz), Math.min(1, dt * 9));
      this.camLookCur.lerp(focus, Math.min(1, dt * 12));
      this.camera.position.copy(this.camPosCur);
      this.camera.lookAt(this.camLookCur);
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 54, k);
      this.camera.updateProjectionMatrix();
      return;
    }

    // Driving cameras
    const speedRatio = Math.min(1, Math.abs(this.car.speed) / 38);
    if (this.cameraMode === 'bumper') {
      const bx = this.car.x + Math.sin(this.car.yaw) * 1.15;
      const bz = this.car.z + Math.cos(this.car.yaw) * 1.15;
      this.camera.position.set(bx, this.car.y + 1.18, bz);
      this.camera.lookAt(
        this.car.x + Math.sin(this.car.yaw) * 18,
        this.car.y + 1.05,
        this.car.z + Math.cos(this.car.yaw) * 18
      );
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 60 + speedRatio * 10 + (this.car.isBoosting ? 5 : 0), k);
      this.camera.updateProjectionMatrix();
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

    // Smooth spring-damper chase cam with boost pullback & look-ahead into turns
    const desiredBack = 6.9 + speedRatio * 1.4 + (this.car.isBoosting ? 1.15 : 0);
    const lookAheadYaw = this.car.yaw + this.car.steerAngle * -0.22;
    const cx = this.car.x - Math.sin(lookAheadYaw) * desiredBack;
    const cz = this.car.z - Math.cos(lookAheadYaw) * desiredBack;
    const terrainFloor = getHeightAt(cx, cz) + 1.1;
    const cy = Math.max(terrainFloor, this.car.y + 2.55 + speedRatio * 0.25);

    this.camPosCur.lerp(this.tmpVecB.set(cx, cy, cz), Math.min(1, dt * 6.8));
    this.camLookCur.lerp(
      this.tmpVecA.set(
        this.car.x + Math.sin(this.car.yaw) * 4.5,
        this.car.y + 1.05,
        this.car.z + Math.cos(this.car.yaw) * 4.5
      ),
      Math.min(1, dt * 10)
    );
    this.camera.position.copy(this.camPosCur);
    this.camera.lookAt(this.camLookCur);

    const targetFov = 54 + speedRatio * 11 + (this.car.isBoosting ? 6.5 : 0);
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 5.5));
    this.camera.updateProjectionMatrix();
  }

  private emitSnapshot(): void {
    const px = this.mode === 'foot' || this.mode === 'sitting' ? this.character.x : this.car.x;
    const pz = this.mode === 'foot' || this.mode === 'sitting' ? this.character.z : this.car.z;
    const area = getAreaLabel(px, pz);
    const nr = getNearestRoad(this.car.x, this.car.z);

    let promptText: string | null = null;
    if (this.mode === 'foot' && this.activeInteractable) {
      promptText = this.activeInteractable.label;
    } else if (this.mode === 'driving' && Math.abs(this.car.speed) < 3.2) {
      promptText = 'Step Out';
    } else if (this.mode === 'sitting') {
      promptText = 'Stand Up';
    }

    this.ui.sync({
      mode: this.mode,
      speedKmh: Math.abs(this.car.speed) * 3.6,
      gear: this.car.getGearLabel(),
      rpmRatio: this.car.rpm,
      boost: this.car.boostMeter,
      isDrifting: this.car.isDrifting,
      driftScore: this.driftScore,
      driftCombo: this.driftCombo,
      driftTotal: this.driftTotal,
      driftBannerTimer: this.driftBannerTimer,
      timeOfDay: this.timeOfDay,
      weather: this.weather,
      carPaint: this.car.paintId,
      cameraMode: this.cameraMode,
      radioOn: this.audio.radioOn,
      muted: this.audio.muted,
      drawerOpen: this.drawerOpen,
      promptText,
      promptSub: null,
      toastText: this.toastText,
      toastJp: this.toastJp,
      toastTimer: this.toastTimer,
      stamps: this.stamps,
      stampsCollected: this.stamps.filter((s) => s.collected).length,
      photoFilter: this.photoFilter,
      photoLetterbox: this.photoLetterbox,
      photoVignette: this.photoVignette,
      playerX: this.character.x,
      playerZ: this.character.z,
      playerYaw: this.character.yaw,
      carX: this.car.x,
      carZ: this.car.z,
      carYaw: this.car.yaw,
      inCar: this.mode === 'driving',
      areaName: area.name,
      areaJp: area.jp,
      isNearRoadEdge: nr.distance > ROAD_HALF_WIDTH - 0.5,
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
    this.renderer.dispose();
  }
}
