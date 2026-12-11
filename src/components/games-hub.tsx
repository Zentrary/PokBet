"use client";

import Image from "next/image";
import { GameTile } from "@/components/game-tile";
import { DEMO_SLOTS } from "@/lib/demo-slots";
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
      {/* Separate shelf for the partner demo catalogue — its own banner and its own lobby
          (/games/demo-slots); these tiles never join the in-house slot shelf above. */}
      {slotsVisible && (
        <section className="mt-8 sm:mt-10">
          <Link
            href="/games/demo-slots"
            className="block rounded-2xl border border-[#33ff88]/25 bg-gradient-to-br from-[#12233a] to-[#0b1526] p-4 transition hover:border-[#33ff88]/60 sm:p-5"
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-[15px] font-extrabold text-white sm:text-lg">
                  {th ? "สล็อตเดโม · ค่ายพันธมิตร" : "Demo slots · partner providers"}
                </h2>
                <p className="mt-0.5 text-xs text-white/40">
                  {th
                    ? "100 เกมทดลองเล่นฟรีจาก PG Soft, Pragmatic Play, JILI และ BGaming · เล่นในเว็บ ไม่ใช้พอยต์"
                    : "100 free demo games from PG Soft, Pragmatic Play, JILI & BGaming · played in-site, no points"}
                </p>
              </div>
              <span className="flex shrink-0 items-center gap-1 text-xs font-bold text-[#33ff88]">
                {th ? "ดูทั้งหมด" : "View all"} <ArrowRight className="h-3 w-3" />
              </span>
            </div>
            <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-8">
              {DEMO_SLOTS.slice(0, 8).map((slot) => (
                <span
                  key={slot.id}
                  className="relative aspect-[4/3] overflow-hidden rounded-lg border border-white/10"
                >
                  <Image
                    src={slot.image}
                    alt={slot.name}
                    fill
                    sizes="(max-width: 640px) 22vw, 11vw"
                    loading="lazy"
                    className="object-cover"
                  />
                </span>
              ))}
            </div>
          </Link>
        </section>
      )}
    </div>
  );
}
