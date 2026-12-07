"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Boxes,
  Coins,
  Dices,
  PackageOpen,
  Search,
  Sparkles,
  Ticket,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { Badge, Button, Card, Input, Skeleton } from "@/components/ui";
import { boxName } from "@/lib/lootbox-name";
import { cn, fmt } from "@/lib/utils";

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

const RARITY_ORDER = ["legendary", "epic", "rare", "uncommon", "common"];

const RARITY_STYLE: Record<string, string> = {
  legendary: "border-amber-300/40 bg-amber-300/10 text-amber-200",
  epic: "border-violet-300/40 bg-violet-300/10 text-violet-200",
  rare: "border-sky-300/40 bg-sky-300/10 text-sky-200",
  uncommon: "border-emerald-300/40 bg-emerald-300/10 text-emerald-200",
  common: "border-white/15 bg-white/[0.05] text-white/55",
};

const RARITY_LABEL: Record<string, [string, string]> = {
  legendary: ["ตำนาน", "Legendary"],
  epic: ["มหากาพย์", "Epic"],
  rare: ["หายาก", "Rare"],
  uncommon: ["ไม่ธรรมดา", "Uncommon"],
  common: ["ธรรมดา", "Common"],
};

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
      className="group relative isolate flex flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0d1017] transition duration-300 hover:border-gold/35 hover:shadow-[0_0_50px_-20px_#e0b44c88]"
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
          <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-md border border-gold/30 bg-black/65 px-2 py-1 font-mono text-[11px] font-bold text-gold backdrop-blur">
            <Sparkles className="h-3 w-3" />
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
              <span className="font-mono text-lg font-black tabular-nums text-gold">{fmt(Number(box.price_points))}</span>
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

  // The server gives the first paint when it can reach Supabase. If that
  // returned nothing (no env at build time, or a cold cache) the browser reads
  // the same table directly, so the hall is never an empty page.
  useEffect(() => {
    if (initialBoxes && initialBoxes.length) return;
    void supabase
      .from("tcg_loot_boxes")
      .select("id,slug,name,name_th,name_en,image_url,description,price_points")
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true })
      .limit(200)
      .then(({ data }) => setBoxes((data as PublicBox[] | null) ?? []));
  }, [initialBoxes]);

  // Server data can arrive as `null` (env missing) rather than `[]`. Normalise
  // once so "still loading" and "nothing on sale" are different states.
  const loaded = boxes !== null;

  // Item counts and the best pull per box. Read from the public item view so a
  // box can be compared before it is opened.
  useEffect(() => {
    if (!boxes?.length) return;
    void supabase
      .from("tcg_loot_items")
      .select("box_id,rarity,value_points")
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

  const cheapest = useMemo(
    () => (boxes?.length ? Math.min(...boxes.map((b) => Number(b.price_points))) : null),
    [boxes],
  );
  const richest = useMemo(
    () => Math.max(0, ...Object.values(odds).map((o) => o.top_value)),
    [odds],
  );

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
      {/* ── header ───────────────────────────────────────────────────────── */}
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div>
          <div className="text-[12px] font-semibold uppercase tracking-[0.2em] text-white/35">
            {th ? "กล่องสุ่ม" : "Loot boxes"}
          </div>
          <h1 className="text-fluid-h2 mt-2 font-display font-extrabold leading-none">
            {th ? "เปิดกล่อง" : "Open a box"}
          </h1>
        </div>
        <p className="max-w-xs text-sm leading-6 text-white/40 sm:text-right">
          {th
            ? "เลือกกล่องที่อยากเปิด ทุกกล่องเปิดด้วยพอยต์และขายคืนได้ทันที"
            : "Pick a box and open it with points — everything is buyback-ready."}
        </p>
      </header>

      {/* ── what the hall holds ──────────────────────────────────────────── */}
      <div className="mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {[
          { icon: <Boxes className="h-3.5 w-3.5" />, label: th ? "กล่องที่ขาย" : "Boxes live", value: boxes?.length ?? 0 },
          {
            icon: <Coins className="h-3.5 w-3.5" />,
            label: th ? "เริ่มต้นที่" : "From",
            value: cheapest !== null ? fmt(cheapest) : "—",
          },
          { icon: <Sparkles className="h-3.5 w-3.5" />, label: th ? "รางวัลสูงสุด" : "Top prize", value: richest ? fmt(richest) : "—" },
          { icon: <Ticket className="h-3.5 w-3.5" />, label: th ? "รวมไอเทม" : "Items", value: Object.values(odds).reduce((a, o) => a + o.items, 0) },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border border-white/[0.07] bg-white/[0.022] px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-[11px] text-white/35">
              <span className="text-gold/70">{s.icon}</span>
              {s.label}
            </div>
            <div className="mt-1 font-mono text-lg font-bold tabular-nums text-white/85">{String(s.value)}</div>
          </div>
        ))}
      </div>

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
                  ? "border-transparent bg-[#2a231b] text-[#f4ecda] ring-1 ring-gold/40"
                  : "border-white/10 bg-white/[0.04] text-white/50 hover:border-white/25 hover:text-white",
              )}
            >
              {th ? o.th : o.en}
            </button>
          ))}
        </div>
        <Badge className="ml-auto">
          {shown.length} {th ? "กล่อง" : "boxes"}
        </Badge>
      </div>

      {/* ── the hall ─────────────────────────────────────────────────────── */}
      {!loaded ? (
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

      {/* ── how a box works, in three beats ──────────────────────────────── */}
      <section className="mt-12 grid gap-3 sm:grid-cols-3">
        {[
          {
            icon: <Dices className="h-4 w-4" />,
            th: "สุ่มบนเซิร์ฟเวอร์",
            en: "Rolled on the server",
            subTh: "ทุกใบถูกสุ่มฝั่งเซิร์ฟเวอร์ด้วยน้ำหนักที่ประกาศไว้ ตรวจย้อนหลังได้",
            subEn: "Every drop is rolled server-side against the published weights.",
          },
          {
            icon: <PackageOpen className="h-4 w-4" />,
            th: "เก็บหรือขายคืน",
            en: "Keep or sell back",
            subTh: "ได้ไอเทมแล้วเลือกเก็บเข้ากระเป๋า หรือขายคืนเป็นพอยต์ทันที",
            subEn: "Keep the item in your wallet, or turn it straight back into points.",
          },
          {
            icon: <Sparkles className="h-4 w-4" />,
            th: "ระดับไอเทม",
            en: "Item tiers",
            subTh: RARITY_ORDER.map((r) => (th ? RARITY_LABEL[r][0] : RARITY_LABEL[r][1])).join(" · "),
            subEn: RARITY_ORDER.map((r) => RARITY_LABEL[r][1]).join(" · "),
          },
        ].map((beat) => (
          <Card key={beat.en} className="p-4">
            <div className="flex items-center gap-2 text-gold/80">{beat.icon}</div>
            <div className="mt-2 text-sm font-bold text-white/85">{th ? beat.th : beat.en}</div>
            <p className="mt-1 text-xs leading-5 text-white/40">{th ? beat.subTh : beat.subEn}</p>
          </Card>
        ))}
      </section>
    </div>
  );
}
