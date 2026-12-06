"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUpRight, Coins } from "lucide-react";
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
 * follows the lobby's own tile language — title, one line of copy, and the same paper
 * "play" pill sitting bottom-left, so every game on the page is entered the same way.
 */
function BoxTile({ box, th }: { box: HubBox; th: boolean }) {
  return (
    <Link
      href={`/games/lootbox/${box.slug}`}
      aria-label={boxName(box, th)}
      className="group relative isolate block aspect-[16/10] overflow-hidden rounded-[18px] border border-[rgba(234,217,176,0.12)] bg-surface transition duration-300 hover:-translate-y-1 hover:border-gold/45 hover:shadow-[6px_6px_0_rgba(224,168,46,0.32)]"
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
        <div className="absolute inset-0 bg-surface2" />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/50 to-ink/10" />
      <div className="absolute inset-0 hidden bg-gradient-to-r from-ink via-ink/70 to-transparent sm:block" />
      <div className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-inset ring-white/10 group-hover:ring-white/20" />

      <div className="relative flex h-full flex-col justify-end p-5 sm:p-7">
        <div className="max-w-[19rem] sm:max-w-sm">
          {/* CHANGED (Round 71): the "กล่องสุ่ม · เปิดเคส" eyebrow was removed — every other
              game tile starts straight at its title, so the box shelf looked like a different
              kind of card sitting next to them. */}
          <h3 className="font-display text-xl font-extrabold leading-tight text-paper sm:text-2xl lg:text-3xl">
            {boxName(box, th)}
          </h3>
          <p className="mt-1.5 flex items-center gap-1.5 text-xs leading-5 text-muted sm:text-sm">
            <Coins className="h-3.5 w-3.5 shrink-0 text-gold" />
            {th ? "เปิดกล่องละ" : "Open for"}{" "}
            <span className="font-mono font-bold tabular-nums text-gold">{fmt(Number(box.price_points))}</span>{" "}
            {th ? "พอยต์" : "points"}
          </p>
          <span className="mt-3 inline-flex items-center gap-1.5 rounded-[10px] bg-paper px-3.5 py-2 text-xs font-bold text-ink transition group-hover:bg-gold group-hover:text-[#1a1408]">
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
              <h2 className="font-display text-lg font-extrabold leading-none text-paper">{title}</h2>
            </div>
            <span className="text-[11px] font-medium text-muted/60">{list.length}</span>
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
          <div className="eyebrow">{t("games.hub.kicker")}</div>
          <h1 className="mt-2 font-display text-3xl font-extrabold leading-none sm:text-4xl">
            {t("games.hub.title")}
          </h1>
        </div>
        <p className="max-w-xs text-sm leading-6 text-muted sm:text-right">{t("games.hub.sub")}</p>
      </header>

      {/* ── card games: the featured banner + the rest of the card shelf ── */}
      <div className="mt-8 flex items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-extrabold leading-none text-paper">{th ? "เกมการ์ด" : "Card games"}</h2>
        </div>
        <span className="text-[11px] font-medium text-muted/60">{cardShelf.length + 1}</span>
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

      {/* ── loot boxes: one tile per box, straight from the database ── */}
      {hubBoxes.length > 0 && (
        <>
          <div className="mt-10 flex items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-extrabold leading-none text-paper">{th ? "กล่องสุ่ม" : "Loot boxes"}</h2>
            </div>
            <span className="text-[11px] font-medium text-muted/60">{hubBoxes.length}</span>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {hubBoxes.map((box) => (
              <BoxTile key={box.id} box={box} th={th} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
