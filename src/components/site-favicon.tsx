"use client";
import { useEffect } from "react";
import { supabase } from "@/lib/supabase";

/**
 * Admin-configurable favicon (`favicon_url` in tcg_settings).
 *
 * CHANGED (2026-12-09): the browser-tab icon used to be the static favicon.ico baked into the
 * build — the owner could change the store logo and card back from Admin → Settings but not the
 * site icon. This component reads the `favicon_url` setting and swaps every `<link rel="icon">` /
 * `<link rel="apple-touch-icon">` href to it. When the setting is empty the links fall back to
 * their baked-in defaults (the cat icon shipped in src/app), so nothing changes until an admin
 * uploads a replacement.
 */

let cachedFavicon: string | null | undefined;

function applyFavicon(url: string | null) {
  const links = document.querySelectorAll<HTMLLinkElement>(
    'link[rel~="icon"], link[rel~="apple-touch-icon"]',
  );
  links.forEach((link) => {
    // Remember the framework-rendered attributes once so clearing the setting restores them.
    if (link.dataset.defaultHref === undefined) {
      link.dataset.defaultHref = link.getAttribute("href") ?? "";
      link.dataset.defaultType = link.getAttribute("type") ?? "";
      link.dataset.defaultSizes = link.getAttribute("sizes") ?? "";
    }
    if (url) {
      // Uploaded icons are raster (png/webp/…): drop the baked-in type/sizes so a stale
      // `type="image/x-icon"` cannot make the browser skip an otherwise valid link.
      link.setAttribute("href", url);
      link.removeAttribute("type");
      link.setAttribute("sizes", "any");
    } else {
      link.setAttribute("href", link.dataset.defaultHref || "");
      if (link.dataset.defaultType) link.setAttribute("type", link.dataset.defaultType);
      else link.removeAttribute("type");
      if (link.dataset.defaultSizes) link.setAttribute("sizes", link.dataset.defaultSizes);
      else link.removeAttribute("sizes");
    }
  });
}

export function SiteFavicon() {
  useEffect(() => {
    if (cachedFavicon !== undefined) {
      applyFavicon(cachedFavicon);
      return;
    }
    void supabase
      .from("tcg_settings")
      .select("key,value")
      .eq("key", "favicon_url")
      .maybeSingle()
      .then(({ data }) => {
        const raw = data?.value;
        const value = raw ? String(raw).replace(/^"|"$/g, "").trim() : "";
        cachedFavicon = value || null;
        applyFavicon(cachedFavicon);
      });
  }, []);

  return null;
}
