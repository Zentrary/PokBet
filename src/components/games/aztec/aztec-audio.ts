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
 * The capture holds no per-action effects (no spin whoosh, no cascade thud) — those live inside the
 * obfuscated game bundle, so the little stone sounds still come from `@/lib/sound`. Everything here
 * follows the site-wide mute switch and starts only inside a user gesture (iOS/Android rule).
 */

import { isSoundEnabled, subscribeSoundEnabled, unlockAudio } from "@/lib/sound";

const BASE = "/games/aztec/sound";

type Track = "general" | "main" | "free" | "big" | "bigEnd";

const MUSIC: Record<Track, { src: string; loop: boolean; volume: number }> = {
  general: { src: `${BASE}/general_audio.mp3`, loop: true, volume: 0.34 },
  main: { src: `${BASE}/bgm_mg.mp3`, loop: true, volume: 0.4 },
  free: { src: `${BASE}/bgm_fs.mp3`, loop: true, volume: 0.4 },
  big: { src: `${BASE}/bgm_bigwin_main.mp3`, loop: true, volume: 0.45 },
  bigEnd: { src: `${BASE}/bgm_bigwin_end.mp3`, loop: false, volume: 0.5 },
};

/** Offsets of the seven clicks inside `ui_audio`, measured from the clip's own envelope. */
const CLICK = { tap: 4.05, confirm: 4.11, spin: 4.17, stop: 4.23, coin: 4.36, open: 4.42, close: 4.48 };
export type UiClick = keyof typeof CLICK;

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
}

/** The UI clips are seven taps inside one 5-second file — play the one that belongs to the action. */
export function playClick(kind: UiClick = "tap") {
  if (typeof window === "undefined") return;
  ensure();
  if (!ui || !isSoundEnabled()) return;
  ui.currentTime = CLICK[kind];
  void ui.play().catch(() => {});
}

/** The splash tap: unlocks WebAudio and starts the general bed. */
export function enterGame() {
  unlockAudio();
  if (isSoundEnabled()) playMusic("general");
}
