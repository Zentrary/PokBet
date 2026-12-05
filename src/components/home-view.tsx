"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Coins, Images, Layers, Package, ShieldCheck, Zap } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useI18n } from "@/lib/i18n";
import { Button, Card, Skeleton } from "@/components/ui";
import { PackCard, type PackRow } from "@/components/pack-card";
import { PackCover } from "@/components/pack-cover";
import { toCover } from "@/components/pack-card";
import { LiveTicker, type Hit as LiveHit } from "@/components/ticker";
import { cn, fmt } from "@/lib/utils";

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
    // Locked at exactly 8 slots: admin-pinned (is_featured) packs first, then the newest releases.
    const pinned = packs.filter((p) => p.is_featured);
    const rest = packs.filter((p) => !p.is_featured);
    return [...pinned, ...rest].slice(0, 8);
  }, [packs]);

  const spotlight = featured[0] ?? packs?.[0] ?? null;

  return (
    <div>
      
      <section className="hero-glow relative overflow-hidden">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 pt-12 pb-14 sm:px-6 lg:grid-cols-[1.15fr_0.85fr] lg:pt-20">
          <div className="relative z-10">
            <div className="eyebrow mb-4 flex items-center gap-2">
              <span className="h-px w-8 bg-gold/50" aria-hidden />
              TCG<span className="text-gold">BET</span> · {lang === "th" ? "เปิดซองการ์ด" : "PACK VAULT"}
            </div>
            <div className="inline-flex items-center gap-2 rounded-lg border border-white/12 bg-white/5 px-3 py-1.5 text-[11px] font-medium text-white/70">
              <Zap className="h-3.5 w-3.5 text-gold" /> {t("home.badge")}
            </div>
            <h1 className="mt-5 font-display text-[2.6rem] leading-[1.02] font-extrabold tracking-tight sm:text-6xl">
              {t("home.title1")}
              <br />
              <span className="prism-text">{t("home.title2")}</span>
            </h1>
            <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-white/60">{t("home.sub")}</p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link href="/packs">
                <Button size="lg" className="gap-2">
                  {t("home.cta")} <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link href="#live">
                <Button size="lg" variant="ghost">
                  {t("home.cta2")}
                </Button>
              </Link>
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-[11px] text-white/40">
              <span className="flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5 text-emerald-400/70" /> {lang === "th" ? "สุ่มบนเซิร์ฟเวอร์ ตรวจสอบได้" : "Server-side, auditable rolls"}</span>
              <span className="flex items-center gap-1.5"><Zap className="h-3.5 w-3.5 text-gold/70" /> {lang === "th" ? "ขายคืนเป็นพอยต์ทันที" : "Instant point buyback"}</span>
              <span className="flex items-center gap-1.5"><Package className="h-3.5 w-3.5 text-cyan/80" /> {lang === "th" ? "จัดส่งการ์ดจริงได้" : "Physical shipping"}</span>
            </div>
          </div>

          <div className="relative z-10 mx-auto w-full max-w-[280px] sm:max-w-xs">
            {/* official Mega Charizard X art peeking from behind the spotlight pack */}
            <img
              src="/hero-mega-charizard.png"
              alt=""
              aria-hidden
              className="pointer-events-none absolute -right-[26%] -top-[13%] z-0 w-[74%] select-none drop-shadow-[0_18px_45px_rgba(0,0,0,0.75)]"
              style={{ transform: "rotate(6deg)" }}
              loading="lazy"
            />
            <div className="relative animate-up" style={{ perspective: "1200px" }}>
              <div className="card-3d relative z-10" style={{ transform: "rotateY(-14deg) rotateX(6deg)" }}>
                {spotlight ? (
                  <PackCover pack={toCover(spotlight)} />
                ) : (
                  <Skeleton className="aspect-[3/4.15] w-full rounded-2xl" />
                )}
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-[11px]">
              <span className="truncate text-white/60">{spotlight ? (lang === "th" ? spotlight.name : spotlight.name_en || spotlight.name) : "—"}</span>
              <span className="flex items-center gap-1 font-semibold text-gold"><Coins className="h-3 w-3" /> {spotlight ? fmt(spotlight.price_points) : "—"}</span>
            </div>
          </div>
        </div>
      </section>

      
      <section className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1.35fr_1fr_1fr]">
          {[
            { icon: Package, label: t("home.stats.packs"), value: fmt(stats.packs), wide: true },
            { icon: Layers, label: t("home.stats.sets"), value: fmt(stats.sets), wide: false },
            { icon: Images, label: t("home.stats.cards"), value: fmt(stats.cards), wide: false },
          ].map((s) => (
            <Card key={s.label} className={cn("flex items-center gap-3 p-4", s.wide && "col-span-2 sm:col-span-1")}>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/5 text-gold">
                <s.icon className="h-5 w-5" />
              </div>
              <div>
                <div className="font-display text-lg font-bold">{s.value}</div>
                <div className="text-[11px] text-white/40">{s.label}</div>
              </div>
            </Card>
          ))}
        </div>
      </section>

      
      <section id="live" className="mx-auto mt-14 max-w-7xl px-4 sm:px-6">
        <div className="mb-4 flex items-end justify-between">
          <div>
            <h2 className="font-display text-xl font-bold sm:text-2xl">{t("home.ticker")}</h2>
          </div>
          <Link href="/packs" className="hidden items-center gap-1 text-xs text-white/50 hover:text-white sm:flex">
            {t("home.allpacks")}
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <LiveTicker initialHits={initialHits} />
      </section>

      
      <section className="mx-auto mt-16 max-w-7xl px-4 sm:px-6">
        <div className="mb-5 flex items-end justify-between">
          <div>
            <h2 className="font-display text-xl font-bold sm:text-2xl">{t("home.featured")}</h2>
          </div>
          <Link href="/packs" className="flex items-center gap-1 text-xs text-white/50 hover:text-white">
            {t("home.allpacks")}
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {!packs
            ? Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="aspect-[3/4.9] w-full rounded-2xl" />)
            : featured.map((p) => <PackCard key={p.id} pack={p} />)}
        </div>
      </section>

      
      <section className="mx-auto mt-20 max-w-7xl px-4 sm:px-6">
        <div className="grid gap-8 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-12">
          <div>
            <div className="eyebrow">{lang === "th" ? "วิธีการ" : "HOW IT WORKS"}</div>
            <h2 className="mt-3 max-w-sm font-display text-2xl font-extrabold leading-[1.1] sm:text-3xl">
              {t("home.how")}
            </h2>
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-white/45">
              {lang === "th"
                ? "ไม่มีรอ ไม่มีความลับ — สวยงาม ตรวจสอบได้ และเป็นกลางอย่างเปิดเผย"
                : "No waiting rooms, no fine print — clean, auditable, and plainly fair."}
            </p>
          </div>
          <ol className="relative flex flex-col">
            {[
              { n: "01", title: t("home.how1"), desc: t("home.how1d") },
              { n: "02", title: t("home.how2"), desc: t("home.how2d") },
              { n: "03", title: t("home.how3"), desc: t("home.how3d") },
            ].map((step, i) => (
              <li
                key={step.n}
                className={cn(
                  "row-divider flex items-baseline gap-5 py-5 first:border-t-0",
                  i < 2 && "mb-1",
                )}
              >
                <span className="num-outline select-none text-[3.2rem] sm:text-[3.8rem]" aria-hidden>
                  {step.n}
                </span>
                <div className="min-w-0 pt-1.5">
                  <div className="font-display text-base font-bold sm:text-lg">{step.title}</div>
                  <p className="mt-1 text-sm leading-relaxed text-white/45">{step.desc}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      
      <section className="mx-auto mt-20 max-w-7xl px-4 sm:px-6">
        <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#171a20]">
          <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-gold/10 blur-3xl" aria-hidden />
          <div className="relative grid gap-6 p-7 sm:p-10 lg:grid-cols-[1.4fr_1fr] lg:items-center">
            <div>
              <div className="eyebrow">{lang === "th" ? "เริ่มต้น" : "GET STARTED"}</div>
              <h2 className="mt-3 font-display text-2xl font-extrabold leading-[1.08] sm:text-[2rem]">
                {lang === "th" ? "พร้อมเปิดซองแรกหรือยัง?" : "Ready for your first rip?"}
              </h2>
              <p className="mt-2 max-w-md text-sm leading-relaxed text-white/50">
                {lang === "th"
                  ? `สมัครฟรี เติมพอยต์ผ่าน PromptPay แล้วเลือกซองจาก ${fmt(stats.packs)} ซองที่เปิดขายอยู่ตอนนี้`
                  : `Sign up free, top up with PromptPay, and pick from ${fmt(stats.packs)} live packs.`}
              </p>
            </div>
            <div className="flex flex-col gap-2.5 lg:items-end">
              <Link href="/register" className="w-full lg:w-auto">
                <Button size="lg" variant="gold" className="w-full lg:w-auto">
                  {t("nav.register")}
                </Button>
              </Link>
              <Link href="/packs" className="w-full lg:w-auto">
                <Button size="lg" variant="outline" className="w-full lg:w-auto">
                  {t("home.cta")} <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
