"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, BookOpen, Check, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/providers";
import { useI18n } from "@/lib/i18n";
import { Button, Card, Input, Modal, Skeleton } from "@/components/ui";
import { fmt } from "@/lib/utils";
import { formatBaht, liveValue } from "@/lib/price";

type SetIndex = {
  set_id: string;
  set_name: string;
  series_id: string;
  series_name: string;
  series_sort: number;
  release_date: string | null;
  symbol_url: string | null;
  total: number | null;
  card_count: number;
  species_count: number;
};

type SetProgress = { set_id: string; species_owned: number; last_at: string | null };

type CardRow = {
  card_id: string;
  species: string;
  rarity: string | null;
  rarity_tier: string | null;
  image_small: string | null;
  image_large: string | null;
  market_price_thb: number | null;
  price_source: string | null;
  buyback_points: number | null;
  is_chase: boolean | null;
  in_pool?: boolean | null;
};

const CARDS_PER_PAGE = 60;

type SetSort = "release-desc" | "release-asc" | "progress" | "name";
type CardSort = "price-desc" | "owned-desc" | "owned-asc" | "name";

export function CollectionBookView() {
  const { lang, t } = useI18n();
  const { profile } = useAuth();
  const th = lang === "th";

  const [tab, setTab] = useState<"mine" | "all">("mine");
  const [sets, setSets] = useState<SetIndex[] | null>(null);
  const [progress, setProgress] = useState<Map<string, SetProgress>>(new Map());
  const [owned, setOwned] = useState<Map<string, number>>(new Map());
  const [speciesTotal, setSpeciesTotal] = useState(0);
  const [totalOwnedCards, setTotalOwnedCards] = useState(0);

  const [setSort, setSetSort] = useState<SetSort>("release-desc");
  const [q, setQ] = useState("");

  const [openSet, setOpenSet] = useState<SetIndex | null>(null);
  const [cards, setCards] = useState<CardRow[] | null>(null);
  const [cardSort, setCardSort] = useState<CardSort>("price-desc");
  // Tapping a card opens its sheet: who it is, what it is worth, what it is worth back.
  const [detail, setDetail] = useState<CardRow | null>(null);
  const [cardQ, setCardQ] = useState("");
  const [cardPage, setCardPage] = useState(1);

  useEffect(() => {
    if (!profile) return;
    void supabase
      .from("tcg_v_set_index")
      .select("set_id,set_name,series_id,series_name,series_sort,release_date,symbol_url,total,card_count,species_count")
      .then(({ data }) => setSets((data as SetIndex[]) ?? []));
    void supabase
      .from("tcg_v_user_set_progress")
      .select("set_id,species_owned,last_at")
      .eq("user_id", profile.id)
      .then(({ data }) => {
        const m = new Map<string, SetProgress>();
        (data as SetProgress[]).forEach((r) => m.set(r.set_id, r));
        setProgress(m);
      });
    void supabase
      .from("tcg_v_user_species")
      .select("species,owned,last_at")
      .eq("user_id", profile.id)
      .order("owned", { ascending: false })
      .limit(3000)
      .then(({ data }) => {
        const rows = (data as { species: string; owned: number; last_at: string | null }[]) ?? [];
        const m = new Map<string, number>();
        let cards = 0;
        rows.forEach((r) => {
          m.set(r.species, r.owned);
          cards += r.owned;
        });
        setOwned(m);
        setTotalOwnedCards(cards);
      });
    void supabase
      .from("tcg_v_species")
      .select("species", { count: "exact", head: true })
      .then(({ count }) => setSpeciesTotal(count ?? 0));
  }, [profile]);

  const progressOf = (s: SetIndex) => progress.get(s.set_id)?.species_owned ?? 0;

  const shownSets = useMemo(() => {
    if (!sets) return [];
    let rows = sets;
    if (tab === "mine") rows = rows.filter((s) => progressOf(s) > 0);
    if (q.trim()) {
      const needle = q.trim().toLowerCase();
      rows = rows.filter((s) => `${s.set_name} ${s.series_name}`.toLowerCase().includes(needle));
    }
    const sorted = [...rows];
    if (setSort === "release-desc") sorted.sort((a, b) => (b.release_date ?? "").localeCompare(a.release_date ?? ""));
    else if (setSort === "release-asc") sorted.sort((a, b) => (a.release_date ?? "").localeCompare(b.release_date ?? ""));
    else if (setSort === "progress") sorted.sort((a, b) => progressOf(b) / (b.species_count || 1) - progressOf(a) / (a.species_count || 1));
    else sorted.sort((a, b) => a.set_name.localeCompare(b.set_name));
    return sorted;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sets, progress, tab, q, setSort]);

  const openSetById = async (s: SetIndex) => {
    setOpenSet(s);
    setCards(null);
    setCardQ("");
    setCardPage(1);
    const { data } = await supabase.rpc("tcg_set_cards", { p_set_id: s.set_id });
    setCards((data as CardRow[]) ?? []);
  };

  // What the set is worth on the real market, so completing a set has a number attached.
  const setValue = useMemo(() => {
    if (!cards) return { total: 0, priced: 0 };
    let total = 0;
    let priced = 0;
    for (const c of cards) {
      const v = liveValue(c.price_source, c.market_price_thb);
      if (v > 0) {
        total += v;
        priced += 1;
      }
    }
    return { total, priced };
  }, [cards]);

  const filteredCards = useMemo(() => {
    if (!cards) return [];
    let rows = cards;
    if (cardQ.trim()) {
      const needle = cardQ.trim().toLowerCase();
      rows = rows.filter((c) => c.species.toLowerCase().includes(needle) || (c.rarity ?? "").toLowerCase().includes(needle));
    }
    const sorted = [...rows];
    if (cardSort === "price-desc") sorted.sort((a, b) => (b.market_price_thb ?? 0) - (a.market_price_thb ?? 0));
    else if (cardSort === "owned-desc") sorted.sort((a, b) => (owned.get(b.species) ?? 0) - (owned.get(a.species) ?? 0));
    else if (cardSort === "owned-asc") sorted.sort((a, b) => (owned.get(a.species) ?? 0) - (owned.get(b.species) ?? 0));
    else sorted.sort((a, b) => a.species.localeCompare(b.species));
    return sorted;
  }, [cards, cardQ, cardSort, owned]);

  const cardPageCount = Math.max(1, Math.ceil(filteredCards.length / CARDS_PER_PAGE));
  const safeCardPage = Math.min(cardPage, cardPageCount);
  const cardPageItems = useMemo(() => {
    const nums: number[] = [];
    const from = Math.max(1, safeCardPage - 2);
    const to = Math.min(cardPageCount, from + 4);
    for (let i = Math.max(1, to - 4); i <= to; i++) nums.push(i);
    return nums;
  }, [safeCardPage, cardPageCount]);

  if (!profile)
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <p className="text-sm text-white/50">{th ? "กรุณาเข้าสู่ระบบ" : "Please sign in"}</p>
        <Link href="/login" className="mt-4 inline-block">
          <Button>{t("nav.login")}</Button>
        </Link>
      </div>
    );

  const setSortOptions: { key: SetSort; label: string }[] = [
    { key: "release-desc", label: th ? "ชุดใหม่→เก่า" : "Newest sets" },
    { key: "release-asc", label: th ? "ชุดเก่า→ใหม่" : "Oldest sets" },
    { key: "progress", label: th ? "ครบมาก→น้อย" : "Most complete" },
    { key: "name", label: th ? "ชื่อ A–Z" : "Name A–Z" },
  ];
  const cardSortOptions: { key: CardSort; label: string }[] = [
    { key: "price-desc", label: th ? "หายาก→ธรรมดา" : "Rarest first" },
    { key: "owned-desc", label: th ? "ที่มีเยอะ→น้อย" : "Most owned" },
    { key: "owned-asc", label: th ? "ที่มีน้อย→เยอะ" : "Least owned" },
    { key: "name", label: th ? "ชื่อ A–Z" : "Name A–Z" },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.2em] text-white/35">
            <BookOpen className="h-3.5 w-3.5" /> {th ? "สมุดสะสม" : "Collection book"}
          </div>
          <h1 className="mt-2 font-display text-2xl font-extrabold sm:text-3xl">
            {th ? "สมุดบันทึกการ์ดของฉัน" : "My card notebook"}
          </h1>
        </div>
        <div className="flex gap-6 text-right">
          <div>
            <div className="font-display text-2xl font-extrabold text-gold">{fmt(totalOwnedCards)}</div>
            <div className="text-[11px] uppercase tracking-wide text-white/35">{th ? "ใบทั้งหมด" : "Cards held"}</div>
          </div>
          <div>
            <div className="font-display text-2xl font-extrabold">
              {owned.size}
              <span className="text-sm font-semibold text-white/25"> / {fmt(speciesTotal)}</span>
            </div>
            <div className="text-[11px] uppercase tracking-wide text-white/35">{th ? "ชนิดที่เคยได้" : "Species seen"}</div>
          </div>
        </div>
      </div>

      {openSet ? (
        <>
          <button
            type="button"
            onClick={() => setOpenSet(null)}
            className="mt-5 inline-flex items-center gap-1.5 text-xs text-white/45 transition hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> {th ? "กลับไปเลือกชุด" : "Back to sets"}
          </button>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-extrabold">{openSet.set_name}</h2>
              <div className="mt-0.5 text-xs text-white/40">
                {openSet.series_name}
                {openSet.release_date ? ` · ${openSet.release_date.slice(0, 4)}` : ""} · {fmt(openSet.card_count)} {th ? "ใบในชุด" : "cards"}
              </div>
              {setValue.priced > 0 && (
                <div className="mt-1 text-xs text-white/45">
                  {th ? "มูลค่าตลาดรวมทั้งชุด" : "Set market value"}{" "}
                  <span className="font-semibold text-gold">฿{fmt(Math.round(setValue.total))}</span>{" "}
                  <span className="text-white/30">
                    ({fmt(setValue.priced)}/{fmt(openSet.card_count)} {th ? "ใบมีราคาจริง" : "priced"})
                  </span>
                </div>
              )}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/25" />
              <Input
                value={cardQ}
                onChange={(e) => {
                  setCardQ(e.target.value);
                  setCardPage(1);
                }}
                placeholder={th ? "ค้นหาในชุดนี้" : "Search within set"}
                className="pl-9"
              />
            </div>
          </div>
          <div className="no-scrollbar mt-3 flex flex-nowrap items-center gap-1.5 overflow-x-auto">
            {cardSortOptions.map((o) => (
              <button
                key={o.key}
                type="button"
                onClick={() => setCardSort(o.key)}
                className={`shrink-0 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                  cardSort === o.key
                    ? "border-gold/60 bg-gold/20 text-white"
                    : "border-white/10 bg-white/5 text-white/55 hover:border-white/25 hover:text-white"
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>

          {cards === null ? (
            <TileSkeletons />
          ) : (
            <>
              <div className="mt-5 grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
                {filteredCards.slice((safeCardPage - 1) * CARDS_PER_PAGE, safeCardPage * CARDS_PER_PAGE).map((c) => (
                  <Tile
                    key={c.card_id}
                    name={c.species}
                    sub={c.rarity || undefined}
                    image={c.image_small}
                    owned={owned.get(c.species) ?? 0}
                    price={liveValue(c.price_source, c.market_price_thb) || null}
                    lang={lang}
                    outsidePool={c.in_pool === false}
                    onOpen={() => setDetail(c)}
                  />
                ))}
              </div>
              {filteredCards.length === 0 && (
                <p className="py-16 text-center text-sm text-white/40">{th ? "ไม่พบการ์ดที่ค้นหา" : "No cards match that search."}</p>
              )}
              {cardPageCount > 1 && (
                <div className="mt-8 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCardPage(Math.max(1, safeCardPage - 1))}
                    disabled={safeCardPage === 1}
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-white/60 transition enabled:hover:border-white/25 enabled:hover:text-white disabled:opacity-30"
                    aria-label={th ? "หน้าก่อน" : "Previous page"}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  {cardPageItems.map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setCardPage(n)}
                      className={
                        n === safeCardPage
                          ? "h-9 min-w-9 rounded-lg border border-gold/60 bg-gold/20 px-2 text-sm font-semibold text-white"
                          : "h-9 min-w-9 rounded-lg border border-white/10 bg-white/5 px-2 text-sm font-semibold text-white/55 transition hover:border-white/25 hover:text-white"
                      }
                    >
                      {n}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setCardPage(Math.min(cardPageCount, safeCardPage + 1))}
                    disabled={safeCardPage === cardPageCount}
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-white/60 transition enabled:hover:border-white/25 enabled:hover:text-white disabled:opacity-30"
                    aria-label={th ? "หน้าถัดไป" : "Next page"}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                  <span className="ml-2 text-xs text-white/40">
                    {th ? `หน้า ${safeCardPage} / ${cardPageCount}` : `Page ${safeCardPage} / ${cardPageCount}`}
                  </span>
                </div>
              )}
            </>
          )}
        </>
      ) : (
        <>
          <div className="mt-7 flex flex-wrap items-center gap-2 border-b border-white/8 pb-3">
            {(
              [
                ["mine", th ? "การ์ดที่ฉันมี" : "My cards"],
                ["all", th ? "แค็ตตาล็อกทั้งหมด" : "Full catalog"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => {
                  setTab(key);
                  setQ("");
                }}
                className={`rounded-lg px-3 py-1.5 text-sm transition ${
                  tab === key ? "bg-white/10 text-white" : "text-white/50 hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
            <div className="relative ml-auto w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/25" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={th ? "ค้นหาชุด / ซีรีส์" : "Search sets"}
                className="pl-9"
              />
            </div>
          </div>

          <div className="no-scrollbar mt-3 flex flex-nowrap items-center gap-1.5 overflow-x-auto">
            <span className="shrink-0 text-xs text-white/35">{th ? "เรียงตาม:" : "Sort:"}</span>
            {setSortOptions.map((o) => (
              <button
                key={o.key}
                type="button"
                onClick={() => setSetSort(o.key)}
                className={`shrink-0 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                  setSort === o.key
                    ? "border-gold/60 bg-gold/20 text-white"
                    : "border-white/10 bg-white/5 text-white/55 hover:border-white/25 hover:text-white"
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>

          {sets === null ? (
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="h-28 w-full rounded-2xl" />
              ))}
            </div>
          ) : shownSets.length === 0 ? (
            <Card className="mt-8 p-12 text-center text-sm text-white/45">
              {tab === "mine"
                ? th
                  ? "สมุดยังว่าง — เปิดซองแล้วการ์ดจะเข้าที่นี่"
                  : "Your notebook is empty — pulls are recorded here automatically."
                : th
                  ? "ไม่พบชุดที่ค้นหา"
                  : "No sets match that search."}
              {tab === "mine" && (
                <div className="mt-4">
                  <Link href="/packs">
                    <Button variant="gold">{th ? "เลือกซองการ์ด" : "Browse packs"}</Button>
                  </Link>
                </div>
              )}
            </Card>
          ) : (
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {shownSets.map((s) => {
                const own = progressOf(s);
                const pct = s.species_count ? Math.round((own / s.species_count) * 100) : 0;
                return (
                  <button
                    key={s.set_id}
                    type="button"
                    onClick={() => void openSetById(s)}
                    className="group flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-white/25 hover:bg-white/[0.06]"
                  >
                    {s.symbol_url ? (
                      <img
                        src={s.symbol_url}
                        alt=""
                        loading="lazy"
                        className="h-10 w-10 shrink-0 object-contain"
                        onError={(e) => {
                          e.currentTarget.style.visibility = "hidden";
                        }}
                      />
                    ) : (
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/5 text-[11px] font-bold text-white/40">
                        {s.set_name.slice(0, 2).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-white/90">{s.set_name}</div>
                      <div className="mt-0.5 truncate text-[12px] text-white/40">
                        {s.series_name}
                        {s.release_date ? ` · ${s.release_date.slice(0, 4)}` : ""}
                      </div>
                      {tab === "mine" ? (
                        <div className="mt-1.5 flex items-center gap-2">
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                            <div className="h-full rounded-full bg-emerald-400/80" style={{ width: `${pct}%` }} />
                          </div>
                          <span className="shrink-0 text-[11px] font-semibold text-emerald-300/90">
                            {own}/{s.species_count}
                          </span>
                        </div>
                      ) : (
                        <div className="mt-1 text-[11px] text-white/35">
                          {fmt(s.card_count)} {th ? "ใบ" : "cards"}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}

      <CardSheet card={detail} owned={detail ? (owned.get(detail.species) ?? 0) : 0} lang={lang} userId={profile?.id ?? null} onClose={() => setDetail(null)} />
    </div>
  );
}

/**
 * One card, up close: the big art, the real market price (never a placeholder), what the
 * shop would pay back for it, and how many copies the player already has.
 */
function CardSheet({ card, owned, lang, userId, onClose }: { card: CardRow | null; owned: number; lang: string; userId: string | null; onClose: () => void }) {
  const th = lang === "th";
  const market = card ? liveValue(card.price_source, card.market_price_thb) : 0;
  // What the player would actually get back is the snapshot taken when they pulled the card,
  // not the card's price today — show the locked number, not a number that may have moved.
  const [lockedState, setLockedState] = useState<{ cardId: string; points: number; status: string } | null>(null);
  const cardId = card?.card_id ?? null;
  const locked = lockedState && lockedState.cardId === cardId ? lockedState : null;
  useEffect(() => {
    if (!cardId || !userId) return;
    let active = true;
    void supabase
      .from("tcg_vault_items")
      .select("buyback_points_snapshot,status")
      .eq("user_id", userId)
      .eq("card_id", cardId)
      .order("buyback_points_snapshot", { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        if (!active || !data) return;
        setLockedState({ cardId, points: Number(data.buyback_points_snapshot ?? 0), status: String(data.status ?? "") });
      });
    return () => {
      active = false;
    };
  }, [cardId, userId]);
  return (
    <Modal open={!!card} onClose={onClose} label={card?.species ?? ""}>
      {card && (
        <div className="flex max-h-[85dvh] flex-col gap-4 overflow-y-auto p-5 sm:flex-row">
          <div className="mx-auto w-full max-w-[240px] shrink-0 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
            {card.image_large || card.image_small ? (
              <img src={card.image_large || card.image_small || ""} alt={card.species} className="h-full w-full object-contain" />
            ) : (
              <div className="flex aspect-[5/7] items-center justify-center px-3 text-center text-xs text-white/30">{card.species}</div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold text-white">{card.species}</h3>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  {card.rarity && <span className="rounded-md bg-white/10 px-2 py-0.5 text-[11px] text-white/70">{card.rarity}</span>}
                  {card.rarity_tier && <span className="rounded-md bg-gold/15 px-2 py-0.5 text-[11px] capitalize text-gold/90">{card.rarity_tier}</span>}
                  {card.is_chase && <span className="rounded-md bg-fuchsia-500/20 px-2 py-0.5 text-[11px] font-semibold text-fuchsia-200">{th ? "การ์ดไฮไลต์ของชุด" : "Set chase card"}</span>}
                </div>
              </div>
              <button type="button" onClick={onClose} aria-label={th ? "ปิด" : "Close"} className="rounded-lg p-1.5 text-white/50 hover:bg-white/10 hover:text-white">
                ✕
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-white/8 bg-white/[0.03] p-3">
                <div className="text-[11px] text-white/40">{th ? "มูลค่าตลาด" : "Market value"}</div>
                <div className="mt-0.5 text-base font-bold tabular-nums text-gold">
                  {market > 0 ? formatBaht(market) : <span className="text-sm font-medium text-white/35">{th ? "ยังไม่มีราคา" : "No live price"}</span>}
                </div>
              </div>
              <div className="rounded-xl border border-white/8 bg-white/[0.03] p-3">
                <div className="text-[11px] text-white/40">{th ? "ขายคืนได้" : "Buyback"}</div>
                <div className="mt-0.5 text-base font-bold tabular-nums text-emerald-300">
                  {locked ? (
                    <>
                      {fmt(locked.points)} <span className="text-[11px] font-medium text-white/40">{th ? "พอยต์" : "pts"}</span>
                    </>
                  ) : (
                    <span className="text-sm font-medium text-white/35">{th ? "—" : "—"}</span>
                  )}
                </div>
                <div className="text-[10px] text-white/30">
                  {locked
                    ? locked.status === "in_vault"
                      ? th ? "ขั้นต่ำล็อกไว้ตอนได้การ์ด" : "floor set at pull"
                      : th ? "ขายคืนไปแล้ว" : "already sold"
                    : th ? "ยังไม่มีในคลัง" : "not in vault"}
                </div>
              </div>
            </div>

            <div className="mt-2 rounded-xl border border-white/8 bg-white/[0.03] p-3 text-[12px] text-white/55">
              {owned > 0
                ? th ? `คุณมีการ์ดนี้ ${owned} ใบ` : `You own ${owned} cop${owned === 1 ? "y" : "ies"}.`
                : card.in_pool === false
                  ? th ? "ยังไม่เคยได้การ์ดใบนี้ — ใบนี้ไม่ได้อยู่ในซองของชุดนี้" : "Not in your notebook yet — this card is not in the set's packs."
                  : th ? "ยังไม่เคยได้การ์ดใบนี้ — อยู่ในพูลของชุดนี้" : "Not in your notebook yet — it is in this set's packs."}
            </div>
            {market > 0 && (
              <p className="mt-2 text-[10px] leading-relaxed text-white/25">
                {th ? "ราคาตลาดอัปเดตจาก tcgdex ทุกคืน · พอยต์ขายคืนมีขั้นต่ำล็อกไว้ตอนได้การ์ด ถ้าราคาตลาดขึ้นจะได้ตามราคาใหม่ ไม่ลดต่ำกว่าขั้นต่ำ" : "Market price refreshes nightly from tcgdex · buyback has a floor set at pull time; if the market rises you get the higher amount, never less than the floor."}
              </p>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

function Tile({ name, sub, image, owned, price, lang, outsidePool, onOpen }: { name: string; sub?: string; image: string | null; owned: number; price?: number | null; lang: string; outsidePool?: boolean; onOpen?: () => void }) {
  const th = lang === "th";
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${name}${price ? ` ${formatBaht(price)}` : ""}`}
      className={`group relative overflow-hidden rounded-xl border text-left transition hover:border-gold/40 focus-visible:border-gold/60 focus-visible:outline-none ${owned > 0 ? "border-white/12 bg-white/[0.04]" : "border-white/6 bg-white/[0.015]"}`}
    >
      <div className={`relative aspect-[5/7] ${owned > 0 ? "" : "opacity-40 grayscale"}`}>
        {image ? (
          <img src={image} alt={name} loading="lazy" className="h-full w-full object-contain" />
        ) : (
          <div className="flex h-full items-center justify-center px-2 text-center text-[11px] text-white/30">{name}</div>
        )}
      </div>
      <div className="flex items-center justify-between gap-1 border-t border-white/6 px-2 py-1.5">
        <span className="min-w-0">
          <span className="block truncate text-[12px] font-medium text-white/80">{name}</span>
          {sub && <span className="block truncate text-[10px] text-white/35">{sub}</span>}
          {(price ?? 0) > 0 && (
            <span className="block truncate text-[10px] tabular-nums text-gold/70">฿{price!.toLocaleString("en-US")}</span>
          )}
        </span>
        {owned > 0 ? (
          <span className="flex shrink-0 items-center gap-0.5 rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[11px] font-bold text-emerald-300">
            <Check className="h-2.5 w-2.5" />×{owned}
          </span>
        ) : outsidePool ? (
          <span className="shrink-0 text-[10px] text-white/25" title={th ? "ไม่ได้อยู่ในพูลของซองที่ขายอยู่" : "not in any live pack pool"}>
            {th ? "นอกพูล" : "not in packs"}
          </span>
        ) : (
          <span className="shrink-0 text-[10px] text-white/25">{th ? "ยังไม่เคยได้" : "not yet"}</span>
        )}
      </div>
    </button>
  );
}

function TileSkeletons() {
  return (
    <div className="mt-5 grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
      {Array.from({ length: 12 }).map((_, i) => (
        <Skeleton key={i} className="aspect-[5/7] w-full rounded-xl" />
      ))}
    </div>
  );
}
