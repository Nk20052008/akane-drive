import { CAR_PAINTS, type CameraMode, type CarPaintId, type GameSnapshot, type PhotoFilter, type TimeOfDay, type WeatherMode } from './types';
import { roadSamples } from './worldData';

export interface UIActions {
  onStartDrive: () => void;
  onSetTime: (t: TimeOfDay) => void;
  onSetWeather: (w: WeatherMode) => void;
  onSetPaint: (p: CarPaintId) => void;
  onSetCamera: (c: CameraMode) => void;
  onToggleRadio: () => void;
  onToggleMute: () => void;
  onToggleDrawer: () => void;
  onTogglePhoto: () => void;
  onResetCar: () => void;
  onSetPhotoFilter: (f: PhotoFilter) => void;
  onToggleLetterbox: () => void;
  onToggleVignette: () => void;
  onSavePhoto: () => void;
}

export class GameUI {
  private readonly root: HTMLElement;
  private readonly actions: UIActions;

  private titleOverlay!: HTMLElement;
  private hudDriving!: HTMLElement;
  private hudCommon!: HTMLElement;
  private drawer!: HTMLElement;
  private photoBar!: HTMLElement;
  private promptEl!: HTMLElement;
  private toastEl!: HTMLElement;
  private driftBadge!: HTMLElement;
  private minimapCanvas!: HTMLCanvasElement;
  private minimapCtx!: CanvasRenderingContext2D;

  private speedNum!: HTMLElement;
  private gearEl!: HTMLElement;
  private boostFill!: HTMLElement;
  private rpmBar!: HTMLElement;
  private areaEl!: HTMLElement;
  private passportBadge!: HTMLElement;
  private muteBtn!: HTMLButtonElement;
  private radioBtn!: HTMLButtonElement;

  constructor(root: HTMLElement, actions: UIActions) {
    this.root = root;
    this.actions = actions;
    this.buildDOM();
  }

  private buildDOM(): void {
    this.root.innerHTML = `
      <!-- Opening Title Screen over live 3D world -->
      <div id="title-overlay" class="overlay-screen">
        <div class="title-stack">
          <div class="title-jp">茜 ドライブ</div>
          <h1 class="title-main">AKANE DRIVE</h1>
          <div class="title-sub">Town · Village · Touge</div>
          <button id="btn-start-drive" class="btn-primary">DRIVE</button>
        </div>
      </div>

      <!-- Subtle Top-Left Location & Passport -->
      <div id="hud-common" class="hud-layer hidden">
        <div class="top-left-bar">
          <div class="area-pill">
            <span id="area-jp" class="area-jp">町通り</span>
            <span id="area-en" class="area-en">Town Main Street</span>
          </div>
          <div id="passport-pill" class="passport-pill" title="Japan Drive Passport">
            <span class="stamp-dot"></span>
            <span id="passport-count">0 / 5</span>
          </div>
        </div>

        <div class="top-right-bar">
          <button id="btn-radio" class="icon-pill" title="Toggle Radio (M)">♫</button>
          <button id="btn-mute" class="icon-pill" title="Mute Audio">🔊</button>
          <button id="btn-photo" class="icon-pill" title="Photo Mode (P)">◎</button>
          <button id="btn-drawer" class="icon-pill" title="Controls (Tab)">☰</button>
        </div>
      </div>

      <!-- Driving-only minimal HUD -->
      <div id="hud-driving" class="hud-layer hidden">
        <div class="minimap-card">
          <canvas id="minimap-canvas" width="144" height="144"></canvas>
        </div>

        <div class="speed-cluster">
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
          </div>
        </div>
      </div>

      <!-- Floating Drift Combo Badge -->
      <div id="drift-badge" class="drift-badge hidden">
        <div class="drift-label">DRIFT</div>
        <div class="drift-score" id="drift-score">0</div>
        <div class="drift-combo" id="drift-combo">×1.0</div>
      </div>

      <!-- Context Prompt (On-Foot & Park-to-Exit) -->
      <div id="context-prompt" class="context-prompt hidden">
        <span class="keycap">E</span>
        <span id="prompt-text">Enter Car</span>
      </div>

      <!-- Discovery / Stamp Toast -->
      <div id="stamp-toast" class="stamp-toast hidden">
        <div id="toast-jp" class="toast-jp">茜神社</div>
        <div id="toast-en" class="toast-en">Stamp Collected</div>
      </div>

      <!-- Quick Controls Drawer (Tab) -->
      <aside id="quick-drawer" class="quick-drawer hidden">
        <div class="drawer-header">
          <span>DRIVE SETTINGS</span>
          <span class="drawer-jp">設定</span>
        </div>

        <div class="drawer-section">
          <div class="section-label">Time of Day</div>
          <div class="chip-row" data-group="time">
            <button data-time="dawn">Dawn</button>
            <button data-time="golden" class="active">Golden</button>
            <button data-time="dusk">Dusk</button>
            <button data-time="night">Night</button>
          </div>
        </div>

        <div class="drawer-section">
          <div class="section-label">Weather</div>
          <div class="chip-row" data-group="weather">
            <button data-weather="clear">Clear</button>
            <button data-weather="sakura" class="active">Sakura</button>
            <button data-weather="rain">Rain</button>
          </div>
        </div>

        <div class="drawer-section">
          <div class="section-label">Car Paint</div>
          <div class="paint-row">
            ${CAR_PAINTS.map(
              (p) => `<button class="paint-swatch" data-paint="${p.id}" title="${p.name}" style="background:${p.hex};"></button>`
            ).join('')}
          </div>
        </div>

        <div class="drawer-section">
          <div class="section-label">Camera</div>
          <div class="chip-row" data-group="cam">
            <button data-cam="chase" class="active">Chase</button>
            <button data-cam="bumper">Hood</button>
            <button data-cam="orbit">Orbit</button>
          </div>
        </div>

        <div class="drawer-actions">
          <button id="drawer-photo" class="btn-ghost">Photo Mode (P)</button>
          <button id="drawer-reset" class="btn-ghost">Reset Car (R)</button>
        </div>

        <div class="legend-grid">
          <span><kbd>WASD</kbd> Move / Drive</span>
          <span><kbd>Shift</kbd> Boost / Sprint</span>
          <span><kbd>Space</kbd> Drift / Jump</span>
          <span><kbd>E</kbd> Exit / Interact</span>
          <span><kbd>C</kbd> Camera</span>
          <span><kbd>M</kbd> Lo-Fi Radio</span>
          <span><kbd>P</kbd> Photo Mode</span>
          <span><kbd>Tab</kbd> Drawer</span>
        </div>
      </aside>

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

    this.titleOverlay = this.root.querySelector('#title-overlay')!;
    this.hudDriving = this.root.querySelector('#hud-driving')!;
    this.hudCommon = this.root.querySelector('#hud-common')!;
    this.drawer = this.root.querySelector('#quick-drawer')!;
    this.photoBar = this.root.querySelector('#photo-bar')!;
    this.promptEl = this.root.querySelector('#context-prompt')!;
    this.toastEl = this.root.querySelector('#stamp-toast')!;
    this.driftBadge = this.root.querySelector('#drift-badge')!;
    this.minimapCanvas = this.root.querySelector('#minimap-canvas')!;
    this.minimapCtx = this.minimapCanvas.getContext('2d')!;

    this.speedNum = this.root.querySelector('#speed-num')!;
    this.gearEl = this.root.querySelector('#gear-badge')!;
    this.boostFill = this.root.querySelector('#boost-fill')!;
    this.rpmBar = this.root.querySelector('#rpm-fill')!;
    this.areaEl = this.root.querySelector('#area-en')!;
    this.passportBadge = this.root.querySelector('#passport-count')!;
    this.muteBtn = this.root.querySelector('#btn-mute')!;
    this.radioBtn = this.root.querySelector('#btn-radio')!;

    // Event bindings
    this.root.querySelector('#btn-start-drive')!.addEventListener('click', () => this.actions.onStartDrive());
    this.radioBtn.addEventListener('click', () => this.actions.onToggleRadio());
    this.muteBtn.addEventListener('click', () => this.actions.onToggleMute());
    this.root.querySelector('#btn-photo')!.addEventListener('click', () => this.actions.onTogglePhoto());
    this.root.querySelector('#btn-drawer')!.addEventListener('click', () => this.actions.onToggleDrawer());
    this.root.querySelector('#drawer-photo')!.addEventListener('click', () => this.actions.onTogglePhoto());
    this.root.querySelector('#drawer-reset')!.addEventListener('click', () => this.actions.onResetCar());
    this.root.querySelector('#btn-letterbox')!.addEventListener('click', () => this.actions.onToggleLetterbox());
    this.root.querySelector('#btn-vignette')!.addEventListener('click', () => this.actions.onToggleVignette());
    this.root.querySelector('#btn-save-photo')!.addEventListener('click', () => this.actions.onSavePhoto());
    this.root.querySelector('#btn-exit-photo')!.addEventListener('click', () => this.actions.onTogglePhoto());

    this.root.querySelectorAll('[data-time]').forEach((el) => {
      el.addEventListener('click', () => this.actions.onSetTime((el as HTMLElement).dataset.time as TimeOfDay));
    });
    this.root.querySelectorAll('[data-weather]').forEach((el) => {
      el.addEventListener('click', () => this.actions.onSetWeather((el as HTMLElement).dataset.weather as WeatherMode));
    });
    this.root.querySelectorAll('[data-paint]').forEach((el) => {
      el.addEventListener('click', () => this.actions.onSetPaint((el as HTMLElement).dataset.paint as CarPaintId));
    });
    this.root.querySelectorAll('[data-cam]').forEach((el) => {
      el.addEventListener('click', () => this.actions.onSetCamera((el as HTMLElement).dataset.cam as CameraMode));
    });
    this.root.querySelectorAll('[data-filter]').forEach((el) => {
      el.addEventListener('click', () => this.actions.onSetPhotoFilter((el as HTMLElement).dataset.filter as PhotoFilter));
    });
  }

  public sync(s: GameSnapshot): void {
    const isTitle = s.mode === 'title';
    const isPhoto = s.mode === 'photo';
    const isDriving = s.mode === 'driving';

    this.titleOverlay.classList.toggle('hidden', !isTitle);
    this.hudCommon.classList.toggle('hidden', isTitle || isPhoto);
    this.hudDriving.classList.toggle('hidden', !isDriving);
    this.photoBar.classList.toggle('hidden', !isPhoto);
    this.drawer.classList.toggle('hidden', !s.drawerOpen || isTitle || isPhoto);

    // Location & Passport
    this.root.querySelector('#area-jp')!.textContent = s.areaJp;
    this.areaEl.textContent = s.areaName;
    this.passportBadge.textContent = `${s.stampsCollected} / ${s.stamps.length}`;

    this.radioBtn.classList.toggle('active', s.radioOn);
    this.muteBtn.textContent = s.muted ? '🔇' : '🔊';
    this.root.querySelector('#btn-drawer')!.classList.toggle('active', s.drawerOpen && !isTitle && !isPhoto);

    // Driving telemetry
    this.speedNum.textContent = String(Math.round(s.speedKmh));
    this.gearEl.textContent = s.gear;
    this.boostFill.style.width = `${Math.round(s.boost * 100)}%`;
    this.rpmBar.style.width = `${Math.round(s.rpmRatio * 100)}%`;

    // Drift combo badge
    const showDrift = isDriving && (s.isDrifting || s.driftBannerTimer > 0) && s.driftScore > 25;
    this.driftBadge.classList.toggle('hidden', !showDrift);
    if (showDrift) {
      this.root.querySelector('#drift-score')!.textContent = String(Math.round(s.driftScore));
      this.root.querySelector('#drift-combo')!.textContent = `×${s.driftCombo.toFixed(1)}`;
    }

    // Context prompt
    if (!isTitle && !isPhoto && s.promptText) {
      this.promptEl.classList.remove('hidden');
      this.root.querySelector('#prompt-text')!.textContent = s.promptText;
    } else {
      this.promptEl.classList.add('hidden');
    }

    // Stamp / Discovery Toast
    if (!isTitle && s.toastTimer > 0 && s.toastText) {
      this.toastEl.classList.remove('hidden');
      this.root.querySelector('#toast-jp')!.textContent = s.toastJp || '';
      this.root.querySelector('#toast-en')!.textContent = s.toastText;
    } else {
      this.toastEl.classList.add('hidden');
    }

    // Active chip highlights
    this.root.querySelectorAll('[data-time]').forEach((b) =>
      b.classList.toggle('active', (b as HTMLElement).dataset.time === s.timeOfDay)
    );
    this.root.querySelectorAll('[data-weather]').forEach((b) =>
      b.classList.toggle('active', (b as HTMLElement).dataset.weather === s.weather)
    );
    this.root.querySelectorAll('[data-paint]').forEach((b) =>
      b.classList.toggle('active', (b as HTMLElement).dataset.paint === s.carPaint)
    );
    this.root.querySelectorAll('[data-cam]').forEach((b) =>
      b.classList.toggle('active', (b as HTMLElement).dataset.cam === s.cameraMode)
    );
    this.root.querySelectorAll('[data-filter]').forEach((b) =>
      b.classList.toggle('active', (b as HTMLElement).dataset.filter === s.photoFilter)
    );
    this.root.querySelector('#btn-letterbox')!.classList.toggle('active', s.photoLetterbox);
    this.root.querySelector('#btn-vignette')!.classList.toggle('active', s.photoVignette);

    // Vignette & Letterbox overlays
    const vignette = document.getElementById('vignette-overlay')!;
    vignette.style.opacity = isPhoto ? (s.photoVignette ? '1' : '0') : '0.45';
    const barsOn = isPhoto && s.photoLetterbox;
    document.getElementById('letterbox-top')!.classList.toggle('open', barsOn);
    document.getElementById('letterbox-bottom')!.classList.toggle('open', barsOn);

    // Photo mode canvas filter
    const canvas = document.getElementById('game-canvas')!;
    if (isPhoto) {
      if (s.photoFilter === 'warm') canvas.style.filter = 'sepia(0.24) saturate(1.22) contrast(1.06)';
      else if (s.photoFilter === 'film') canvas.style.filter = 'contrast(1.12) saturate(0.86) brightness(0.98) hue-rotate(-6deg)';
      else if (s.photoFilter === 'noir') canvas.style.filter = 'grayscale(1) contrast(1.25) brightness(0.95)';
      else canvas.style.filter = 'none';
    } else {
      canvas.style.filter = 'none';
    }

    if (isDriving) this.drawMinimap(s);
  }

  private drawMinimap(s: GameSnapshot): void {
    const ctx = this.minimapCtx;
    const W = 144;
    const H = 144;
    ctx.clearRect(0, 0, W, H);

    // Circular subtle backdrop
    ctx.fillStyle = 'rgba(12, 16, 26, 0.56)';
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, W / 2 - 2, 0, Math.PI * 2);
    ctx.fill();

    const scale = 0.36;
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

    // Subtle dashed footpath from village road to hillside Shinto Shrine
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

    // Stamp spots
    for (const st of s.stamps) {
      const [sx, sy] = toMap(st.x, st.z);
      ctx.fillStyle = st.collected ? '#4ade80' : '#ffbe55';
      ctx.beginPath();
      ctx.arc(sx, sy, st.collected ? 3.2 : 4.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Car chevron indicator
    const [cx, cy] = toMap(s.carX, s.carZ);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-s.carYaw + Math.PI);
    ctx.fillStyle = '#ff4b3a';
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4.5, 4.5);
    ctx.lineTo(0, 2);
    ctx.lineTo(-4.5, 4.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
