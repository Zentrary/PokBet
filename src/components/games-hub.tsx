"use client";

import { GameTile } from "@/components/game-tile";
import { games } from "@/lib/games";
import { useI18n } from "@/lib/i18n";

export function GamesHub() {
  const { t, lang } = useI18n();
  const th = lang === "th";

  const [featured, ...rest] = games;
  const cardShelf = rest.filter((g) => g.category === "cards");
  const slotShelf = rest.filter((g) => g.category === "slots");
  const pointShelf = rest.filter((g) => g.category === "points");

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

      {/* ── slots ───────────────────────────────────────────────────────── */}
      {shelf(th ? "สล็อต" : "Slots", slotShelf)}

      {/* ── points games ─────────────────────────────────────────────────── */}
      {shelf(
        th ? "เกมพอยต์" : "Points games",
        pointShelf,
      )}

    </div>
  );
}
