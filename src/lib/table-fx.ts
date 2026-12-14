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

const easeOutQuint = (t: number) => 1 - Math.pow(1 - t, 5);

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/* ------------------------------------------------------------------ */
/* reduced motion                                                      */
/* ------------------------------------------------------------------ */

/** True when the OS asks for less motion. Durations are scaled, not removed. */
function useReducedMotion(): boolean {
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
const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

/** Faces to cycle through while a die is still in the air. */
export function tumblingFace(elapsed: number, seed: number): number {
  return 1 + (Math.floor(elapsed / 62 + seed * 3.1) % 6);
}

/* ------------------------------------------------------------------ */
/* a token walking a board                                             */
/* ------------------------------------------------------------------ */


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


