"use client";

import { useEffect } from "react";
import { isBodyScrollLocked } from "@/components/ui";

/**
 * Keeps the page's own geometry honest.
 *
 * Why this exists: full-screen effects (celebration overlays, particle canvases, the old
 * screen-shake helper) write inline styles on <html>/<body>. If one of them is interrupted —
 * the player switches apps mid-animation, rotates the phone, or the browser restores the page
 * from the back/forward cache — that inline `transform` / `zoom` / `overflow` stays behind.
 * A transform on <body> silently re-parents every `position: fixed` element (the sidebar, the
 * bet bar, every modal), so the site looks shifted, cropped or "zoomed in" and never comes
 * back until a hard reload. Players reported exactly that.
 *
 * The guard re-checks after anything that can interrupt an animation (rotation, resize,
 * returning to the tab, bfcache restore) and removes only styles we never set on purpose.
 * A live scroll lock — an open drawer or modal — is respected, so this never un-freezes the
 * page underneath an open sheet.
 */
const STRAY = ["transform", "zoom", "filter", "perspective"] as const;

function cleanGeometry() {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const body = document.body;

  for (const el of [root, body]) {
    for (const prop of STRAY) {
      if (el.style[prop]) el.style[prop] = "";
    }
    // Widths/heights are only ever set inline by an effect that is finishing; a stale one
    // pins the page to an old viewport size after rotation.
    if (el.style.width && el.style.width !== "100%") el.style.width = "";
    if (el.style.height && el.style.height !== "100%") el.style.height = "";
  }

  if (!isBodyScrollLocked()) {
    if (root.style.overflow === "hidden") root.style.overflow = "";
    if (body.style.overflow === "hidden") body.style.overflow = "";
  }
}

export function ViewportGuard() {
  useEffect(() => {
    // Clear anything a previous route (or a previous page in the bfcache) left behind.
    cleanGeometry();

    let timer = 0;
    const schedule = () => {
      window.clearTimeout(timer);
      // One frame to let the browser finish its own layout pass, then the check.
      timer = window.setTimeout(() => {
        requestAnimationFrame(cleanGeometry);
      }, 120);
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") schedule();
    };

    window.addEventListener("orientationchange", schedule);
    window.addEventListener("resize", schedule);
    window.addEventListener("pageshow", schedule);
    window.addEventListener("focus", schedule);
    document.addEventListener("visibilitychange", onVisibility);

    // `visualViewport` fires when the on-screen keyboard opens/closes or pinch-zoom settles —
    // both are moments where iOS likes to leave the layout scrolled with a dead band.
    const vv = window.visualViewport;
    vv?.addEventListener("resize", schedule);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("orientationchange", schedule);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("pageshow", schedule);
      window.removeEventListener("focus", schedule);
      document.removeEventListener("visibilitychange", onVisibility);
      vv?.removeEventListener("resize", schedule);
    };
  }, []);

  return null;
}
