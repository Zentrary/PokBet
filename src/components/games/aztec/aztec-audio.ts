"use client";

/**
 * The real Treasures of Aztec soundtrack, taken from the operator's own capture of the live table.
 *
 * Source: `assets/static.eajzzxhro.com` in the Drive dump. The audio arrives content-addressed
 * (uuid.mp3), but Cocos writes a sidecar import file next to every clip, and that sidecar carries
 * the original clip name — so these are not guesses:
 *
 *   499b7913-20b8-4671-a6f1-f7721f94f0ed.6d847.json → "general_audio"     64.03 s
 *   7d1aa02e-f0f5-48b9-bc5e-e8936069afa5.c864d.json → "bgm_mg"            46.63 s  main-game music
 *   1aab6017-35ad-4169-9407-77b1c30edb0d.952f4.json → "bgm_fs"            26.33 s  free-spin music
 *   5b8bf74e-9f5f-4f87-91f0-d47009b83408.40db0.json → "bgm_bigwin_main"   22.82 s  big-win loop
 *   31bf1f5d-5dd5-48d2-b78e-44c9efcc3b64.8514c.json → "bgm_bigwin_end"     7.49 s  big-win tail
 *   aef67769-4c48-42ea-b7cc-df63b14b6d8f.10790.json → "ui_audio"           5.04 s  7 UI clicks in one clip
 *
 * `general_audio` is not music: decoded and measured, it is 64 s holding **52 discrete events** with
 * silence between them, while `bgm_mg` is one unbroken 46.6 s segment. So the six files are five
 * beds plus one effects bank, and the per-action sounds are slices of that bank rather than the
 * synthesised stone sounds this module used before. The bank carries no names, so each slice was
 * picked from its own measurements — envelope shape, spectral centroid, flatness and peak-to-median:
 *
 *   spin    28.13 s  1.22 s  swell, flatness 0.67 (broadband noise), no strong pitch  -> a whoosh
 *   stop     8.00 s  0.16 s  centroid 385-686 Hz, flatness 0.17, peak/median 632      -> a deep thud
 *   drop     8.00 s  0.55 s  the same hit, allowed to ring out                        -> a falling stone
 *   coin    52.00 s  0.60 s  envelope peaks late, centroid 2.2-4.1 kHz                -> a coin chime
 *   feature  9.00 s  2.20 s  bright 4.6 kHz attack, longest tonal segment             -> the fanfare
 *
 * Everything here follows the site-wide mute switch and starts only inside a user gesture.
 */

import { isSoundEnabled, subscribeSoundEnabled, unlockAudio } from "@/lib/sound";

const BASE = "/games/aztec/sound";

type Track = "main" | "free" | "big" | "bigEnd";

const MUSIC: Record<Track, { src: string; loop: boolean; volume: number }> = {
  main: { src: `${BASE}/bgm_mg.mp3`, loop: true, volume: 0.4 },
  free: { src: `${BASE}/bgm_fs.mp3`, loop: true, volume: 0.4 },
  big: { src: `${BASE}/bgm_bigwin_main.mp3`, loop: true, volume: 0.45 },
  bigEnd: { src: `${BASE}/bgm_bigwin_end.mp3`, loop: false, volume: 0.5 },
};

/**
 * Offsets of the seven clicks inside `ui_audio`, measured from the clip's own envelope (20 ms hops,
 * 2 % of peak): the seven onsets sit at 4.04, 4.10, 4.16, 4.30, 4.36, 4.42 and 4.48 s. The old
 * table read the fourth one at 4.23, which is inside the third click's tail — fixed here.
 */
const CLICK = { tap: 4.04, confirm: 4.10, spin: 4.16, stop: 4.3, coin: 4.36, open: 4.42, close: 4.48 };
export type UiClick = keyof typeof CLICK;

/**
 * Slices of the effects bank (`general_audio`), by offset and length in seconds. A slice is stopped
 * at `at + dur` — the bank runs one event straight into the next, so a slice that is not cut short
 * would drag the following effect in with it.
 */
const SFX = {
  spin: { at: 28.13, dur: 1.15, volume: 0.5 },
  stop: { at: 8.0, dur: 0.16, volume: 0.4 },
  drop: { at: 8.0, dur: 0.55, volume: 0.45 },
  coin: { at: 52.0, dur: 0.6, volume: 0.5 },
  feature: { at: 9.0, dur: 2.2, volume: 0.5 },
} as const;
export type Sfx = keyof typeof SFX;

/** Six reels stop 70 ms apart and their slices overlap, so each effect gets a small pool. */
const POOL = 4;
const bank: Partial<Record<Sfx, HTMLAudioElement[]>> = {};
const nextSlot: Partial<Record<Sfx, number>> = {};
const cutTimers = new Set<number>();

const el: Partial<Record<Track, HTMLAudioElement>> = {};
let ui: HTMLAudioElement | null = null;
let current: Track | null = null;
let wired = false;
let bigTimer = 0;

function build(src: string, loop: boolean, volume: number) {
  const a = new Audio(src);
  a.loop = loop;
  a.volume = volume;
  a.preload = "auto";
  return a;
}

function bankEl(kind: Sfx): HTMLAudioElement {
  let slots = bank[kind];
  if (!slots) {
    slots = Array.from({ length: POOL }, () => build(`${BASE}/general_audio.mp3`, false, SFX[kind].volume));
    bank[kind] = slots;
  }
  // round-robin: the reels land 70 ms apart and must not cut each other off
  const slot = (nextSlot[kind] ?? 0) % POOL;
  nextSlot[kind] = slot + 1;
  return slots[slot];
}

/** Play one action effect out of the bank. `delayMs` staggers the six reels like the board does. */
export function playSfx(kind: Sfx, delayMs = 0) {
  if (typeof window === "undefined" || !isSoundEnabled()) return;
  ensure();
  const fire = () => {
    if (!isSoundEnabled()) return;
    const el = bankEl(kind);
    const { at, dur } = SFX[kind];
    el.currentTime = at;
    void el.play().catch(() => {
      /* the next gesture will start it */
    });
    const timer = window.setTimeout(() => {
      cutTimers.delete(timer);
      try {
        el.pause();
        el.currentTime = at;
      } catch {
        /* element went away */
      }
    }, dur * 1000);
    cutTimers.add(timer);
  };
  if (delayMs > 0) window.setTimeout(fire, delayMs);
  else fire();
}

function ensure() {
  if (wired) return;
  wired = true;
  for (const key of Object.keys(MUSIC) as Track[]) {
    const cfg = MUSIC[key];
    el[key] = build(cfg.src, cfg.loop, cfg.volume);
  }
  ui = build(`${BASE}/ui_audio.mp3`, false, 0.6);
  subscribeSoundEnabled(() => {
    if (!isSoundEnabled()) stopMusic();
    else if (current) playMusic(current);
  });
}

export function playMusic(track: Track) {
  if (typeof window === "undefined") return;
  ensure();
  current = track;
  if (!isSoundEnabled()) return;
  for (const key of Object.keys(MUSIC) as Track[]) {
    const a = el[key];
    if (!a) continue;
    if (key === track) {
      if (a.paused) {
        a.currentTime = 0;
        void a.play().catch(() => {
          /* will start on the next gesture */
        });
      }
    } else if (!a.paused) {
      a.pause();
    }
  }
}

/** Big win: the loop for `holdMs`, then the tail sting once. */
export function playBigWin(holdMs = 6000) {
  playMusic("big");
  window.clearTimeout(bigTimer);
  bigTimer = window.setTimeout(() => {
    const end = el.bigEnd;
    if (end && isSoundEnabled()) {
      end.currentTime = 0;
      void end.play().catch(() => {});
    }
    window.setTimeout(() => playMusic(current === "free" ? "free" : "main"), 1400);
  }, holdMs);
}

export function stopMusic() {
  for (const key of Object.keys(MUSIC) as Track[]) el[key]?.pause();
  window.clearTimeout(bigTimer);
  for (const t of cutTimers) window.clearTimeout(t);
  cutTimers.clear();
  for (const kind of Object.keys(bank) as Sfx[]) for (const a of bank[kind] ?? []) a.pause();
}

/** The UI clips are seven taps inside one 5-second file — play the one that belongs to the action. */
export function playClick(kind: UiClick = "tap") {
  if (typeof window === "undefined") return;
  ensure();
  if (!ui || !isSoundEnabled()) return;
  ui.currentTime = CLICK[kind];
  void ui.play().catch(() => {});
}

/** The splash tap: unlocks WebAudio and starts the main bed. `general_audio` is the effect bank. */
export function enterGame() {
  unlockAudio();
  if (isSoundEnabled()) playMusic("main");
}
