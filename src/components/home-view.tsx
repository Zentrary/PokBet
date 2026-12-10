"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { PointerEvent } from "react";
import { ArrowRight, Coins, Crown, Gamepad2, Dices, Trophy, Swords, Flag, Ticket, TrendingUp, CircleDot, Package, ShieldCheck, Zap, Search, Star, Layers } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useI18n } from "@/lib/i18n";
import { Button, Skeleton } from "@/components/ui";
import { PackCard, type PackRow, toCover } from "@/components/pack-card";
import { PackCover } from "@/components/pack-cover";
import { LiveTicker, type Hit as LiveHit } from "@/components/ticker";
import { games } from "@/lib/games";
import { fmt } from "@/lib/utils";

const REST_TILT = "rotateY(-14deg) rotateX(6deg) rotate(-2deg)";

export default function HomeView({
  initialPacks = null,
  initialStats = null,
  initialHits = null,
}: {
  initialPacks?: PackRow[] | null;
  initialStats?: { packs: number; cards: number; sets: number } | null;
  initialHits?: LiveHit[] | null;
}) {
  const { t, lang } = useI18n();
  const [packs, setPacks] = useState<PackRow[] | null>(initialPacks);
  const [stats, setStats] = useState({
    packs: initialStats?.packs ?? 0,
    cards: initialStats?.cards ?? 0,
    sets: initialStats?.sets ?? 0,
  });
  const [tilt, setTilt] = useState(REST_TILT);

  useEffect(() => {
    const load = async () => {
      const { data } = await supabase
        .from("tcg_v_packs")
        .select("id,slug,name,name_en,price_points,cards_per_pack,status,cover_mode,cover_url,set_logo,set_symbol,hero_image,hero_name,series_name,release_date,is_featured,sort_order")
        .eq("status", "active")
        .order("is_featured", { ascending: false })
        .order("release_date", { ascending: false, nullsFirst: false })
        .limit(60);
      if (data && data.length) setPacks(data as PackRow[]);
      const { data: s } = await supabase.rpc("tcg_public_stats");
      if (s) setStats({ packs: Number(s.packs ?? 0), cards: Number(s.cards ?? 0), sets: Number(s.sets ?? 0) });
    };
    void load();
  }, []);

  const featured = useMemo(() => {
    if (!packs) return [];
    const pinned = packs.filter((p) => p.is_featured);
    const rest = packs.filter((p) => !p.is_featured);
    return [...pinned, ...rest].slice(0, 8);
  }, [packs]);

  const spotlight = featured[0] ?? packs?.[0] ?? null;

  const onTilt = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    setTilt(`rotateY(${(-14 + px * 16).toFixed(2)}deg) rotateX(${(6 - py * 12).toFixed(2)}deg) rotate(-2deg)`);
  };

  const th = lang === "th";
  // pick bc originals — first 8 points games + crash etc for demo
  const bcOriginals = useMemo(() => games.filter((g) => ["crash", "mines", "plinko", "limbo", "dice", "wheel", "keno", "hilo", "tower", "blackjack", "coinflip", "baccarat"].includes(g.id)).slice(0, 8), []);

  return (
    <div className="mx-auto max-w-[1280px] px-3 sm:px-4 lg:px-6">
      {/* HERO BANNER — BC.GAME style */}
      <section className="mt-3 sm:mt-4">
        <div className="relative overflow-hidden rounded-[16px] sm:rounded-[20px] border border-white/[0.06] bg-[#23262f] sm:bg-[#252830]">
          <div className="grid lg:grid-cols-[420px_1fr] xl:grid-cols-[460px_1fr]">
            {/* Left — text + CTA */}
            <div className="relative p-5 sm:p-7 lg:p-8 flex flex-col justify-center">
              {/* big B watermark left */}
              <div className="pointer-events-none absolute -left-6 top-1/2 hidden h-[280px] w-[280px] -translate-y-1/2 items-center justify-center lg:flex opacity-[0.04]">
                <div className="flex h-[220px] w-[220px] items-center justify-center rounded-full bg-white text-[140px] font-black text-[#13151a]">b</div>
              </div>
              <div className="relative">
                <div className="inline-flex items-center gap-2 text-white/60">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#1a1d24] border border-white/10">
                    <Crown className="h-5 w-5 text-[#2fdf7a]" />
                  </div>
                  <span className="h-5 w-5 rounded-full bg-[#2fdf7a] flex items-center justify-center text-[11px] font-black text-[#0a1a12]">b</span>
                </div>

                <h1 className="mt-4 font-display text-[22px] font-black uppercase leading-[0.95] tracking-tight text-white sm:text-[28px] lg:text-[30px]">
                  {th ? (
                    <>
                      เข้าร่วม <span className="text-white">UNTAMED</span>
                    </>
                  ) : (
                    <>
                      JOIN THE <span className="text-white">UNTAMED</span>
                    </>
                  )}
                </h1>

                <Link href="/register" className="mt-5 block">
                  <span className="inline-flex h-11 w-full max-w-[220px] items-center justify-center rounded-xl bg-[#2fdf7a] px-6 text-sm font-black text-[#0a1a12] hover:bg-[#34f089] transition">
                    {th ? "สมัครสมาชิก" : "Sign Up"}
                  </span>
                </Link>

                <div className="mt-3 text-center text-xs text-white/40 max-w-[220px]">{th ? "หรือลงทะเบียนด้วย" : "Or Register With"}</div>

                <div className="mt-2.5 flex max-w-[220px] gap-2">
                  <button className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-bold text-[#13151a] hover:bg-white/90">
                    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-white border text-[10px] font-black">G</span> Google
                  </button>
                  <button className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#1a1d24] border border-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-white/5">
                    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#2aabee] text-[8px]">✈</span> Telegram
                  </button>
                </div>
              </div>
            </div>

            {/* Right — team / pack visual */}
            <div className="relative min-h-[220px] overflow-hidden bg-gradient-to-br from-[#1e2026] to-[#252830] lg:min-h-[320px]">
              {/* team placeholder — 5 avatars with teal stripes like BC jerseys */}
              <div className="absolute inset-0 flex items-end justify-center lg:justify-end lg:pr-6">
                <div className="flex items-end gap-0 translate-y-1">
                  {[0, 1, 2, 3, 4].map((i) => (
                    <div key={i} className={`relative ${i === 2 ? "z-10 -mx-1" : i === 1 || i === 3 ? "z-[9] -mx-2 opacity-95 scale-[0.96]" : "z-[8] -mx-3 opacity-90 scale-[0.92]"} hidden sm:flex flex-col items-center`}>
                      <div className="relative h-[220px] w-[108px] overflow-hidden rounded-t-2xl bg-gradient-to-b from-[#2a2f3a] to-[#0f1115] border border-white/5 lg:h-[300px] lg:w-[132px]">
                        {/* jersey stripes */}
                        <div className="absolute left-2 top-10 h-[120px] w-[6px] rounded-full bg-[#2fdf7a]/80 rotate-12" />
                        <div className="absolute right-2 top-10 h-[120px] w-[6px] rounded-full bg-[#2fdf7a]/80 -rotate-12" />
                        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/40 to-transparent" />
                        <div className="absolute left-1/2 top-[52%] flex h-14 w-14 -translate-x-1/2 items-center justify-center rounded-2xl bg-[#2fdf7a] text-xl font-black text-[#0a1a12]">b</div>
                        {/* head */}
                        <div className="absolute left-1/2 top-6 h-14 w-14 -translate-x-1/2 rounded-full bg-[#d9c7a5] border-2 border-white/10" />
                      </div>
                    </div>
                  ))}
                  {/* mobile: show single charizard/pack instead of 5 */}
                  <div className="flex sm:hidden w-full justify-center pb-4">
                    <div className="relative">
                      <img src="/hero-mega-charizard.png" alt="" aria-hidden className="h-[180px] w-auto object-contain drop-shadow-[0_12px_30px_rgba(0,0,0,0.6)]" />
                      <div className="absolute -right-2 -top-2 rounded-lg bg-white/10 backdrop-blur px-2 py-1 text-[10px] font-bold text-white border border-white/10">PGL MASTERS</div>
                    </div>
                  </div>
                </div>
              </div>
              <div className="pointer-events-none absolute right-3 top-3 hidden rounded-lg bg-white/10 px-2 py-1 text-[10px] font-bold tracking-wider text-white backdrop-blur border border-white/10 lg:block">
                PGL MASTERS
              </div>
              <div className="pointer-events-none absolute bottom-2 right-3 hidden text-6xl font-black leading-none text-white/[0.04] lg:block">b</div>
            </div>
          </div>
        </div>
      </section>

      {/* RECENT BIG WINS — horizontal strip */}
      <section className="mt-4 sm:mt-6">
        <div className="flex items-center gap-3 overflow-x-auto no-scrollbar pb-1">
          <div className="flex shrink-0 items-center gap-1.5 text-sm font-bold text-white">
            <span className="h-2 w-2 rounded-full bg-[#2fdf7a] animate-pulse" />
            {th ? "ชัยชนะครั้งใหญ่ครั้งล่าสุด" : "Recent Big Wins"}
          </div>
          <div className="flex shrink-0 items-center gap-1.5 text-xs">
            <span className="rounded-full bg-white px-2.5 py-1 font-bold text-[#13151a]">All</span>
            <span className="rounded-full bg-white/5 px-2.5 py-1 font-medium text-white/50">BC Originals</span>
            <span className="rounded-full bg-white/5 px-2.5 py-1 font-medium text-white/50">Slots</span>
            <span className="rounded-full bg-white/5 px-2.5 py-1 font-medium text-white/50">Live Casino</span>
          </div>
        </div>
        <div className="mt-3 -mx-3 flex gap-2 overflow-x-auto px-3 pb-2 no-scrollbar sm:mx-0 sm:px-0 sm:gap-3">
          {/* Use real hits if available, otherwise fallback to game tiles */}
          {(initialHits && initialHits.length > 0 ? initialHits.slice(0, 16) : []).length > 0 ? (
            initialHits!.slice(0, 18).map((h) => (
              <div key={h.id} className="group w-[112px] shrink-0 sm:w-[128px]">
                <div className="relative aspect-[3/4] overflow-hidden rounded-xl bg-[#1e2026] border border-white/5 group-hover:border-white/10 transition">
                  <img src={h.image_small || h.image_large || "/cards/card-back.jpg"} alt={h.card_name} className="h-full w-full object-cover" loading="lazy" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-60" />
                  <div className="absolute bottom-1 left-1 right-1 rounded-lg bg-black/60 backdrop-blur px-1.5 py-1">
                    <div className="flex items-center gap-1 text-[10px] text-white/80 truncate">
                      <span className="h-3 w-3 rounded-full bg-white/20 shrink-0" /> {h.player_name || "Collector"}
                    </div>
                    <div className="text-[11px] font-bold text-[#2fdf7a] truncate">฿{fmt(h.buyback_points ?? 0)}</div>
                  </div>
                </div>
                <div className="mt-1 truncate text-[11px] font-medium text-white/70">{h.card_name}</div>
                <div className="truncate text-[10px] text-white/30">{h.pack_name}</div>
              </div>
            ))
          ) : (
            // fallback demo strip from packs/games
            Array.from({ length: 14 }).map((_, i) => {
              const g = games[i % games.length];
              const pack = packs?.[i % (packs?.length || 1)];
              return (
                <Link key={i} href={g.href} className="group w-[112px] shrink-0 sm:w-[128px]">
                  <div className="relative aspect-[3/4] overflow-hidden rounded-xl bg-[#1e2026] border border-white/5 group-hover:border-[#2fdf7a]/30 transition">
                    <img src={g.image} alt={g.id} className="h-full w-full object-cover group-hover:scale-[1.03] transition duration-300" loading="lazy" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
                    <div className="absolute bottom-1 left-1 right-1">
                      <div className="rounded-lg bg-black/55 backdrop-blur px-1.5 py-1 border border-white/10">
                        <div className="flex items-center gap-1 text-[10px] text-white/70 truncate"><span className="h-2 w-2 rounded-full bg-white/30" /> Hidden</div>
                        <div className="text-[11px] font-bold text-[#2fdf7a]">฿{(Math.random() * 12 + 0.5).toFixed(2)}M</div>
                      </div>
                    </div>
                  </div>
                  <div className="mt-1 truncate text-[11px] font-medium text-white/60">{g.id}</div>
                </Link>
              );
            })
          )}
        </div>
      </section>

      {/* CASINO / SPORTS big cards */}
      <section className="mt-4 grid gap-3 sm:gap-4 md:grid-cols-2">
        <Link href="/games" className="group relative overflow-hidden rounded-2xl border border-white/[0.06] bg-[#252830] p-4 sm:p-5 hover:bg-[#2b2e38] hover:border-white/10 transition flex items-center gap-4 min-h-[140px]">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-sm font-black tracking-wide text-white">
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-white/5"><Dices className="h-3.5 w-3.5 text-white" /></span> CASINO
            </div>
            <div className="mt-2 max-w-[180px] text-xs leading-relaxed text-white/50">Dive into our in-house games, live casino and slots</div>
            <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-white group-hover:text-[#2fdf7a]">Play now <ArrowRight className="h-3 w-3" /></span>
          </div>
          <div className="relative h-[96px] w-[120px] shrink-0">
            {/* roulette illustration */}
            <div className="absolute right-0 top-1/2 h-[84px] w-[84px] -translate-y-1/2 rounded-full border-4 border-[#d4af37] bg-gradient-to-br from-[#1a1d24] to-[#2b2e38] flex items-center justify-center">
              <div className="h-[64px] w-[64px] rounded-full border border-[#2fdf7a]/30 bg-[#1a1d24] flex items-center justify-center">
                <div className="h-2 w-2 rounded-full bg-[#2fdf7a]" />
              </div>
              <div className="absolute -right-1 bottom-1 h-7 w-7 rounded-full bg-gradient-to-br from-[#f5d76e] to-[#d4af37] border border-white/20 flex items-center justify-center text-[10px] font-black">฿</div>
              <div className="absolute -left-1 bottom-2 h-6 w-6 rounded-full bg-[#f5d76e] border border-white/20" />
            </div>
          </div>
        </Link>

        <Link href="/games" className="group relative overflow-hidden rounded-2xl border border-white/[0.06] bg-[#252830] p-4 sm:p-5 hover:bg-[#2b2e38] hover:border-white/10 transition flex items-center gap-4 min-h-[140px]">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-sm font-black tracking-wide text-white">
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-white/5"><Trophy className="h-3.5 w-3.5 text-white" /></span> SPORTS
            </div>
            <div className="mt-2 max-w-[180px] text-xs leading-relaxed text-white/50">Bet on Football, Cricket, NFL, eSports & over 80 sports!</div>
            <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-white group-hover:text-[#2fdf7a]">Bet now <ArrowRight className="h-3 w-3" /></span>
          </div>
          <div className="relative h-[96px] w-[132px] shrink-0">
            <div className="absolute right-2 top-1/2 -translate-y-1/2">
              <div className="relative">
                <div className="h-[72px] w-[56px] rounded-t-[20px] bg-gradient-to-b from-[#f5d76e] to-[#9a7b1a] border border-white/20 flex flex-col items-center pt-2">
                  <Crown className="h-4 w-4 text-white/80" />
                  <div className="mt-1 h-6 w-10 rounded bg-white/20" />
                </div>
                <div className="h-2 w-[56px] rounded-b bg-[#7a5f12]" />
                <div className="absolute -right-3 bottom-2 h-12 w-12 rounded-full bg-gradient-to-br from-[#7c4dff] to-[#3a2a8a] border-2 border-white/20 flex items-center justify-center">
                  <span className="text-[10px]">⚽</span>
                </div>
              </div>
            </div>
          </div>
        </Link>
      </section>

      {/* Small category cards — 5 */}
      <section className="mt-3 grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-3 lg:grid-cols-5">
        {[
          { id: "POKER", href: "/games/pokdeng", icon: Swords, desc: "Texas Hold'em", img: "/games/pokdeng.jpg" },
          { id: "RACING", href: "/games/horseracing", icon: Flag, desc: "Horse Racing", img: "/games/horseracing-v2.jpg" },
          { id: "LOTTERY", href: "/lottery", icon: Ticket, desc: "Lucky Draw", img: "/games/keno.jpg" },
          { id: "UPDOWN", href: "/games/updown", icon: TrendingUp, desc: "7 Up Down", img: "/games/updown.jpg" },
          { id: "BINGO", href: "/games/bingo", icon: CircleDot, desc: "Bingo 75", img: "/games/bingo.jpg" },
        ].map((c) => (
          <Link key={c.id} href={c.href} className="group relative overflow-hidden rounded-2xl border border-white/[0.06] bg-[#252830] p-3 hover:bg-[#2b2e38] hover:border-white/10 transition min-h-[110px] flex flex-col">
            <div className="flex items-center gap-1.5 text-[12px] font-black tracking-wider text-white">
              <c.icon className="h-4 w-4 text-white/70" /> {c.id}
            </div>
            <div className="mt-1 text-[11px] text-white/35">{c.desc}</div>
            <div className="mt-auto flex justify-end pt-2">
              <img src={c.img} alt="" className="h-[56px] w-[72px] rounded-xl object-cover border border-white/10 group-hover:scale-[1.02] transition" loading="lazy" />
            </div>
          </Link>
        ))}
      </section>

      {/* BC ORIGINALS */}
      <section className="mt-6 sm:mt-8">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-[15px] font-extrabold text-white sm:text-lg">BC Originals</h2>
          <div className="flex items-center gap-1.5">
            <span className="hidden sm:inline text-xs text-white/30">TCG Originals</span>
            <div className="flex gap-1">
              <button className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/5 text-white/40 hover:bg-white/10"><ArrowRight className="h-3.5 w-3.5 rotate-180" /></button>
              <button className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/5 text-white/40 hover:bg-white/10"><ArrowRight className="h-3.5 w-3.5" /></button>
            </div>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8 sm:gap-3">
          {bcOriginals.map((g) => (
            <Link key={g.id} href={g.href} className="group relative overflow-hidden rounded-xl border border-white/5 bg-[#1e2026] hover:border-white/10 hover:bg-[#252830] transition">
              <div className="aspect-[4/3] overflow-hidden">
                <img src={g.image} alt={g.id} className="h-full w-full object-cover group-hover:scale-[1.04] transition duration-300" loading="lazy" />
              </div>
              <div className="p-2">
                <div className="truncate text-xs font-bold text-white">{g.id.toUpperCase()}</div>
                <div className="text-[11px] text-white/35 capitalize">{g.category}</div>
              </div>
              <div className="absolute right-1.5 top-1.5 rounded-full bg-black/60 px-1.5 py-0.5 text-[10px] font-bold text-white backdrop-blur border border-white/10">● {Math.floor(Math.random() * 180 + 20)}</div>
            </Link>
          ))}
        </div>
      </section>

      {/* Divider / Stats — BC style slim strip */}
      <section className="mt-6 grid grid-cols-3 gap-2 sm:gap-3">
        {[
          { label: t("home.stats.packs"), value: fmt(stats.packs), icon: Package },
          { label: t("home.stats.sets"), value: fmt(stats.sets), icon: Layers },
          { label: t("home.stats.cards"), value: fmt(stats.cards), icon: Star },
        ].map((s) => (
          <div key={s.label} className="rounded-2xl border border-white/[0.06] bg-[#1e2026] px-3 py-3 sm:px-4 sm:py-4">
            <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-white/40">
              <s.icon className="h-3 w-3" /> {s.label}
            </div>
            <div className="mt-1 font-display text-xl font-black text-white sm:text-2xl">{s.value}</div>
          </div>
        ))}
      </section>

      {/* FEATURED PACKS — BC card grid */}
      <section className="mt-6 sm:mt-8">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-extrabold text-white sm:text-xl">{t("home.featured")}</h2>
            <p className="mt-1 text-xs text-white/40">{th ? "ชุดล่าสุดก่อน · ซองปักหมุดขึ้นก่อนเสมอ" : "Newest sets first · pinned packs lead"}</p>
          </div>
          <Link href="/packs" className="hidden sm:flex items-center gap-1 text-xs font-bold text-[#2fdf7a] hover:text-[#34f089]">
            {t("home.allpacks")} <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 sm:gap-3">
          {!packs ? Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="aspect-[3/4.9] w-full rounded-2xl" />) : featured.map((p) => <PackCard key={p.id} pack={p} />)}
        </div>
        <Link href="/packs" className="mt-3 flex sm:hidden items-center justify-center gap-1 rounded-xl border border-white/10 bg-white/5 py-3 text-sm font-bold text-white">
          {t("home.allpacks")} <ArrowRight className="h-4 w-4" />
        </Link>
      </section>

      {/* LIVE strip — keep but BC style */}
      <section id="live" className="mt-6 sm:mt-8">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 font-display text-lg font-extrabold text-white">
            {t("home.ticker")} <span className="rounded bg-[#ff3b30] px-1.5 py-0.5 text-[10px] font-black tracking-widest text-white">LIVE</span>
          </h2>
          <Link href="/live" className="text-xs font-bold text-white/40 hover:text-white">View all</Link>
        </div>
        <div className="mt-3 rounded-2xl border border-white/[0.06] bg-[#1e2026] p-3 sm:p-4">
          <LiveTicker initialHits={initialHits} />
        </div>
      </section>

      {/* HOW IT WORKS — BC steps */}
      <section className="mt-6 sm:mt-8">
        <div className="text-xs font-bold uppercase tracking-[0.18em] text-[#2fdf7a]">{th ? "สามขั้น จบในคลังเดียว" : "Three steps, one vault"}</div>
        <h2 className="mt-1 font-display text-xl font-extrabold text-white sm:text-2xl">{t("home.how")}</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {[
            { n: "01", title: t("home.how1"), desc: t("home.how1d"), icon: Package },
            { n: "02", title: t("home.how2"), desc: t("home.how2d"), icon: Zap },
            { n: "03", title: t("home.how3"), desc: t("home.how3d"), icon: ShieldCheck },
          ].map((s) => (
            <div key={s.n} className="rounded-2xl border border-white/[0.06] bg-[#252830] p-4 sm:p-5">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#2fdf7a]/15 text-[#2fdf7a]"><s.icon className="h-4 w-4" /></div>
                <span className="font-display text-2xl font-black text-white/10">{s.n}</span>
              </div>
              <div className="mt-3 font-semibold text-white">{s.title}</div>
              <p className="mt-1 text-sm leading-relaxed text-white/45">{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* CTA BAND — BC style */}
      <section className="mt-6 sm:mt-8 mb-6">
        <div className="relative overflow-hidden rounded-2xl border border-white/[0.06] bg-[#252830] p-6 sm:p-8">
          <div className="relative grid gap-6 lg:grid-cols-[1fr_260px] items-center">
            <div>
              <div className="text-xs font-bold uppercase tracking-[0.18em] text-[#2fdf7a]">{th ? "เริ่มจากซองแรก — ไม่ต้องผูกบัตร" : "Start with pack one — no card required"}</div>
              <h2 className="mt-2 font-display text-xl font-extrabold text-white sm:text-2xl">{th ? "พร้อมเปิดซองแรกหรือยัง?" : "Ready for your first rip?"}</h2>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-white/50">
                {th ? `สมัครฟรี เติมพอยต์ผ่าน PromptPay แล้วเลือกจาก ${fmt(stats.packs)} ซองที่เปิดขายอยู่ตอนนี้ — ใบแรร์ใบแรกอาจอยู่ในซองถัดไป` : `Sign up free, top up with PromptPay, and pick from ${fmt(stats.packs)} live packs — your first rare might be in the next one.`}
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                <Link href="/register"><Button size="lg" className="rounded-xl"> {t("nav.register")} <ArrowRight className="h-4 w-4" /> </Button></Link>
                <Link href="/packs"><Button size="lg" variant="outline" className="rounded-xl"> {t("home.cta")} </Button></Link>
              </div>
              <div className="mt-3 text-[11px] uppercase tracking-wider text-white/25">{th ? "สมัครฟรี · เติม PromptPay · เล่นอย่างมีสติ 18+" : "Free to join · PromptPay top-up · 18+ play responsibly"}</div>
            </div>
            <div className="hidden lg:block relative h-[160px]">
              <div className="absolute right-6 top-2 w-36 rotate-[6deg] rounded-xl overflow-hidden border border-white/10 shadow-xl">
                <img src="/foil-pack.jpg" alt="" className="w-full" loading="lazy" />
              </div>
              <img src="/hero-mega-charizard-y.png" alt="" className="absolute left-2 bottom-0 w-28 -rotate-6 drop-shadow-xl" loading="lazy" />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
