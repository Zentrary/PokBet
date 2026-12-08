"use client";
import { useCallback, useEffect, useState, type RefObject } from "react";
import { useBodyScrollLock } from "@/components/ui";

/** Native fullscreen when permitted; viewport fallback for iPhone and embedded pages. */
export function useGameFullscreen(root: RefObject<HTMLDivElement | null>) {
  const [expanded, setExpanded] = useState(false);
  useBodyScrollLock(expanded);
  useEffect(() => {
    const sync = () => setExpanded(document.fullscreenElement === root.current);
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExpanded(false);
    };
    document.addEventListener("fullscreenchange", sync);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      document.removeEventListener("keydown", escape);
    };
  }, [root]);
  const toggle = useCallback(async () => {
    if (expanded) {
      setExpanded(false);
      if (document.fullscreenElement === root.current)
        await document.exitFullscreen().catch(() => {});
      return;
    }
    setExpanded(true);
    try {
      await root.current?.requestFullscreen?.();
    } catch {
      /* viewport mode stays active */
    }
  }, [expanded, root]);
  return { expanded, toggle };
}
