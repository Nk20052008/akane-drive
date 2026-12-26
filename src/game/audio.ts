import type { AudioVolumes, SurfaceKind, TimeOfDay, WeatherMode } from './types';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineBus: GainNode | null = null;
  private ambienceBus: GainNode | null = null;
  private radioBus: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;

  private engOsc1: OscillatorNode | null = null;
  private engOsc2: OscillatorNode | null = null;
  private engFilter: BiquadFilterNode | null = null;
  private engGain: GainNode | null = null;
  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;

  private tireGain: GainNode | null = null;
  private roadGain: GainNode | null = null;
  private roadFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private streamGain: GainNode | null = null;
  private cricketGain: GainNode | null = null;
  private cricketTimer = 0;

  public radioOn = false;
  public muted = false;
  public volumes: AudioVolumes = { master: 0.78, engine: 0.85, ambience: 0.75, radio: 0.65 };
  private radioTimer = 0;
  private radioStep = 0;
  private prevSignalBlink = false;

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }

    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;

    this.ctx = new AC();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.volumes.master;
    this.masterGain.connect(this.ctx.destination);

    this.engineBus = this.ctx.createGain();
    this.engineBus.gain.value = this.volumes.engine;
    this.engineBus.connect(this.masterGain);

    this.ambienceBus = this.ctx.createGain();
    this.ambienceBus.gain.value = this.volumes.ambience;
    this.ambienceBus.connect(this.masterGain);

    this.radioBus = this.ctx.createGain();
    this.radioBus.gain.value = this.volumes.radio;
    this.radioBus.connect(this.masterGain);

    const len = this.ctx.sampleRate * 2;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    // Multi-oscillator JDM engine
    this.engOsc1 = this.ctx.createOscillator();
    this.engOsc2 = this.ctx.createOscillator();
    this.engOsc1.type = 'sawtooth';
    this.engOsc2.type = 'triangle';
    this.engOsc1.frequency.value = 52;
    this.engOsc2.frequency.value = 104;
    this.engFilter = this.ctx.createBiquadFilter();
    this.engFilter.type = 'lowpass';
    this.engFilter.frequency.value = 320;
    this.engFilter.Q.value = 2.2;
    this.engGain = this.ctx.createGain();
    this.engGain.gain.value = 0.0;
    this.engOsc1.connect(this.engFilter);
    this.engOsc2.connect(this.engFilter);
    this.engFilter.connect(this.engGain);
    this.engGain.connect(this.engineBus);
    this.engOsc1.start();
    this.engOsc2.start();

    this.turboOsc = this.ctx.createOscillator();
    this.turboOsc.type = 'sine';
    this.turboOsc.frequency.value = 1200;
    this.turboGain = this.ctx.createGain();
    this.turboGain.gain.value = 0;
    this.turboOsc.connect(this.turboGain);
    this.turboGain.connect(this.engineBus);
    this.turboOsc.start();

    const makeNoiseLoop = (bus: GainNode, type: BiquadFilterType, freq: number, q: number): { g: GainNode; f: BiquadFilterNode } => {
      const src = this.ctx!.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      const filt = this.ctx!.createBiquadFilter();
      filt.type = type;
      filt.frequency.value = freq;
      filt.Q.value = q;
      const g = this.ctx!.createGain();
      g.gain.value = 0;
      src.connect(filt);
      filt.connect(g);
      g.connect(bus);
      src.start();
      return { g, f: filt };
    };

    this.tireGain = makeNoiseLoop(this.engineBus, 'bandpass', 1420, 4.5).g;
    const road = makeNoiseLoop(this.engineBus, 'lowpass', 280, 0.8);
    this.roadGain = road.g;
    this.roadFilter = road.f;
    this.windGain = makeNoiseLoop(this.ambienceBus, 'bandpass', 460, 0.7).g;
    this.rainGain = makeNoiseLoop(this.ambienceBus, 'bandpass', 2300, 0.6).g;
    this.streamGain = makeNoiseLoop(this.ambienceBus, 'lowpass', 720, 0.9).g;
    this.cricketGain = this.ctx.createGain();
    this.cricketGain.gain.value = 0.05;
    this.cricketGain.connect(this.ambienceBus);
  }

  public applyVolumes(v: AudioVolumes): void {
    this.volumes = { ...v };
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.masterGain?.gain.setTargetAtTime(this.muted ? 0 : v.master, now, 0.04);
    this.engineBus?.gain.setTargetAtTime(v.engine, now, 0.04);
    this.ambienceBus?.gain.setTargetAtTime(v.ambience, now, 0.04);
    this.radioBus?.gain.setTargetAtTime(v.radio, now, 0.04);
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : this.volumes.master, this.ctx.currentTime, 0.04);
    }
  }

  public update(
    dt: number,
    inCar: boolean,
    rpm: number,
    throttle: number,
    speedAbs: number,
    isBoosting: boolean,
    lateralSlip: number,
    isDrifting: boolean,
    surface: SurfaceKind,
    signalBlink: boolean,
    timeOfDay: TimeOfDay,
    weather: WeatherMode,
    streamDist: number,
    isPaused: boolean
  ): void {
    if (!this.ctx || !this.engOsc1 || !this.engOsc2 || !this.engFilter || !this.engGain || !this.turboOsc || !this.turboGain) return;
    const now = this.ctx.currentTime;

    if (isPaused) {
      this.engGain.gain.setTargetAtTime(0, now, 0.08);
      this.tireGain?.gain.setTargetAtTime(0, now, 0.05);
      this.roadGain?.gain.setTargetAtTime(0, now, 0.05);
      return;
    }

    const baseFreq = 46 + rpm * 165;
    this.engOsc1.frequency.setTargetAtTime(baseFreq, now, 0.045);
    this.engOsc2.frequency.setTargetAtTime(baseFreq * 1.5, now, 0.045);
    this.engFilter.frequency.setTargetAtTime(210 + rpm * 1240 + throttle * 350, now, 0.06);
    this.engGain.gain.setTargetAtTime(inCar ? 0.062 + throttle * 0.072 + rpm * 0.048 : 0.015, now, 0.08);

    this.turboOsc.frequency.setTargetAtTime(950 + rpm * 1850, now, 0.06);
    this.turboGain.gain.setTargetAtTime(inCar && isBoosting ? 0.032 : 0, now, 0.08);

    const screech = inCar && isDrifting && surface === 'asphalt' ? Math.min(0.1, Math.abs(lateralSlip) * 0.013) : 0;
    this.tireGain?.gain.setTargetAtTime(screech, now, 0.05);

    // Road rolling noise scaled to speed & surface
    const speedRatio = Math.min(1, speedAbs / 38);
    const roadVol = inCar ? speedRatio * (surface === 'gravel' || surface === 'grass' ? 0.075 : surface === 'wood' ? 0.055 : 0.04) : 0;
    this.roadGain?.gain.setTargetAtTime(roadVol, now, 0.08);
    this.roadFilter?.frequency.setTargetAtTime(surface === 'gravel' ? 760 : surface === 'wood' ? 420 : 260 + speedRatio * 220, now, 0.08);

    // Turn signal subtle mechanical tick-tock
    if (inCar && signalBlink !== this.prevSignalBlink) {
      this.playTick(signalBlink ? 920 : 720);
    }
    this.prevSignalBlink = signalBlink;

    // Weather / time ambient beds
    const windLevel = (weather === 'sakura' || weather === 'heavy_rain' ? 0.062 : 0.028) + (inCar ? speedRatio * 0.065 : 0);
    this.windGain?.gain.setTargetAtTime(windLevel, now, 0.35);

    const rainTarget = weather === 'heavy_rain' ? 0.14 : weather === 'light_rain' ? 0.075 : 0;
    this.rainGain?.gain.setTargetAtTime(rainTarget, now, 0.35);

    const streamVol = Math.max(0, 1 - streamDist / 42) * 0.075;
    this.streamGain?.gain.setTargetAtTime(streamVol, now, 0.35);

    this.cricketTimer -= dt;
    if (this.cricketTimer <= 0 && !this.muted && weather !== 'light_rain' && weather !== 'heavy_rain') {
      if (timeOfDay === 'night' || timeOfDay === 'bluehour' || timeOfDay === 'sunset') {
        this.cricketTimer = 0.9 + Math.random() * 1.6;
        this.playCricketChirp();
      } else {
        this.cricketTimer = 2.6 + Math.random() * 2.2;
        this.playCicadaShimmer();
      }
    }

    if (this.radioOn && !this.muted) {
      this.radioTimer -= dt;
      if (this.radioTimer <= 0) {
        this.radioTimer = 0.56;
        this.playRadioStep(this.radioStep++);
      }
    }
  }

  private playTick(freq: number): void {
    if (!this.ctx || !this.engineBus || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.035, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
    osc.connect(g);
    g.connect(this.engineBus);
    osc.start(now);
    osc.stop(now + 0.035);
  }

  public playCollision(strength: number): void {
    if (!this.ctx || !this.masterGain || this.muted || strength < 0.08) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.16);
    g.gain.setValueAtTime(0.28 * strength, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  private playCricketChirp(): void {
    if (!this.ctx || !this.cricketGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(4150 + Math.random() * 350, now);
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.015);
    g.gain.linearRampToValueAtTime(0, now + 0.07);
    g.gain.linearRampToValueAtTime(0.16, now + 0.11);
    g.gain.linearRampToValueAtTime(0, now + 0.18);
    osc.connect(g);
    g.connect(this.cricketGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  private playCicadaShimmer(): void {
    if (!this.ctx || !this.cricketGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(3400 + Math.random() * 200, now);
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.05, now + 0.2);
    g.gain.linearRampToValueAtTime(0, now + 0.85);
    osc.connect(g);
    g.connect(this.cricketGain);
    osc.start(now);
    osc.stop(now + 0.9);
  }

  private playRadioStep(step: number): void {
    if (!this.ctx || !this.radioBus) return;
    const now = this.ctx.currentTime;
    const chords = [
      [174.61, 220.0, 261.63, 329.63],
      [164.81, 196.0, 246.94, 293.66],
      [146.83, 174.61, 220.0, 261.63],
      [130.81, 164.81, 196.0, 246.94],
    ];
    const bar = Math.floor(step / 4) % chords.length;
    const beat = step % 4;
    const chord = chords[bar];
    if (beat === 0) {
      for (const freq of chord) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        const filt = this.ctx.createBiquadFilter();
        osc.type = 'triangle';
        osc.frequency.value = freq;
        filt.type = 'lowpass';
        filt.frequency.value = 920;
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.036, now + 0.08);
        g.gain.exponentialRampToValueAtTime(0.001, now + 2.1);
        osc.connect(filt);
        filt.connect(g);
        g.connect(this.radioBus);
        osc.start(now);
        osc.stop(now + 2.2);
      }
    }
    if (beat === 1 || beat === 3 || Math.random() < 0.35) {
      const penta = [523.25, 587.33, 659.25, 783.99, 880.0];
      const f = penta[(step * 3 + bar) % penta.length];
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = f;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.028, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.72);
      osc.connect(g);
      g.connect(this.radioBus);
      osc.start(now);
      osc.stop(now + 0.78);
    }
  }

  public playShiftPop(): void {
    if (!this.ctx || !this.engineBus || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.09);
    g.gain.setValueAtTime(0.1, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g);
    g.connect(this.engineBus);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playDoorThud(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.14);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playFootstep(): void {
    if (!this.ctx || !this.noiseBuf || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = 540 + Math.random() * 180;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    src.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.07);
  }

  public playShrineBell(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    for (const p of [
      { f: 528, a: 0.22, d: 3.4 },
      { f: 1062, a: 0.12, d: 2.6 },
      { f: 1584, a: 0.08, d: 1.9 },
      { f: 2210, a: 0.05, d: 1.3 },
    ]) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(p.f, now);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(p.a, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0006, now + p.d);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + p.d + 0.05);
    }
  }

  public playVendingDispense(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [659.25, 783.99, 1046.5].forEach((f, i) => {
      const t = now + i * 0.09;
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.value = f;
      g.gain.setValueAtTime(0.09, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.24);
    });
    const clunk = this.ctx.createOscillator();
    const cg = this.ctx.createGain();
    clunk.type = 'square';
    clunk.frequency.setValueAtTime(140, now + 0.34);
    clunk.frequency.exponentialRampToValueAtTime(52, now + 0.44);
    cg.gain.setValueAtTime(0.11, now + 0.34);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
    clunk.connect(cg);
    cg.connect(this.masterGain);
    clunk.start(now + 0.34);
    clunk.stop(now + 0.48);
  }

  public playShutter(): void {
    if (!this.ctx || !this.noiseBuf || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'highpass';
    filt.frequency.value = 1800;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    src.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.09);
  }

  public playUiClick(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(660, now + 0.055);
    g.gain.setValueAtTime(0.05, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public dispose(): void {
    void this.ctx?.close();
    this.ctx = null;
  }
}
