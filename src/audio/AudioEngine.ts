/** All sound is synthesised with the Web Audio API — no asset files. Starts only after a user gesture. */
const ROOTS = [57, 55, 52, 50, 53]; // A3, G3, E3, D3, F3 — one tonal centre per world
const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

export type Sfx = 'gravity' | 'deny' | 'land' | 'step' | 'jump' | 'core' | 'plate' | 'door' | 'switch' | 'die' | 'checkpoint' | 'complete' | 'ui' | 'uiBack';

export class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private music!: GainNode;
  private sfx!: GainNode;
  private noiseBuf!: AudioBuffer;
  private delay!: DelayNode;
  private world = 0;
  private chordIdx = 0;
  private nextChord = 0;
  private nextNote = 0;
  vol = { master: 0.8, music: 0.55, sfx: 0.8 };
  muted = false;

  /** Must be called from a user gesture. Safe to call repeatedly. */
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 4;
    this.master = ctx.createGain(); this.music = ctx.createGain(); this.sfx = ctx.createGain();
    this.music.connect(this.master); this.sfx.connect(this.master); this.master.connect(comp); comp.connect(ctx.destination);
    // shared echo for musical sparkle
    this.delay = ctx.createDelay(1.5); this.delay.delayTime.value = 0.42;
    const fb = ctx.createGain(); fb.gain.value = 0.38;
    const dl = ctx.createBiquadFilter(); dl.type = 'lowpass'; dl.frequency.value = 2600;
    this.delay.connect(dl); dl.connect(fb); fb.connect(this.delay); dl.connect(this.music);
    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.applyVolumes();
    window.setInterval(() => this.schedule(), 120);
  }

  applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.muted ? 0 : this.vol.master, t, 0.05);
    this.music.gain.setTargetAtTime(this.vol.music * 0.5, t, 0.2);
    this.sfx.gain.setTargetAtTime(this.vol.sfx, t, 0.05);
  }

  setWorld(w: number) {
    this.world = w;
    this.chordIdx = 0;
    if (this.ctx) this.nextChord = this.ctx.currentTime;
  }

  private chord(): number[] {
    const r = ROOTS[this.world] ?? 57;
    const prog = [[0, 7, 12, 15], [-4, 3, 8, 15], [-2, 5, 10, 14], [-7, 2, 7, 14]];
    return prog[this.chordIdx % prog.length].map((x) => r - 12 + x);
  }

  /** Lookahead scheduler for the generative ambient score. */
  private schedule() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (now + 0.3 >= this.nextChord) {
      const t = Math.max(now, this.nextChord);
      this.playPad(t, this.chord(), 8.5);
      this.chordIdx++;
      this.nextChord = t + 8;
    }
    if (now + 0.3 >= this.nextNote) {
      const t = Math.max(now, this.nextNote);
      if (Math.random() < 0.7) {
        const ch = this.chord();
        this.bell(t, ch[1 + Math.floor(Math.random() * 3)] + 12 + (Math.random() < 0.3 ? 12 : 0), 0.07, this.music, true);
      }
      this.nextNote = t + [0.6, 0.9, 1.2, 1.8][Math.floor(Math.random() * 4)];
    }
  }

  private playPad(t: number, notes: number[], dur: number) {
    const ctx = this.ctx!;
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 700; filter.Q.value = 0.6;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.13, t + 2.5);
    gain.gain.setValueAtTime(0.13, t + dur - 2.5);
    gain.gain.linearRampToValueAtTime(0, t + dur);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.08;
    const lfoG = ctx.createGain(); lfoG.gain.value = 300;
    lfo.connect(lfoG); lfoG.connect(filter.frequency);
    filter.connect(gain); gain.connect(this.music);
    for (const n of notes) for (const det of [-6, 6]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(n); o.detune.value = det;
      const og = ctx.createGain(); og.gain.value = 0.18;
      o.connect(og); og.connect(filter);
      o.start(t); o.stop(t + dur + 0.1);
    }
    lfo.start(t); lfo.stop(t + dur + 0.1);
  }

  private bell(t: number, midi: number, vol: number, out: AudioNode, echo = false) {
    const ctx = this.ctx!;
    const f = mtof(midi);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
    for (const [mult, amp] of [[1, 1], [2.76, 0.35], [5.4, 0.12]]) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * mult;
      const og = ctx.createGain(); og.gain.value = amp;
      o.connect(og); og.connect(g); o.start(t); o.stop(t + 2.3);
    }
    g.connect(out);
    if (echo) g.connect(this.delay);
  }

  private noise(t: number, dur: number, type: BiquadFilterType, freq: number, vol: number, freqEnd?: number, q = 1) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.sfx);
    src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }

  private tone(t: number, type: OscillatorType, f0: number, f1: number, dur: number, vol: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.sfx); o.start(t); o.stop(t + dur + 0.05);
  }

  play(name: Sfx, p = 1) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime + 0.005;
    const r = ROOTS[this.world] ?? 57;
    switch (name) {
      case 'gravity': // signature sound: sub drop + rising harmonic + airy whoosh + ping
        this.tone(t, 'sine', 180, 55, 0.55, 0.5);
        this.tone(t, 'triangle', 220, 880, 0.28, 0.12);
        this.noise(t, 0.5, 'bandpass', 400, 0.35, 3200, 2);
        this.bell(t + 0.08, r + 24, 0.09, this.sfx, true);
        break;
      case 'deny': this.tone(t, 'square', 140, 110, 0.18, 0.08); this.tone(t + 0.09, 'square', 120, 95, 0.18, 0.08); break;
      case 'land': this.noise(t, 0.18, 'lowpass', 600 * p, 0.4 * Math.min(1, p), 120); this.tone(t, 'sine', 120, 50, 0.16, 0.25 * Math.min(1, p)); break;
      case 'step': this.noise(t, 0.06, 'bandpass', 1400 + Math.random() * 700, 0.09, 600, 3); break;
      case 'jump': this.tone(t, 'sine', 300, 520, 0.12, 0.08); this.noise(t, 0.12, 'highpass', 2000, 0.06); break;
      case 'core': [0, 4, 7, 12].forEach((n, i) => this.bell(t + i * 0.07, r + 12 + n, 0.12, this.sfx, true)); break;
      case 'plate': this.tone(t, 'square', 900, 900, 0.05, 0.05); this.tone(t + 0.04, 'sine', p > 0 ? 440 : 330, p > 0 ? 660 : 220, 0.2, 0.12); break;
      case 'door': this.tone(t, 'sawtooth', p > 0 ? 80 : 160, p > 0 ? 160 : 70, 0.6, 0.08); this.noise(t, 0.6, 'bandpass', p > 0 ? 300 : 1200, 0.12, p > 0 ? 1500 : 250, 4); break;
      case 'switch': this.tone(t, 'square', 1200, 1200, 0.03, 0.06); this.tone(t + 0.03, 'triangle', 500, 750, 0.12, 0.1); break;
      case 'die': this.tone(t, 'sawtooth', 420, 60, 0.7, 0.14); this.noise(t, 0.6, 'lowpass', 2000, 0.25, 100); break;
      case 'checkpoint': this.bell(t, r + 19, 0.1, this.sfx); this.bell(t + 0.12, r + 24, 0.1, this.sfx); break;
      case 'complete': [0, 7, 12, 16, 19, 24].forEach((n, i) => this.bell(t + i * 0.11, r + n, 0.13, this.sfx, true)); this.tone(t, 'sine', mtof(r - 12), mtof(r - 12) * 1.001, 2.5, 0.2); break;
      case 'ui': this.tone(t, 'sine', 900, 1200, 0.08, 0.07); break;
      case 'uiBack': this.tone(t, 'sine', 900, 600, 0.08, 0.06); break;
    }
  }

  suspend(on: boolean) {
    if (!this.ctx) return;
    if (on) this.ctx.suspend(); else this.ctx.resume();
  }
}
