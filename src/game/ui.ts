import {
  CAR_PAINTS,
  SPAWN_POINTS,
  VEHICLE_SPECS,
  type AudioVolumes,
  type CameraMode,
  type CarPaintId,
  type GameSnapshot,
  type GraphicsPreset,
  type KeyBindings,
  type PhotoFilter,
  type SpawnId,
  type TimeOfDay,
  type VehicleId,
  type WeatherMode,
} from './types';
import { formatKeyCode } from './settings';
import { roadSamples } from './worldData';

export interface UIActions {
  onStartDrive: () => void;
  onContinue: () => void;
  onResume: () => void;
  onReturnToTitle: () => void;
  onSetTime: (t: TimeOfDay) => void;
  onToggleAutoTime: () => void;
  onSetWeather: (w: WeatherMode) => void;
  onSetVehicle: (v: VehicleId) => void;
  onSetPaint: (p: CarPaintId) => void;
  onSetCamera: (c: CameraMode) => void;
  onSetGraphics: (g: GraphicsPreset) => void;
  onSetVolume: (key: keyof AudioVolumes, val: number) => void;
  onStartRebind: (key: keyof KeyBindings) => void;
  onResetBindings: () => void;
  onSpawnAt: (id: SpawnId) => void;
  onToggleCheckpointTrial: () => void;
  onToggleRadio: () => void;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onTogglePhoto: () => void;
  onToggleFullscreen: () => void;
  onResetCar: () => void;
  onSetPhotoFilter: (f: PhotoFilter) => void;
  onToggleLetterbox: () => void;
  onToggleVignette: () => void;
  onSavePhoto: () => void;
}

const WEATHER_LABELS: Record<WeatherMode, string> = {
  clear: 'Clear',
  cloudy: 'Cloudy',
  sakura: 'Sakura',
  light_rain: 'Light Rain',
  heavy_rain: 'Heavy Rain',
  fog: 'Fog',
};

const TIME_LABELS: Record<TimeOfDay, string> = {
  sunrise: 'Sunrise',
  morning: 'Morning',
  afternoon: 'Afternoon',
  golden: 'Golden',
  sunset: 'Sunset',
  bluehour: 'Blue Hour',
  night: 'Night',
};

const BIND_ROWS: [keyof KeyBindings, string][] = [
  ['accelerate', 'Accelerate'],
  ['brake', 'Brake / Reverse'],
  ['left', 'Steer Left'],
  ['right', 'Steer Right'],
  ['handbrake', 'Handbrake'],
  ['boost', 'Turbo Boost'],
  ['camera', 'Change Camera'],
  ['interact', 'Exit / Interact'],
  ['signalLeft', 'Left Indicator'],
  ['signalRight', 'Right Indicator'],
  ['reset', 'Reset Vehicle'],
  ['photo', 'Photo Mode'],
  ['radio', 'City-Pop Radio'],
  ['fullscreen', 'Fullscreen'],
];

export class GameUI {
  private readonly root: HTMLElement;
  private readonly actions: UIActions;
  private activeModal: 'none' | 'vehicles' | 'settings' | 'credits' = 'none';
  private activeSettingsTab: 'env' | 'graphics' | 'audio' | 'controls' = 'env';

  private loadingOverlay!: HTMLElement;
  private titleOverlay!: HTMLElement;
  private pauseOverlay!: HTMLElement;
  private modalEl!: HTMLElement;
  private hudCommon!: HTMLElement;
  private hudDriving!: HTMLElement;
  private photoBar!: HTMLElement;
  private promptEl!: HTMLElement;
  private toastEl!: HTMLElement;
  private driftBadge!: HTMLElement;
  private trialBadge!: HTMLElement;
  private minimapCtx!: CanvasRenderingContext2D;

  constructor(root: HTMLElement, actions: UIActions) {
    this.root = root;
    this.actions = actions;
    this.buildDOM();
  }

  private buildDOM(): void {
    this.root.innerHTML = `
      <!-- Loading Screen -->
      <div id="loading-overlay" class="loading-screen">
        <div class="loading-inner">
          <div class="title-jp">茜 ドライブ</div>
          <h1 class="loading-title">AKANE DRIVE</h1>
          <div class="loading-bar-track"><div id="load-fill" class="loading-bar-fill"></div></div>
          <div id="load-label" class="load-label">Initializing WebGL engine…</div>
        </div>
      </div>

      <!-- Main Menu Overlay over live 3D world -->
      <div id="title-overlay" class="overlay-screen hidden">
        <div class="title-stack">
          <div class="title-jp">茜 ドライブ</div>
          <h1 class="title-main">AKANE DRIVE</h1>
          <div class="title-sub">Japanese Open-World Driving Simulator</div>
          <div class="menu-btn-col">
            <button id="btn-continue" class="btn-primary hidden">CONTINUE</button>
            <button id="btn-start-drive" class="btn-primary">START DRIVING</button>
            <button id="btn-open-vehicles" class="btn-menu">VEHICLE SELECTION</button>
            <button id="btn-open-settings" class="btn-menu">SETTINGS</button>
            <button id="btn-open-credits" class="btn-menu">CREDITS</button>
          </div>
        </div>
      </div>

      <!-- In-Game Minimal Top HUD -->
      <div id="hud-common" class="hud-layer hidden">
        <div class="top-left-bar">
          <div class="area-pill">
            <span id="area-jp" class="area-jp">町通り</span>
            <span id="area-en" class="area-en">Town Main Street</span>
          </div>
          <div class="meta-pill">
            <span id="hud-time">Golden</span>
            <span class="sep">·</span>
            <span id="hud-weather">Sakura</span>
          </div>
          <div class="passport-pill" title="Japan Drive Passport">
            <span class="stamp-dot"></span>
            <span id="passport-count">0 / 5</span>
          </div>
        </div>
        <div class="top-right-bar">
          <button id="btn-trial" class="icon-pill" title="Touge Checkpoint Trial">⏱</button>
          <button id="btn-radio" class="icon-pill" title="Lo-Fi Radio (M)">♫</button>
          <button id="btn-photo" class="icon-pill" title="Photo Mode (V)">◎</button>
          <button id="btn-fs" class="icon-pill" title="Fullscreen (F)">⛶</button>
          <button id="btn-pause" class="icon-pill" title="Pause / Menu (Esc)">☰</button>
        </div>
      </div>

      <!-- Driving-Only HUD -->
      <div id="hud-driving" class="hud-layer hidden">
        <div class="minimap-card">
          <canvas id="minimap-canvas" width="152" height="152"></canvas>
          <div id="fps-badge" class="fps-badge">60 FPS</div>
        </div>

        <div class="speed-cluster">
          <div class="status-row">
            <span id="sig-l" class="sig-arrow">◀</span>
            <span id="hud-surface" class="status-chip">ASPHALT</span>
            <span id="hud-lights" class="status-chip">AUTO</span>
            <span id="hud-cam" class="status-chip">CHASE</span>
            <span id="sig-r" class="sig-arrow">▶</span>
          </div>
          <div class="rpm-track"><div id="rpm-fill" class="rpm-fill"></div></div>
          <div class="speed-row">
            <div id="gear-badge" class="gear-badge">N</div>
            <div class="speed-num-wrap">
              <span id="speed-num" class="speed-num">0</span>
              <span class="speed-unit">KM/H</span>
            </div>
          </div>
          <div class="boost-row">
            <span class="boost-label">BOOST</span>
            <div class="boost-track"><div id="boost-fill" class="boost-fill"></div></div>
            <span id="odo-num" class="odo-num">0.0 km</span>
          </div>
        </div>
      </div>

      <!-- Optional Checkpoint Time-Trial Badge -->
      <div id="trial-badge" class="trial-badge hidden">
        <span class="drift-label">TOUGE LOOP TRIAL</span>
        <div id="trial-progress" class="trial-val">1 / 6 · 0.0s</div>
      </div>

      <!-- Floating Drift Combo -->
      <div id="drift-badge" class="drift-badge hidden">
        <div class="drift-label">DRIFT</div>
        <div class="drift-score" id="drift-score">0</div>
        <div class="drift-combo" id="drift-combo">×1.0</div>
      </div>

      <!-- Context Prompt -->
      <div id="context-prompt" class="context-prompt hidden">
        <span class="keycap">E</span>
        <span id="prompt-text">Step Out</span>
      </div>

      <!-- Toast Notification -->
      <div id="stamp-toast" class="stamp-toast hidden">
        <div id="toast-jp" class="toast-jp"></div>
        <div id="toast-en" class="toast-en"></div>
      </div>

      <!-- Pause Menu (Esc / P) -->
      <div id="pause-overlay" class="modal-backdrop hidden">
        <div class="pause-panel">
          <div class="drawer-header"><span>PAUSED</span><span class="drawer-jp">一時停止</span></div>
          <div class="pause-btns">
            <button id="pause-resume" class="btn-primary full">RESUME</button>
            <button id="pause-restart" class="btn-menu full">RESET VEHICLE</button>
            <button id="pause-vehicles" class="btn-menu full">VEHICLE SELECTION</button>
            <button id="pause-settings" class="btn-menu full">SETTINGS</button>
            <button id="pause-photo" class="btn-menu full">PHOTO MODE</button>
            <button id="pause-title" class="btn-menu full danger">MAIN MENU</button>
          </div>
          <div class="section-label" style="margin-top:10px;">Quick Spawn Location</div>
          <div class="spawn-grid">
            ${SPAWN_POINTS.map((sp) => `<button class="chip-btn" data-spawn="${sp.id}">${sp.name}</button>`).join('')}
          </div>
        </div>
      </div>

      <!-- Shared Modal for Vehicle Selection / Settings / Credits -->
      <div id="modal-backdrop" class="modal-backdrop hidden">
        <div class="modal-card">
          <div class="modal-header">
            <span id="modal-title">SETTINGS</span>
            <button id="modal-close" class="icon-pill">✕</button>
          </div>
          <div id="modal-body" class="modal-body"></div>
        </div>
      </div>

      <!-- Photo Mode Bar -->
      <div id="photo-bar" class="photo-bar hidden">
        <div class="photo-chips">
          <button data-filter="none" class="active">Natural</button>
          <button data-filter="warm">Warm</button>
          <button data-filter="film">Film</button>
          <button data-filter="noir">Noir</button>
        </div>
        <div class="photo-chips">
          <button id="btn-letterbox">Cinema Bars</button>
          <button id="btn-vignette" class="active">Vignette</button>
          <button id="btn-save-photo" class="btn-save">Save PNG</button>
          <button id="btn-exit-photo">Exit</button>
        </div>
      </div>
    `;

    this.loadingOverlay = this.root.querySelector('#loading-overlay')!;
    this.titleOverlay = this.root.querySelector('#title-overlay')!;
    this.pauseOverlay = this.root.querySelector('#pause-overlay')!;
    this.modalEl = this.root.querySelector('#modal-backdrop')!;
    this.hudCommon = this.root.querySelector('#hud-common')!;
    this.hudDriving = this.root.querySelector('#hud-driving')!;
    this.photoBar = this.root.querySelector('#photo-bar')!;
    this.promptEl = this.root.querySelector('#context-prompt')!;
    this.toastEl = this.root.querySelector('#stamp-toast')!;
    this.driftBadge = this.root.querySelector('#drift-badge')!;
    this.trialBadge = this.root.querySelector('#trial-badge')!;
    this.minimapCtx = (this.root.querySelector('#minimap-canvas') as HTMLCanvasElement).getContext('2d')!;

    this.bindStatic();
  }

  private bindStatic(): void {
    const q = (sel: string) => this.root.querySelector(sel)!;
    q('#btn-start-drive').addEventListener('click', () => { this.activeModal = 'none'; this.actions.onStartDrive(); });
    q('#btn-continue').addEventListener('click', () => { this.activeModal = 'none'; this.actions.onContinue(); });
    q('#btn-open-vehicles').addEventListener('click', () => { this.activeModal = 'vehicles'; this.renderModal(); });
    q('#btn-open-settings').addEventListener('click', () => { this.activeModal = 'settings'; this.renderModal(); });
    q('#btn-open-credits').addEventListener('click', () => { this.activeModal = 'credits'; this.renderModal(); });

    q('#pause-resume').addEventListener('click', () => { this.activeModal = 'none'; this.actions.onResume(); });
    q('#pause-restart').addEventListener('click', () => this.actions.onResetCar());
    q('#pause-vehicles').addEventListener('click', () => { this.activeModal = 'vehicles'; this.renderModal(); });
    q('#pause-settings').addEventListener('click', () => { this.activeModal = 'settings'; this.renderModal(); });
    q('#pause-photo').addEventListener('click', () => { this.activeModal = 'none'; this.actions.onTogglePhoto(); });
    q('#pause-title').addEventListener('click', () => { this.activeModal = 'none'; this.actions.onReturnToTitle(); });

    q('#btn-trial').addEventListener('click', () => this.actions.onToggleCheckpointTrial());
    q('#btn-radio').addEventListener('click', () => this.actions.onToggleRadio());
    q('#btn-photo').addEventListener('click', () => this.actions.onTogglePhoto());
    q('#btn-fs').addEventListener('click', () => this.actions.onToggleFullscreen());
    q('#btn-pause').addEventListener('click', () => this.actions.onTogglePause());
    q('#modal-close').addEventListener('click', () => { this.activeModal = 'none'; this.modalEl.classList.add('hidden'); });

    q('#btn-letterbox').addEventListener('click', () => this.actions.onToggleLetterbox());
    q('#btn-vignette').addEventListener('click', () => this.actions.onToggleVignette());
    q('#btn-save-photo').addEventListener('click', () => this.actions.onSavePhoto());
    q('#btn-exit-photo').addEventListener('click', () => this.actions.onTogglePhoto());

    this.root.querySelectorAll('[data-spawn]').forEach((el) => {
      el.addEventListener('click', () => this.actions.onSpawnAt((el as HTMLElement).dataset.spawn as SpawnId));
    });
    this.root.querySelectorAll('[data-filter]').forEach((el) => {
      el.addEventListener('click', () => this.actions.onSetPhotoFilter((el as HTMLElement).dataset.filter as PhotoFilter));
    });
  }

  private lastSnap: GameSnapshot | null = null;

  private renderModal(): void {
    const s = this.lastSnap;
    if (!s || this.activeModal === 'none') {
      this.modalEl.classList.add('hidden');
      return;
    }
    this.modalEl.classList.remove('hidden');
    const titleEl = this.root.querySelector('#modal-title')!;
    const body = this.root.querySelector('#modal-body')!;

    if (this.activeModal === 'credits') {
      titleEl.textContent = 'CREDITS · 制作';
      body.innerHTML = `
        <div class="credits-box">
          <div class="title-jp" style="margin-bottom:8px;">茜 ドライブ</div>
          <h3>AKANE DRIVE — 3D Japanese Driving Simulator</h3>
          <p>Built with <b>Three.js</b>, <b>TypeScript</b>, and <b>Vite</b>.</p>
          <p>All 3D geometry, PBR canvas textures, sky shaders, AI traffic, pedestrians, particles, and Web Audio synthesis are generated procedurally in-browser with zero external assets.</p>
          <p class="credits-meta">Repository: github.com/Nk20052008/akane-drive</p>
        </div>
      `;
      return;
    }

    if (this.activeModal === 'vehicles') {
      titleEl.textContent = 'VEHICLE SELECTION · 車種選択';
      body.innerHTML = `
        <div class="vehicle-grid">
          ${VEHICLE_SPECS.map((v) => `
            <div class="vehicle-card ${s.vehicleId === v.id ? 'selected' : ''}" data-pick-veh="${v.id}">
              <div class="veh-jp">${v.jp}</div>
              <div class="veh-name">${v.name}</div>
              <div class="veh-sub">${v.subtitle}</div>
              <div class="stat-list">
                <div><span>Speed</span><div class="stat-bar"><i style="width:${v.stats.speed}%"></i></div></div>
                <div><span>Handling</span><div class="stat-bar"><i style="width:${v.stats.handling}%"></i></div></div>
                <div><span>Drift</span><div class="stat-bar"><i style="width:${v.stats.drift}%"></i></div></div>
                <div><span>Comfort</span><div class="stat-bar"><i style="width:${v.stats.comfort}%"></i></div></div>
              </div>
            </div>
          `).join('')}
        </div>
        <div class="section-label" style="margin-top:16px;">Metallic Paint Finish</div>
        <div class="paint-row">
          ${CAR_PAINTS.map(
            (p) => `<button class="paint-swatch ${s.carPaint === p.id ? 'active' : ''}" data-pick-paint="${p.id}" title="${p.name}" style="background:${p.hex};"></button>`
          ).join('')}
        </div>
      `;
      body.querySelectorAll('[data-pick-veh]').forEach((el) => {
        el.addEventListener('click', () => {
          this.actions.onSetVehicle((el as HTMLElement).dataset.pickVeh as VehicleId);
          setTimeout(() => this.renderModal(), 60);
        });
      });
      body.querySelectorAll('[data-pick-paint]').forEach((el) => {
        el.addEventListener('click', () => {
          this.actions.onSetPaint((el as HTMLElement).dataset.pickPaint as CarPaintId);
          setTimeout(() => this.renderModal(), 60);
        });
      });
      return;
    }

    // Settings Modal with 4 tabs
    titleEl.textContent = 'SETTINGS · 設定';
    body.innerHTML = `
      <div class="settings-tabs">
        <button data-stab="env" class="${this.activeSettingsTab === 'env' ? 'active' : ''}">World</button>
        <button data-stab="graphics" class="${this.activeSettingsTab === 'graphics' ? 'active' : ''}">Graphics</button>
        <button data-stab="audio" class="${this.activeSettingsTab === 'audio' ? 'active' : ''}">Audio</button>
        <button data-stab="controls" class="${this.activeSettingsTab === 'controls' ? 'active' : ''}">Controls</button>
      </div>
      <div id="settings-content" class="settings-content"></div>
    `;
    body.querySelectorAll('[data-stab]').forEach((el) => {
      el.addEventListener('click', () => {
        this.activeSettingsTab = (el as HTMLElement).dataset.stab as 'env' | 'graphics' | 'audio' | 'controls';
        this.renderModal();
      });
    });

    const content = body.querySelector('#settings-content')!;
    if (this.activeSettingsTab === 'env') {
      content.innerHTML = `
        <div class="section-label">Time of Day</div>
        <div class="chip-grid">
          ${(Object.keys(TIME_LABELS) as TimeOfDay[]).map((t) => `<button class="chip-btn ${s.timeOfDay === t ? 'active' : ''}" data-t="${t}">${TIME_LABELS[t]}</button>`).join('')}
        </div>
        <label class="toggle-row"><input id="chk-autotime" type="checkbox" ${s.autoTimeCycle ? 'checked' : ''} /><span>Auto Time-of-Day Cycle</span></label>
        <div class="section-label" style="margin-top:12px;">Weather Conditions</div>
        <div class="chip-grid">
          ${(Object.keys(WEATHER_LABELS) as WeatherMode[]).map((w) => `<button class="chip-btn ${s.weather === w ? 'active' : ''}" data-w="${w}">${WEATHER_LABELS[w]}</button>`).join('')}
        </div>
        <div class="section-label" style="margin-top:12px;">Camera Mode</div>
        <div class="chip-grid">
          ${(['chase', 'close', 'hood', 'cockpit', 'cinematic', 'orbit'] as CameraMode[]).map((c) => `<button class="chip-btn ${s.cameraMode === c ? 'active' : ''}" data-c="${c}">${c.toUpperCase()}</button>`).join('')}
        </div>
      `;
      content.querySelectorAll('[data-t]').forEach((b) => b.addEventListener('click', () => { this.actions.onSetTime((b as HTMLElement).dataset.t as TimeOfDay); setTimeout(() => this.renderModal(), 40); }));
      content.querySelectorAll('[data-w]').forEach((b) => b.addEventListener('click', () => { this.actions.onSetWeather((b as HTMLElement).dataset.w as WeatherMode); setTimeout(() => this.renderModal(), 40); }));
      content.querySelectorAll('[data-c]').forEach((b) => b.addEventListener('click', () => { this.actions.onSetCamera((b as HTMLElement).dataset.c as CameraMode); setTimeout(() => this.renderModal(), 40); }));
      content.querySelector('#chk-autotime')!.addEventListener('change', () => this.actions.onToggleAutoTime());
    } else if (this.activeSettingsTab === 'graphics') {
      content.innerHTML = `
        <div class="section-label">Graphics Quality Preset</div>
        <div class="chip-grid">
          ${(['low', 'medium', 'high', 'ultra'] as GraphicsPreset[]).map((g) => `<button class="chip-btn ${s.graphics === g ? 'active' : ''}" data-g="${g}">${g.toUpperCase()}</button>`).join('')}
        </div>
        <p class="hint-text">Adjusts shadow resolution (off → 4K), bloom, pixel ratio, AI traffic density, pedestrian count, and particle quality.</p>
      `;
      content.querySelectorAll('[data-g]').forEach((b) => b.addEventListener('click', () => { this.actions.onSetGraphics((b as HTMLElement).dataset.g as GraphicsPreset); setTimeout(() => this.renderModal(), 40); }));
    } else if (this.activeSettingsTab === 'audio') {
      content.innerHTML = `
        ${(['master', 'engine', 'ambience', 'radio'] as (keyof AudioVolumes)[]).map((k) => `
          <div class="slider-row">
            <span>${k.charAt(0).toUpperCase() + k.slice(1)}</span>
            <input type="range" min="0" max="100" value="${Math.round(s.volumes[k] * 100)}" data-vol="${k}" />
            <b>${Math.round(s.volumes[k] * 100)}%</b>
          </div>
        `).join('')}
        <button id="btn-mute-toggle" class="btn-menu full" style="margin-top:8px;">${s.muted ? 'UNMUTE ALL AUDIO' : 'MUTE ALL AUDIO'}</button>
      `;
      content.querySelectorAll('[data-vol]').forEach((inp) => {
        inp.addEventListener('input', () => {
          const k = (inp as HTMLElement).dataset.vol as keyof AudioVolumes;
          const v = Number((inp as HTMLInputElement).value) / 100;
          this.actions.onSetVolume(k, v);
          (inp.nextElementSibling as HTMLElement).textContent = `${Math.round(v * 100)}%`;
        });
      });
      content.querySelector('#btn-mute-toggle')!.addEventListener('click', () => { this.actions.onToggleMute(); setTimeout(() => this.renderModal(), 40); });
    } else {
      content.innerHTML = `
        <div class="bind-list">
          ${BIND_ROWS.map(([k, label]) => `
            <div class="bind-row">
              <span>${label}</span>
              <button class="bind-key ${s.listeningBindKey === k ? 'listening' : ''}" data-bind="${k}">
                ${s.listeningBindKey === k ? 'Press key…' : formatKeyCode(s.bindings[k])}
              </button>
            </div>
          `).join('')}
        </div>
        <button id="btn-reset-binds" class="btn-menu full" style="margin-top:10px;">Reset Default Key Bindings</button>
      `;
      content.querySelectorAll('[data-bind]').forEach((b) => b.addEventListener('click', () => {
        this.actions.onStartRebind((b as HTMLElement).dataset.bind as keyof KeyBindings);
        setTimeout(() => this.renderModal(), 20);
      }));
      content.querySelector('#btn-reset-binds')!.addEventListener('click', () => {
        this.actions.onResetBindings();
        setTimeout(() => this.renderModal(), 40);
      });
    }
  }

  public sync(s: GameSnapshot): void {
    const prevListening = this.lastSnap?.listeningBindKey;
    this.lastSnap = s;

    this.loadingOverlay.classList.toggle('hidden', s.mode !== 'loading');
    if (s.mode === 'loading') {
      (this.root.querySelector('#load-fill') as HTMLElement).style.width = `${Math.round(s.loadProgress * 100)}%`;
      this.root.querySelector('#load-label')!.textContent = s.loadLabel;
      return;
    }

    const isTitle = s.mode === 'title';
    const isPaused = s.mode === 'paused';
    const isPhoto = s.mode === 'photo';
    const isDriving = s.mode === 'driving';

    this.titleOverlay.classList.toggle('hidden', !isTitle || this.activeModal !== 'none');
    this.root.querySelector('#btn-continue')!.classList.toggle('hidden', !s.hasSavedSession);
    this.pauseOverlay.classList.toggle('hidden', !isPaused || this.activeModal !== 'none');
    this.hudCommon.classList.toggle('hidden', isTitle || isPhoto || isPaused);
    this.hudDriving.classList.toggle('hidden', !isDriving);
    this.photoBar.classList.toggle('hidden', !isPhoto);

    if (prevListening !== s.listeningBindKey && this.activeModal === 'settings') {
      this.renderModal();
    }

    this.root.querySelector('#area-jp')!.textContent = s.areaJp;
    this.root.querySelector('#area-en')!.textContent = s.areaName;
    this.root.querySelector('#hud-time')!.textContent = TIME_LABELS[s.timeOfDay];
    this.root.querySelector('#hud-weather')!.textContent = WEATHER_LABELS[s.weather];
    this.root.querySelector('#passport-count')!.textContent = `${s.stampsCollected} / ${s.stamps.length}`;
    this.root.querySelector('#btn-radio')!.classList.toggle('active', s.radioOn);
    this.root.querySelector('#btn-trial')!.classList.toggle('active', s.checkpointActive);

    // Driving telemetry
    this.root.querySelector('#speed-num')!.textContent = String(Math.round(s.speedKmh));
    this.root.querySelector('#gear-badge')!.textContent = s.gear;
    (this.root.querySelector('#boost-fill') as HTMLElement).style.width = `${Math.round(s.boost * 100)}%`;
    (this.root.querySelector('#rpm-fill') as HTMLElement).style.width = `${Math.round(s.rpmRatio * 100)}%`;
    this.root.querySelector('#odo-num')!.textContent = `${s.odometerKm.toFixed(1)} km`;
    this.root.querySelector('#fps-badge')!.textContent = `${Math.round(s.fps)} FPS`;
    this.root.querySelector('#hud-surface')!.textContent = s.surface.toUpperCase();
    this.root.querySelector('#hud-lights')!.textContent = s.headlightsOn ? 'LIGHTS ON' : 'DRL';
    this.root.querySelector('#hud-cam')!.textContent = s.cameraMode.toUpperCase();

    const blinkL = s.signalBlink && (s.turnSignal === 'left' || s.turnSignal === 'hazard');
    const blinkR = s.signalBlink && (s.turnSignal === 'right' || s.turnSignal === 'hazard');
    this.root.querySelector('#sig-l')!.classList.toggle('on', blinkL);
    this.root.querySelector('#sig-r')!.classList.toggle('on', blinkR);

    this.trialBadge.classList.toggle('hidden', !isDriving || !s.checkpointActive);
    if (s.checkpointActive) {
      this.root.querySelector('#trial-progress')!.textContent = `${s.checkpointIndex + 1} / ${s.checkpointTotal} · ${s.checkpointTimeSec.toFixed(1)}s`;
    }

    const showDrift = isDriving && (s.isDrifting || s.driftBannerTimer > 0) && s.driftScore > 25;
    this.driftBadge.classList.toggle('hidden', !showDrift);
    if (showDrift) {
      this.root.querySelector('#drift-score')!.textContent = String(Math.round(s.driftScore));
      this.root.querySelector('#drift-combo')!.textContent = `×${s.driftCombo.toFixed(1)}`;
    }

    if (!isTitle && !isPhoto && !isPaused && s.promptText) {
      this.promptEl.classList.remove('hidden');
      this.root.querySelector('#prompt-text')!.textContent = s.promptText;
    } else {
      this.promptEl.classList.add('hidden');
    }

    if (!isTitle && s.toastTimer > 0 && s.toastText) {
      this.toastEl.classList.remove('hidden');
      this.root.querySelector('#toast-jp')!.textContent = s.toastJp || '';
      this.root.querySelector('#toast-en')!.textContent = s.toastText;
    } else {
      this.toastEl.classList.add('hidden');
    }

    this.root.querySelectorAll('[data-filter]').forEach((b) =>
      b.classList.toggle('active', (b as HTMLElement).dataset.filter === s.photoFilter)
    );
    this.root.querySelector('#btn-letterbox')!.classList.toggle('active', s.photoLetterbox);
    this.root.querySelector('#btn-vignette')!.classList.toggle('active', s.photoVignette);

    const vignette = document.getElementById('vignette-overlay')!;
    vignette.style.opacity = isPhoto ? (s.photoVignette ? '1' : '0') : '0.42';
    document.getElementById('letterbox-top')!.classList.toggle('open', isPhoto && s.photoLetterbox);
    document.getElementById('letterbox-bottom')!.classList.toggle('open', isPhoto && s.photoLetterbox);

    const canvas = document.getElementById('game-canvas')!;
    if (isPhoto) {
      canvas.style.filter =
        s.photoFilter === 'warm'
          ? 'sepia(0.24) saturate(1.22) contrast(1.06)'
          : s.photoFilter === 'film'
          ? 'contrast(1.12) saturate(0.86) brightness(0.98) hue-rotate(-6deg)'
          : s.photoFilter === 'noir'
          ? 'grayscale(1) contrast(1.25) brightness(0.95)'
          : 'none';
    } else {
      canvas.style.filter = 'none';
    }

    if (isDriving) this.drawMinimap(s);
  }

  private drawMinimap(s: GameSnapshot): void {
    const ctx = this.minimapCtx;
    const W = 152;
    const H = 152;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(12, 16, 26, 0.62)';
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, W / 2 - 2, 0, Math.PI * 2);
    ctx.fill();

    const scale = 0.37;
    const toMap = (x: number, z: number): [number, number] => [W / 2 + x * scale, H / 2 + z * scale];

    // Road Loop
    ctx.strokeStyle = 'rgba(240, 236, 226, 0.72)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let i = 0; i <= roadSamples.length; i += 4) {
      const rs = roadSamples[i % roadSamples.length];
      const [mx, my] = toMap(rs.x, rs.z);
      if (i === 0) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    }
    ctx.closePath();
    ctx.stroke();

    // Dashed shrine trail
    const [shX, shY] = toMap(-78, -158);
    const [stX, stY] = toMap(-72, -110);
    ctx.save();
    ctx.setLineDash([2, 3]);
    ctx.strokeStyle = 'rgba(255, 190, 85, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(stX, stY);
    ctx.lineTo(shX, shY);
    ctx.stroke();
    ctx.restore();

    // Live Traffic Signal indicator dot
    const [sigX, sigY] = toMap(96, 2);
    ctx.fillStyle = s.trafficLightRed ? '#ff4236' : '#22ee99';
    ctx.beginPath();
    ctx.arc(sigX, sigY, 2.8, 0, Math.PI * 2);
    ctx.fill();

    // Live AI Traffic dots
    ctx.fillStyle = 'rgba(170, 200, 255, 0.78)';
    for (const d of s.trafficDots) {
      const [tx, ty] = toMap(d.x, d.z);
      ctx.beginPath();
      ctx.arc(tx, ty, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Stamp spots
    for (const st of s.stamps) {
      const [sx, sy] = toMap(st.x, st.z);
      ctx.fillStyle = st.collected ? '#4ade80' : '#ffbe55';
      ctx.beginPath();
      ctx.arc(sx, sy, st.collected ? 2.9 : 3.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player car chevron
    const [cx, cy] = toMap(s.carX, s.carZ);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-s.carYaw + Math.PI);
    ctx.fillStyle = '#ff4b3a';
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(4.8, 4.8);
    ctx.lineTo(0, 2);
    ctx.lineTo(-4.8, 4.8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
