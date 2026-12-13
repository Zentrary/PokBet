"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CheckSquare, ChevronLeft, ChevronRight, Coins, Filter, Layers, PackageCheck, Square, Truck } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth, useToast } from "@/components/providers";
import { useConfirm } from "@/components/confirm";
import { useI18n } from "@/lib/i18n";
import { Button, Card, Input, Modal, Select, Skeleton, Badge } from "@/components/ui";
import { CardImage } from "@/components/card-image";
import { fmt, uid } from "@/lib/utils";
import { formatBaht, liveValue } from "@/lib/price";

type VaultItem = {
  id: string;
  card_id: string;
  card_name: string;
  image_small: string | null;
  image_large: string | null;
  set_id: string;
  rarity_tier: string;
  tier_name_th: string;
  tier_name_en: string;
  tier_color: string;
  status: string;
  buyback_points_snapshot: number;
  market_price_thb: number | null;
  price_source: string | null;
  acquired_at: string;
};

/** cards per request; PostgREST caps a single select at 1000 rows */
const PAGE = 240;
/** cards per book page — paginated, one page at a time, never one long scroll */
const PAGE_SIZE = 28;
/** tcg_buyback_cards accepts far more, but small batches keep each request fast and retryable */
const CHUNK = 300;

type Address = { id: string; label: string | null; recipient: string; phone: string; line1: string; subdistrict: string | null; district: string | null; province: string | null; postcode: string | null; is_default: boolean };

export function VaultView() {
  const { t, lang } = useI18n();
  const { profile, refresh, balance } = useAuth();
  const { push } = useToast();
  const confirm = useConfirm();
  const [items, setItems] = useState<VaultItem[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState("in_vault");
  const [tier, setTier] = useState("all");
  const [q, setQ] = useState("");
  // Sort by real market value once every card carries one; newest stays the default.
  const [sort, setSort] = useState<"new" | "value-desc" | "value-asc">("new");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(1);
  const gridRef = useRef<HTMLDivElement>(null);
  const [shipOpen, setShipOpen] = useState(false);
  const [shippingAvailable, setShippingAvailable] = useState<boolean | null>(null);
  const shippingNotice = lang === "th" ? "ขณะนี้ยังไม่เปิดให้บริการจัดส่งสินค้าจริง" : "Physical delivery is currently unavailable.";
  const openShipping = async () => {
    const { data, error } = await supabase.rpc("tcg_shipping_available");
    const available = !error && data === true;
    setShippingAvailable(available);
    if (!available) { push(shippingNotice, "error"); return; }
    setShipOpen(true);
  };
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [addressId, setAddressId] = useState<string>("");
  const [form, setForm] = useState({ recipient: "", phone: "", line1: "", subdistrict: "", district: "", province: "", postcode: "" });
  // Resale fee set by the admin: shown before selling so nobody is surprised by the payout.
  const [fee, setFee] = useState<{ percent: number; enabled: boolean }>({ percent: 0, enabled: false });

  /** the vault can hold thousands of cards — load a window at a time instead of a hard 600 cap */
  const load = useCallback(async () => {
    if (!profile) return;
    const { data } = await supabase
      .from("tcg_v_vault")
      .select("id,card_id,card_name,image_small,image_large,set_id,rarity_tier,tier_name_th,tier_name_en,tier_color,status,buyback_points_snapshot,acquired_at,market_price_thb,price_source")
      .eq("user_id", profile.id)
      .order("acquired_at", { ascending: false })
      .range(0, PAGE * pages - 1);
    setItems((data as VaultItem[]) ?? []);
  }, [profile, pages]);

  useEffect(() => {
    // deferred so the fetch (and its setState) runs after this render pass
    const frame = requestAnimationFrame(() => void load());
    return () => cancelAnimationFrame(frame);
  }, [load]);

  useEffect(() => {
    if (!profile) return;
    void supabase
      .from("tcg_addresses")
      .select("id,label,recipient,phone,line1,subdistrict,district,province,postcode,is_default")
      .eq("user_id", profile.id)
      .then(({ data }) => {
        const rows = (data as Address[]) ?? [];
        setAddresses(rows);
        setAddressId(rows.find((r) => r.is_default)?.id ?? rows[0]?.id ?? "");
      });
  }, [profile, shipOpen]);

  const filtered = useMemo(() => {
    let rows = items ?? [];
    if (status !== "all") rows = rows.filter((i) => i.status === status);
    if (tier !== "all") rows = rows.filter((i) => i.rarity_tier === tier);
    if (q) rows = rows.filter((i) => i.card_name.toLowerCase().includes(q.toLowerCase()) || i.set_id.includes(q.toLowerCase()));
    if (sort !== "new") {
      const valueOf = (i: VaultItem) => liveValue(i.price_source, i.market_price_thb);
      rows = [...rows].sort((a, b) => (sort === "value-desc" ? valueOf(b) - valueOf(a) : valueOf(a) - valueOf(b)));
    }
    return rows;
  }, [items, status, tier, q, sort]);

  /* book-page pagination: one page of cards at a time */
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(Math.max(1, page), pageCount);
  const visibleItems = useMemo(
    () => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filtered, safePage],
  );

  // Reset derived pagination during render so a filter change never paints a stale page.
  const filterKey = JSON.stringify([status, tier, q, sort]);
  const [previousFilterKey, setPreviousFilterKey] = useState(filterKey);
  if (previousFilterKey !== filterKey) {
    setPreviousFilterKey(filterKey);
    setPage(1);
  }

  const goToPage = (p: number) => {
    setPage(Math.min(Math.max(1, p), pageCount));
    requestAnimationFrame(() => gridRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const selectedItems = useMemo(() => (items ?? []).filter((i) => selected.has(i.id)), [items, selected]);
  // Real Cardmarket/TCGplayer value of the cards on screen, so the vault shows what the
  // collection is actually worth, not only the in-game buyback points.
  const marketValue = useMemo(
    () =>
      (items ?? []).reduce(
        (s, i) => s + liveValue(i.price_source, i.market_price_thb),
        0,
      ),
    [items],
  );
  const selectedValue = selectedItems.reduce((s, i) => s + i.buyback_points_snapshot, 0);
  const feePercent = fee.enabled ? Math.min(50, Math.max(0, fee.percent)) : 0;
  const feeOf = (gross: number) => Math.floor((gross * feePercent) / 100);
  const netOf = (gross: number) => gross - feeOf(gross);
  const selectedNet = netOf(selectedValue);
  const selectedFee = feeOf(selectedValue);

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllVisible = () => {
    setSelected(new Set(filtered.filter((i) => i.status === "in_vault").map((i) => i.id)));
  };

  /** raw Postgres error codes → something a player can act on */
  const errText = (msg: string) => {
    const map: Record<string, [string, string]> = {
      TOO_MANY_ITEMS: ["เลือกการ์ดมากเกินไป กรุณาแบ่งขายเป็นชุด", "Too many cards at once — sell in smaller batches"],
      ITEMS_NOT_ELIGIBLE: ["การ์ดบางใบถูกขายหรือส่งไปแล้ว กำลังโหลดข้อมูลใหม่", "Some cards were already sold or shipped — refreshing"],
      NOTHING_TO_SELL: ["ไม่มีการ์ดที่ขายได้ในคลัง", "Nothing left to sell"],
      NO_ITEMS: ["ยังไม่ได้เลือกการ์ด", "No cards selected"],
      AUTH_REQUIRED: ["กรุณาเข้าสู่ระบบใหม่", "Please sign in again"],
      INSUFFICIENT: ["พอยต์ไม่พอสำหรับค่าส่ง", "Not enough points for the shipping fee"],
    };
    const key = Object.keys(map).find((k) => msg.includes(k));
    return key ? (lang === "th" ? map[key][0] : map[key][1]) : msg;
  };

  useEffect(() => {
    void Promise.resolve()
      .then(() => supabase.rpc("tcg_buyback_fee_percent"))
      .then(({ data }) => {
        const row = data as { percent?: number; enabled?: boolean } | null;
        if (row) setFee({ percent: Number(row.percent ?? 0), enabled: row.enabled !== false });
      });
  }, []);

  /** sells the selection in batches so "select all" works for any vault size */
  const buyback = async () => {
    const ids = selectedItems.map((i) => i.id);
    if (!ids.length) return;
    if (feePercent > 0) {
      const ok = await confirm({
        title: lang === "th" ? "ขายคืนการ์ดที่เลือก?" : "Sell the selected cards?",
        body:
          lang === "th"
            ? `ระบบจะหักค่าธรรมเนียมการขายคืน ${feePercent}% จากมูลค่ารวม`
            : `A ${feePercent}% resale fee is deducted from the total value.`,
        details: [
          { label: lang === "th" ? "จำนวนการ์ด" : "Cards", from: `${fmt(ids.length)}`, to: lang === "th" ? "ใบ" : "cards" },
          { label: lang === "th" ? "มูลค่ารวม" : "Gross value", from: "—", to: `${fmt(selectedValue)}` },
          { label: lang === "th" ? `ค่าธรรมเนียม ${feePercent}%` : `Fee ${feePercent}%`, from: "—", to: `-${fmt(selectedFee)}` },
          { label: lang === "th" ? "พอยต์ที่จะได้รับ" : "You receive", from: "—", to: `+${fmt(selectedNet)}` },
        ],
        confirmText: lang === "th" ? "ยืนยันขาย" : "Sell cards",
        tone: "danger",
      });
      if (!ok) return;
    }
    setBusy(true);
    let sold = 0;
    let gained = 0;
    let failed: string | null = null;
    for (let i = 0; i < ids.length; i += CHUNK) {
      const batch = ids.slice(i, i + CHUNK);
      setProgress(
        lang === "th"
          ? `กำลังขาย ${Math.min(i + CHUNK, ids.length)}/${ids.length} ใบ…`
          : `Selling ${Math.min(i + CHUNK, ids.length)} of ${ids.length}…`,
      );
      const { data, error } = await supabase.rpc("tcg_buyback_cards", { p_vault_ids: batch, p_idem: uid() });
      if (error) {
        failed = errText(error.message);
        break;
      }
      sold += Number(data?.items_sold ?? 0);
      gained += Number(data?.points_added ?? 0);
    }
    setBusy(false);
    setProgress(null);
    if (failed) push(failed, sold > 0 ? "info" : "error");
    if (sold > 0) {
      push(
        lang === "th"
          ? `ขายคืน ${fmt(sold)} ใบ ได้ +${fmt(gained)} พอยต์`
          : `Sold ${fmt(sold)} cards for +${fmt(gained)} pts`,
        "success",
      );
      setSelected(new Set());
    }
    await Promise.all([load(), refresh()]);
  };

  /** one-shot "sell the whole vault" — handled entirely server side, no id list */
  const sellEverything = async () => {
    setBusy(true);
    const { data: dash } = await supabase.rpc("tcg_wallet_dashboard");
    const vault = (dash as { vault?: { cards?: number; value?: number } } | null)?.vault;
    const cards = Number(vault?.cards ?? 0);
    const value = Number(vault?.value ?? 0);
    setBusy(false);
    if (!cards) {
      push(lang === "th" ? "ไม่มีการ์ดในคลังที่ขายได้" : "No cards available to sell", "info");
      return;
    }
    const ok = await confirm({
      title: lang === "th" ? "ขายคืนทั้งคลัง?" : "Sell the whole vault?",
      body:
        lang === "th"
          ? "การ์ดทุกใบที่ยังอยู่ในคลังจะถูกขายเป็นพอยต์ทันที และย้อนกลับไม่ได้"
          : "Every vault card turns into points at once. This can't be undone.",
      details: [
        { label: lang === "th" ? "จำนวนการ์ด" : "Cards", from: `${fmt(cards)}`, to: lang === "th" ? "ใบ" : "cards" },
        { label: lang === "th" ? "มูลค่ารวม" : "Gross value", from: "—", to: `${fmt(value)}` },
        ...(feePercent > 0
          ? [
              { label: lang === "th" ? `ค่าธรรมเนียม ${feePercent}%` : `Fee ${feePercent}%`, from: "—", to: `-${fmt(feeOf(value))}` },
              { label: lang === "th" ? "พอยต์ที่จะได้รับ" : "You receive", from: "—", to: `+${fmt(netOf(value))}` },
            ]
          : [{ label: lang === "th" ? "พอยต์ที่จะได้" : "Points", from: "—", to: `+${fmt(value)}` }]),
      ],
      confirmText: lang === "th" ? "ขายทั้งหมด" : "Sell everything",
      tone: "danger",
    });
    if (!ok) return;
    setBusy(true);
    setProgress(lang === "th" ? "กำลังขายทั้งคลัง…" : "Selling the whole vault…");
    const { data, error } = await supabase.rpc("tcg_buyback_all", { p_idem: uid() });
    setBusy(false);
    setProgress(null);
    if (error) {
      push(errText(error.message), "error");
      return;
    }
    push(
      lang === "th"
        ? `ขายคืนทั้งคลัง ${fmt(data.items_sold)} ใบ ได้ +${fmt(data.points_added)} พอยต์`
        : `Sold ${fmt(data.items_sold)} cards for +${fmt(data.points_added)} pts`,
      "success",
    );
    setSelected(new Set());
    setPages(1);
    await Promise.all([load(), refresh()]);
  };

  const submitShipping = async () => {
    if (!selectedItems.length) return;
    setBusy(true);
    let addrId = addressId;
    if (!addrId) {
      if (!form.recipient || !form.phone || !form.line1) {
        setBusy(false);
        push(lang === "th" ? "กรอกชื่อผู้รับ เบอร์โทร และที่อยู่" : "Fill recipient, phone and address", "error");
        return;
      }
      const { data: addr, error: addrErr } = await supabase
        .from("tcg_addresses")
        .insert({ user_id: profile!.id, ...form, label: lang === "th" ? "ที่อยู่หลัก" : "Primary", is_default: true })
        .select("id")
        .single();
      if (addrErr) {
        setBusy(false);
        push(addrErr.message, "error");
        return;
      }
      addrId = addr.id;
    }
    const { data, error } = await supabase.rpc("tcg_request_shipping", {
      p_vault_ids: selectedItems.map((i) => i.id),
      p_address_id: addrId,
      p_idem: uid(),
    });
    setBusy(false);
    if (error) {
      if (error.message.includes("SHIPPING_UNAVAILABLE")) {
        setShippingAvailable(false);
        setShipOpen(false);
        push(shippingNotice, "error");
        return;
      }
      push(error.message.includes("INSUFFICIENT") ? (lang === "th" ? "พอยต์ไม่พอสำหรับค่าส่ง" : "Not enough points for shipping") : error.message, "error");
      return;
    }
    push(lang === "th" ? `สร้างคำขอจัดส่งแล้ว (ค่าส่ง ${fmt(data.fee_points)} พอยต์)` : `Shipping requested (fee ${fmt(data.fee_points)} pts)`, "success");
    setShipOpen(false);
    setSelected(new Set());
    await Promise.all([load(), refresh()]);
  };

  if (!profile)
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <p className="text-sm text-white/50">{lang === "th" ? "กรุณาเข้าสู่ระบบ" : "Please sign in"}</p>
        <Link href="/login" className="mt-4 inline-block"><Button>{t("nav.login")}</Button></Link>
      </div>
    );

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 pb-28 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold">{t("vault.title")}</h1>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Badge className="border-gold/25 bg-gold/10 text-gold"><Coins className="h-3 w-3" /> {fmt(balance)}</Badge>
          <Badge>{filtered.length} {lang === "th" ? "ใบ" : "cards"}</Badge>
          {marketValue > 0 && (
            <Badge className="border-white/15 bg-white/5 text-white/70">
              {lang === "th" ? "มูลค่าตลาด" : "Market"} ฿{fmt(Math.round(marketValue))}
            </Badge>
          )}
        </div>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-[1fr_150px_170px_150px_auto]">
        <Input className="col-span-2 sm:col-span-1" value={q} onChange={(e) => setQ(e.target.value)} placeholder={lang === "th" ? "ค้นหาชื่อการ์ด / ชุด" : "Search card or set"} />
        <Select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="in_vault">{t("vault.invault")}</option>
          <option value="buyback_sold">{t("vault.sold")}</option>
          <option value="upgrade_consumed">{t("vault.upgrade_consumed")}</option>
          <option value="shipping_pending">{lang === "th" ? "รอแพ็ก" : "Pending"}</option>
          <option value="shipped">{lang === "th" ? "จัดส่งแล้ว" : "Shipped"}</option>
          <option value="all">{t("common.all")}</option>
        </Select>
        <Select value={sort} onChange={(e) => setSort(e.target.value as "new" | "value-desc" | "value-asc")}>
          <option value="new">{lang === "th" ? "ใหม่สุดก่อน" : "Newest"}</option>
          <option value="value-desc">{lang === "th" ? "มูลค่ามาก → น้อย" : "Value high → low"}</option>
          <option value="value-asc">{lang === "th" ? "มูลค่าน้อย → มาก" : "Value low → high"}</option>
        </Select>
        <Select value={tier} onChange={(e) => setTier(e.target.value)}>
          <option value="all">{lang === "th" ? "ทุกระดับ" : "All tiers"}</option>
          <option value="common">Common</option>
          <option value="uncommon">Uncommon</option>
          <option value="rare">Rare</option>
          <option value="ultra">Ultra Rare</option>
          <option value="illustration">Illustration</option>
          <option value="secret">Secret</option>
        </Select>
        <div className="col-span-2 flex gap-2 sm:col-span-1">
          <Button variant="ghost" onClick={selectAllVisible} className="flex-1 whitespace-nowrap text-xs sm:flex-none">
            <CheckSquare className="h-4 w-4" /> {lang === "th" ? "เลือกทั้งหมด" : "Select all"}
          </Button>
          <Button variant="ghost" onClick={() => void sellEverything()} disabled={busy} className="flex-1 whitespace-nowrap text-xs sm:flex-none">
            <Layers className="h-4 w-4" /> {lang === "th" ? "ขายทั้งคลัง" : "Sell all"}
          </Button>
        </div>
      </div>

      {items === null ? (
        <div className="mt-5 grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-7">
          {Array.from({ length: 14 }).map((_, i) => <Skeleton key={i} className="aspect-[5/7] rounded-xl" />)}
        </div>
      ) : filtered.length === 0 ? (
        <Card className="mt-8 p-12 text-center">
          <Filter className="mx-auto h-8 w-8 text-white/20" />
          <p className="mt-3 text-sm text-white/40">{lang === "th" ? "ยังไม่มีการ์ดในหมวดนี้" : "No cards here yet."}</p>
          <Link href="/packs" className="mt-4 inline-block"><Button variant="gold">{t("home.cta")}</Button></Link>
        </Card>
      ) : (
        <div ref={gridRef} className="mt-5 grid scroll-mt-24 grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-7">
          {visibleItems.map((it) => {
            const isSel = selected.has(it.id);
            const selectable = it.status === "in_vault";
            return (
              <button
                key={it.id}
                onClick={() => selectable && toggle(it.id)}
                className={`group relative overflow-hidden rounded-xl border bg-black/30 p-1 text-left transition ${
                  isSel ? "border-gold/70 ring-2 ring-gold/30" : "border-white/8 hover:border-white/25"
                } ${selectable ? "" : "opacity-60"}`}
              >
                <div className="relative">
                  <CardImage src={it.image_small} alt={it.card_name} className="rounded-lg" />
                  {it.rarity_tier && ["ultra", "illustration", "secret"].includes(it.rarity_tier) && (
                    <div className="pointer-events-none absolute inset-0 holo-shine opacity-25" />
                  )}
                  {it.status === "upgrade_consumed" && (
                    <span className="absolute bottom-1 left-1 right-1 rounded-md bg-black/75 px-1 py-0.5 text-center text-[10px] font-semibold text-amber-100/90">{t("vault.upgrade_consumed")}</span>
                  )}
                  {selectable && (
                    <span className="absolute right-1 top-1 text-white/70">
                      {isSel ? <CheckSquare className="h-4 w-4 text-gold" /> : <Square className="h-4 w-4" />}
                    </span>
                  )}
                </div>
                <div className="px-1 pt-1.5">
                  <div className="truncate text-[12px] font-medium text-white/85">{it.card_name}</div>
                  <div className="flex items-center justify-between">
                    <span className="truncate text-[10px]" style={{ color: it.tier_color }}>{lang === "th" ? it.tier_name_th : it.tier_name_en}</span>
                    <span className="text-[10px] text-gold/80">{fmt(it.buyback_points_snapshot)}</span>
                  </div>
                  {liveValue(it.price_source, it.market_price_thb) > 0 && (
                    <div className="truncate text-[10px] tabular-nums text-white/40">
                      ฿{fmt(Math.round(it.market_price_thb ?? 0))}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* book-page navigation — one page of cards at a time */}
      {items !== null && pageCount > 1 && (
        <div className="mt-6 flex items-center justify-center gap-2">
          <Button variant="ghost" size="sm" disabled={safePage === 1} onClick={() => goToPage(safePage - 1)} aria-label={lang === "th" ? "หน้าก่อน" : "Previous page"}>
            <ChevronLeft className="h-4 w-4" /> {lang === "th" ? "ก่อนหน้า" : "Prev"}
          </Button>
          <div className="flex items-center gap-1">
            {Array.from({ length: pageCount }, (_, i) => i + 1)
              .filter((n) => n === 1 || n === pageCount || Math.abs(n - safePage) <= 1)
              .map((n, i, arr) => (
                <span key={n} className="flex items-center gap-1">
                  {i > 0 && arr[i - 1] !== n - 1 && <span className="px-0.5 text-sm text-white/35">…</span>}
                  <button
                    type="button"
                    onClick={() => goToPage(n)}
                    aria-label={lang === "th" ? `หน้า ${n}` : `Page ${n}`}
                    aria-current={n === safePage ? "page" : undefined}
                    className={`h-9 min-w-9 rounded-lg border px-2 text-sm font-semibold transition ${
                      n === safePage
                        ? "border-gold/60 bg-gold/20 text-white"
                        : "border-white/10 bg-white/5 text-white/55 hover:border-white/25 hover:text-white"
                    }`}
                  >
                    {n}
                  </button>
                </span>
              ))}
          </div>
          <Button variant="ghost" size="sm" disabled={safePage === pageCount} onClick={() => goToPage(safePage + 1)} aria-label={lang === "th" ? "หน้าถัดไป" : "Next page"}>
            {lang === "th" ? "ถัดไป" : "Next"} <ChevronRight className="h-4 w-4" />
          </Button>
          <span className="ml-2 hidden text-xs text-white/40 sm:inline">
            {lang === "th" ? `หน้า ${safePage} / ${pageCount}` : `Page ${safePage} / ${pageCount}`}
          </span>
        </div>
      )}

      {items !== null && items.length >= PAGE * pages && (
        <div className="mt-5 flex justify-center">
          <Button variant="ghost" onClick={() => setPages((p) => p + 1)}>
            {lang === "th" ? "โหลดการ์ดเพิ่ม" : "Load more cards"} ({fmt(items.length)}+)
          </Button>
        </div>
      )}

      {shippingAvailable === false && <p role="status" className="mt-4 rounded-xl border border-amber-400/25 bg-amber-400/10 p-3 text-sm text-amber-200">{shippingNotice}</p>}
      {selected.size > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#0a0b10f2] px-4 py-3 backdrop-blur">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3">
            <div className="text-sm">
              {progress ? (
                <span className="text-gold">{progress}</span>
              ) : (
                <>
              <span className="text-white/50">{lang === "th" ? "เลือก" : "Selected"} {selected.size} {lang === "th" ? "ใบ" : "cards"}</span>
              <span className="mx-2 text-white/20">|</span>
              <span className="font-semibold text-gold">
                {feePercent > 0 ? `+${fmt(selectedNet)}` : `+${fmt(selectedValue)}`} {t("common.points")}
                {feePercent > 0 && (
                  <span className="ml-1.5 text-[11px] font-normal text-white/35">
                    ({lang === "th" ? "หัก" : "after"} {feePercent}% {lang === "th" ? "ค่าธรรมเนียม" : "fee"} -{fmt(selectedFee)})
                  </span>
                )}
              </span>
                </>
              )}
            </div>
            <div className="ml-auto flex gap-2">
              <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>{t("common.cancel")}</Button>
              <Button variant="gold" size="sm" onClick={buyback} loading={busy}>
                <Coins className="h-4 w-4" /> {t("vault.sell")} (+{fmt(selectedNet)})
              </Button>
              <Button size="sm" onClick={() => void openShipping()} disabled={busy}>
                <Truck className="h-4 w-4" /> {t("vault.ship")}
              </Button>
            </div>
          </div>
        </div>
      )}

      <Modal open={shipOpen} onClose={() => setShipOpen(false)}>
        <div className="p-6">
          <h3 className="font-display text-lg font-bold">{t("vault.ship")}</h3>
          <p className="mt-1 text-xs text-white/45">
            {lang === "th" ? `เลือก ${selected.size} ใบ · ค่าส่งคิดตามยอดรวมการ์ด` : `${selected.size} cards · fee depends on value`}
          </p>

          {addresses.length > 0 && (
            <div className="mt-4 space-y-2">
              {addresses.map((a) => (
                <label key={a.id} className={`flex cursor-pointer items-start gap-2 rounded-xl border p-3 text-xs ${addressId === a.id ? "border-gold/60 bg-gold/10" : "border-white/10"}`}>
                  <input type="radio" checked={addressId === a.id} onChange={() => setAddressId(a.id)} className="mt-0.5" />
                  <span>
                    <span className="font-semibold text-white/80">{a.recipient}</span> · {a.phone}
                    <br />
                    <span className="text-white/45">{a.line1} {a.subdistrict} {a.district} {a.province} {a.postcode}</span>
                  </span>
                </label>
              ))}
              <button onClick={() => setAddressId("")} className="text-[12px] text-gold underline">
                {lang === "th" ? "ใช้ที่อยู่ใหม่" : "Use a new address"}
              </button>
            </div>
          )}

          {!addressId && (
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <Input placeholder={lang === "th" ? "ชื่อผู้รับ" : "Recipient"} value={form.recipient} onChange={(e) => setForm({ ...form, recipient: e.target.value })} />
              <Input placeholder={lang === "th" ? "เบอร์โทร" : "Phone"} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              <Input className="sm:col-span-2" placeholder={lang === "th" ? "ที่อยู่ (บ้านเลขที่/ถนน)" : "Address line"} value={form.line1} onChange={(e) => setForm({ ...form, line1: e.target.value })} />
              <Input placeholder={lang === "th" ? "แขวง/ตำบล" : "Subdistrict"} value={form.subdistrict} onChange={(e) => setForm({ ...form, subdistrict: e.target.value })} />
              <Input placeholder={lang === "th" ? "เขต/อำเภอ" : "District"} value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })} />
              <Input placeholder={lang === "th" ? "จังหวัด" : "Province"} value={form.province} onChange={(e) => setForm({ ...form, province: e.target.value })} />
              <Input placeholder={lang === "th" ? "รหัสไปรษณีย์" : "Postcode"} value={form.postcode} onChange={(e) => setForm({ ...form, postcode: e.target.value })} />
            </div>
          )}

          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setShipOpen(false)}>{t("common.cancel")}</Button>
            <Button onClick={submitShipping} loading={busy}>
              <PackageCheck className="h-4 w-4" /> {lang === "th" ? "ยืนยันคำขอ" : "Confirm"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
