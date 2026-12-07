"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUpRight, Boxes, Coins } from "lucide-react";
import { GameTile } from "@/components/game-tile";
import { games } from "@/lib/games";
import { useI18n } from "@/lib/i18n";
import { boxName } from "@/lib/lootbox-name";
import { supabase } from "@/lib/supabase";
import { fmt } from "@/lib/utils";

type HubBox = {
  id: string;
  slug: string;
  name: string;
  name_th?: string | null;
  name_en?: string | null;
  image_url: string;
  price_points: number;
};

/**
 * A loot box is a game of its own: cover, name, price, straight to its page.
 *
 * CHANGED (Round 70): the tile used to be a bare picture with a small arrow in the top-right
 * corner, which made the loot box shelf look like a gallery next to the other games. It now
 * follows the lobby's own tile language — title, one line of copy, and the same white
 * "play" pill sitting bottom-left, so every game on the page is entered the same way.
 */
function BoxTile({ box, th }: { box: HubBox; th: boolean }) {
  return (
    <Link
      href={`/games/lootbox/${box.slug}`}
      aria-label={boxName(box, th)}
      className="group relative isolate block aspect-[16/10] overflow-hidden rounded-2xl bg-[#0d1017] transition-shadow duration-500 hover:shadow-[0_0_60px_-18px_#7c5cffaa]"
    >
      {box.image_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={box.image_url}
          alt=""
          className="absolute inset-0 h-full w-full object-cover transition duration-700 ease-out group-hover:scale-[1.04]"
          loading="lazy"
          draggable={false}
        />
      ) : (
        <div className="absolute inset-0 bg-[#191c21]" />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/50 to-ink/10" />
      <div className="absolute inset-0 hidden bg-gradient-to-r from-ink via-ink/65 to-transparent sm:block" />
      <div className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-inset ring-white/10 group-hover:ring-white/20" />

      <div className="relative flex h-full flex-col justify-end p-5 sm:p-7">
        <div className="max-w-[19rem] sm:max-w-sm">
          {/* CHANGED (Round 71): the "กล่องสุ่ม · เปิดเคส" eyebrow was removed — every other
              game tile starts straight at its title, so the box shelf looked like a different
              kind of card sitting next to them. */}
          <h3 className="font-display text-xl font-extrabold leading-tight text-white sm:text-2xl lg:text-3xl">
            {boxName(box, th)}
          </h3>
          <p className="mt-1.5 flex items-center gap-1.5 text-xs leading-5 text-white/45 sm:text-sm">
            <Coins className="h-3.5 w-3.5 shrink-0 text-gold" />
            {th ? "เปิดกล่องละ" : "Open for"}{" "}
            <span className="font-mono font-bold tabular-nums text-gold">{fmt(Number(box.price_points))}</span>{" "}
            {th ? "พอยต์" : "points"}
          </p>
          <span className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-bold text-ink transition group-hover:bg-gold group-hover:text-[#1a1408]">
            {th ? "เล่นเลย" : "Play now"}
            <ArrowUpRight className="h-3.5 w-3.5" />
          </span>
        </div>
      </div>
    </Link>
  );
}

/**
 * Game lobby.
 *
 * Layout intent: the card games lead — the featured banner (card upgrade) over a
 * shelf for the other card-staked games — and the points games get their own
 * shelf below, so "what do I stake with?" is answered by where a game sits.
 * Everything is static markup + CSS — no data fetch, no effects — so the lobby
 * paints immediately and the game routes stay the only interactive part.
 */
export function GamesHub() {
  const { t, lang } = useI18n();
  const th = lang === "th";

  const [featured, ...rest] = games;
  const cardShelf = rest.filter((g) => g.category === "cards");
  const pointShelf = rest.filter((g) => g.category === "points");

  // Every live loot box is its own game tile (admin-created boxes land here
  // automatically — no catalogue entry, no deploy).
  const [hubBoxes, setHubBoxes] = useState<HubBox[]>([]);
  useEffect(() => {
    void supabase
      .from("tcg_loot_boxes")
      .select("id,slug,name,name_th,name_en,image_url,price_points")
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true })
      .then(({ data }) => setHubBoxes((data as HubBox[] | null) ?? []));
  }, []);

  const shelf = (title: string, list: typeof rest, withHeading = true) =>
    list.length > 0 && (
      <>
        {withHeading && (
          <div className="mt-10 flex items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-extrabold leading-none">{title}</h2>
            </div>
            <span className="text-[12px] font-medium text-white/25">{list.length}</span>
          </div>
        )}

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((game) => (
            <GameTile key={game.id} game={game} className="aspect-[16/10]" />
          ))}
        </div>
      </>
    );

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
      {/* ── header ───────────────────────────────────────────────────────── */}
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div>
          <div className="text-[12px] font-semibold uppercase tracking-[0.2em] text-white/35">
            {t("games.hub.kicker")}
          </div>
          <h1 className="text-fluid-h2 mt-2 font-display font-extrabold leading-none">
            {t("games.hub.title")}
          </h1>
        </div>
        <p className="max-w-xs text-sm leading-6 text-white/40 sm:text-right">{t("games.hub.sub")}</p>
      </header>

      {/* ── card games: the featured banner + the rest of the card shelf ── */}
      <div className="mt-8 flex items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-extrabold leading-none">{th ? "เกมการ์ด" : "Card games"}</h2>
        </div>
        <span className="text-[12px] font-medium text-white/25">{cardShelf.length + 1}</span>
      </div>

      {/* Card Upgrade used to get an oversized featured banner; the owner
          asked for one uniform tile size across the whole lobby. */}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {[featured, ...cardShelf].map((game) => (
          <GameTile key={game.id} game={game} className="aspect-[16/10]" />
        ))}
      </div>

      {/* CHANGED: the slots shelf was removed with both slot cabinets. */}

      {/* ── points games ─────────────────────────────────────────────────── */}
      {shelf(
        th ? "เกมพอยต์" : "Points games",
        pointShelf,
      )}

      {/* Loot boxes used to be listed here as their own shelf. They are a
          separate hall now (/lootbox) with its own door in the main nav, so the
          lobby only carries the link and stays a shelf of card games. */}
      {hubBoxes.length > 0 && (
        <Link
          href="/lootbox"
          className="group mt-10 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/[0.08] bg-gradient-to-r from-[#16121f] to-[#0f1116] px-5 py-4 transition hover:border-violet-300/30"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-violet-300/25 bg-violet-300/10 text-violet-200">
              <Boxes className="h-5 w-5" />
            </span>
            <div>
              <div className="font-display text-sm font-extrabold text-white">
                {th ? "กล่องสุ่ม" : "Loot boxes"}
              </div>
              <div className="mt-0.5 text-xs text-white/40">
                {th
                  ? `${hubBoxes.length} กล่อง เปิดด้วยพอยต์ แลกคืนได้ทันที`
                  : `${hubBoxes.length} boxes — open with points, sell back any time`}
              </div>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-bold text-ink transition group-hover:bg-gold group-hover:text-[#1a1408]">
            {th ? "เข้าหน้ากล่องสุ่ม" : "Open the hall"}
            <ArrowUpRight className="h-3.5 w-3.5" />
          </span>
        </Link>
      )}
    </div>
  );
}
