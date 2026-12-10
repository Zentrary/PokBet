"use client";

import { GameTile } from "@/components/game-tile";
import { games } from "@/lib/games";
import { useI18n } from "@/lib/i18n";
import Link from "next/link";
import { ArrowRight, Dices, Gamepad2, Layers, Sparkles, Trophy, Ticket } from "lucide-react";

export function GamesHub() {
  const { lang } = useI18n();
  const th = lang === "th";

  const cardShelf = games.filter((g) => g.category === "cards");
  const slotShelf = games.filter((g) => g.category === "slots");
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
      {/* header — TCG style */}
      <div className="rounded-2xl border border-white/[0.06] bg-[#1e2026] p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-[#33ff88]/10 border border-[#33ff88]/20 px-2.5 py-1 text-[11px] font-bold tracking-widest text-[#33ff88] uppercase">
              <span className="h-2 w-2 rounded-full bg-[#33ff88] animate-pulse" /> {th ? "คาสิโน" : "Casino Lobby"}
            </div>
            <h1 className="mt-3 font-display text-2xl font-black text-white sm:text-3xl">
              {th ? "เกมทั้งหมด" : "All Games"}
            </h1>
            <p className="mt-1.5 max-w-lg text-sm leading-relaxed text-white/45">
              {th ? "เลือกเกมที่ชอบ — ใช้การ์ดหรือพอยต์ก็ได้ เล่นได้ทุกขนาดจอ" : "Pick your game — stake cards or points, perfectly responsive on any screen."}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[
              { label: th ? "ทั้งหมด" : "All", count: games.length },
              { label: th ? "การ์ด" : "Cards", count: cardShelf.length },
              { label: th ? "สล็อต" : "Slots", count: slotShelf.length },
              { label: th ? "พอยต์" : "Points", count: pointShelf.length },
            ].map((c) => (
              <span key={c.label} className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#1e232e] px-3 py-1.5 text-xs font-semibold text-white/60">
                {c.label} <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[11px] font-bold text-white/70">{c.count}</span>
              </span>
            ))}
          </div>
        </div>

        {/* quick category cards — same as home */}
        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {[
            { label: "CASINO", sub: th ? "สล็อต & คาสิโนสด" : "Slots & Live", icon: Dices, href: "/games" },
            { label: "PACKS", sub: th ? "เปิดซอง" : "Pack Opening", icon: Layers, href: "/packs" },
            { label: "POKER", sub: "Texas Hold'em", icon: Gamepad2, href: "/games/pokdeng" },
            { label: "LOTTERY", sub: th ? "หวย" : "Lottery", icon: Ticket, href: "/lottery" },
            { label: "BINGO", sub: "Bingo 75", icon: Sparkles, href: "/games/bingo" },
          ].map((c) => (
            <Link key={c.label} href={c.href} className="flex items-center gap-2.5 rounded-xl border border-white/[0.06] bg-[#1e232e] px-3 py-3 hover:bg-[#252b36] hover:border-white/10 transition">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/5 text-white/60"><c.icon className="h-4 w-4" /></span>
              <div className="min-w-0">
                <div className="text-xs font-black tracking-wider text-white">{c.label}</div>
                <div className="text-[11px] text-white/35 truncate">{c.sub}</div>
              </div>
            </Link>
          ))}
        </div>
      </div>

      {shelf(th ? "เกมการ์ด" : "Card Games", th ? "ใช้การ์ดสะสม" : "Stake your cards", cardShelf, <Layers className="h-4 w-4" />)}
      {shelf(th ? "สล็อต" : "Slots", th ? "หมุนวงล้อ & แจ็คพอต" : "Spin & win", slotShelf, <Sparkles className="h-4 w-4" />)}
      {shelf(th ? "เกมพอยต์" : "Points Games", th ? "ออลดั้งเดิม & คาสิโน" : "Originals & casino", pointShelf, <Dices className="h-4 w-4" />)}
    </div>
  );
}
