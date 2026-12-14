"use client";
import { useCallback, useMemo, useState } from "react";
import { AlertTriangle, Check, Scale, Search, SlidersHorizontal } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useToast } from "@/components/providers";
import { useI18n } from "@/lib/i18n";
import { Badge, Button, Card, Input, Modal, Skeleton } from "@/components/ui";
import { fmt } from "@/lib/utils";
import { useDeferredEffect } from "@/lib/use-deferred-effect";

type Row = {
  card_id: string;
  name: string | null;
  set_id: string | null;
  reason: string;
  market_price_thb: number | null;
  buyback_points: number | null;
  referee_usd: number | null;
  referee_eur: number | null;
  ratio: number | null;
  was_7d: number | null;
  image_small: string | null;
};

const REASONS = ["price_conflict", "shared_product", "no_market_source", "digital_only"] as const;
const PAGE = 50;

export default function AdminPrices() {
  const { lang } = useI18n();
  const { push } = useToast();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [reason, setReason] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [offset, setOffset] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<Row | null>(null);
  const [priceText, setPriceText] = useState("");

  const load = useCallback(async () => {
    setRows(null);
    const [list, tally] = await Promise.all([
      supabase.rpc("tcg_admin_quarantined", { p_reason: reason, p_limit: PAGE, p_offset: offset }),
      supabase.rpc("tcg_admin_quarantine_counts"),
    ]);
    if (list.error) {
      push(list.error.message.replace(/_/g, " "), "error");
      setRows([]);
      return;
    }
    setRows((list.data as Row[]) ?? []);
    setCounts((tally.data as Record<string, number>) ?? {});
  }, [reason, offset, push]);

  useDeferredEffect(() => void load(), [load]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return rows ?? [];
    return (rows ?? []).filter(
      (r) => (r.name ?? "").toLowerCase().includes(needle) || r.card_id.toLowerCase().includes(needle),
    );
  }, [rows, q]);

  const release = async (row: Row) => {
    setBusy(row.card_id);
    const { error } = await supabase.rpc("tcg_admin_price_release", { p_card_id: row.card_id });
    setBusy(null);
    if (error) {
      push(
        error.message.includes("NO_MARKET_PRICE")
          ? lang === "th"
            ? "การ์ดใบนี้ยังไม่มีราคา — ต้องตั้งราคาก่อนปลด"
            : "No market price yet — set a price first"
          : error.message.replace(/_/g, " "),
        "error",
      );
      return;
    }
    push(lang === "th" ? "ปลดออกจากการกักแล้ว" : "Released", "success");
    void load();
  };

  // The referee already holds a defensible number for this card; adopt it instead of throwing the
  // card away. 13 cards were rescued this way on 2026-12-13 (Wailord, Lugia, Charizard ...).
  const adopt = async (row: Row) => {
    setBusy(row.card_id);
    const { error } = await supabase.rpc("tcg_pnm_adopt_price", { p_card_id: row.card_id });
    setBusy(null);
    if (error) {
      push(
        error.message.includes("NO_REFEREE_PRICE")
          ? lang === "th"
            ? "ยังไม่มีราคาจากผู้ทวนสำหรับใบนี้"
            : "No referee price for this card"
          : error.message.replace(/_/g, " "),
        "error",
      );
      return;
    }
    push(lang === "th" ? "ใช้ราคาผู้ทวนแล้ว" : "Referee price adopted", "success");
    void load();
  };

  const savePrice = async () => {
    if (!editing) return;
    const price = Number(priceText.replace(/,/g, ""));
    if (!Number.isFinite(price) || price < 1) {
      push(lang === "th" ? "ราคาไม่ถูกต้อง" : "Invalid price", "error");
      return;
    }
    setBusy(editing.card_id);
    const { error } = await supabase.rpc("tcg_admin_price_set", { p_card_id: editing.card_id, p_price_thb: price });
    setBusy(null);
    if (error) {
      push(error.message.replace(/_/g, " "), "error");
      return;
    }
    push(lang === "th" ? `ตั้งราคา ฿${fmt(price)} แล้ว` : `Price set to ฿${fmt(price)}`, "success");
    setEditing(null);
    setPriceText("");
    void load();
  };

  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const label = (key: string) => {
    const map: Record<string, [string, string]> = {
      price_conflict: ["ราคาขัดกับแหล่งที่สอง", "Price conflicts"],
      shared_product: ["ใช้รหัสสินค้าร่วมกับการ์ดอื่น", "Shared product"],
      no_market_source: ["ไม่มีแหล่งราคา", "No market source"],
      digital_only: ["การ์ดดิจิทัล (TCG Pocket)", "Digital only"],
    };
    const pair = map[key];
    return pair ? (lang === "th" ? pair[0] : pair[1]) : key;
  };

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl font-extrabold">{lang === "th" ? "ตรวจราคาที่ถูกกัก" : "Price review"}</h1>
          <p className="mt-1 text-[12px] leading-relaxed text-white/40">
            {lang === "th"
              ? "การ์ดที่ถูกกักจะไม่เข้า pool ของซองใด ๆ จนกว่าจะมีคนปลดหรือตั้งราคาเอง — ปลดได้เฉพาะเมื่อมีราคาตลาดจริงแล้ว"
              : "Quarantined cards stay out of every pool until someone releases them or sets a price. Release needs a real market price."}
          </p>
        </div>
        <Badge>{lang === "th" ? `ทั้งหมด ${fmt(total)} ใบ` : `${fmt(total)} cards`}</Badge>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <Button size="sm" variant={reason === null ? "primary" : "ghost"} onClick={() => { setReason(null); setOffset(0); }}>
          {lang === "th" ? "ทั้งหมด" : "All"}
        </Button>
        {REASONS.map((r) => (
          <Button key={r} size="sm" variant={reason === r ? "primary" : "ghost"} onClick={() => { setReason(r); setOffset(0); }}>
            {label(r)} · {fmt(counts[r] ?? 0)}
          </Button>
        ))}
      </div>

      <Card className="mt-3 p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/30" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={lang === "th" ? "ค้นหาชื่อหรือรหัสการ์ด" : "Search name or card id"}
            className="pl-9"
          />
        </div>
      </Card>

      {rows === null ? (
        <div className="mt-3 space-y-2">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-16" />)}</div>
      ) : shown.length === 0 ? (
        <Card className="mt-3 p-6 text-center text-sm text-white/40">
          {lang === "th" ? "ไม่มีการ์ดในหมวดนี้" : "Nothing in this category"}
        </Card>
      ) : (
        <div className="mt-3 space-y-2">
          {shown.map((row) => (
            <Card key={row.card_id} className="flex flex-wrap items-center gap-3 p-3">
              <div className="h-14 w-10 shrink-0 overflow-hidden rounded-md bg-white/5">
                {row.image_small ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={row.image_small} alt={row.name ?? row.card_id} className="h-full w-full object-contain" referrerPolicy="no-referrer" />
                ) : null}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold text-white/90">{row.name ?? row.card_id}</div>
                <div className="truncate font-mono text-[11px] text-white/35">
                  {row.card_id} · {row.set_id ?? "—"} · {label(row.reason)}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-white/45">
                  <span>
                    {lang === "th" ? "ราคาในระบบ" : "Stored"}:{" "}
                    <span className="font-mono text-white/80">{row.market_price_thb ? `฿${fmt(Math.round(row.market_price_thb))}` : "—"}</span>
                  </span>
                  {(row.referee_usd != null || row.referee_eur != null) && (
                    <span>
                      {lang === "th" ? "ผู้ทวน" : "Referee"}:{" "}
                      <span className="font-mono text-white/60">
                        {row.referee_usd != null ? `$${row.referee_usd}` : ""}
                        {row.referee_usd != null && row.referee_eur != null ? " / " : ""}
                        {row.referee_eur != null ? `€${row.referee_eur}` : ""}
                      </span>
                      {row.ratio != null && (
                        <span className={row.ratio > 3 ? "ml-1 font-mono text-amber-300" : "ml-1 font-mono text-white/40"}>
                          ×{row.ratio}
                        </span>
                      )}
                    </span>
                  )}
                  {row.was_7d != null && row.market_price_thb != null && (
                    <span>
                      7d: <span className="font-mono text-white/60">฿{fmt(Math.round(row.was_7d))}</span>
                    </span>
                  )}
                </div>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy === row.card_id || !row.market_price_thb}
                  onClick={() => void release(row)}
                  title={!row.market_price_thb ? (lang === "th" ? "ยังไม่มีราคา" : "No price yet") : undefined}
                >
                  <Check className="h-3.5 w-3.5" /> {lang === "th" ? "ปลด" : "Release"}
                </Button>
                {row.ratio != null && (
                  <Button size="sm" variant="ghost" disabled={busy === row.card_id} onClick={() => void adopt(row)}>
                    <Scale className="h-3.5 w-3.5" /> {lang === "th" ? "ใช้ราคาผู้ทวน" : "Use referee"}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setEditing(row);
                    setPriceText(String(row.market_price_thb ? Math.round(row.market_price_thb) : ""));
                  }}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" /> {lang === "th" ? "ตั้งราคา" : "Set price"}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {rows !== null && rows.length === PAGE && (
        <div className="mt-3 flex justify-between">
          <Button size="sm" variant="ghost" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>
            {lang === "th" ? "ก่อนหน้า" : "Previous"}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setOffset(offset + PAGE)}>
            {lang === "th" ? "ถัดไป" : "Next"}
          </Button>
        </div>
      )}

      <Modal open={!!editing} onClose={() => setEditing(null)} label={lang === "th" ? "ตั้งราคาการ์ด" : "Set card price"}>
        {editing && (
          <div className="space-y-3">
            <div className="text-sm text-white/70">
              {editing.name ?? editing.card_id}
              <span className="ml-2 font-mono text-[11px] text-white/35">{editing.card_id}</span>
            </div>
            <div className="flex items-start gap-2 rounded-lg border border-amber-300/25 bg-amber-300/[0.07] p-2 text-[11px] leading-relaxed text-amber-100/80">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {lang === "th"
                ? "ราคานี้จะถูกใช้เป็นมูลค่าตลาดของจริง และ buyback คำนวณจาก tier ของการ์ดใบนี้"
                : "This becomes the market value of the card; buyback is derived from its tier."}
            </div>
            <Input
              value={priceText}
              onChange={(e) => setPriceText(e.target.value)}
              inputMode="numeric"
              placeholder={lang === "th" ? "ราคาเป็นบาท" : "Price in THB"}
            />
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                {lang === "th" ? "ยกเลิก" : "Cancel"}
              </Button>
              <Button size="sm" disabled={busy === editing.card_id} onClick={() => void savePrice()}>
                {lang === "th" ? "บันทึก" : "Save"}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
