"use client";

import { useSyncExternalStore, useState } from "react";
import Link from "next/link";
import { ArrowRight, Clock3, Dices, Flame, Layers, Search, Sparkles, X } from "lucide-react";
import { GameTile } from "@/components/game-tile";
import { games, type GameEntry } from "@/lib/games";
import { clearRecentGames, getRecentServerSnapshot, getRecentSnapshot, rememberGame, subscribeRecent } from "@/lib/recent-games";
import { gameTitle } from "@/lib/game-labels";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/**
 * Casino lobby.
 *
 * Design pass (2026-12-13): a 43-tile shelf needs hierarchy, otherwise it reads as a wall.
 *  - one featured game with its own banner, the only "hero" on the page
 *  - category chips + a search box that actually filter (43 tiles is past the point where
 *    scanning beats typing)
 *  - a horizontal, snapping shelf on phones (thumb-friendly) and a grid on desktop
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
  // localStorage is an external store: the server snapshot is empty and the client one arrives
  // after hydration, so the shelf can never disagree with the server HTML.
  const recent = useSyncExternalStore(subscribeRecent, getRecentSnapshot, getRecentServerSnapshot);

  const featured = games.find((g) => g.id === "chicken") ?? games[0];

  const titleOf = (game: GameEntry) => gameTitle(game.id, th);

  // 43 items: filtering inline is cheaper than the bookkeeping a memo would add (and keeps the
  // React Compiler able to prove the value is fresh when the language switches).
  const q = query.trim().toLowerCase();
  const matches = games.filter((game) => {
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

  // Most recent first, unknown ids dropped (a game can be retired between visits).
  const recentGames = recent
    .map((id) => games.find((game) => game.id === id))
    .filter((game): game is GameEntry => Boolean(game))
    .slice(0, 8);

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
          <span className="hidden items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-white/40 sm:flex">
            {th ? "เลื่อนดูทั้งหมด" : "Scroll"} <ArrowRight className="h-3 w-3" />
          </span>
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
      {/* ---- featured banner: the only hero on the page -------------------------------- */}
      <section className="gh-hero" aria-labelledby="gh-featured-title">
        <img src={featured.image} alt="" className="gh-hero__img" fetchPriority="high" />
        <div className="gh-hero__veil" aria-hidden />
        <div className="relative z-10 flex flex-col gap-3 p-4 sm:p-7 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-xl">
            <span className="gh-eyebrow">
              <Sparkles className="h-3.5 w-3.5" />
              {th ? "เกมแนะนำ · ออริจินัล" : "FEATURED · ORIGINAL"}
            </span>
            <h1 id="gh-featured-title" className="mt-2 font-display text-2xl font-black leading-[1.05] text-white sm:mt-2.5 sm:text-4xl">
              {titleOf(featured)}
            </h1>
            <p className="mt-1.5 max-w-md text-[12.5px] leading-5 text-white/65 sm:mt-2 sm:text-[13px] sm:leading-6">
              {th
                ? "พาไก่ข้ามถนน 20 ก้าว เลือกเลนให้ดี มีรถซ่อนอยู่หนึ่งเลนทุกก้าว ถอนเงินได้ทุกเมื่อก่อนจะโดนทับ"
                : "Walk the chick across 20 steps. One lane hides a car on every step — cash out before it lands."}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <Link href={featured.href} className="gh-play" onClick={() => rememberGame(featured.id)}>
                {th ? "เล่นเลย" : "Play now"} <ArrowRight className="h-4 w-4" />
              </Link>
              <Link href="/games/demo-slots" className="gh-play gh-play--ghost">
                {th ? "ดูสล็อตตัวอย่าง" : "Demo slots"}
              </Link>
            </div>
          </div>
          <dl className="gh-hero__stats max-sm:hidden">
            {[
              { label: th ? "ก้าวสูงสุด" : "Max steps", value: "20" },
              { label: th ? "ตัวคูณ" : "Max win", value: "×5,000" },
              { label: th ? "โหมด" : "Mode", value: th ? "เดโม / จริง" : "Demo + real" },
            ].map((s) => (
              <div key={s.label}>
                <dt>{s.label}</dt>
                <dd>{s.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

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
              <span className="gh-chip__count">{countFor(chip.id)}</span>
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
          {!searching && recentGames.length > 0 && (
            <section className="mt-7 sm:mt-9" aria-labelledby="gh-recent-title">
              <div className="flex items-end justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="gh-shelf__icon"><Clock3 className="h-4 w-4" /></span>
                  <div>
                    <h2 id="gh-recent-title" className="font-display text-[15px] font-extrabold text-white sm:text-lg">
                      {th ? "เล่นล่าสุด" : "Recently played"}
                    </h2>
                    <p className="text-xs text-white/55">{th ? "กลับไปเล่นต่อได้ทันที" : "Jump straight back in"}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={clearRecentGames}
                  className="rounded-lg border border-white/10 px-2.5 py-1 text-[11px] font-semibold text-white/45 transition hover:border-white/25 hover:text-white"
                >
                  {th ? "ล้าง" : "Clear"}
                </button>
              </div>
              <div className="gh-shelf mt-3">
                {recentGames.map((game) => (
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
          )}
          {shelf(th ? "เกมการ์ด" : "Card Games", th ? "ใช้การ์ดสะสม" : "Stake your cards", cardShelf, <Layers className="h-4 w-4" />)}
          {shelf(th ? "เกมพอยต์" : "Points Games", th ? "ออริจินัล & คาสิโน" : "Originals & casino", pointShelf, <Dices className="h-4 w-4" />)}
        </>
      )}

      <p className="mt-8 flex items-center gap-1.5 text-[11.5px] text-white/50">
        <Flame className="h-3 w-3" />
        {th
          ? "เกมทุกเกมใช้ระบบสุ่มที่ตรวจสอบได้ · เล่นอย่างมีสติ · 18+"
          : "Every game is provably fair · play responsibly · 18+"}
      </p>
    </div>
  );
}

function countFor(filter: Filter) {
  if (filter === "all") return games.length;
  if (filter === "cards") return games.filter((g) => g.category === "cards").length;
  if (filter === "casino") return games.filter((g) => CASINO_IDS.has(g.id)).length;
  return games.filter((g) => g.category === "points").length;
}
