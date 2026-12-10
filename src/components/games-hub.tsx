"use client";

import { GameTile } from "@/components/game-tile";
import { games } from "@/lib/games";
import { useI18n } from "@/lib/i18n";
import { useSlotsVisible } from "@/lib/slot-visibility";
import Link from "next/link";
import { ArrowRight, Dices, Layers, Sparkles } from "lucide-react";

export function GamesHub() {
  const { lang } = useI18n();
  const th = lang === "th";
  // The slot shelf is switched from Admin → Games. Hidden means hidden — the games themselves stay
  // in the codebase, the route gate refuses to mount them, and nothing is deleted.
  const { visible: slotsVisible } = useSlotsVisible();

  const cardShelf = games.filter((g) => g.category === "cards");
  const slotShelf = slotsVisible ? games.filter((g) => g.category === "slots") : [];
  const pointShelf = games.filter((g) => g.category === "points");

  const shelf = (title: string, subtitle: string, list: typeof games, icon: React.ReactNode) => (
    list.length > 0 && (
      <section className="mt-6 sm:mt-8">
        <div className="flex items-end justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/5 text-white/70">{icon}</span>
            <div>
              <h2 className="font-display text-[15px] font-extrabold text-white sm:text-lg">{title}</h2>
              <p className="text-xs text-white/30">{subtitle} · {list.length} {th ? "เกม" : "games"}</p>
            </div>
          </div>
          <Link href="/games" className="hidden sm:flex items-center gap-1 text-xs font-bold text-white/30 hover:text-white">View all <ArrowRight className="h-3 w-3" /></Link>
        </div>
        <div className="mt-3 grid gap-2 sm:gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {list.map((game) => (
            <GameTile key={game.id} game={game} />
          ))}
        </div>
      </section>
    )
  );

  return (
    <div className="mx-auto w-full max-w-[1280px] px-3 py-6 sm:px-4 lg:px-6 sm:py-8">
      {shelf(th ? "เกมการ์ด" : "Card Games", th ? "ใช้การ์ดสะสม" : "Stake your cards", cardShelf, <Layers className="h-4 w-4" />)}
      {shelf(th ? "สล็อต" : "Slots", th ? "หมุนวงล้อ & แจ็คพอต" : "Spin & win", slotShelf, <Sparkles className="h-4 w-4" />)}
      {shelf(th ? "เกมพอยต์" : "Points Games", th ? "ออลดั้งเดิม & คาสิโน" : "Originals & casino", pointShelf, <Dices className="h-4 w-4" />)}
    </div>
  );
}
