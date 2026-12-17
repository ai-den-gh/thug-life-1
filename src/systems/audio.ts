import { settings } from './settings';
/** Tiny WebAudio synth: placeholder SFX and character themes. No asset files needed. */
type Wave = OscillatorType;

const NOTE: Record<string, number> = {};
['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'].forEach((n, i) => {
  for (let o = 1; o <= 6; o++) NOTE[n + o] = 440 * Math.pow(2, (i - 9) / 12 + (o - 4));
});

interface Theme { bpm: number; swing: number; voices: { wave: Wave; vol: number; cutoff: number; notes: (string | null)[]; len: number }[] }

const THEMES: Record<string, Theme> = {
  blues: { bpm: 76, swing: 0.62, voices: [
    { wave: 'sawtooth', vol: 0.05, cutoff: 500, len: 0.9, notes: ['E2', 'G#2', 'B2', 'C#3', 'D3', 'C#3', 'B2', 'G#2', 'A2', 'C#3', 'E3', 'F#3', 'G3', 'F#3', 'E3', 'C#3', 'E2', 'G#2', 'B2', 'C#3', 'B2', 'G#2', 'B2', 'B1'] },
    { wave: 'triangle', vol: 0.035, cutoff: 2200, len: 0.5, notes: [null, null, 'G4', null, 'E4', null, null, 'D4', null, null, 'A4', null, 'G4', 'E4', null, null, null, 'B4', null, 'G4', 'E4', null, 'D4', null] },
  ] },
  swing: { bpm: 150, swing: 0.66, voices: [
    { wave: 'triangle', vol: 0.06, cutoff: 900, len: 0.8, notes: ['A#1', 'D2', 'F2', 'G2', 'G#2', 'G2', 'F2', 'D2', 'D#2', 'G2', 'A#2', 'C3', 'C#3', 'C3', 'A#2', 'G2'] },
    { wave: 'square', vol: 0.025, cutoff: 1800, len: 0.6, notes: ['F4', null, 'G#4', 'A#4', null, 'G#4', 'F4', null, 'D#4', 'F4', null, 'C#4', 'A#3', null, null, null] },
  ] },
  piano: { bpm: 64, swing: 0.5, voices: [
    { wave: 'triangle', vol: 0.05, cutoff: 1600, len: 1.6, notes: ['D3', 'A3', 'F4', 'A3', 'A#2', 'F3', 'D4', 'F3', 'C3', 'G3', 'E4', 'G3', 'A2', 'E3', 'C#4', 'E3'] },
    { wave: 'sine', vol: 0.03, cutoff: 3000, len: 2.5, notes: [null, null, null, 'A4', null, null, null, 'F4', null, null, null, 'G4', null, null, 'E4', null] },
  ] },
  // All three character themes together, for the first time (Brothers ending).
  brothers: { bpm: 96, swing: 0.6, voices: [
    { wave: 'sawtooth', vol: 0.04, cutoff: 600, len: 0.9, notes: ['C2', 'E2', 'G2', 'A2', 'F2', 'A2', 'C3', 'D3', 'G2', 'B2', 'D3', 'E3', 'C2', 'E2', 'G2', 'C3'] },
    { wave: 'square', vol: 0.022, cutoff: 1800, len: 0.7, notes: ['E4', null, 'G4', 'A4', null, 'C5', 'A4', null, 'B4', null, 'G4', 'D4', 'E4', null, 'C4', null] },
    { wave: 'triangle', vol: 0.04, cutoff: 2400, len: 1.4, notes: ['C4', 'G4', 'E5', 'G4', 'F4', 'A4', 'C5', 'A4', 'G4', 'B4', 'D5', 'B4', 'C4', 'G4', 'C5', 'G4'] },
  ] },
  // ---- free roam, one per district ----
  // The Docks: a slow foghorn bass and a harmonica-ish square lead, in a minor key.
  docks: { bpm: 70, swing: 0.6, voices: [
    { wave: 'sawtooth', vol: 0.045, cutoff: 380, len: 1.6, notes: ['A1', null, 'E2', null, 'F1', null, 'C2', null, 'D2', null, 'A1', null, 'E1', null, 'G#1', null] },
    { wave: 'square', vol: 0.018, cutoff: 1200, len: 0.9, notes: [null, 'E4', null, 'C4', 'D4', null, null, 'A3', null, 'F4', 'E4', null, 'D4', null, 'B3', null] },
  ] },
  // Little Calabria: a mandolin tremolo over an oom-pah waltz feel.
  calabria: { bpm: 132, swing: 0.5, voices: [
    { wave: 'triangle', vol: 0.05, cutoff: 900, len: 0.5, notes: ['D2', null, 'A2', 'A2', 'G2', null, 'D3', 'D3', 'A1', null, 'E2', 'E2', 'D2', null, 'A2', 'A2'] },
    { wave: 'square', vol: 0.014, cutoff: 3200, len: 0.18, notes: ['F#4', 'F#4', 'A4', 'A4', 'G4', 'G4', 'B4', 'B4', 'E4', 'E4', 'G4', 'G4', 'F#4', 'F#4', 'D4', 'D4'] },
  ] },
  // The Flats: factory time, a low clanking ostinato.
  flats: { bpm: 100, swing: 0.5, voices: [
    { wave: 'sawtooth', vol: 0.05, cutoff: 300, len: 0.35, notes: ['C2', 'C2', null, 'C2', 'D#2', null, 'C2', null, 'C2', 'C2', null, 'G1', 'A#1', null, 'C2', null] },
    { wave: 'triangle', vol: 0.03, cutoff: 1800, len: 1.2, notes: [null, null, null, 'G4', null, null, null, 'F4', null, null, null, 'D#4', null, null, 'D4', null] },
  ] },
  // Lakeshore: a ballroom fox-trot.
  lakeshore: { bpm: 118, swing: 0.64, voices: [
    { wave: 'triangle', vol: 0.055, cutoff: 800, len: 0.7, notes: ['F2', 'A2', 'C3', 'A2', 'D2', 'F2', 'A2', 'F2', 'G2', 'A#2', 'D3', 'A#2', 'C2', 'E2', 'G2', 'C3'] },
    { wave: 'sine', vol: 0.04, cutoff: 3000, len: 0.9, notes: ['A4', null, 'C5', 'A4', 'F4', null, 'D5', null, 'D5', 'C5', 'A#4', null, 'G4', null, 'E4', null] },
  ] },
  // The opening: a lone upright bass walking under everything.
  bass: { bpm: 92, swing: 0.62, voices: [
    { wave: 'triangle', vol: 0.09, cutoff: 420, len: 0.7, notes: ['D2', 'F2', 'A2', 'C3', 'A#1', 'D2', 'F2', 'A2', 'G1', 'A#1', 'D2', 'E2', 'A1', 'C#2', 'E2', 'G2'] },
  ] },
  title: { bpm: 56, swing: 0.5, voices: [
    { wave: 'sawtooth', vol: 0.03, cutoff: 380, len: 3.8, notes: ['D2', null, null, null, 'A#1', null, null, null, 'G1', null, null, null, 'A1', null, null, null] },
    { wave: 'triangle', vol: 0.035, cutoff: 2000, len: 1.2, notes: [null, 'F4', null, 'A4', null, 'D4', null, null, null, 'G4', null, 'A#4', null, 'A4', 'C#4', null] },
  ] },
};

class Audio {
  ctx: AudioContext | null = null;
  master!: GainNode;
  music!: GainNode;
  /** Everything that isn't the score goes through here. */
  sfx!: GainNode;
  muted = false;
  private theme: string | null = null;
  private step = 0;
  private nextTime = 0;
  private timer: number | null = null;
  private rainNode: AudioBufferSourceNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private rainIn = false;
  private noiseBuf: AudioBuffer | null = null;

  /** Must be called from a user gesture at least once. */
  unlock(): void {
    if (!this.ctx) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.8;
      this.master.connect(this.ctx.destination);
      this.music = this.ctx.createGain();
      this.music.gain.value = 1;
      this.music.connect(this.master);
      this.sfx = this.ctx.createGain();
      this.sfx.connect(this.master);
      this.applyVolumes();
      const len = this.ctx.sampleRate * 2;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    this.applyVolumes();
    return this.muted;
  }

  /** Music and sound-effect levels from the settings screen (and mute). */
  applyVolumes(): void {
    if (!this.ctx) return;
    this.master.gain.value = this.muted ? 0 : 0.8;
    this.music.gain.value = settings.music;
    this.sfx.gain.value = settings.sfx;
  }

  private tone(freq: number, dur: number, wave: Wave, vol: number, when = 0, cutoff = 4000, dest?: AudioNode, slideTo?: number): void {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime + when;
    const o = c.createOscillator();
    const g = c.createGain();
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    o.type = wave;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g).connect(dest ?? this.sfx);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private noise(dur: number, vol: number, cutoff: number, when = 0, type: BiquadFilterType = 'lowpass'): void {
    const c = this.ctx;
    if (!c || !this.noiseBuf) return;
    const t = c.currentTime + when;
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = cutoff;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.sfx);
    s.start(t, Math.random());
    s.stop(t + dur + 0.05);
  }

  shot(kind: 'pistol' | 'smg' | 'shotgun' | 'rifle' | 'silenced', distant = false): void {
    const v = distant ? 0.35 : 1;
    switch (kind) {
      case 'silenced': this.noise(0.06, 0.12 * v, 2500, 0, 'bandpass'); break;
      case 'shotgun': this.noise(0.35, 0.5 * v, 1400); this.tone(70, 0.25, 'sine', 0.4 * v, 0, 400, undefined, 35); break;
      case 'rifle': this.noise(0.4, 0.45 * v, 2600); this.tone(110, 0.3, 'sine', 0.35 * v, 0, 600, undefined, 40); break;
      case 'smg': this.noise(0.09, 0.3 * v, 2200); break;
      default: this.noise(0.16, 0.35 * v, 2000); this.tone(140, 0.12, 'sine', 0.25 * v, 0, 600, undefined, 60);
    }
  }
  /** Two low thumps: lub-dub. */
  heartbeat(): void { this.tone(62, 0.11, 'sine', 0.35, 0, 220, undefined, 40); this.tone(55, 0.12, 'sine', 0.28, 0.2, 200, undefined, 36); }
  punch(): void { this.noise(0.08, 0.3, 600); this.tone(90, 0.1, 'sine', 0.3, 0, 300, undefined, 50); }
  hurt(): void { this.tone(220, 0.15, 'square', 0.06, 0, 900, undefined, 110); }
  click(): void { this.tone(1800, 0.03, 'square', 0.04, 0, 5000); }
  blip(): void { this.tone(660, 0.025, 'square', 0.015, 0, 3000); }
  /** A spent case landing on the floor. */
  tink(): void { this.tone(3400 + Math.random() * 600, 0.03, 'triangle', 0.01, 0, 8000); }

  /**
   * A synthetic voice blip for one typed character of dialogue: every speaker has their own pitch and
   * waveform, and each blip steps around a little scale with a short electronic chirp, so a line
   * "talks" in that person's register. `when` delays it (seconds), for bursts.
   */
  voice(speaker: string | undefined, when = 0): void {
    const v = voiceOf(speaker);
    const step = VOICE_SCALE[Math.floor(Math.random() * VOICE_SCALE.length)];
    const f = v.base * Math.pow(2, step / 12);
    this.tone(f, v.dur, v.wave, v.vol, when, v.cutoff, undefined, f * v.chirp);
  }

  /** A burst of voice blips: a whole line said at once (barks, captions). */
  chatter(speaker: string | undefined, text: string): void {
    const n = Math.min(14, Math.ceil(text.replace(/\s/g, '').length / 3));
    for (let i = 0; i < n; i++) this.voice(speaker, i * 0.055);
  }
  reload(): void { this.tone(900, 0.04, 'square', 0.04); this.tone(600, 0.05, 'square', 0.04, 0.12); }
  empty(): void { this.tone(1200, 0.02, 'square', 0.03); }
  pickup(): void { this.tone(523, 0.08, 'triangle', 0.08); this.tone(784, 0.12, 'triangle', 0.08, 0.07); }
  lockTick(): void { this.tone(2400 + Math.random() * 400, 0.02, 'square', 0.02); }
  ability(): void { this.tone(200, 0.4, 'sawtooth', 0.08, 0, 1200, undefined, 800); }
  slowmo(): void { this.tone(400, 0.8, 'sine', 0.12, 0, 2000, undefined, 80); }
  crash(): void { this.noise(0.5, 0.5, 900); this.tone(60, 0.4, 'square', 0.15, 0, 300, undefined, 30); }
  whoosh(): void { this.noise(0.4, 0.15, 1200, 0, 'bandpass'); }
  /** A church bell: a low strike and its long ring. */
  bell(): void {
    this.tone(196, 3.2, 'sine', 0.12, 0, 1800);
    this.tone(392.8, 2.4, 'sine', 0.05, 0, 2400);
    this.tone(523, 1.6, 'triangle', 0.025, 0, 3000);
  }
  tear(): void { for (let i = 0; i < 6; i++) this.noise(0.05, 0.15, 3000 + i * 200, i * 0.04, 'highpass'); }
  siren(): void {
    for (let i = 0; i < 4; i++) {
      this.tone(700, 0.5, 'sawtooth', 0.04, i * 0.9, 1800, undefined, 1000);
      this.tone(1000, 0.4, 'sawtooth', 0.04, i * 0.9 + 0.45, 1800, undefined, 700);
    }
  }
  // ---- the opening film ----
  /** A cell door slamming: a heavy iron hit with a long ringing tail. */
  clang(): void {
    this.noise(0.25, 0.5, 1400);
    this.tone(110, 2.6, 'square', 0.08, 0, 700);
    this.tone(233, 2.2, 'triangle', 0.06, 0, 1600);
    this.tone(347, 1.8, 'sine', 0.04, 0, 2400);
  }
  footstep(): void { this.noise(0.06, 0.18, 380); this.tone(70, 0.06, 'sine', 0.1, 0, 300); }
  chains(): void { for (let i = 0; i < 4; i++) this.tone(2600 + Math.random() * 900, 0.04, 'triangle', 0.015, i * 0.05, 7000); }
  /** A freighter's horn across the water. */
  horn(): void { this.tone(98, 2.4, 'sawtooth', 0.06, 0, 420); this.tone(147, 2.4, 'sawtooth', 0.04, 0, 500); }
  gull(): void { this.tone(1500, 0.22, 'triangle', 0.025, 0, 4000, undefined, 900); this.tone(1400, 0.18, 'triangle', 0.02, 0.26, 4000, undefined, 950); }
  buzzer(): void { this.tone(120, 1.1, 'square', 0.05, 0, 900); }
  /** An engine that coughs twice and catches. */
  engine(): void {
    this.noise(0.12, 0.3, 300); this.noise(0.12, 0.3, 300, 0.35);
    for (let i = 0; i < 10; i++) this.tone(48 + i * 2, 0.14, 'sawtooth', 0.06, 0.8 + i * 0.12, 260);
  }
  carHorn(): void { this.tone(330, 0.35, 'square', 0.05, 0, 1400); this.tone(415, 0.35, 'square', 0.04, 0, 1400); }
  skid(): void { this.noise(0.7, 0.2, 2600, 0, 'bandpass'); this.tone(900, 0.6, 'sawtooth', 0.015, 0, 3000, undefined, 600); }
  ding(): void { this.tone(1568, 0.6, 'triangle', 0.05, 0, 6000); this.tone(1568, 0.6, 'triangle', 0.04, 0.22, 6000); }
  /** The logo stamping down. */
  stamp(): void { this.noise(0.18, 0.5, 700); this.tone(55, 0.5, 'sine', 0.3, 0, 300, undefined, 35); }
  alarm(): void { for (let i = 0; i < 6; i++) this.tone(880, 0.12, 'square', 0.05, i * 0.25, 2500); }

  rain(on: boolean): void {
    const c = this.ctx;
    if (!c || !this.noiseBuf) return;
    if (!on) { this.rainNode?.stop(); this.rainNode = null; return; }
    if (this.rainNode) return;
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1800;
    f.Q.value = 0.4;
    const g = c.createGain();
    g.gain.value = 0.05;
    s.connect(f).connect(g).connect(this.sfx);
    s.start();
    this.rainNode = s;
    this.rainFilter = f;
    this.rainGain = g;
  }

  /** Indoors the rain is a dull drumming on the roof: quieter, and only the low end. */
  rainMuffled(on: boolean): void {
    if (!this.rainFilter || !this.rainGain || this.rainIn === on || !this.ctx) return;
    this.rainIn = on;
    const t = this.ctx.currentTime;
    this.rainFilter.frequency.setTargetAtTime(on ? 380 : 1800, t, 0.15);
    this.rainGain.gain.setTargetAtTime(on ? 0.025 : 0.05, t, 0.15);
  }

  playTheme(name: string | null): void {
    if (name === this.theme) return;
    this.theme = name;
    this.step = 0;
    if (this.timer !== null) { clearInterval(this.timer); this.timer = null; }
    if (!name || !this.ctx) return;
    this.nextTime = this.ctx.currentTime + 0.1;
    this.timer = window.setInterval(() => this.schedule(), 50);
  }

  private schedule(): void {
    const c = this.ctx;
    const th = this.theme ? THEMES[this.theme] : null;
    if (!c || !th) return;
    const beat = 60 / th.bpm / 2; // eighth notes
    while (this.nextTime < c.currentTime + 0.25) {
      const swingOff = this.step % 2 === 1 ? beat * (th.swing - 0.5) * 2 : 0;
      for (const v of th.voices) {
        const n = v.notes[this.step % v.notes.length];
        if (n && NOTE[n]) this.tone(NOTE[n], beat * 2 * v.len, v.wave, v.vol, this.nextTime - c.currentTime + swingOff, v.cutoff, this.music);
      }
      this.nextTime += beat;
      this.step++;
    }
  }
}

export const audio = new Audio();

type VoiceWave = 'square' | 'triangle' | 'sawtooth' | 'sine';
interface Voice { base: number; wave: VoiceWave; vol: number; dur: number; cutoff: number; chirp: number }
/** Semitone steps the blips wander over (a minor pentatonic). */
const VOICE_SCALE = [0, 3, 5, 7, 10, 12];
/** The main cast's voices; everyone else gets one from their name. */
const VOICES: Record<string, Partial<Voice>> = {
  DEZ: { base: 150, wave: 'square', cutoff: 1400 },
  MO: { base: 260, wave: 'square', cutoff: 2600 },
  JULIAN: { base: 210, wave: 'triangle', cutoff: 3200, chirp: 1.12 },
  NARRATOR: { base: 120, wave: 'triangle', vol: 0.035, cutoff: 900, chirp: 1 },
  RADIO: { base: 330, wave: 'sawtooth', vol: 0.025, cutoff: 1800, chirp: 0.94 },
  LUCY: { base: 420, wave: 'sine', vol: 0.05 },
  ROSA: { base: 300, wave: 'triangle' },
  LENA: { base: 380, wave: 'triangle' },
};

function voiceOf(speaker: string | undefined): Voice {
  const id = (speaker ?? 'NARRATOR').toUpperCase();
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const waves: VoiceWave[] = ['square', 'triangle', 'sawtooth', 'square'];
  const base: Voice = { base: 140 + (h % 260), wave: waves[h % waves.length], vol: 0.04, dur: 0.045, cutoff: 1600 + (h % 1800), chirp: (h >> 3) % 2 ? 1.08 : 0.92 };
  return { ...base, ...VOICES[id] };
}
