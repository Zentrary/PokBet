/**
 * Naga Fortune — audio bus.
 *
 * Everything is synthesised at runtime: the game ships no audio files, so there is nothing to
 * download, nothing to license and nothing to decode before the first spin. Web Audio owns every
 * cue (including the frame-accurate reel stops, scheduled at `ctx.currentTime`), and a small
 * look-ahead sequencer plays the two music beds: a pentatonic base theme and a faster free-spin
 * theme. Browsers suspend the context until a gesture, so `unlock()` is called from the SPIN button.
 */

type CueKey =
  | "spin"
  | "stop"
  | "win"
  | "bigWin"
  | "feature"
  | "tumble"
  | "blessing"
  | "jackpot"
  | "error"
  | "click"
  | "coin";

interface Cue {
  freq: number;
  to?: number;
  type: OscillatorType;
  duration: number;
  gain: number;
  delay?: number;
}

const CUES: Record<CueKey, Cue[]> = {
  spin: [{ freq: 180, to: 420, type: "triangle", duration: 0.22, gain: 0.1 }],
  stop: [{ freq: 720, to: 320, type: "sine", duration: 0.07, gain: 0.16 }],
  win: [
    { freq: 523.25, type: "triangle", duration: 0.16, gain: 0.14 },
    { freq: 659.25, type: "triangle", duration: 0.16, gain: 0.13, delay: 0.08 },
    { freq: 783.99, type: "triangle", duration: 0.22, gain: 0.12, delay: 0.16 },
  ],
  bigWin: [
    { freq: 392, type: "sawtooth", duration: 0.2, gain: 0.1 },
    { freq: 523.25, type: "sawtooth", duration: 0.2, gain: 0.1, delay: 0.12 },
    { freq: 659.25, type: "sawtooth", duration: 0.24, gain: 0.1, delay: 0.24 },
    { freq: 1046.5, type: "triangle", duration: 0.4, gain: 0.12, delay: 0.36 },
  ],
  feature: [
    { freq: 440, to: 880, type: "sine", duration: 0.5, gain: 0.14 },
    { freq: 659.25, to: 1318.5, type: "triangle", duration: 0.6, gain: 0.1, delay: 0.18 },
  ],
  tumble: [{ freq: 300, to: 620, type: "sine", duration: 0.12, gain: 0.12 }],
  blessing: [
    { freq: 587.33, to: 1174.66, type: "sine", duration: 0.45, gain: 0.13 },
    { freq: 880, to: 1760, type: "triangle", duration: 0.5, gain: 0.08, delay: 0.1 },
  ],
  jackpot: [
    { freq: 261.63, to: 2093, type: "sawtooth", duration: 1.2, gain: 0.13 },
    { freq: 523.25, type: "triangle", duration: 0.3, gain: 0.12, delay: 0.2 },
    { freq: 783.99, type: "triangle", duration: 0.3, gain: 0.12, delay: 0.5 },
    { freq: 1046.5, type: "triangle", duration: 0.6, gain: 0.12, delay: 0.8 },
  ],
  error: [{ freq: 160, to: 90, type: "sawtooth", duration: 0.24, gain: 0.14 }],
  click: [{ freq: 620, type: "sine", duration: 0.05, gain: 0.1 }],
  coin: [{ freq: 1174.66, to: 1567.98, type: "square", duration: 0.09, gain: 0.08 }],
};

type MusicKey = "base" | "free";

/** Two pentatonic beds — an Isan-inflected base theme and a brighter free-spin theme. */
const MUSIC: Record<MusicKey, { notes: number[]; step: number; wave: OscillatorType; gain: number }> = {
  base: {
    notes: [220, 261.63, 293.66, 329.63, 392, 329.63, 293.66, 261.63],
    step: 0.42,
    wave: "triangle",
    gain: 0.05,
  },
  free: {
    notes: [329.63, 392, 440, 523.25, 587.33, 523.25, 440, 392],
    step: 0.26,
    wave: "sawtooth",
    gain: 0.045,
  },
};

export class AudioManager {
  private static instance: AudioManager | null = null;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfx: GainNode | null = null;
  private music: GainNode | null = null;
  private musicKey: MusicKey = "base";
  private musicTimer: number | null = null;
  private musicStep = 0;
  private unlocked = false;
  private muted = false;
  private lastCue = new Map<string, number>();

  static get(): AudioManager {
    if (!AudioManager.instance) AudioManager.instance = new AudioManager();
    return AudioManager.instance;
  }

  unlock(): void {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      try {
        this.ctx = new Ctor();
        this.master = this.ctx.createGain();
        this.sfx = this.ctx.createGain();
        this.music = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.9;
        this.sfx.gain.value = 0.9;
        this.music.gain.value = 0.65;
        this.sfx.connect(this.master);
        this.music.connect(this.master);
        this.master.connect(this.ctx.destination);
      } catch {
        this.ctx = null;
        return;
      }
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
    this.unlocked = true;
    this.startMusic();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.9, this.ctx.currentTime, 0.05);
    }
  }

  /** Ducks the music while the reels tease a third pearl. */
  duck(active: boolean): void {
    if (!this.music || !this.ctx) return;
    const target = active ? 0.22 : 0.65;
    this.music.gain.setTargetAtTime(target, this.ctx.currentTime, 0.12);
  }

  play(key: CueKey): void {
    if (!this.ctx || !this.sfx || this.muted) return;
    const now = performance.now();
    const last = this.lastCue.get(key) ?? 0;
    // Reel stops fire 5 apiece; rate-limiting keeps them crisp instead of a buzz.
    if (now - last < 26) return;
    this.lastCue.set(key, now);
    const t0 = this.ctx.currentTime;
    for (const cue of CUES[key]) {
      const start = t0 + (cue.delay ?? 0);
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = cue.type;
      osc.frequency.setValueAtTime(cue.freq, start);
      if (cue.to) osc.frequency.exponentialRampToValueAtTime(Math.max(30, cue.to), start + cue.duration);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(cue.gain, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + cue.duration);
      osc.connect(gain);
      gain.connect(this.sfx);
      osc.start(start);
      osc.stop(start + cue.duration + 0.03);
    }
  }

  /** Schedules the landing click exactly on the frame the reel settles. */
  scheduleReelStop(reelIndex: number, atSeconds = 0): void {
    if (!this.ctx || !this.sfx || this.muted) return;
    const start = this.ctx.currentTime + Math.max(0, atSeconds);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(760 - reelIndex * 34, start);
    osc.frequency.exponentialRampToValueAtTime(340, start + 0.07);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.18, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.09);
    osc.connect(gain);
    gain.connect(this.sfx);
    osc.start(start);
    osc.stop(start + 0.12);
  }

  switchMusic(key: MusicKey): void {
    if (this.musicKey === key) return;
    this.musicKey = key;
    this.musicStep = 0;
    this.startMusic();
  }

  private startMusic(): void {
    if (!this.ctx || this.musicTimer !== null) return;
    const tick = () => {
      if (!this.ctx || !this.music || this.muted) return;
      const pattern = MUSIC[this.musicKey];
      const note = pattern.notes[this.musicStep % pattern.notes.length];
      const start = this.ctx.currentTime + 0.02;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = pattern.wave;
      osc.frequency.setValueAtTime(note, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(pattern.gain, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + pattern.step * 1.5);
      osc.connect(gain);
      gain.connect(this.music);
      osc.start(start);
      osc.stop(start + pattern.step * 1.6);
      // A soft off-beat bass keeps the loop from sounding like a test tone.
      if (this.musicStep % 4 === 0) {
        const bass = this.ctx.createOscillator();
        const bassGain = this.ctx.createGain();
        bass.type = "sine";
        bass.frequency.setValueAtTime(note / 2, start);
        bassGain.gain.setValueAtTime(0.0001, start);
        bassGain.gain.exponentialRampToValueAtTime(pattern.gain * 1.6, start + 0.02);
        bassGain.gain.exponentialRampToValueAtTime(0.0001, start + pattern.step * 2.2);
        bass.connect(bassGain);
        bassGain.connect(this.music);
        bass.start(start);
        bass.stop(start + pattern.step * 2.4);
      }
      this.musicStep += 1;
    };
    tick();
    this.musicTimer = window.setInterval(tick, MUSIC[this.musicKey].step * 1000);
  }

  suspend(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (this.ctx && this.ctx.state === "running") void this.ctx.suspend();
  }
}

export const audio = AudioManager.get();
export type { CueKey, MusicKey };
