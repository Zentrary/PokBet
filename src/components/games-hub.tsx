"use client";

import { useEffect, useState } from "react";
import { Dices, Flame, Layers, Search, X } from "lucide-react";
import { GameTile } from "@/components/game-tile";
import { games, type GameEntry } from "@/lib/games";
import { gameTitle } from "@/lib/game-labels";
import { useI18n } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { withTimeout } from "@/lib/with-timeout";

/**
 * The lobby must not wait on the back office. If this read is slow or fails, every tile stays
 * visible — hiding games on a failed flag read is how a working lobby looks broken.
 */
const FLAGS_DEADLINE_MS = 8_000;

/**
 * Casino lobby.
 *
 * Design pass (2026-12-13): a 43-tile shelf needs hierarchy, otherwise it reads as a wall.
 *  - no featured banner: the page opens on the category chips, so the first game row is visible
 *    on a phone without scrolling (owner feedback: the hero pushed the list below the fold)
 *  - category chips + a search box that actually filter (43 tiles is past the point where
 *    scanning beats typing)
 *  - every section is a top-to-bottom grid at all widths (no sideways shelf to swipe through)
 *  - one badge set only (HOT / NEW / DEMO) instead of a different colour per game
 */
const CASINO_IDS = new Set([
  "roulette",
  "sicbo",
  "updown",
  "pokdeng",
  "videopoker",
  "bingo",
  "fishing",
  "baccarat",
  "fantan",
  "horseracing",
  "fpc",
  "hilothai",
  "shell",
  "craps",
  "penalty",
]);

/** Games that deserve a "hot" badge: the ones the lobby's own ordering already pushes first. */
const HOT_IDS = new Set(["crash", "mines", "plinko", "chicken", "tower", "blackjack"]);
/** Recently added routes — enough for a badge, not enough to turn the shelf into confetti. */
const NEW_IDS = new Set(["penalty", "craps", "shell", "hilothai", "fpc", "tome", "rps", "packs"]);

type Filter = "all" | "cards" | "points" | "casino";

export function GamesHub() {
  const { lang } = useI18n();
  const th = lang === "th";
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const titleOf = (game: GameEntry) => gameTitle(game.id, th);

  /**
   * Only games that passed the back-office test arena are listed.
   *
   * `tcg_public_game_flags()` returns the boolean `*_enabled` state of every game (a game with no
   * row stays visible), so "ถอดออกจากเว็บ" in the arena hides the tile on the next load instead of
   * leaving a game that plays but is not finished in front of players.
   */
  const [offGames, setOffGames] = useState<Record<string, boolean>>({});
  useEffect(() => {
    let alive = true;
    void withTimeout(supabase.rpc("tcg_public_game_flags"), FLAGS_DEADLINE_MS)
      .then(({ data }) => {
        if (!alive || !data) return;
        const flags = data as Record<string, boolean>;
        const off: Record<string, boolean> = {};
        Object.keys(flags).forEach((id) => {
          if (flags[id] === false) off[id] = true;
        });
        setOffGames(off);
      })
      .catch(() => {
        // Nothing to do: an unknown flag set means "show everything", which is `offGames` as-is.
      });
    return () => {
      alive = false;
    };
  }, []);

  const playable = games.filter((game) => !offGames[game.id]);

  // 43 items: filtering inline is cheaper than the bookkeeping a memo would add (and keeps the
  // React Compiler able to prove the value is fresh when the language switches).
  const q = query.trim().toLowerCase();
  const matches = playable.filter((game) => {
    if (filter === "cards" && game.category !== "cards") return false;
    if (filter === "points" && game.category !== "points") return false;
    if (filter === "casino" && !CASINO_IDS.has(game.id)) return false;
    if (!q) return true;
    return (
      gameTitle(game.id, th).toLowerCase().includes(q) ||
      gameTitle(game.id, false).toLowerCase().includes(q) ||
      game.id.includes(q)
    );
  });

  const cardShelf = matches.filter((g) => g.category === "cards");
  const pointShelf = matches.filter((g) => g.category === "points");
  const searching = query.trim().length > 0 || filter !== "all";

  const shelf = (title: string, subtitle: string, list: GameEntry[], icon: React.ReactNode) =>
    list.length > 0 && (
      <section className="mt-7 sm:mt-9">
        <div className="flex items-end justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="gh-shelf__icon">{icon}</span>
            <div>
              <h2 className="font-display text-[15px] font-extrabold text-white sm:text-lg">{title}</h2>
              <p className="text-xs text-white/55">
                {subtitle} · {list.length} {th ? "เกม" : "games"}
              </p>
            </div>
          </div>
          <span className="text-[11px] font-semibold tabular-nums text-white/35">{list.length}</span>
        </div>
        <div className="gh-shelf mt-3">
          {list.map((game) => (
            <GameTile
              key={game.id}
              game={game}
              title={titleOf(game)}
              badge={HOT_IDS.has(game.id) ? "hot" : NEW_IDS.has(game.id) ? "new" : null}
              className="gh-shelf__item"
            />
          ))}
        </div>
      </section>
    );

  return (
    <div className="mx-auto w-full max-w-[1280px] px-3 py-5 sm:px-4 sm:py-7 lg:px-6">
      {/* Page title only — the featured banner that used to sit here pushed the first game
          row below the fold, so the lobby opens straight onto the category chips. */}
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-black leading-tight text-white sm:text-2xl">
            {th ? "รวมเกม" : "All games"}
          </h1>
          <p className="mt-0.5 text-[12px] text-white/45">
            {th ? `${games.length} เกม` : `${games.length} games`}
          </p>
        </div>
      </div>

      {/* ---- filters + search --------------------------------------------------------- */}
      <div className="gh-tools">
        <div className="gh-chips" role="group" aria-label={th ? "หมวดเกม" : "Game categories"}>
          {(
            [
              { id: "all", th: "ทั้งหมด", en: "All" },
              { id: "points", th: "พอยต์", en: "Points" },
              { id: "casino", th: "คาสิโน", en: "Casino" },
              { id: "cards", th: "เกมการ์ด", en: "Cards" },
            ] as { id: Filter; th: string; en: string }[]
          ).map((chip) => (
            <button
              key={chip.id}
              type="button"
              aria-pressed={filter === chip.id}
              onClick={() => setFilter(chip.id)}
              className={cn("gh-chip", filter === chip.id && "is-active")}
            >
              {th ? chip.th : chip.en}
              <span className="gh-chip__count">{countFor(chip.id, playable)}</span>
            </button>
          ))}
        </div>
        <label className="gh-search">
          <Search className="h-4 w-4 shrink-0 text-white/35" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={th ? "ค้นหาเกม…" : "Search games…"}
            aria-label={th ? "ค้นหาเกม" : "Search games"}
            inputMode="search"
          />
          {query && (
            <button type="button" onClick={() => setQuery("")} aria-label={th ? "ล้างคำค้นหา" : "Clear search"} className="gh-search__clear">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </label>
      </div>

      {searching && (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2">
          <span className="text-xs text-white/50">
            {th ? "พบ" : "Found"} <span className="font-mono font-bold text-white">{matches.length}</span> {th ? "เกม" : "games"}
          </span>
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setFilter("all");
            }}
            className="text-xs font-semibold text-[#8ff3bd] underline underline-offset-2"
          >
            {th ? "ล้างตัวกรอง" : "Reset"}
          </button>
        </div>
      )}

      {matches.length === 0 ? (
        <div className="mt-10 flex flex-col items-center rounded-2xl border border-dashed border-white/10 px-6 py-14 text-center">
          <Search className="h-7 w-7 text-white/15" />
          <p className="mt-3 text-sm font-semibold text-white/70">{th ? "ไม่พบเกมที่ค้นหา" : "No games match"}</p>
          <p className="mt-1 text-xs text-white/40">{th ? "ลองพิมพ์ชื่อเกมสั้นลง หรือเลือกหมวดอื่น" : "Try a shorter name or another category."}</p>
        </div>
      ) : (
        <>
          {shelf(th ? "เกมการ์ด" : "Card Games", th ? "ใช้การ์ดสะสม" : "Stake your cards", cardShelf, <Layers className="h-4 w-4" />)}
          {shelf(th ? "เกมพอยต์" : "Points Games", th ? "ออริจินัล & คาสิโน" : "Originals & casino", pointShelf, <Dices className="h-4 w-4" />)}
        </>
      )}

      <p className="mt-8 flex items-center gap-1.5 text-[11.5px] text-white/50">
        <Flame className="h-3 w-3" />
        {th
          ? "เกมทุกเกมใช้ระบบสุ่มที่ตรวจสอบได้ เล่นอย่างมีสติ 18+"
          : "Every game is provably fair. Play responsibly, 18+."}
      </p>
    </div>
  );
}

function countFor(filter: Filter, list: GameEntry[]) {
  if (filter === "all") return list.length;
  if (filter === "cards") return list.filter((g) => g.category === "cards").length;
  if (filter === "casino") return list.filter((g) => CASINO_IDS.has(g.id)).length;
  return list.filter((g) => g.category === "points").length;
}
