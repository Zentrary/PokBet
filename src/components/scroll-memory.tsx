"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

/**
 * Remembers which game (or page) you were on and how far down it you had
 * scrolled, then puts you back there when you come back to it.
 *
 * The complaint this fixes: a game's betting panel sits below the fold, so you
 * scroll down to play, back out to the lobby, and the browser dumps you at the
 * top. Coming back meant scrolling down again every single time.
 *
 * It only ever restores a *revisit* — the first time you open a page it starts
 * at the top, which is what you want. Positions are kept in sessionStorage so
 * they survive a client-side route change but not a fresh tab, and a scroll is
 * only saved once the user has actually moved (never at 0), so landing at the
 * top of a page never overwrites a real position.
 */

const KEY = "tcgbet:scroll-positions:v1";
/** Restoring fights with content that is still laying out; retry a few frames. */
const RESTORE_TRIES = 12;

type Saved = Record<string, number>;

function read(): Saved {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    const out: Saved = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === "number" && Number.isFinite(v) && v > 0) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

function write(map: Saved) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(map));
  } catch {
    /* private mode or a full quota: losing a scroll position is not worth an error */
  }
}

export function ScrollMemory() {
  const pathname = usePathname();
  const current = useRef(pathname);
  const restored = useRef(false);

  // save on the way out
  useEffect(() => {
    const save = () => {
      const y = window.scrollY;
      if (y <= 0) return;
      const map = read();
      map[current.current] = y;
      write(map);
    };
    window.addEventListener("pagehide", save);
    // next/navigation does not fire pagehide on a client route change
    return () => {
      save();
      window.removeEventListener("pagehide", save);
    };
  }, [pathname]);

  // restore on the way in
  useEffect(() => {
    current.current = pathname;
    restored.current = false;
    const saved = read()[pathname];
    if (!saved) return;

    let frame = 0;
    let tries = 0;
    let done = false;

    const stop = () => {
      done = true;
      window.removeEventListener("wheel", stop);
      window.removeEventListener("touchstart", stop);
      window.removeEventListener("keydown", stop);
    };
    // if the user starts scrolling first, their intent wins
    window.addEventListener("wheel", stop, { passive: true });
    window.addEventListener("touchstart", stop, { passive: true });
    window.addEventListener("keydown", stop);

    const tick = () => {
      if (done) return;
      // wait until the document is actually tall enough to hold the position
      const enough = document.documentElement.scrollHeight >= saved + window.innerHeight * 0.5;
      if (enough || tries >= RESTORE_TRIES) {
        window.scrollTo({ top: saved, behavior: "auto" });
        restored.current = true;
        stop();
        return;
      }
      tries += 1;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      stop();
    };
  }, [pathname]);

  return null;
}
