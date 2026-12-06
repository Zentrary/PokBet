"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent } from "react";
import { ArrowRight, ArrowUpRight, Coins, FlaskConical, Package, ShieldCheck, Truck, Zap } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useI18n } from "@/lib/i18n";
import { Button, Skeleton } from "@/components/ui";
import { PackCard, type PackRow } from "@/components/pack-card";
import { PackCover } from "@/components/pack-cover";
import { toCover } from "@/components/pack-card";
import { LiveTicker, type Hit as LiveHit } from "@/components/ticker";
import { cn, fmt } from "@/lib/utils";

/*
 * หน้าแรกของร้าน — เรียงแบบหน้าร้าน ไม่ใช่แบบ SaaS
 *
 * จังหวะของหน้า:
 *  1. ชั้นวางเบ้ซ้าย: ข้อความ 7/12 · ซองแนะนำ 5/12 + ป้ายราคาเป็นใบเสร็จ
 *  2. แถบสถานะร้าน (ป้าย "เปิดอยู่") และเลขชุดตัวแรกบนแกนเวลา
 *  3. โต๊ะไม้: การ์ดที่เพิ่งออกจากซองจริง ก่อนขายอะไรทั้งนั้น
 *  4. ชั้นวางซอง (กริดเท่ากันโดยตั้งใจ เพราะหน้านี้ใช้เทียบราคา/จำนวนใบ)
 *  5. จังหวะการฉีกซอง 4 บีต — ledger เยื้องขั้นบันได ไม่ใช่การ์ด 3 ใบเท่ากัน
 *  6. ปิดท้ายด้วยความเสี่ยงก่อนปุ่มสมัคร
 *
 * motion มีชุดเดียว: staggered rise ตอนโหลด + ซองเอียงตาม pointer (สื่อ foil 3D)
 */

const REST_TILT = "rotateY(-12deg) rotateX(5deg) rotate(-2deg)";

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
  const th = lang === "th";
  const [packs, setPacks] = useState<PackRow[] | null>(initialPacks);
  const [stats, setStats] = useState({
    packs: initialStats?.packs ?? 0,
    cards: initialStats?.cards ?? 0,
    sets: initialStats?.sets ?? 0,
  });
  /* "ready" แยกจาก "packs" — ชั้นวางที่ยังโหลดไม่เสร็จต้องเป็น skeleton,
     แต่ชั้นวางที่โหลดเสร็จแล้วว่างเปล่าต้องเป็น empty state ที่ออกแบบไว้ ไม่ใช่ shimmer ค้าง */
  const [ready, setReady] = useState(Boolean(initialPacks));
  /* ซอง hero เอียงตาม pointer — motion นี้สื่อ "นี่คือซอง foil 3D ที่จับต้องได้" ไม่ใช่ลูกเล่นลอย ๆ */
  const [tilt, setTilt] = useState(REST_TILT);

  useEffect(() => {
    const load = async () => {
      try {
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
      } catch {
        /* DB ล่ม/ยังไม่ตั้งค่า — ปล่อยให้หน้าแสดง empty state ที่ออกแบบไว้ ไม่ใช่ shimmer ค้าง */
      } finally {
        setReady(true);
      }
    };
    void load();
  }, []);

  /* ชั้นวาง 8 ช่องคงที่: ซองที่แอดมินปักหมุดก่อน แล้วต่อด้วยชุดล่าสุด */
  const shelf = useMemo(() => {
    if (!packs) return [];
    const pinned = packs.filter((p) => p.is_featured);
    const rest = packs.filter((p) => !p.is_featured);
    return [...pinned, ...rest].slice(0, 8);
  }, [packs]);

  const spotlight = shelf[0] ?? packs?.[0] ?? null;

  /* นาฬิกา BKK: เขียนข้อความลง DOM ตรง ๆ (ไม่ setState) — ไม่มี re-render ทุกวินาที */
  const clockRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const tick = () => {
      if (clockRef.current) {
        clockRef.current.textContent = new Date().toLocaleTimeString("en-GB", {
          timeZone: "Asia/Bangkok",
          hour: "2-digit",
          minute: "2-digit",
        });
      }
    };
    tick();
    const timer = window.setInterval(tick, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const onTilt = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    setTilt(`rotateY(${(-12 + px * 14).toFixed(2)}deg) rotateX(${(5 - py * 10).toFixed(2)}deg) rotate(-2deg)`);
  };

  return (
    <div className="pb-4">
      {/* ─────────────────────────────────────────────────────────────
          1. ชั้นวาง: ข้อความเบ้ซ้าย + ซองแนะนำที่มีป้ายราคาแบบใบเสร็จ
         ───────────────────────────────────────────────────────────── */}
      <section className="grain relative overflow-hidden border-b border-[rgba(234,217,176,0.1)]">
        <div className="dot-grid absolute inset-0" aria-hidden />
        {/* วงแหวนจางด้านขวา — ให้ตำแหน่งซองมีที่ยืน ไม่ใช่ลอยกลางอากาศ */}
        <div className="absolute -right-20 top-10 hidden h-[26rem] w-[26rem] rounded-full border border-gold/15 lg:block" aria-hidden />
        {/* เวลาร้าน (Bangkok) — นาฬิกาเดินจริง เขียนผ่าน DOM หลัง mount เพื่อไม่ให้ render ไม่บริสุทธิ์
            และไม่ทำให้ HTML ฝั่งเซิร์ฟเวอร์/ไคลเอนต์ไม่ตรงกัน */}
        <div className="absolute right-6 top-5 hidden items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted/70 xl:flex" aria-hidden>
          <span className="h-1 w-1 rounded-full bg-olive-300" />
          BKK <span ref={clockRef} suppressHydrationWarning />
        </div>
        <div className="relative mx-auto grid max-w-7xl gap-10 px-4 pb-12 pt-9 sm:px-6 lg:grid-cols-12 lg:gap-8 lg:pb-16 lg:pt-12">
          <div className="relative z-10 lg:col-span-7">
            <div className="animate-up flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-2 rounded-[6px] border border-[rgba(234,217,176,0.18)] bg-ink/50 py-1.5 pl-2.5 pr-3">
                <span className="relative flex h-2 w-2" aria-hidden>
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-gold opacity-60" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-gold" />
                </span>
                <span className="font-mono text-[10.5px] font-medium uppercase tracking-[0.16em] text-muted">
                  {t("home.badge")}
                </span>
              </span>
            </div>

            <h1
              className="animate-up mt-6 font-display text-[2.75rem] font-extrabold leading-[0.95] tracking-[-0.02em] text-balance text-paper sm:text-[3.9rem] lg:text-[4.6rem]"
              style={{ animationDelay: "70ms" }}
            >
              {t("home.title1")}
              <br />
              <span className="text-gold">{t("home.title2")}</span>
            </h1>

            <p
              className="animate-up mt-5 max-w-[34rem] text-[14.5px] leading-[1.8] text-muted"
              style={{ animationDelay: "140ms" }}
            >
              {t("home.sub")}
            </p>

            <div className="animate-up mt-7 flex flex-wrap items-center gap-3" style={{ animationDelay: "210ms" }}>
              <Link href="/packs">
                <Button size="lg" className="gap-2">
                  {t("home.cta")} <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link href="#table">
                <Button size="lg" variant="outline" className="gap-2">
                  {t("home.cta2")}
                </Button>
              </Link>
            </div>

            {/* บรรทัดสัญญาณของร้าน — สามข้อนี้คือสัญญาที่ต้องจริง ไม่ใช่ฟีเจอร์ขาย */}
            <ul
              className="animate-up mt-8 flex flex-wrap items-center gap-x-5 gap-y-2.5 border-t border-[rgba(234,217,176,0.12)] pt-4 font-mono text-[10.5px] tracking-[0.02em] text-muted"
              style={{ animationDelay: "280ms" }}
            >
              <li className="flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-gold" />
                {th ? "อัตราดรอปเปิดเผยทุกซอง" : "Odds printed on every pack"}
              </li>
              <li className="flex items-center gap-1.5">
                <Zap className="h-3.5 w-3.5 text-gold" />
                {th ? "ขายคืนเป็นพอยต์ได้ทันที" : "Instant point buyback"}
              </li>
              <li className="flex items-center gap-1.5">
                <Truck className="h-3.5 w-3.5 text-gold" />
                {th ? "ส่งการ์ดจริงพร้อมเลขพัสดุ" : "Tracked shipping for real cards"}
              </li>
            </ul>
          </div>

          {/* ซองแนะนำ + ใบเสร็จราคา */}
          <div
            className="animate-up relative z-10 mx-auto w-full max-w-[290px] sm:max-w-[330px] lg:col-span-5 lg:mr-2 lg:justify-self-end lg:self-center"
            style={{ perspective: "1200px", animationDelay: "120ms" }}
          >
            {/* สติกเกอร์ติดอัลบั้ม เอียงสวนซอง */}
            <div className="absolute -left-5 top-7 z-20 -rotate-[5deg] rounded-[6px] border border-black/30 bg-flame px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-paper shadow-[3px_3px_0_rgba(0,0,0,0.5)]">
              {th ? "ซองแนะนำ" : "Featured"}
            </div>
            {/* มังกรโผล่จากหลังซอง */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/hero-mega-charizard.png"
              alt=""
              aria-hidden
              className="pointer-events-none absolute -right-[24%] -top-[12%] z-0 w-[72%] select-none drop-shadow-[0_18px_45px_rgba(0,0,0,0.8)]"
              style={{ transform: "rotate(6deg)" }}
              loading="eager"
            />
            <div
              className="pack-tilt card-3d relative z-10"
              style={{ transform: tilt }}
              onPointerMove={onTilt}
              onPointerLeave={() => setTilt(REST_TILT)}
            >
              {spotlight ? (
                <PackCover pack={toCover(spotlight)} className="rounded-[14px]" />
              ) : ready ? (
                /* ชั้นวางว่าง: ใช้ซองฟอยล์ของร้านเป็นป้าย "ปิดชั่วคราว" ไม่ใช่กล่องว่างเปล่า */
                <div className="relative aspect-[3/4.2] w-full overflow-hidden rounded-[14px] border border-dashed border-[rgba(234,217,176,0.3)] bg-ink">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/foil-pack.jpg" alt="" className="absolute inset-0 h-full w-full object-cover opacity-30" />
                  <div className="relative flex h-full flex-col items-center justify-center gap-2 p-5 text-center">
                    <Package className="h-7 w-7 text-gold/70" />
                    <div className="font-display text-base font-bold text-paper">
                      {th ? "ชั้นวางกำลังเติมของ" : "Restocking the shelf"}
                    </div>
                    <div className="text-[11px] leading-relaxed text-muted">
                      {th ? "ยังไม่มีซองเปิดขายในตอนนี้" : "No packs on sale right now"}
                    </div>
                  </div>
                </div>
              ) : (
                <Skeleton className="aspect-[3/4.15] w-full rounded-[14px]" />
              )}
            </div>
            {/* ใบเสร็จ: ราคา = ข้อมูลสำคัญที่สุดของหน้านี้ จึงพิมพ์เป็นสลิปมีเส้นประ + ขอบฉีก */}
            <div className="relative z-10 -mt-3 ml-3 mr-3 rounded-b-[10px] rounded-t-none border border-dashed border-[rgba(234,217,176,0.3)] bg-[#171310] px-4 pb-3 pt-4">
              <div className="flex items-baseline justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-paper/90">
                    {spotlight ? (th ? spotlight.name : spotlight.name_en || spotlight.name) : "—"}
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[10px] uppercase tracking-[0.1em] text-muted">
                    {spotlight
                      ? `${spotlight.cards_per_pack} ${th ? "ใบ / ซอง" : "cards / pack"}${spotlight.series_name ? ` · ${spotlight.series_name}` : ""}`
                      : "—"}
                  </div>
                </div>
                <div className="flex shrink-0 items-baseline gap-1">
                  <Coins className="h-3.5 w-3.5 self-center text-gold" />
                  <span className="font-mono text-xl font-bold tabular-nums text-gold">
                    {spotlight ? fmt(spotlight.price_points) : "—"}
                  </span>
                  <span className="text-[10px] text-muted">{t("common.points")}</span>
                </div>
              </div>
              <Link
                href={spotlight ? `/packs/${spotlight.slug}` : "/packs"}
                className="mt-3 flex h-9 items-center justify-between rounded-[8px] border border-[rgba(234,217,176,0.16)] px-3 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-paper/80 transition hover:border-gold/50 hover:text-gold"
              >
                {spotlight ? (th ? "เปิดซองนี้" : "Open this pack") : th ? "ดูซองทั้งหมด" : "Browse every pack"}
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <Link
              href={spotlight ? `/packs/${spotlight.slug}` : "/packs"}
              className="mt-3 flex items-center justify-center gap-1.5 text-center font-mono text-[10.5px] text-muted/80 transition hover:text-gold"
            >
              <FlaskConical className="h-3 w-3" />
              {t("home.demoNote")}
            </Link>
          </div>
        </div>
      </section>

      {/* ─────────────────────────────────────────────────────────────
          2. แถบสถานะร้าน: ป้าย OPEN + ledger strip แบ่งด้วยเส้น ไม่มีการ์ด 3 ใบ
         ───────────────────────────────────────────────────────────── */}
      <section aria-label={th ? "สถานะร้าน" : "Shop status"} className="border-b border-[rgba(234,217,176,0.1)]">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-5 sm:px-6 lg:flex-row lg:items-stretch lg:gap-0">
          <div className="flex items-center gap-3 lg:w-56 lg:shrink-0 lg:border-r lg:border-[rgba(234,217,176,0.12)] lg:pr-6">
            <span className="rounded-[5px] bg-olive/15 px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-olive-300 ring-1 ring-inset ring-olive/40">
              {th ? "เปิด" : "Open"}
            </span>
            <div>
              <div className="text-xs font-semibold text-paper/85">{t("home.gate.open")}</div>
              <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted">BKK · 24/7</div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-x-5 gap-y-4 sm:grid-cols-4 lg:flex-1 lg:pl-8">
            {[
              { label: t("home.ledger.k1"), value: fmt(stats.packs), note: t("home.ledger.n1") },
              { label: t("home.ledger.k2"), value: fmt(stats.cards), note: t("home.ledger.n2") },
              { label: t("home.ledger.k3"), value: fmt(stats.sets), note: t("home.ledger.n3") },
              { label: t("home.ledger.k4"), value: "1999", note: t("home.ledger.n4") },
            ].map((s) => (
              <div key={s.label} className="min-w-0 lg:border-l lg:border-[rgba(234,217,176,0.1)] lg:pl-5 lg:first:border-l-0 lg:first:pl-0">
                <div className="whitespace-nowrap font-mono text-[10px] font-medium uppercase tracking-[0.13em] text-muted">
                  {s.label}
                </div>
                <div className="mt-1 font-display text-[1.6rem] font-extrabold leading-none tabular-nums text-paper sm:text-[1.9rem]">
                  {s.value}
                </div>
                <div className="mt-1 truncate font-mono text-[9.5px] uppercase tracking-[0.08em] text-muted/60">{s.note}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ─────────────────────────────────────────────────────────────
          3. โต๊ะไม้: การ์ดที่เพิ่งออกจากซองจริง (ก่อนขายอะไรทั้งนั้น)
         ───────────────────────────────────────────────────────────── */}
      <section id="table" className="mx-auto mt-14 max-w-7xl scroll-mt-24 px-4 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="max-w-xl">
            <div className="eyebrow">{t("home.ledger.live")}</div>
            <h2 className="mt-2 font-display text-[1.7rem] font-extrabold leading-tight text-paper sm:text-[2rem]">
              {t("home.pullboard.title")}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">{t("home.pullboard.sub")}</p>
          </div>
          <Link
            href="/live"
            className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-gold/85 transition hover:text-gold"
          >
            {th ? "ดูโต๊ะเต็ม" : "See the whole table"}
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="mt-5">
          <LiveTicker initialHits={initialHits} />
        </div>
      </section>

      {/* ─────────────────────────────────────────────────────────────
          3.5 พรีวิว: "ซองพรุ่งนี้" — จองฟรี ไม่ใช้พอยต์ ใช้สร้างความคาดหวังแบบร้านค้า ไม่ใช่แจกของ
         ───────────────────────────────────────────────────────────── */}
      <section className="mx-auto mt-16 max-w-7xl px-4 sm:px-6">
        <div className="relative overflow-hidden rounded-[20px] border border-[rgba(234,217,176,0.16)] bg-ink/60">
          <div className="dot-grid absolute inset-0 opacity-40" aria-hidden />
          <div className="relative flex flex-col gap-6 px-6 py-7 sm:flex-row sm:items-center sm:justify-between sm:px-8">
            <div className="flex items-start gap-4">
              <div className="relative mt-0.5 h-20 w-[3.1rem] shrink-0 overflow-hidden rounded-[8px] border border-[rgba(234,217,176,0.22)] bg-surface">
                {/* ซองปิดผนึก: ภาพฟอยล์จาง + แถบเทปสีทองคาดกลาง */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/foil-pack.jpg" alt="" className="h-full w-full object-cover opacity-70" loading="lazy" />
                <div className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 bg-gold/80" aria-hidden />
              </div>
              <div className="min-w-0">
                <div className="eyebrow">{th ? "ซองที่ยังไม่แกะ" : "Still sealed"}</div>
                <h3 className="mt-1.5 font-display text-xl font-extrabold leading-snug text-paper">
                  {th ? "ซองที่ยังไม่แกะ อยู่บนชั้นตลอด" : "The sealed ones stay on the shelf"}
                </h3>
                <p className="mt-1.5 max-w-md text-[13px] leading-relaxed text-muted">
                  {th
                    ? "ไม่มีคิว ไม่มีราคา early-bird — ซองทุกชุดบนชั้นเปิดขายในราคาเดียวกัน และทดลองเปิดฟรีก่อนได้ทุกใบ"
                    : "No queue, no early-bird price. Every sealed pack on the shelf sells at the same price — and each one has a free demo first."}
                </p>
              </div>
            </div>
            <Link href="/packs" className="shrink-0">
              <Button variant="outline" className="gap-2">
                {th ? "ไปที่ชั้นวาง" : "Go to the shelf"} <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* ─────────────────────────────────────────────────────────────
          4. ชั้นวางซอง: กริดเท่ากันโดยตั้งใจ — หน้านี้ใช้เทียบราคา/จำนวนใบ
         ───────────────────────────────────────────────────────────── */}
      <section className="mx-auto mt-16 max-w-7xl px-4 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[rgba(234,217,176,0.14)] pb-4">
          <div>
            <div className="eyebrow">{t("home.shelf.kicker")}</div>
            <h2 className="mt-2 font-display text-[1.7rem] font-extrabold leading-tight text-paper sm:text-[2rem]">
              {t("home.shelf.title")}
            </h2>
            <p className="mt-1.5 font-mono text-[10.5px] uppercase tracking-[0.09em] text-muted">{t("home.shelf.sub")}</p>
          </div>
          <Link
            href="/packs"
            className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-gold/85 transition hover:text-gold"
          >
            {t("home.allpacks")}
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {!ready
            ? Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="aspect-[3/4.9] w-full rounded-[18px]" />)
            : shelf.length > 0
              ? shelf.map((p) => <PackCard key={p.id} pack={p} />)
              : (
                <div className="col-span-full rounded-[16px] border border-dashed border-[rgba(234,217,176,0.2)] bg-surface/50 px-6 py-12 text-center">
                  <Package className="mx-auto h-8 w-8 text-muted/60" />
                  <p className="mt-3 text-sm font-semibold text-paper/80">
                    {th ? "ชั้นวางกำลังเติมของ" : "The shelf is being restocked"}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    {th ? "ไม่มีซองเปิดขายอยู่ตอนนี้ — กลับมาเช็คใหม่ หรือดูซองทั้งหมดก่อน" : "No packs are on sale right now — check back soon, or browse every pack we've stocked."}
                  </p>
                  <Link href="/packs" className="mt-4 inline-block">
                    <Button variant="outline" size="sm">{t("home.allpacks")}</Button>
                  </Link>
                </div>
              )}
        </div>
      </section>

      {/* ─────────────────────────────────────────────────────────────
          5. จังหวะการฉีกซอง: สี่บีต ledger เยื้องขั้นบันได (ไม่ใช่ 3 การ์ดเท่ากัน)
         ───────────────────────────────────────────────────────────── */}
      <section className="mx-auto mt-20 max-w-7xl px-4 sm:px-6">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.4fr)] lg:gap-14">
          <div>
            <div className="eyebrow">{t("home.unwrap.kicker")}</div>
            <h2 className="mt-3 font-display text-[1.9rem] font-extrabold leading-[1.1] text-paper sm:text-[2.4rem]">
              {t("home.unwrap.title")}
            </h2>
            <p className="mt-4 max-w-md text-sm leading-[1.85] text-muted">{t("home.unwrap.sub")}</p>
          </div>
          <div className="border-t border-[rgba(234,217,176,0.14)]">
            {[
              { n: "01", name: t("home.unwrap.step1"), body: t("home.unwrap.step1d"), indent: "" },
              { n: "02", name: t("home.unwrap.step2"), body: t("home.unwrap.step2d"), indent: "sm:pl-12" },
              { n: "03", name: t("home.unwrap.step3"), body: t("home.unwrap.step3d"), indent: "sm:pl-24" },
              { n: "04", name: t("home.unwrap.step4"), body: t("home.unwrap.step4d"), indent: "sm:pl-36" },
            ].map((s) => (
              <div
                key={s.n}
                className={cn("group grid grid-cols-[52px_1fr] items-baseline gap-x-4 border-b border-[rgba(234,217,176,0.14)] py-5 transition-colors hover:bg-paper/[0.02] sm:grid-cols-[96px_minmax(0,190px)_1fr_24px] sm:gap-x-6", s.indent)}
              >
                <div className="num-outline row-span-2 font-display text-[2.1rem] font-extrabold leading-none sm:row-span-1 sm:text-[3.2rem]">
                  {s.n}
                </div>
                <div className="font-display text-base font-bold text-paper sm:text-lg">{s.name}</div>
                <p className="col-start-2 mt-1 max-w-md text-[13px] leading-relaxed text-muted sm:col-start-auto sm:mt-0">
                  {s.body}
                </p>
                <ArrowRight className="hidden h-4 w-4 text-gold/60 transition-transform group-hover:translate-x-1 sm:block" aria-hidden />
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ─────────────────────────────────────────────────────────────
          6. ปิดท้าย: พูดความเสี่ยงก่อนขาย + CTA เบ้ซ้าย ภาพซองขวา
         ───────────────────────────────────────────────────────────── */}
      <section className="mx-auto mt-20 max-w-7xl px-4 sm:px-6">
        <div className="grain relative overflow-hidden rounded-[24px] border border-[rgba(224,168,46,0.22)] bg-surface2">
          <div className="dot-grid absolute inset-0 opacity-50" aria-hidden />
          <div className="relative grid gap-10 px-6 py-9 sm:px-10 sm:py-12 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,0.65fr)] lg:items-center">
            <div>
              <div className="eyebrow">{t("home.closing.eyebrow")}</div>
              <h2 className="mt-3 max-w-xl font-display text-[1.8rem] font-extrabold leading-[1.12] text-paper sm:text-[2.3rem]">
                {t("home.closing.title")}
              </h2>
              <p className="mt-4 max-w-xl text-[13.5px] leading-[1.85] text-muted">{t("home.closing.body")}</p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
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
              <div className="mt-5 font-mono text-[10px] uppercase tracking-[0.12em] text-muted/70">
                {th ? "สมัครฟรี · เติมผ่าน PromptPay · อายุ 18+ · เล่นอย่างมีสติ" : "Free to join · PromptPay top-up · 18+ · play with limits"}
              </div>
            </div>
            {/* ภาพซองสองใบซ้อนกัน — ตำแหน่งวางภาพ ไม่ใช่ภาพประกอบสวย ๆ ลอยกลาง */}
            <div className="relative hidden h-52 lg:block" aria-hidden>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/foil-pack.jpg"
                alt=""
                className="absolute right-2 top-0 w-40 rotate-[6deg] rounded-[10px] border border-[rgba(234,217,176,0.2)] shadow-[7px_7px_0_rgba(224,168,46,0.28)]"
                loading="lazy"
              />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/hero-mega-charizard-y.png"
                alt=""
                className="absolute -left-2 bottom-0 w-36 -rotate-[7deg] select-none drop-shadow-[0_14px_30px_rgba(0,0,0,0.7)]"
                loading="lazy"
              />
            </div>
          </div>
        </div>
      </section>

      {/* แถวปิดท้ายแบบใบเสร็จ: ไม่มี next-step อื่นให้กด — ทางเดินจบที่ทางเลือกของตัวเอง */}
      <section className="mx-auto mt-10 max-w-7xl px-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-dashed border-[rgba(234,217,176,0.18)] pt-4 font-mono text-[10px] uppercase tracking-[0.1em] text-muted/60">
          <span className="flex items-center gap-1.5">
            <Zap className="h-3 w-3 text-gold/70" />
            {th ? "พอยต์ไม่มีวันหมดอายุ" : "Points never expire"}
          </span>
          
          <span>{th ? "ไม่มีระบบกู้ยืมหรือเครดิต" : "No credit. No loans."}</span>
          <span>{th ? "ทุกการ์ดมีเลขกำกับในระบบ" : "Every card has a ledger ID"}</span>
        </div>
      </section>
    </div>
  );
}
