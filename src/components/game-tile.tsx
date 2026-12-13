"use client";

import Link from "next/link";
import { ArrowUpRight, Flame, Play, Sparkles } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { GameEntry } from "@/lib/games";
import { gameTitle } from "@/lib/game-labels";
import { rememberGame } from "@/lib/recent-games";
import { cn } from "@/lib/utils";

const ACCENT: Record<GameEntry["accent"], string> = {
  violet: "124, 92, 255",
  gold: "51, 255, 136",
  cyan: "94, 233, 255",
  pink: "255, 107, 157",
};

/**
 * Lobby tile.
 *
 * Owner's rule from the previous pass still holds: a cover, its name, and a Play affordance —
 * no duplicate category line and no marketing paragraph. What changed in this pass is the art
 * direction around that rule: a single graded frame, an accent wash taken from the game, a
 * consistent badge set (HOT / NEW / DEMO), and a 44px-tall target on touch.
 */
export function GameTile({
  game,
  className,
  title,
  badge,
}: {
  game: GameEntry;
  className?: string;
  /** Optional override; the shared label map is used when this is absent. */
  title?: string;
  badge?: "hot" | "new" | null;
}) {
  const { lang } = useI18n();
  const th = lang === "th";
  const label = title ?? gameTitle(game.id, th);
  const accent = ACCENT[game.accent];

  return (
    <Link
      href={game.href}
      aria-label={`${label} — ${th ? "เล่น" : "play"}`}
      onClick={() => rememberGame(game.id)}
      className={cn("gh-tile group", className)}
      style={{ ["--gh-accent" as string]: accent }}
    >
      <div className="gh-tile__cover">
        {/* The covers were shot for a dark room; a light CSS grade keeps the artwork readable
            in daylight without re-exporting 43 images. */}
        <img src={game.image} alt="" loading="lazy" className="gh-tile__img" style={{ objectPosition: game.focus }} />
        <span className="gh-tile__tint" aria-hidden />
        <span className="gh-tile__scrim" aria-hidden />
        <span className="gh-tile__frame" aria-hidden />

        {badge === "hot" && (
          <span className="gh-badge gh-badge--hot">
            <Flame className="h-2.5 w-2.5" /> HOT
          </span>
        )}
        {badge === "new" && (
          <span className="gh-badge gh-badge--new">
            <Sparkles className="h-2.5 w-2.5" /> NEW
          </span>
        )}
        {game.demoOnly && !badge && <span className="gh-badge gh-badge--demo">{th ? "ทดลอง" : "DEMO"}</span>}

        <span className="gh-tile__play">
          <Play className="h-3 w-3" /> {th ? "เล่น" : "Play"}
        </span>
        <h3 className="gh-tile__name">{label}</h3>
      </div>
      <div className="gh-tile__foot">
        <span className="gh-tile__label">{th ? "เล่นเลย" : "Play now"}</span>
        <span className="gh-tile__arrow" aria-hidden>
          <ArrowUpRight className="h-3.5 w-3.5" />
        </span>
      </div>
    </Link>
  );
}
