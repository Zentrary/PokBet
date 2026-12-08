"use client";

/**
 * Table FX — the physics and motion layer for the tabletop originals.
 *
 * Everything here exists because a game "feels" real or fake in the first
 * 300 ms: a die that lands without rotating, a snake that teleports instead of
 * crawling, a coin that changes sides with no arc. None of that is decoration —
 * it is the only feedback a player has that their tap did something.
 *
 * The rules this file follows:
 *   1. Nothing here is random. Every animation is a pure function of elapsed
 *      time, so a re-render cannot desynchronise the motion from the result.
 *   2. Results are decided first, then animated toward. A die animation that
 *      picks its face mid-flight can disagree with the server.
 *   3. `prefers-reduced-motion` collapses durations instead of switching
 *      effects off, because a player who turned motion down still needs to see
 *      where the token landed.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

/* ------------------------------------------------------------------ */
/* easing                                                              */
/* ------------------------------------------------------------------ */

export const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
export const easeInCubic = (t: number) => t * t * t;
export const easeInOutCubic = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
export const easeOutQuint = (t: number) => 1 - Math.pow(1 - t, 5);
/** Overshoots past 1 then settles — the "landing on a table" bounce. */
export const easeOutBack = (t: number) => {
  const c = 1.70158;
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
};
/** A real bounce: a few decaying hops, ending exactly at 1. */
export const easeOutBounce = (t: number) => {
  const n = 7.5625;
  const d = 2.75;
  if (t < 1 / d) return n * t * t;
  if (t < 2 / d) {
    const x = t - 1.5 / d;
    return n * x * x + 0.75;
  }
  if (t < 2.5 / d) {
    const x = t - 2.25 / d;
    return n * x * x + 0.9375;
  }
  const x = t - 2.625 / d;
  return n * x * x + 0.984375;
};

export const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/* ------------------------------------------------------------------ */
/* reduced motion                                                      */
/* ------------------------------------------------------------------ */

/** True when the OS asks for less motion. Durations are scaled, not removed. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener?.("change", sync);
    return () => mq.removeEventListener?.("change", sync);
  }, []);
  return reduced;
}

/** A duration that respects the OS setting: 22% of normal when motion is cut. */
export function useMotionScale(): number {
  const reduced = useReducedMotion();
  return reduced ? 0.22 : 1;
}

/* ------------------------------------------------------------------ */
/* the one animation driver                                            */
/* ------------------------------------------------------------------ */

/**
 * Drive `onFrame(progress01)` with requestAnimationFrame for `ms`.
 *
 * Returns `run()`, which resolves when the animation finishes. Calling `run()`
 * again while one is in flight cancels the first, so a fast double-tap cannot
 * leave two animations fighting over the same state.
 */
export function useAnimation(ms: number) {
  const raf = useRef<number | null>(null);
  const resolveRef = useRef<(() => void) | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (raf.current !== null) cancelAnimationFrame(raf.current);
      resolveRef.current?.();
      resolveRef.current = null;
    };
  }, []);

  const cancel = useCallback(() => {
    if (raf.current !== null) {
      cancelAnimationFrame(raf.current);
      raf.current = null;
    }
    resolveRef.current?.();
    resolveRef.current = null;
  }, []);

  const run = useCallback(
    (onFrame: (t: number) => void, duration = ms) =>
      new Promise<void>((resolve) => {
        cancel();
        const start = performance.now();
        resolveRef.current = resolve;
        const step = (now: number) => {
          if (!mounted.current) return;
          const t = duration <= 0 ? 1 : clamp01((now - start) / duration);
          onFrame(t);
          if (t >= 1) {
            raf.current = null;
            resolveRef.current = null;
            resolve();
            return;
          }
          raf.current = requestAnimationFrame(step);
        };
        raf.current = requestAnimationFrame(step);
      }),
    [cancel, ms],
  );

  return { run, cancel };
}

/** Await a list of steps in order, cancelling cleanly if the component unmounts. */
export function useSequence() {
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return useCallback(
    async (steps: Array<() => void | Promise<void>>) => {
      for (const step of steps) {
        if (!mounted.current) return false;
        await step();
      }
      return mounted.current;
    },
    [],
  );
}

/** Promise-based sleep that never fires after unmount. */
export function useSleep() {
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return useCallback(
    (ms: number) =>
      new Promise<void>((resolve) => {
        if (ms <= 0) return resolve();
        window.setTimeout(() => {
          if (mounted.current) resolve();
        }, ms);
      }),
    [],
  );
}

/* ------------------------------------------------------------------ */
/* dice                                                                */
/* ------------------------------------------------------------------ */

/**
 * Pips on a 3×3 grid, 1-based face → which cells are filled.
 * A real die's pip layout, so the drawn face reads instantly.
 */
export const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

/**
 * Which way to spin a die so the face that came up ends flat toward the
 * viewer. Angles are CSS rotate3d in degrees: [x, y, z, angle].
 */
export const DIE_FACE_ANGLE: Record<number, [number, number, number]> = {
  1: [0, 0, 0],
  2: [0, -90, 0],
  3: [0, 0, -90],
  4: [0, 0, 90],
  5: [0, 90, 0],
  6: [0, 180, 0],
};

/**
 * A tumble that lands on `face`: several full turns plus the residual angle
 * that puts the rolled face toward the viewer. Deterministic given a seed, so
 * the same round always tumbles the same way on a re-render.
 */
export function dieTumble(face: number, seed: number) {
  const spin = 720 + ((seed * 137) % 360); // 2–3 full turns, varied per die
  const [x, y, z] = DIE_FACE_ANGLE[face] ?? [0, 0, 0];
  return {
    from: `${x + spin}deg ${y + spin * 1.7}deg ${z + spin * 0.6}deg`,
    to: `${x}deg ${y}deg ${z}deg`,
  };
}

/** Faces to cycle through while a die is still in the air. */
export function tumblingFace(elapsed: number, seed: number): number {
  return 1 + (Math.floor(elapsed / 62 + seed * 3.1) % 6);
}

/* ------------------------------------------------------------------ */
/* a token walking a board                                             */
/* ------------------------------------------------------------------ */

/**
 * Interpolate a token along a path of board coordinates.
 *
 * `path` is tile positions in order (1-based). The token hops tile by tile
 * rather than sliding straight to the end, because a straight line across
 * eleven tiles reads as a teleport. Each hop gets its own tiny arc.
 */
export function hopAlong(path: number[], t: number): { tile: number; hop: number } {
  if (path.length === 0) return { tile: 0, hop: 0 };
  if (path.length === 1) return { tile: path[0], hop: 0 };
  const hops = path.length - 1;
  const scaled = clamp01(t) * hops;
  const idx = Math.min(hops - 1, Math.floor(scaled));
  return { tile: path[idx], hop: scaled - idx, next: path[idx + 1] } as { tile: number; hop: number };
}

/* ------------------------------------------------------------------ */
/* table surfaces                                                      */
/* ------------------------------------------------------------------ */

/**
 * A deterministic scatter of speckles for felt, wood and dirt.
 *
 * Seeded so the cloth does not shimmer on every re-render — a felt table that
 * re-randomises its grain each frame looks like static, not like cloth.
 */
/** @param {number} count Speckle count. @param {number} seed Deterministic visual-only seed. @returns {{x:number,y:number,r:number,o:number}[]} Stable decorative points; never used by game math. */
export function makeSpeckles(count: number, seed = 7) {
  let state = seed;
  const values: number[] = [];
  for (let i = 0; i < count * 4; i++) {
    state = (state * 1664525 + 1013904223) % 4294967296;
    values.push(state / 4294967296);
  }
  return Array.from({ length: count }, (_, i) => ({
    x: values[i * 4] * 100,
    y: values[i * 4 + 1] * 100,
    r: 0.25 + values[i * 4 + 2] * 0.85,
    o: 0.04 + values[i * 4 + 3] * 0.16,
  }));
}

export function useSpeckles(count: number, seed = 7) {
  return useMemo(() => makeSpeckles(count, seed), [count, seed]);
}

/* ------------------------------------------------------------------ */
/* screenshake / impact                                                */
/* ------------------------------------------------------------------ */

/** A short decaying shake, for a mole hit or a snake bite. */
export function useShake() {
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const { run } = useAnimation(360);
  const shake = useCallback(
    (strength = 8) =>
      run((t) => {
        const decay = Math.pow(1 - t, 3);
        const amp = strength * decay;
        setOffset({
          x: Math.sin(t * Math.PI * 9) * amp,
          y: Math.cos(t * Math.PI * 7) * amp * 0.6,
        });
      }),
    [run],
  );
  return { offset, shake };
}

/* ------------------------------------------------------------------ */
/* floating score numbers                                              */
/* ------------------------------------------------------------------ */

export type FloatText = { id: number; text: string; tone: "win" | "lose" };

/** "+340" drifting up off the table when a round pays. */
export function useFloatText() {
  const [items, setItems] = useState<FloatText[]>([]);
  const nextId = useRef(1);
  const push = useCallback((text: string, tone: "win" | "lose" = "win") => {
    const id = nextId.current++;
    setItems((cur) => [...cur, { id, text, tone }]);
    window.setTimeout(() => setItems((cur) => cur.filter((i) => i.id !== id)), 1100);
  }, []);
  return { items, push };
}
