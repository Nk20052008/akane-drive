import type { TimeOfDay, WeatherMode } from './types';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;

  // Continuous engine nodes
  private engOsc1: OscillatorNode | null = null;
  private engOsc2: OscillatorNode | null = null;
  private engFilter: BiquadFilterNode | null = null;
  private engGain: GainNode | null = null;
  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;

  // Continuous tire screech
  private tireGain: GainNode | null = null;

  // Continuous ambiance beds
  private windGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private streamGain: GainNode | null = null;
  private cricketGain: GainNode | null = null;
  private cricketTimer = 0;

  // Procedural Lo-Fi / City-Pop Radio
  public radioOn = false;
  public muted = false;
  private radioTimer = 0;
  private radioStep = 0;

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;

    this.ctx = new AC();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.72;
    this.masterGain.connect(this.ctx.destination);

    // Reusable white noise buffer
    const len = this.ctx.sampleRate * 2;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    // 1. Multi-oscillator JDM engine
    this.engOsc1 = this.ctx.createOscillator();
    this.engOsc2 = this.ctx.createOscillator();
    this.engOsc1.type = 'sawtooth';
    this.engOsc2.type = 'triangle';
    this.engOsc1.frequency.value = 55;
    this.engOsc2.frequency.value = 110;
    this.engFilter = this.ctx.createBiquadFilter();
    this.engFilter.type = 'lowpass';
    this.engFilter.frequency.value = 340;
    this.engFilter.Q.value = 2.4;
    this.engGain = this.ctx.createGain();
    this.engGain.gain.value = 0.0;
    this.engOsc1.connect(this.engFilter);
    this.engOsc2.connect(this.engFilter);
    this.engFilter.connect(this.engGain);
    this.engGain.connect(this.masterGain);
    this.engOsc1.start();
    this.engOsc2.start();

    // Subtle turbo whine
    this.turboOsc = this.ctx.createOscillator();
    this.turboOsc.type = 'sine';
    this.turboOsc.frequency.value = 1200;
    this.turboGain = this.ctx.createGain();
    this.turboGain.gain.value = 0;
    this.turboOsc.connect(this.turboGain);
    this.turboGain.connect(this.masterGain);
    this.turboOsc.start();

    // 2. Bandpass tire screech
    const makeNoiseLoop = (type: BiquadFilterType, freq: number, q: number): GainNode => {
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
      g.connect(this.masterGain!);
      src.start();
      return g;
    };

    this.tireGain = makeNoiseLoop('bandpass', 1420, 4.5);
    this.windGain = makeNoiseLoop('bandpass', 420, 0.7);
    this.rainGain = makeNoiseLoop('bandpass', 2400, 0.6);
    this.streamGain = makeNoiseLoop('lowpass', 720, 0.9);
    this.cricketGain = this.ctx.createGain();
    this.cricketGain.gain.value = 0.05;
    this.cricketGain.connect(this.masterGain);
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : 0.72, this.ctx.currentTime, 0.04);
    }
  }

  public update(
    dt: number,
    inCar: boolean,
    rpm: number,
    throttle: number,
    isBoosting: boolean,
    lateralSlip: number,
    isDrifting: boolean,
    timeOfDay: TimeOfDay,
    weather: WeatherMode,
    streamDist: number
  ): void {
    if (!this.ctx || !this.engOsc1 || !this.engOsc2 || !this.engFilter || !this.engGain || !this.turboOsc || !this.turboGain) return;
    const now = this.ctx.currentTime;

    // Engine harmonics mapped continuously to RPM
    const baseFreq = 46 + rpm * 165;
    this.engOsc1.frequency.setTargetAtTime(baseFreq, now, 0.045);
    this.engOsc2.frequency.setTargetAtTime(baseFreq * 1.5, now, 0.045);
    this.engFilter.frequency.setTargetAtTime(220 + rpm * 1250 + throttle * 350, now, 0.06);
    const targetEngVol = inCar ? 0.065 + throttle * 0.075 + rpm * 0.05 : 0.018;
    this.engGain.gain.setTargetAtTime(targetEngVol, now, 0.08);

    // Turbo spool whistle
    this.turboOsc.frequency.setTargetAtTime(950 + rpm * 1850, now, 0.06);
    this.turboGain.gain.setTargetAtTime(inCar && isBoosting ? 0.032 : 0, now, 0.08);

    // Tire screech scaled to slip
    const screech = inCar && isDrifting ? Math.min(0.11, Math.abs(lateralSlip) * 0.014) : 0;
    this.tireGain?.gain.setTargetAtTime(screech, now, 0.05);

    // Ambient soundscape crossfade
    const windLevel = weather === 'sakura' ? 0.065 : 0.032;
    this.windGain?.gain.setTargetAtTime(windLevel, now, 0.4);
    this.rainGain?.gain.setTargetAtTime(weather === 'rain' ? 0.095 : 0, now, 0.4);
    const streamVol = Math.max(0, 1 - streamDist / 42) * 0.075;
    this.streamGain?.gain.setTargetAtTime(streamVol, now, 0.35);

    // Gentle Japanese evening crickets / daytime cicada pulse
    this.cricketTimer -= dt;
    if (this.cricketTimer <= 0 && !this.muted && weather !== 'rain') {
      if (timeOfDay === 'night' || timeOfDay === 'dusk') {
        this.cricketTimer = 0.9 + Math.random() * 1.6;
        this.playCricketChirp();
      } else {
        this.cricketTimer = 2.4 + Math.random() * 2.2;
        this.playCicadaShimmer();
      }
    }

    // Optional Lo-Fi / City-Pop Radio (warm maj7 Japanese chords)
    if (this.radioOn && !this.muted) {
      this.radioTimer -= dt;
      if (this.radioTimer <= 0) {
        this.radioTimer = 0.56;
        this.playRadioStep(this.radioStep++);
      }
    }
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
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    // Fmaj7 -> Em7 -> Dm7 -> Cmaj7 warm city-pop progression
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
      // Soft Rhodes-like warm pad chord
      for (const freq of chord) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        const filt = this.ctx.createBiquadFilter();
        osc.type = 'triangle';
        osc.frequency.value = freq;
        filt.type = 'lowpass';
        filt.frequency.value = 920;
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.032, now + 0.08);
        g.gain.exponentialRampToValueAtTime(0.001, now + 2.1);
        osc.connect(filt);
        filt.connect(g);
        g.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 2.2);
      }
    }

    // Delicate pentatonic bell melody sparkle
    if (beat === 1 || beat === 3 || Math.random() < 0.35) {
      const penta = [523.25, 587.33, 659.25, 783.99, 880.0];
      const f = penta[(step * 3 + bar) % penta.length];
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = f;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.025, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.72);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.78);
    }
  }

  public playShiftPop(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.09);
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g);
    g.connect(this.masterGain);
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
    g.gain.setValueAtTime(0.24, now);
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
    // Resonant bronze suzu bell harmonics
    const partials = [
      { f: 528, a: 0.22, d: 3.4 },
      { f: 1062, a: 0.12, d: 2.6 },
      { f: 1584, a: 0.08, d: 1.9 },
      { f: 2210, a: 0.05, d: 1.3 },
    ];
    for (const p of partials) {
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
    // Cute Japanese vending chime (3 ascending pentatonic tones)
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
    // Can drop clunk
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
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }
}
