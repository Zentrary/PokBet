"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, ArrowUpRight, PackageOpen, Search } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { Badge, Button, Card, Input, Skeleton } from "@/components/ui";
import { boxName } from "@/lib/lootbox-name";
import { cn, fmt } from "@/lib/utils";
import { withTimeout } from "@/lib/with-timeout";

/** Long enough for a cold read, short enough that a wedged database shows an error, not a skeleton. */
const BOX_LOAD_DEADLINE_MS = 12_000;

export type PublicBox = {
  id: string;
  slug: string;
  name: string;
  name_th: string | null;
  name_en: string | null;
  image_url: string;
  description: string;
  price_points: number;
};

/** What an item in a box looks like when we quote the odds strip. */
type BoxOdds = { box_id: string; rarity: string; items: number; top_value: number };

/**
 * One box on the hall.
 *
 * The tile is the whole card: cover, name, the price in the same gold numeral
 * the rest of the site uses, and a right-hand column with the item count and
 * the best thing inside, so a player can compare two boxes without opening
 * either. Everything links straight to that box's own page.
 */
function BoxCard({ box, odds, th }: { box: PublicBox; odds?: BoxOdds; th: boolean }) {
  const title = boxName(box, th);
  return (
    <Link
      href={`/games/lootbox/${box.slug}`}
      aria-label={title}
      className="group relative isolate flex flex-col overflow-hidden rounded-2xl border border-white/[0.06] bg-[#1e2026] transition duration-300 hover:border-[#33ff88]/35 hover:shadow-[0_0_50px_-20px_#e0b44c88]"
    >
      <div className="relative aspect-[16/10] overflow-hidden">
        {box.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={box.image_url}
            alt=""
            className="absolute inset-0 h-full w-full object-cover transition duration-700 ease-out group-hover:scale-[1.05]"
            loading="lazy"
            draggable={false}
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center bg-[#151920]">
            <PackageOpen className="h-10 w-10 text-white/15" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#0d1017] via-[#0d1017]/35 to-transparent" />
        <div className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-white/[0.06]" />

        {odds && odds.top_value > 0 && (
          <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-md border border-[#33ff88]/30 bg-black/65 px-2 py-1 font-mono text-[11px] font-bold text-[#33ff88] backdrop-blur">
            {th ? "สูงสุด" : "up to"} {fmt(odds.top_value)}
          </span>
        )}

        <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-[11px] font-bold text-ink opacity-0 transition group-hover:opacity-100">
          {th ? "เปิดกล่อง" : "Open box"}
          <ArrowUpRight className="h-3.5 w-3.5" />
        </span>
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div>
          <h3 className="font-display text-base font-extrabold leading-tight text-white sm:text-lg">{title}</h3>
          {box.description?.trim() && (
            <p className="mt-1 line-clamp-2 text-xs leading-5 text-white/40">{box.description.trim()}</p>
          )}
        </div>

        <div className="mt-auto flex items-end justify-between gap-3 border-t border-white/[0.07] pt-3">
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/30">
              {th ? "ราคาเปิด" : "Price"}
            </div>
            <div className="mt-0.5 flex items-baseline gap-1">
              <span className="font-mono text-lg font-black tabular-nums text-[#33ff88]">{fmt(Number(box.price_points))}</span>
              <span className="text-[11px] text-white/40">{th ? "พอยต์" : "pts"}</span>
            </div>
          </div>
          {odds && (
            <div className="text-right">
              <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/30">
                {th ? "ไอเทม" : "Items"}
              </div>
              <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-white/70">{odds.items}</div>
            </div>
          )}
        </div>
      </div>
    </Link>
  );
}

export function LootboxHall({ initialBoxes = null }: { initialBoxes?: PublicBox[] | null }) {
  const { lang } = useI18n();
  const th = lang === "th";

  const [boxes, setBoxes] = useState<PublicBox[] | null>(initialBoxes);
  const [odds, setOdds] = useState<Record<string, BoxOdds>>({});
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"cheap" | "rich">("cheap");
  /** A read that failed is not the same as a shop with nothing in it — they need different copy. */
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // The server gives the first paint when it can reach Supabase. If that
  // returned nothing (no env at build time, or a cold cache) the browser reads
  // the same table directly, so the hall is never an empty page.
  useEffect(() => {
    if (attempt === 0 && initialBoxes && initialBoxes.length) return;
    let alive = true;
    void withTimeout(
      supabase
        .from("tcg_loot_boxes")
        .select("id,slug,name,name_th,name_en,image_url,description,price_points")
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true })
        .limit(200),
      BOX_LOAD_DEADLINE_MS,
    )
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) {
          setFailed(true);
          return;
        }
        setFailed(false);
        setBoxes((data as PublicBox[] | null) ?? []);
      })
      // A timeout or a dropped connection used to leave `boxes` at null forever: six skeleton
      // tiles and a counter reading "0 กล่อง", which players read as "the shop is empty".
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [initialBoxes, attempt]);

  // Server data can arrive as `null` (env missing) rather than `[]`. Normalise
  // once so "still loading" and "nothing on sale" are different states.
  const loaded = boxes !== null;

  // Item counts and the best pull per box. Read from the public item view so a
  // box can be compared before it is opened.
  useEffect(() => {
    if (!boxes?.length) return;
    void withTimeout(
      supabase.from("tcg_loot_items").select("box_id,rarity,value_points"),
      BOX_LOAD_DEADLINE_MS,
    )
      .catch(() => ({ data: null }))
      .then(({ data }) => {
        const rows = (data as { box_id: string; rarity: string; value_points: number }[] | null) ?? [];
        const acc: Record<string, BoxOdds> = {};
        for (const r of rows) {
          const cur = acc[r.box_id] ?? { box_id: r.box_id, rarity: r.rarity, items: 0, top_value: 0 };
          cur.items += 1;
          cur.top_value = Math.max(cur.top_value, Number(r.value_points ?? 0));
          acc[r.box_id] = cur;
        }
        setOdds(acc);
      });
  }, [boxes]);

  const shown = useMemo(() => {
    let rows = boxes ?? [];
    if (q.trim()) {
      const n = q.trim().toLowerCase();
      rows = rows.filter(
        (b) =>
          b.name.toLowerCase().includes(n) ||
          (b.name_th ?? "").toLowerCase().includes(n) ||
          (b.name_en ?? "").toLowerCase().includes(n) ||
          (b.description ?? "").toLowerCase().includes(n),
      );
    }
    const sorted = [...rows];
    if (sort === "cheap") sorted.sort((a, b) => Number(a.price_points) - Number(b.price_points));
    else
      sorted.sort(
        (a, b) => (odds[b.id]?.top_value ?? 0) - (odds[a.id]?.top_value ?? 0),
      );
    return sorted;
  }, [boxes, q, sort, odds]);

  return (
    <div className="mx-auto w-full max-w-[1280px] px-3 py-6 sm:px-4 lg:px-6 sm:py-8">
      {/* ── header ───────────────────────────────────────────────────────── */}
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div>
          <div className="text-[12px] font-semibold uppercase tracking-[0.2em] text-[#33ff88]/70">
            {th ? "กล่องสุ่ม" : "Loot boxes"}
          </div>
          <h1 className="text-fluid-h2 mt-2 font-display font-extrabold leading-none">
            {th ? "เปิดกล่อง" : "Open a box"}
          </h1>
        </div>
      </header>

      {/* ── filter row: search on the left, sorts on the right ───────────── */}
      <div className="mt-6 flex flex-wrap items-center gap-2.5">
        <div className="relative min-w-[12rem] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/30" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={th ? "ค้นหากล่อง" : "Search boxes"}
            className="h-9 pl-9 text-sm"
          />
        </div>
        <div className="flex items-center gap-1.5">
          {(
            [
              { k: "cheap" as const, th: "ราคา", en: "Price" },
              { k: "rich" as const, th: "รางวัลใหญ่", en: "Top prize" },
            ]
          ).map((o) => (
            <button
              key={o.k}
              onClick={() => setSort(o.k)}
              className={cn(
                "rounded-[10px] border px-3 py-1.5 text-xs font-semibold transition",
                sort === o.k
                  ? "border-[#33ff88]/30 bg-[#33ff88]/15 text-[#33ff88]"
                  : "border-white/10 bg-white/[0.04] text-white/50 hover:border-white/25 hover:text-white",
              )}
            >
              {th ? o.th : o.en}
            </button>
          ))}
        </div>
        <Badge className="ml-auto">
          {loaded ? `${shown.length} ${th ? "กล่อง" : "boxes"}` : failed ? (th ? "โหลดไม่สำเร็จ" : "load failed") : "…"}
        </Badge>
      </div>

      {/* ── the hall ─────────────────────────────────────────────────────── */}
      {failed && !loaded ? (
        <Card className="mt-5 flex flex-col items-center gap-3 px-6 py-14 text-center">
          <PackageOpen className="h-9 w-9 text-white/20" />
          <div className="font-display text-base font-bold text-white">
            {th ? "โหลดรายการกล่องไม่สำเร็จ" : "Could not load the boxes"}
          </div>
          <div className="max-w-sm text-sm leading-6 text-white/50">
            {th
              ? "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ในขณะนี้ กล่องที่ซื้อไว้ยังอยู่ครบ ลองโหลดใหม่อีกครั้ง"
              : "The server is not answering right now. Your boxes are still safe — try again."}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setFailed(false);
                setAttempt((n) => n + 1);
              }}
            >
              {th ? "ลองใหม่" : "Retry"}
            </Button>
            <Link href="/status" className="text-xs font-semibold text-[#8ff3bd] underline underline-offset-2">
              {th ? "ดูสถานะระบบ" : "System status"}
            </Link>
          </div>
        </Card>
      ) : !loaded ? (
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="aspect-[16/13] w-full rounded-2xl" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <Card className="mt-5 flex flex-col items-center gap-3 px-6 py-14 text-center">
          <PackageOpen className="h-9 w-9 text-white/20" />
          <div className="text-sm text-white/50">
            {q.trim()
              ? th
                ? "ไม่พบกล่องที่ตรงกับคำค้น"
                : "No box matches that search."
              : th
                ? "ยังไม่มีกล่องขายอยู่ตอนนี้"
                : "No boxes are on sale right now."}
          </div>
          {!q.trim() && (
            <Link href="/games">
              <Button variant="ghost" size="sm">
                {th ? "ไปหน้าเกม" : "Go to games"} <ArrowRight className="ml-1 h-3.5 w-3.5" />
              </Button>
            </Link>
          )}
        </Card>
      ) : (
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((box) => (
            <BoxCard key={box.id} box={box} odds={odds[box.id]} th={th} />
          ))}
        </div>
      )}

    </div>
  );
}
