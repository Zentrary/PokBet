"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { PointerEvent } from "react";
import { ArrowRight, Coins, Package, ShieldCheck, Zap } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useI18n } from "@/lib/i18n";
import { Button, Skeleton } from "@/components/ui";
import { PackCard, type PackRow } from "@/components/pack-card";
import { PackCover } from "@/components/pack-cover";
import { toCover } from "@/components/pack-card";
import { LiveTicker, type Hit as LiveHit } from "@/components/ticker";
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
  /* ซอง hero เอียงตาม pointer — motion นี้สื่อ "นี่คือซอง 3D จับต้องได้" ไม่ใช่ลูกเล่นลอย ๆ */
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
    // Locked at exactly 8 slots: admin-pinned (is_featured) packs first, then the newest releases.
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

  return (
    <div>
      {/* ---------- hero: เบ้ซ้ายแบบ editorial ซองเอียงทับจานทอง ไม่บังคับสูง 100vh ---------- */}
      <section className="grain relative overflow-hidden border-b border-[rgba(234,217,176,0.1)]">
        <div className="dot-grid absolute inset-0" aria-hidden />
        <div
          className="absolute -right-24 top-6 hidden h-96 w-96 rounded-full border border-gold/20 lg:block"
          aria-hidden
        />
        <div
          className="absolute -right-10 top-20 hidden h-64 w-64 rounded-full bg-gold/[0.07] blur-2xl lg:block"
          aria-hidden
        />
        <div className="relative mx-auto grid max-w-7xl gap-12 px-4 pb-16 pt-12 sm:px-6 lg:grid-cols-12 lg:gap-6 lg:pb-20 lg:pt-16">
          <div className="relative z-10 lg:col-span-7">
            <div
              className="animate-up inline-flex items-center gap-2.5 rounded-[10px] border border-[rgba(234,217,176,0.18)] bg-black/30 py-1.5 pl-3 pr-3.5"
            >
              <span className="relative flex h-2 w-2" aria-hidden>
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-flame opacity-70" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-flame" />
              </span>
              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-[#a79b84]">
                {t("home.badge")}
              </span>
            </div>

            <h1
              className="animate-up mt-7 font-display text-[2.85rem] font-extrabold leading-[0.98] tracking-tight text-[#f4ecda] sm:text-6xl lg:text-[4.6rem]"
              style={{ animationDelay: "80ms" }}
            >
              {t("home.title1")}
              <br />
              <span className="prism-text">{t("home.title2")}</span>
            </h1>

            <p
              className="animate-up mt-6 max-w-xl text-[15px] leading-relaxed text-[#a79b84]"
              style={{ animationDelay: "160ms" }}
            >
              {t("home.sub")}
            </p>

            <div className="animate-up mt-8 flex flex-wrap items-center gap-3" style={{ animationDelay: "240ms" }}>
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

            <div
              className="animate-up mt-10 flex flex-wrap items-center gap-x-4 gap-y-2 font-mono text-[11px] text-[#a79b84]"
              style={{ animationDelay: "320ms" }}
            >
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-gold" />
                {lang === "th" ? "สุ่มบนเซิร์ฟเวอร์ ตรวจสอบได้" : "Server-side, auditable rolls"}
              </span>
              <span className="text-gold/50" aria-hidden>/</span>
              <span className="flex items-center gap-1.5">
                <Zap className="h-3.5 w-3.5 text-gold" />
                {lang === "th" ? "ขายคืนเป็นพอยต์ทันที" : "Instant point buyback"}
              </span>
              <span className="text-gold/50" aria-hidden>/</span>
              <span className="flex items-center gap-1.5">
                <Package className="h-3.5 w-3.5 text-gold" />
                {lang === "th" ? "จัดส่งการ์ดจริงได้" : "Physical shipping"}
              </span>
            </div>
          </div>

          <div
            className="animate-up relative z-10 mx-auto w-full max-w-[300px] sm:max-w-sm lg:col-span-5 lg:justify-self-end"
            style={{ perspective: "1200px", animationDelay: "200ms" }}
          >
            {/* สติกเกอร์ซองแนะนำ — เอียงสวนกับซองให้ฟีลติดอัลบั้ม */}
            <div className="absolute -left-4 top-8 z-20 -rotate-6 rounded-md bg-flame px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-white shadow-[3px_3px_0_rgba(0,0,0,0.45)]">
              {lang === "th" ? "ซองแนะนำ" : "Featured"}
            </div>
            {/* official Mega Charizard X art peeking from behind the spotlight pack */}
            <img
              src="/hero-mega-charizard.png"
              alt=""
              aria-hidden
              className="pointer-events-none absolute -right-[26%] -top-[13%] z-0 w-[74%] select-none drop-shadow-[0_18px_45px_rgba(0,0,0,0.75)]"
              style={{ transform: "rotate(6deg)" }}
              loading="lazy"
            />
            <div
              className="pack-tilt card-3d relative z-10"
              style={{ transform: tilt }}
              onPointerMove={onTilt}
              onPointerLeave={() => setTilt(REST_TILT)}
            >
              {spotlight ? (
                <PackCover pack={toCover(spotlight)} />
              ) : (
                <Skeleton className="aspect-[3/4.15] w-full rounded-[20px]" />
              )}
            </div>
            {/* ป้ายราคาแบบใบเสร็จ ขอบประทับตรา — ราคาคือข้อมูลสำคัญสุดของหน้านี้ */}
            <div className="relative z-10 mt-5 flex items-center justify-between gap-3 rounded-xl border border-dashed border-[rgba(234,217,176,0.28)] bg-[#171310]/90 px-4 py-3">
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-[#f4ecda]/85">
                  {spotlight ? (lang === "th" ? spotlight.name : spotlight.name_en || spotlight.name) : "—"}
                </div>
                <div className="mt-0.5 font-mono text-[10px] uppercase tracking-wider text-[#a79b84]">
                  {spotlight
                    ? `${spotlight.cards_per_pack} ${lang === "th" ? "ใบ / ซอง" : "cards / pack"}${spotlight.series_name ? ` · ${spotlight.series_name}` : ""}`
                    : "—"}
                </div>
              </div>
              <div className="flex shrink-0 items-baseline gap-1.5">
                <Coins className="h-3.5 w-3.5 self-center text-gold" />
                <span className="font-mono text-lg font-bold tabular-nums text-gold">
                  {spotlight ? fmt(spotlight.price_points) : "—"}
                </span>
                <span className="text-[10px] text-[#a79b84]">{t("common.points")}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- สถิติ: ledger strip แบ่งด้วยเส้น ไม่ใช่การ์ด 3 ใบเท่ากัน ---------- */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6" aria-label={lang === "th" ? "สถิติร้าน" : "Store stats"}>
        <div className="grid grid-cols-3 divide-x divide-[rgba(234,217,176,0.12)] py-8">
          {[
            { label: t("home.stats.packs"), value: fmt(stats.packs) },
            { label: t("home.stats.sets"), value: fmt(stats.sets) },
            { label: t("home.stats.cards"), value: fmt(stats.cards) },
          ].map((s, i) => (
            <div key={s.label} className={i === 0 ? "pr-4 sm:pr-6" : "px-4 sm:px-6"}>
              <div className="whitespace-nowrap font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[#a79b84]">{s.label}</div>
              <div className="mt-1.5 font-display text-[1.65rem] font-extrabold tabular-nums leading-none text-[#f4ecda] sm:text-4xl">
                {s.value}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ---------- เปิดล่าสุด ---------- */}
      <section id="live" className="mx-auto mt-10 max-w-7xl scroll-mt-24 px-4 sm:px-6">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="flex items-center gap-3">
              <h2 className="font-display text-2xl font-extrabold text-[#f4ecda] sm:text-3xl">{t("home.ticker")}</h2>
              <span className="rounded border border-flame/50 bg-flame/10 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-widest text-flame">
                LIVE
              </span>
            </div>
            <p className="mt-1.5 text-xs text-[#a79b84]">
              {lang === "th"
                ? "การ์ดที่เพิ่งฉีกออกจากซองทั่วระบบ อัปเดตเรียลไทม์"
                : "Fresh pulls across the shop, updated in real time"}
            </p>
          </div>
          <Link
            href="/packs"
            className="hidden items-center gap-1.5 font-mono text-xs text-gold/80 transition hover:text-gold sm:flex"
          >
            {t("home.allpacks")}
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <LiveTicker initialHits={initialHits} />
      </section>

      {/* ---------- ซองแนะนำ: กริดเท่ากันโดยตั้งใจ เพราะเป็น catalog เปรียบเทียบราคา ---------- */}
      <section className="mx-auto mt-16 max-w-7xl px-4 sm:px-6">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-extrabold text-[#f4ecda] sm:text-3xl">{t("home.featured")}</h2>
            <p className="mt-1.5 font-mono text-[11px] uppercase tracking-wider text-[#a79b84]">
              {lang === "th" ? "ชุดล่าสุดก่อน · ซองปักหมุดขึ้นก่อนเสมอ" : "Newest sets first · pinned packs lead"}
            </p>
          </div>
          <Link href="/packs" className="flex items-center gap-1.5 font-mono text-xs text-gold/80 transition hover:text-gold">
            {t("home.allpacks")}
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {!packs
            ? Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="aspect-[3/4.9] w-full rounded-[18px]" />)
            : featured.map((p) => <PackCard key={p.id} pack={p} />)}
        </div>
      </section>

      {/* ---------- เปิดซองยังไง: แถวบัญชีเยื้องขั้นบันได แทน 3 การ์ดเท่ากัน ---------- */}
      <section className="mx-auto mt-20 max-w-7xl px-4 sm:px-6">
        <div className="font-mono text-[11px] font-medium uppercase tracking-[0.22em] text-gold">
          {lang === "th" ? "สามขั้น จบในคลังเดียว" : "Three steps, one vault"}
        </div>
        <h2 className="mt-2 font-display text-2xl font-extrabold text-[#f4ecda] sm:text-3xl">{t("home.how")}</h2>
        <div className="mt-8 border-t border-[rgba(234,217,176,0.14)]">
          {[
            { n: "01", title: t("home.how1"), desc: t("home.how1d"), indent: "" },
            { n: "02", title: t("home.how2"), desc: t("home.how2d"), indent: "sm:pl-16 lg:pl-32" },
            { n: "03", title: t("home.how3"), desc: t("home.how3d"), indent: "sm:pl-32 lg:pl-64" },
          ].map((s) => (
            <div
              key={s.n}
              className={`group grid grid-cols-[56px_1fr] items-baseline gap-x-4 border-b border-[rgba(234,217,176,0.14)] py-6 sm:grid-cols-[120px_210px_1fr_28px] sm:gap-x-6 ${s.indent}`}
            >
              <div className="num-outline row-span-2 font-display text-4xl font-extrabold leading-none sm:row-span-1 sm:text-6xl">
                {s.n}
              </div>
              <div className="font-display text-lg font-bold text-[#f4ecda] sm:text-xl">{s.title}</div>
              <p className="col-start-2 mt-1.5 max-w-md text-sm leading-relaxed text-[#a79b84] sm:col-start-auto sm:mt-0">
                {s.desc}
              </p>
              <ArrowRight className="hidden h-5 w-5 text-gold/60 transition-transform group-hover:translate-x-1 sm:block" aria-hidden />
            </div>
          ))}
        </div>
      </section>

      {/* ---------- CTA ท้ายหน้า: เบ้ซ้าย ภาพซองโผล่ขวา ไม่จัดกลาง ---------- */}
      <section className="mx-auto mt-20 max-w-7xl px-4 sm:px-6">
        <div className="grain relative overflow-hidden rounded-[24px] border border-[rgba(224,168,46,0.22)] bg-[#2a231b] px-7 py-10 sm:px-10 sm:py-12">
          <div className="dot-grid absolute inset-0 opacity-60" aria-hidden />
          <div className="relative grid items-center gap-10 lg:grid-cols-[1fr_auto]">
            <div>
              <div className="font-mono text-[11px] font-medium uppercase tracking-[0.22em] text-gold">
                {lang === "th" ? "เริ่มจากซองแรก — ไม่ต้องผูกบัตร" : "Start with pack one — no card required"}
              </div>
              <h2 className="mt-3 font-display text-3xl font-extrabold leading-tight text-[#f4ecda] sm:text-4xl">
                {lang === "th" ? "พร้อมเปิดซองแรกหรือยัง?" : "Ready for your first rip?"}
              </h2>
              <p className="mt-3 max-w-lg text-sm leading-relaxed text-[#a79b84]">
                {lang === "th"
                  ? `สมัครฟรี เติมพอยต์ผ่าน PromptPay แล้วเลือกจาก ${fmt(stats.packs)} ซองที่เปิดขายอยู่ตอนนี้ — ใบแรร์ใบแรกอาจอยู่ในซองถัดไป`
                  : `Sign up free, top up with PromptPay, and pick from ${fmt(stats.packs)} live packs — your first rare might be in the next one.`}
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link href="/register">
                  <Button size="lg" variant="gold" className="gap-2">
                    {t("nav.register")} <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
                <Link href="/packs">
                  <Button size="lg" variant="outline">
                    {t("home.cta")}
                  </Button>
                </Link>
              </div>
              <div className="mt-5 font-mono text-[10px] uppercase tracking-wider text-[#a79b84]/80">
                {lang === "th" ? "สมัครฟรี · เติม PromptPay · เล่นอย่างมีสติ 18+" : "Free to join · PromptPay top-up · 18+ play responsibly"}
              </div>
            </div>
            <div className="relative hidden h-48 w-64 shrink-0 lg:block" aria-hidden>
              <img
                src="/foil-pack.jpg"
                alt=""
                className="absolute right-2 top-2 w-40 rotate-[7deg] rounded-xl border border-[rgba(234,217,176,0.2)] shadow-[8px_8px_0_rgba(224,168,46,0.3)]"
                loading="lazy"
              />
              <img
                src="/hero-mega-charizard-y.png"
                alt=""
                className="absolute -left-2 bottom-0 w-36 -rotate-[8deg] select-none drop-shadow-[0_14px_30px_rgba(0,0,0,0.7)]"
                loading="lazy"
              />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
