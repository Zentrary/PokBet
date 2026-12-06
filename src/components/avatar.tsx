"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/**
 * One avatar for the whole site.
 *
 * The rule is simple: a member either has a photo of their own, or they get the
 * store's designed blank plate. Display-name initials are never drawn — they are
 * a different "person" for every page (leaderboard shows `N`, the profile page
 * shows `N`, the admin table shows `NA`) and they look like a crash, not a design.
 *
 * `public/avatars/blank.webp` is a 256×256 warm-ink plate with a slate bust and a
 * hairline gold ring; it reads as "photo not uploaded yet", the same way a
 * marketplace shows a grey silhouette. New sign-ups get the same path written to
 * `tcg_profiles.avatar_url` by `tcg_handle_new_user()`, so the DB and the UI agree.
 */

export const BLANK_AVATAR = "/avatars/blank.webp";

type Props = {
  src?: string | null;
  /** display name / username — kept for the accessible label only, never drawn */
  name?: string | null;
  size?: number;
  className?: string;
  /** square plate instead of a circle (used in dense admin tables) */
  shape?: "circle" | "rounded";
  ring?: boolean;
  /** called when the provided URL fails — the frame falls back to the blank plate */
  onError?: () => void;
};

export function Avatar({ src, name, size = 36, className, shape = "circle", ring = true, onError }: Props) {
  const [broken, setBroken] = useState(false);
  const url = src && src.trim() ? src.trim() : BLANK_AVATAR;
  const isBlank = url === BLANK_AVATAR || broken;
  const resolved = broken ? BLANK_AVATAR : url;
  const label = name?.trim() ? name.trim() : "avatar";

  return (
    /* next/image needs remotePatterns for arbitrary avatar hosts, and avatars are
       uploaded URLs; a plain img with fixed width/height avoids layout shift. */
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={resolved}
      alt={label}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      onError={() => {
        setBroken(true);
        onError?.();
      }}
      className={cn(
        "shrink-0 bg-[#1E1A16] object-cover",
        shape === "circle" ? "rounded-full" : "rounded-[10px]",
        ring && "border border-hairline",
        isBlank && "opacity-95",
        className,
      )}
      style={{ height: size, width: size }}
    />
  );
}
