/**
 * Candy Wonderland — audio bus.
 *
 * Everything is synthesised: there are no audio files to ship. Howler owns the music beds and the
 * one-shot UI sounds (it gives us sprites, pooling and a global mute for free); the Web Audio API
 * owns the frame-critical reel stops because only `ctx.currentTime + offset` can schedule a click
 * on the exact frame the reel lands.
 *
 * Bus layout:
 *   music  -> gain 0.55 (ducked to 30% during anticipation)
 *   sfx    -> gain 0.9
 *   reel   -> gain 1.0 (scheduled samples, never queued behind a decode)
 */

import { Howl, Howler } from "howler";

type MusicKey = "base" | "free" | "anticipation";

interface CueSpec {
  freq: number;
  type: OscillatorType;
  duration: number;
  gain: number;
  slideTo?: number;
}

const CUES: Record<string, CueSpec> = {
  spin: { freq: 220, type: "triangle", duration: 0.18, gain: 0.16, slideTo: 520 },
  stop: { freq: 880, type: "sine", duration: 0.08, gain: 0.22, slideTo: 440 },
  scatter: { freq: 660, type: "sine", duration: 0.28, gain: 0.24, slideTo: 1320 },
  win: { freq: 523.25, type: "triangle", duration: 0.22, gain: 0.2, slideTo: 783.99 },
  bigWin: { freq: 392, type: "sawtooth", duration: 0.5, gain: 0.16, slideTo: 1046.5 },
  cascade: { freq: 330, type: "sine", duration: 0.14, gain: 0.18, slideTo: 660 },
  coin: { freq: 1174.66, type: "square", duration: 0.09, gain: 0.12, slideTo: 1567.98 },
  click: { freq: 640, type: "sine", duration: 0.05, gain: 0.14 },
  error: { freq: 160, type: "sawtooth", duration: 0.24, gain: 0.16, slideTo: 90 },
  levelUp: { freq: 659.25, type: "triangle", duration: 0.4, gain: 0.2, slideTo: 1318.5 },
  jackpot: { freq: 261.63, type: "sawtooth", duration: 1.2, gain: 0.2, slideTo: 2093 },
};

export type CueKey = keyof typeof CUES | "stop";

const MUSIC_PATTERNS: Record<MusicKey, { notes: number[]; tempo: number; wave: OscillatorType }> = {
  base: { notes: [261.63, 329.63, 392.0, 523.25, 392.0, 329.63, 293.66, 349.23], tempo: 0.36, wave: "triangle" },
  free: { notes: [392.0, 493.88, 587.33, 783.99, 659.25, 587.33, 523.25, 493.88], tempo: 0.28, wave: "sawtooth" },
  anticipation: { notes: [523.25, 587.33, 659.25, 698.46, 783.99, 880.0, 987.77, 1046.5], tempo: 0.14, wave: "sine" },
};

/**
 * Howler needs a URL. These tiny generated tones are handed to Howler as data URIs so the music
 * bus still goes through Howler's global mute/volume — while the detailed cues stay on Web Audio.
 */
function toneDataUri(freq: number, seconds: number): string {
  const sampleRate = 22050;
  const samples = Math.floor(sampleRate * seconds);
  const bytes = 44 + samples * 2;
  const buffer = new ArrayBuffer(bytes);
  const view = new DataView(buffer);
  const write = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  };
  write(0, "RIFF");
  view.setUint32(4, bytes - 8, true);
  write(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, samples * 2, true);
  for (let i = 0; i < samples; i += 1) {
    const envelope = Math.min(1, i / 400) * Math.min(1, (samples - i) / 800);
    const value = Math.sin((2 * Math.PI * freq * i) / sampleRate) * envelope * 0.35;
    view.setInt16(44 + i * 2, value * 0x7fff, true);
  }
  let binary = "";
  const data = new Uint8Array(buffer);
  for (let i = 0; i < data.length; i += 1) binary += String.fromCharCode(data[i]);
  return `data:audio/wav;base64,${typeof btoa === "function" ? btoa(binary) : ""}`;
}

export class AudioManager {
  private static instance: AudioManager | null = null;

  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private reelGain: GainNode | null = null;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private musicKey: MusicKey = "base";
  private musicVolume = 0.55;
  private ducked = false;
  private unlocked = false;
  private muted = false;
  private activeVoices = 0;
  private howlBeds = new Map<MusicKey, Howl>();
  private lastCueAt = new Map<string, number>();

  static get(): AudioManager {
    if (!AudioManager.instance) AudioManager.instance = new AudioManager();
    return AudioManager.instance;
  }

  /** Must run inside a user gesture on iOS; safe to call repeatedly. */
  unlock(): void {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.sfxGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.reelGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.9;
      this.musicGain.gain.value = this.musicVolume;
      this.reelGain.gain.value = 1;
      this.sfxGain.connect(this.ctx.destination);
      this.musicGain.connect(this.ctx.destination);
      this.reelGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
    if (!this.unlocked) {
      this.unlocked = true;
      this.buildHowlBeds();
      Howler.mute(this.muted);
      this.startMusic("base");
    }
  }

  private buildHowlBeds(): void {
    if (this.howlBeds.size > 0) return;
    const uris: Record<MusicKey, string> = {
      base: toneDataUri(261.63, 0.4),
      free: toneDataUri(392.0, 0.32),
      anticipation: toneDataUri(880.0, 0.2),
    };
    (Object.keys(uris) as MusicKey[]).forEach((key) => {
      const howl = new Howl({
        src: [uris[key]],
        format: ["wav"],
        volume: 0,
        loop: true,
        preload: true,
        html5: false,
      });
      this.howlBeds.set(key, howl);
    });
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    Howler.mute(muted);
    if (this.ctx && this.sfxGain && this.musicGain && this.reelGain) {
      const target = muted ? 0 : 1;
      this.sfxGain.gain.setTargetAtTime(0.9 * target, this.ctx.currentTime, 0.02);
      this.musicGain.gain.setTargetAtTime(this.musicVolume * target * (this.ducked ? 0.3 : 1), this.ctx.currentTime, 0.05);
      this.reelGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  private now(): number {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  /**
   * Frame-synced scheduler: the reel stop is placed on the audio clock, not on a JS timer, so the
   * click lands on the same frame GSAP lands the reel (see `Reel.tsx`).
   */
  scheduleReelStop(offsetSeconds = 0, variant = 0): void {
    if (!this.ctx || !this.reelGain || this.muted) return;
    const when = Math.max(this.ctx.currentTime, this.ctx.currentTime + Math.max(0, offsetSeconds));
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const base = 720 - variant * 40;
    osc.type = "triangle";
    osc.frequency.setValueAtTime(base, when);
    osc.frequency.exponentialRampToValueAtTime(base * 0.45, when + 0.09);
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(0.28, when + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.12);
    osc.connect(gain).connect(this.reelGain);
    osc.start(when);
    osc.stop(when + 0.14);
    this.activeVoices += 1;
    osc.onended = () => {
      this.activeVoices -= 1;
      osc.disconnect();
      gain.disconnect();
    };
  }

  /** Rising pitch cue used while the last reels are held in anticipation. */
  scheduleRiser(seconds = 1.6): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const when = this.ctx.currentTime + 0.02;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(180, when);
    osc.frequency.exponentialRampToValueAtTime(1400, when + seconds);
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(0.16, when + 0.2);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + seconds);
    osc.connect(gain).connect(this.sfxGain);
    osc.start(when);
    osc.stop(when + seconds + 0.05);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
  }

  play(cue: CueKey, pitch = 1): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const spec = CUES[cue];
    if (!spec) return;
    // Voice budget: mobile browsers choke on more than ~16 concurrent oscillators.
    if (this.activeVoices > 16) return;
    const key = `${cue}:${pitch.toFixed(2)}`;
    const nowMs = performance.now();
    if ((this.lastCueAt.get(key) ?? 0) > nowMs - 24) return;
    this.lastCueAt.set(key, nowMs);

    const when = this.now();
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = spec.type;
    osc.frequency.setValueAtTime(spec.freq * pitch, when);
    if (spec.slideTo) osc.frequency.exponentialRampToValueAtTime(spec.slideTo * pitch, when + spec.duration);
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(spec.gain, when + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + spec.duration);
    osc.connect(gain).connect(this.sfxGain);
    osc.start(when);
    osc.stop(when + spec.duration + 0.02);
    this.activeVoices += 1;
    osc.onended = () => {
      this.activeVoices -= 1;
      osc.disconnect();
      gain.disconnect();
    };
  }

  /** 0.3 while anticipating / during the FS intro, 1 otherwise. */
  duck(active: boolean): void {
    this.ducked = active;
    if (!this.ctx || !this.musicGain || this.muted) return;
    this.musicGain.gain.setTargetAtTime(this.musicVolume * (active ? 0.3 : 1), this.ctx.currentTime, 0.12);
    this.howlBeds.forEach((howl) => howl.volume(active ? 0.3 : 0.55));
  }

  startMusic(key: MusicKey): void {
    this.musicKey = key;
    if (!this.ctx || !this.musicGain || this.muted) return;
    if (this.musicTimer !== null) return;
    const tick = () => {
      if (!this.ctx || !this.musicGain || this.muted) return;
      const pattern = MUSIC_PATTERNS[this.musicKey];
      const freq = pattern.notes[this.musicStep % pattern.notes.length];
      this.musicStep += 1;
      const when = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = pattern.wave;
      osc.frequency.setValueAtTime(freq, when);
      gain.gain.setValueAtTime(0.0001, when);
      gain.gain.exponentialRampToValueAtTime(0.05, when + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, when + pattern.tempo * 0.9);
      osc.connect(gain).connect(this.musicGain);
      osc.start(when);
      osc.stop(when + pattern.tempo);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
      this.musicTimer = window.setTimeout(tick, pattern.tempo * 1000);
    };
    tick();
  }

  switchMusic(key: MusicKey): void {
    if (key === this.musicKey) return;
    this.stopMusic();
    this.startMusic(key);
  }

  stopMusic(): void {
    if (this.musicTimer !== null) {
      window.clearTimeout(this.musicTimer);
      this.musicTimer = null;
    }
  }

  suspend(): void {
    this.stopMusic();
    if (this.ctx?.state === "running") void this.ctx.suspend();
  }

  destroy(): void {
    this.stopMusic();
    this.howlBeds.forEach((howl) => howl.unload());
    this.howlBeds.clear();
    if (this.ctx) void this.ctx.close();
    this.ctx = null;
    this.unlocked = false;
    AudioManager.instance = null;
  }
}

export const audio = AudioManager.get();

/** Convenience wrappers used by the UI so components never touch the class directly. */
export const sfx = {
  click: () => audio.play("click"),
  spin: () => audio.play("spin"),
  stop: (variant = 0, offset = 0) => audio.scheduleReelStop(offset, variant),
  win: (pitch = 1) => audio.play("win", pitch),
  bigWin: () => audio.play("bigWin"),
  cascade: () => audio.play("cascade"),
  coin: () => audio.play("coin"),
  scatter: () => audio.play("scatter"),
  error: () => audio.play("error"),
  levelUp: () => audio.play("levelUp"),
  jackpot: () => audio.play("jackpot"),
  unlock: () => audio.unlock(),
  duck: (active: boolean) => audio.duck(active),
  music: (key: MusicKey) => audio.switchMusic(key),
  mute: (muted: boolean) => audio.setMuted(muted),
};
