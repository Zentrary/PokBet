"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDeferredEffect } from "@/lib/use-deferred-effect";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Coins,
  Lock,
  PartyPopper,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Ticket,
  Trophy,
  Timer,
} from "lucide-react";
import { useAuth, useToast } from "@/components/providers";
import { useArcadeWallet, arcadeError } from "@/components/arcade-ui";
import { Card, Button, Badge, Skeleton } from "@/components/ui";
import { LotterySlip } from "@/components/lottery-slip";
import { useI18n } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { sfx } from "@/lib/sound";
import { fmt } from "@/lib/utils";
import {
  DIGITS,
  DEFAULT_CONFIG,
  configFromSettings,
  drawDateLabel,
  drawTimeLabel,
  drawTimeFor,
  formatCountdown,
  prizeTiers,
  relativeDayLabel,
  slotText,
  upcomingDrawKeys,
  validDigits,
  windowState,
  type LotteryConfig,
  type LotteryDraw,
  type LotteryTicket,
  type PrizeTier,
  type WindowState,
} from "@/lib/lottery";
import { cn } from "@/lib/utils";

/**
 * หวย — the app's Thai lottery.
 *
 * Self-drawn slips at Bangkok noon and midnight (configurable by admin). This page owns:
 * the draw-zone hero (the next draw's slip silhouette — six "?" cells — flips to the real
 * result the moment the draw fires), the upcoming-draw zones (dates 2–5), the purchase
 * form, the drawn-result panel with the "stake back" claim, the player's own slips and
 * the draw history. Draws themselves are produced lazily here (and by the lottery-draw
 * edge function) when the due time passes.
 */

function newIdem(): string {
  return typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function countdownOf(drawRow: LotteryDraw, now: Date) {
  const t = new Date(drawRow.draws_at).getTime();
  return Math.max(0, Math.floor((t - now.getTime()) / 1000));
}

export function LotteryView() {
  const { t, lang } = useI18n();
  const th = lang === "th";
  const { profile, loading: authLoading } = useAuth();
  const { push } = useToast();
  const { wallet, setWallet } = useArcadeWallet(profile?.id ?? null);

  const [key, setKey] = useState<string>("");
  const [current, setCurrent] = useState<LotteryDraw | null>(null);
  const [history, setHistory] = useState<LotteryDraw[]>([]);
  const [tickets, setTickets] = useState<LotteryTicket[]>([]);
  const [config, setConfig] = useState<LotteryConfig>(DEFAULT_CONFIG);
  const [now, setNow] = useState<Date>(() => new Date());
  const [loading, setLoading] = useState(true);
  const [reloading, setReloading] = useState(false);
  const [buyPending, setBuyPending] = useState(false);
  const [claimPending, setClaimPending] = useState(false);
  const [tplDigits, setTplDigits] = useState<string[]>(["", "", "", "", "", ""]);
  const [pickSystem, setPickSystem] = useState(true);
  const [lastBuy, setLastBuy] = useState<{ ticket: LotteryTicket; wasReplayed: boolean } | null>(null);
  const idemRef = useRef<string>(newIdem());
  const cellRefs = useRef<(HTMLInputElement | null)[]>([]);
  const drawnRef = useRef(false);

  const thText = (thText: string, enText: string) => (th ? thText : enText);

  /* ---------- data loading ---------- */

  const loadTickets = useCallback(async () => {
    if (!profile?.id) {
      setTickets([]);
      return;
    }
    const { data } = await supabase
      .from("tcg_lottery_tickets")
      .select("id,user_id,draw_key,numbers,price_points,status,payout_points,wins,created_at,updated_at")
      .eq("user_id", profile.id)
      .order("created_at", { ascending: false })
      .limit(40);
    setTickets((data as LotteryTicket[] | null) ?? []);
  }, [profile]);

  const loadDraws = useCallback(async () => {
    const { data: nextKey } = await supabase.rpc("tcg_lottery_next_key");
    const k = String(nextKey ?? "");
    setKey(k);

    const [ensureRes, historyRes] = await Promise.all([
      k ? supabase.rpc("tcg_lottery_ensure_draw", { p_key: k }) : { data: null },
      supabase
        .from("tcg_lottery_draws")
        .select("key,draw_date,slot,draws_at,numbers,status,created_at,updated_at")
        .order("key", { ascending: false })
        .limit(6),
    ]);

    if ((ensureRes.data as LotteryDraw | null)?.key) setCurrent(ensureRes.data as LotteryDraw);

    const hist = (historyRes.data as LotteryDraw[] | null) ?? [];
    setHistory(hist);

    const cfg = await supabase.rpc("tcg_lottery_public_config");
    if (cfg.data) {
      setConfig(configFromSettings(cfg.data as Record<string, unknown>));
    }
    setReloading(false);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setReloading(true);
    try {
      await loadDraws();
      await loadTickets();
    } finally {
      setLoading(false);
      setReloading(false);
    }
  }, [loadDraws, loadTickets]);

  useDeferredEffect(() => {
    void load();
  }, [load]);

  /* countdown 1s tick; trigger any overdue draw lazily. Triggering is idempotent
     and refuses to draw before due, so hammering is safe. */
  useEffect(() => {
    const id = setInterval(() => {
      const n = new Date();
      setNow(n);
      if (drawnRef.current) return;
      const due = [history, current ? [current] : []]
        .flat()
        .filter((d) => d && d.status !== "drawn" && new Date(d.draws_at).getTime() <= n.getTime())
        .map((d) => d.key);
      if (!due.length) return;
      drawnRef.current = true;
      void Promise.all(due.map((k) => supabase.rpc("tcg_lottery_trigger_draw", { p_key: k }))).then((results) => {
        const anyDrawn = results.some((r) => (r.data as LotteryDraw | null)?.status === "drawn");
        if (anyDrawn) void loadDraws();
        drawnRef.current = false;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [current, history, loadDraws]);

  /* auto-refresh as the draw approaches */
  useEffect(() => {
    const id = setInterval(() => {
      void loadDraws();
    }, 30_000);
    return () => clearInterval(id);
  }, [loadDraws]);

  /* ---------- derived content ---------- */

  const currentKey = current?.key ?? key;
  const currentState: WindowState | null = current ? windowState(current, now, config) : null;
  const secLeft = current ? countdownOf(current, now) : 0;

  const lastDrawn = useMemo(() => {
    const drawn = history.filter((d) => d.status === "drawn" && d.numbers);
    return (drawn[0] ?? null) as LotteryDraw | null;
  }, [history]);

  const todaysTickets = useMemo(
    () => (currentKey ? tickets.filter((tk) => tk.draw_key === currentKey && tk.status === "active") : []),
    [tickets, currentKey],
  );

  const myWinForDrawn = useCallback(
    (draw: LotteryDraw) => tickets.find((tk) => tk.draw_key === draw.key && tk.status === "settled" && (tk.payout_points ?? 0) > 0) ?? null,
    [tickets],
  );

  const tiers: PrizeTier[] = useMemo(() => prizeTiers(config), [config]);

  const winLabel = (tier: string | number | null | undefined): string => {
    if (!tier) return thText("ไม่ได้รางวัล", "No prize");
    const idx = Number(tier) - 1;
    if (idx >= 0 && idx < tiers.length) {
      const dz = tiers[idx];
      return lang === "th" ? dz.label : dz.labelEn;
    }
    return thText("รางวัล", "Prize");
  };

  const primaryDraw = lastDrawn ?? current;
  const primaryDrawn = Boolean(primaryDraw?.status === "drawn" && primaryDraw?.numbers);
  const primaryState = primaryDraw ? windowState(primaryDraw, now, config) : null;
  const primarySecLeft = primaryDraw ? countdownOf(primaryDraw, now) : 0;

  const digits = tplDigits;
  const ownPickReady = !pickSystem && validDigits(digits);
  const enabled = config.enabled;
  const price = config.price;
  const slipPreviewDigits = pickSystem ? ["?", "?", "?", "?", "?", "?"] : digits.map((d) => d || "?");
  const currentDrawn = current?.status === "drawn" && Boolean(current?.numbers);

  const windowNow = currentState;
  const canBuy =
    Boolean(profile) &&
    enabled &&
    current &&
    !currentDrawn &&
    windowNow !== null &&
    windowNow !== "closed" &&
    windowNow !== "drawn" &&
    windowNow !== "closing" &&
    (pickSystem || ownPickReady) &&
    (wallet === null || (wallet ?? 0) >= price) &&
    !buyPending &&
    !loading;

  /* upcoming draws (the "second / third / fourth / fifth" zones) */
  const upcomingKeys = useMemo(() => {
    const fromKey = primaryDraw?.key ?? currentKey;
    if (!fromKey) return [] as string[];
    return upcomingDrawKeys(fromKey, 4);
  }, [primaryDraw?.key, currentKey]);

  const upcoming = useMemo(
    () =>
      upcomingKeys.map((k) => {
        const drawnRow = history.find((d) => d.key === k && d.status === "drawn" && d.numbers) ?? null;
        const drawsAt = drawTimeFor(k, config);
        return { key: k, drawn: drawnRow, drawsAt };
      }),
    [upcomingKeys, history, config],
  );

  const nextUpcomingDrawTime = upcoming.find((u) => !u.drawn)?.drawsAt ?? null;
  const upcomingCountdown = nextUpcomingDrawTime ? Math.max(0, Math.floor((nextUpcomingDrawTime.getTime() - now.getTime()) / 1000)) : 0;

  /* ---------- actions ---------- */

  const buyError = (error: { message?: string } | null, th: boolean) => {
    if (!error) return th ? "เกิดข้อผิดพลาด ลองอีกครั้ง" : "Something went wrong — try again";
    const m = error.message || "";
    if (m.includes("LOTTERY_DISABLED")) return thText("ระบบหวยปิดชั่วคราว", "Lottery is paused");
    if (m.includes("LOTTERY_WINDOW_CLOSED")) return thText(`ปิดรับซื้อแล้ว (ปิดรับซื้อก่อนหวย ${config.closeMinutes} นาที)`, `Purchases closed (${config.closeMinutes} minutes before the draw)`);
    if (m.includes("LOTTERY_CLOSED")) return thText("หวยรอบนี้ถูกออกแล้ว", "Draw already happened");
    if (m.includes("INSUFFICIENT_POINTS")) return thText("พอยต์ไม่พอ", "Not enough points");
    if (m.includes("INVALID_DIGITS")) return thText("เลขไม่ถูกต้อง", "Invalid digits");
    if (m.includes("IDEMPOTENCY_REQUIRED")) return thText("เกิดข้อผิดพลาด ลองใหม่", "Please try again");
    if (m.includes("AUTH_REQUIRED")) return thText("กรุณาเข้าสู่ระบบก่อน", "Please sign in first");
    if (m.includes("DRAW_NOT_FOUND")) return thText("ไม่พบรอบหวย", "Draw not found");
    return arcadeError(error, th);
  };

  const doBuy = async () => {
    if (!canBuy || !current) return;
    setBuyPending(true);
    setLastBuy(null);
    const idem = idemRef.current;
    const { data, error } = await supabase.rpc("tcg_lottery_buy", {
      p_key: current.key,
      p_digits: pickSystem ? null : digits,
      p_idem: idem,
    });
    setBuyPending(false);
    if (error) {
      push(buyError(error, th), "error");
      sfx.error();
      return;
    }
    idemRef.current = newIdem();
    const payload = data as { ok?: boolean; replayed?: boolean; ticket?: LotteryTicket };
    if (payload?.ok && payload.ticket) {
      sfx.coin();
      setLastBuy({ ticket: payload.ticket, wasReplayed: Boolean(payload.replayed) });
      if (payload.replayed) {
        push(th ? "เลขชุดนี้คุณซื้อไว้แล้ว" : "You already hold this slip", "info");
      } else {
        push(th ? "ซื้อสลากสำเร็จ" : "Slip bought", "success");
      }
      const { data: wallets } = await supabase
        .from("tcg_wallets")
        .select("balance_points")
        .eq("user_id", profile?.id ?? "")
        .maybeSingle();
      const b = (wallets as { balance_points?: number } | null)?.balance_points;
      if (typeof b === "number") setWallet(b);
      await loadTickets();
      await loadDraws();
    } else {
      push(buyError(null, th), "error");
    }
  };

  const doClaim = async (drawKey: string) => {
    if (claimPending) return;
    setClaimPending(true);
    const { data, error } = await supabase.rpc("tcg_lottery_claim", { p_key: drawKey });
    setClaimPending(false);
    if (error) {
      push(buyError(error, th), "error");
      return;
    }
    const payload = data as { ok?: boolean; claimed?: number; total_payout?: number };
    sfx.win((payload?.total_payout ?? 0) > 10000);
    if ((payload?.claimed ?? 0) === 0) {
      push(th ? "ไม่มีรางวัลให้รับ" : "Nothing to claim", "info");
    } else {
      push(th ? `รับรางวัลแล้ว +${fmt(payload?.total_payout ?? 0)} พอยต์` : `Claimed +${fmt(payload?.total_payout ?? 0)} points`, "success");
    }
    const { data: wallets } = await supabase
      .from("tcg_wallets")
      .select("balance_points")
      .eq("user_id", profile?.id ?? "")
      .maybeSingle();
    const b = (wallets as { balance_points?: number } | null)?.balance_points;
    if (typeof b === "number") setWallet(b);
    await loadTickets();
    await loadDraws();
  };

  /* ---------- digit cell handlers ---------- */

  const setDigit = (i: number, value: string) => {
    const v = value.replace(/[^0-9]/g, "").slice(-1);
    const next = [...tplDigits];
    next[i] = v;
    setTplDigits(next);
    if (v && i < DIGITS - 1) cellRefs.current[i + 1]?.focus();
  };

  const onCellKeyDown = (i: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !tplDigits[i] && i > 0) {
      setTplDigits((d) => {
        const next = [...d];
        next[i - 1] = "";
        return next;
      });
      cellRefs.current[i - 1]?.focus();
    } else if (e.key === "ArrowLeft" && i > 0) {
      cellRefs.current[i - 1]?.focus();
    } else if (e.key === "ArrowRight" && i < DIGITS - 1) {
      cellRefs.current[i + 1]?.focus();
    }
  };

  const onPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData("text").replace(/[^0-9]/g, "").slice(0, DIGITS);
    if (text.length <= 1) return;
    e.preventDefault();
    const next = ["", "", "", "", "", ""];
    for (let i = 0; i < text.length; i++) next[i] = text[i];
    setTplDigits(next);
    cellRefs.current[Math.min(text.length, DIGITS - 1)]?.focus();
  };

  const resetForm = () => {
    setTplDigits(["", "", "", "", "", ""]);
    idemRef.current = newIdem();
    setLastBuy(null);
    setTimeout(() => cellRefs.current[0]?.focus(), 50);
  };

  /* ---------- loading ---------- */

  if (authLoading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <Skeleton />
        <Skeleton className="mt-4 h-64" />
      </div>
    );
  }

  const prizeStripRow = (dz: PrizeTier, size: "big" | "md" | "sm") => {
    const sizes = {
      big: { wrap: "col-span-2 row-span-1", prize: "text-2xl sm:text-4xl", label: "text-[10px]" },
      md: { wrap: "", prize: "text-lg sm:text-xl", label: "text-[9px]" },
      sm: { wrap: "", prize: "text-sm sm:text-base", label: "text-[8.5px]" },
    }[size];
    return (
      <div
        key={dz.tier}
        className={cn(
          "rounded-2xl border p-3 text-center sm:p-4",
          dz.tier === "1"
            ? "border-gold/60 bg-gradient-to-b from-gold/25 via-gold/10 to-black/40 shadow-[0_12px_36px_-16px_rgba(224,168,46,0.6)]"
            : dz.tier === "2" || dz.tier === "3"
              ? "border-emerald-400/35 bg-emerald-500/[0.09]"
              : "border-white/10 bg-black/35",
          sizes.wrap,
        )}
      >
        <div className={cn("font-black uppercase tracking-[0.18em] text-gold/80", sizes.label)}>
          {th ? dz.label : dz.labelEn}
        </div>
        <div className={cn("mt-1.5 font-display font-black tabular-nums leading-none", sizes.prize, dz.tier === "1" ? "text-gold" : dz.tier === "2" || dz.tier === "3" ? "text-emerald-200" : "text-gold/90")}>
          {fmt(dz.prize)}
        </div>
        <div className="mt-1.5 text-[9px] text-white/40">{th ? dz.desc : dz.descEn}</div>
      </div>
    );
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
      {/* ===== 1. notice bar ===== */}
      <div className="sticky top-2 z-30">
        <div className="flex items-center gap-2.5 rounded-[14px] border border-gold/40 bg-gradient-to-r from-[#2a1c0e] via-[#33230f] to-[#2a1c0e] px-3.5 py-2.5 shadow-[0_10px_30px_-14px_rgba(224,168,46,0.55)]">
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            {enabled ? (
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-gold opacity-70" />
            ) : (
              <span className="absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-60" aria-hidden />
            )}
            <span
              className={cn(
                "relative inline-flex h-2.5 w-2.5 rounded-full",
                enabled ? "bg-gold" : "bg-rose-400",
              )}
            />
          </span>
          <p className="min-w-0 truncate text-[11px] font-semibold leading-5 text-gold/90">
            <span className="font-black uppercase tracking-widest text-[#f4ecda]">{thText("ประกาศหวย", "Lottery notice")}</span>
            <span className="mx-1.5 text-gold/40">·</span>
            {thText(
              `หวยออกทุก ${config.noonTime} และ ${config.midnightTime} เวลาไทย · ปิดรับซื้อก่อนหวย ${config.closeMinutes} นาที · รับรางวัลหลังหวยออก`,
              `Draws run every ${config.noonTime} and ${config.midnightTime}, Bangkok time · close ${config.closeMinutes} minutes before · prizes claim after the draw`,
            )}
          </p>
          {enabled && current && !currentDrawn && currentState !== "closed" && (
            <span className="ml-auto hidden shrink-0 items-center gap-1.5 rounded-lg border border-gold/30 bg-black/40 px-2.5 py-1 text-[10px] font-bold tabular-nums text-gold sm:inline-flex">
              <Clock className="h-3 w-3" /> {formatCountdown(secLeft)}
            </span>
          )}
        </div>
      </div>

      {/* ===== 2. hero — the prize zone + the slip silhouette ===== */}
      <div className="relative mt-3 overflow-hidden rounded-[22px] border border-gold/30 bg-gradient-to-b from-[#211a10] via-[#241b0e] to-[#151009] p-5 shadow-[0_24px_70px_-32px_rgba(224,168,46,0.45)] sm:p-7">
        <div aria-hidden className="dot-grid pointer-events-none absolute inset-0" />
        <div aria-hidden className="grain pointer-events-none absolute inset-0" />

        <div className="relative">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-gold/85">
                <Ticket className="h-3.5 w-3.5" /> {t("lottery.zone_current")}
                <span className="rounded-full border border-gold/30 bg-black/40 px-2 py-0.5 text-[9px] font-bold uppercase tracking-widest text-gold/80">
                  {primaryDraw ? slotText(primaryDraw.slot, th ? "th" : "en") : ""}
                </span>
              </div>
              <h1 className="mt-1.5 font-display text-2xl font-extrabold leading-tight text-[#f4ecda] sm:text-4xl">
                {primaryDrawn
                  ? thText("หวยออกแล้ว", "Draw complete")
                  : thText("รอหวยออก", "Waiting for the draw")}
              </h1>
              <p className="mt-1 max-w-md text-xs leading-relaxed text-white/55 sm:text-sm">
                {primaryDraw
                  ? thText(
                      `ออกเวลา ${drawTimeLabel(primaryDraw.key, th ? "th" : "en")} เวลาไทย · ${drawDateLabel(primaryDraw.key, th ? "th" : "en")}`,
                      `Draws at ${drawTimeLabel(primaryDraw.key, "en")} Bangkok · ${drawDateLabel(primaryDraw.key, "en")}`,
                    )
                  : thText("สลากจะถูกหวยออกโดยอัตโนมัติ", "Slips are drawn automatically")}
              </p>
            </div>
            <div className="flex flex-col items-end gap-2">
              <StateBadge state={primaryState} enabled={enabled} now={now} draw={primaryDraw} th={th} />
              {!primaryDrawn && primaryDraw && (
                <div className="rounded-[14px] border border-gold/30 bg-black/45 px-4 py-3 text-right">
                  <div className="text-[9px] font-bold uppercase tracking-[0.25em] text-gold/70">{thText("หวยออกใน", "Draw in")}</div>
                  <div className="mt-1 font-mono text-3xl font-black tabular-nums leading-none text-gold drop-shadow-[0_2px_12px_rgba(224,168,46,0.45)] sm:text-4xl">
                    {formatCountdown(primarySecLeft)}
                  </div>
                </div>
              )}
              {primaryDrawn && (
                <div className="flex items-center gap-2 rounded-[10px] border border-emerald-400/30 bg-emerald-500/15 px-3 py-2 text-emerald-200">
                  <CheckCircle2 className="h-4 w-4" />
                  <span className="text-xs font-semibold">{thText("ออกแล้ว — รับรางวัลได้", "Drawn — claim prizes")}</span>
                </div>
              )}
            </div>
          </div>

          {/* the six cells: waiting silhouette → actual result */}
          <div className="mt-5">
            <div className="text-[10px] font-black uppercase tracking-[0.3em] text-gold/60">
              {primaryDrawn ? thText("ผลการหวย", "Draw result") : thText("สลาก — 6 ตัวเลข", "Slip — 6 digits")}
            </div>
            <div className="mt-2 flex justify-center gap-1.5 sm:gap-2.5">
              {(primaryDrawn && primaryDraw?.numbers ? primaryDraw.numbers : ["?", "?", "?", "?", "?", "?"]).map((n, i) => (
                <div
                  key={i}
                  className={cn(
                    "flex h-16 w-12 items-center justify-center sm:h-24 sm:w-16",
                    primaryDrawn
                      ? "rounded-xl border-2 border-[#8e1e18] bg-[#faf1dc] text-3xl font-black text-[#2a1210] shadow-[0_10px_30px_-12px_rgba(0,0,0,0.65)] sm:text-5xl"
                      : "rounded-xl border-2 border-dashed border-gold/45 bg-[#3a3f46]/80 font-mono text-3xl font-black text-gold sm:text-4xl",
                  )}
                  style={primaryDrawn ? { fontFamily: "var(--font-mono)" } : undefined}
                >
                  {n}
                </div>
              ))}
            </div>
          </div>

          {/* prizes — the small tier strip */}
          <div className="mt-5">
            <div className="text-[10px] font-black uppercase tracking-[0.3em] text-gold/60">
              {primaryDraw
                ? thText(
                    `รางวัล${relativeDayLabel(primaryDraw.key, "th", now)}`,
                    `Prizes · ${relativeDayLabel(primaryDraw.key, "en", now)}`,
                  )
                : t("lottery.zone_prize_caption")}
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-2.5">
              {prizeStripRow(tiers[0], "big")}
              {prizeStripRow(tiers[1], "md")}
              {prizeStripRow(tiers[2], "md")}
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-2.5">
              {tiers.slice(3, 7).map((dz, i) => (
                <div key={dz.tier} className={cn("sm:col-span-1", i === 1 || i === 3 ? "sm:translate-y-2" : "")}>
                  {prizeStripRowInner(dz, th)}
                </div>
              ))}
            </div>
            <p className="mt-2 text-center text-[10px] text-white/35">
              {thText(
                `รับรางวัลเมื่อหวยออก — ค่าปิดรับซื้อก่อนหวย ${config.closeMinutes} นาที`,
                `Prizes paid when the draw completes — purchases close ${config.closeMinutes} minutes before`,
              )}
            </p>
          </div>
        </div>
      </div>

      {/* ===== status pill row ===== */}
      <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-white/50">
        {profile ? (
          <Badge className="text-white/70">
            <Coins className="h-3.5 w-3.5 text-gold" />
            <span className="font-mono tabular-nums">{fmt(wallet)}</span>
            <span className="text-white/45">{t("common.points")}</span>
          </Badge>
        ) : (
          <Link href="/login" className="inline-flex items-center gap-1.5 rounded-lg border border-gold/40 bg-gold/10 px-3 py-1.5 text-gold transition hover:bg-gold/20">
            <Ticket className="h-3.5 w-3.5" /> {t("lottery.not_signed_in")}
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        )}
        {enabled ? (
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> {t("lottery.live")}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-red-300">
            <AlertTriangle className="h-3.5 w-3.5" /> {t("lottery.disabled")}
          </span>
        )}
        <span className="hidden sm:inline">·</span>
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5 text-gold/70" /> {t("lottery.rule4")}
        </span>
      </div>

      {/* ===== 3. upcoming draws — dates 2/3/4/5 ===== */}
      <div className="mt-3">
        <div className="flex items-center justify-between gap-2 px-1">
          <h2 className="text-[11px] font-black uppercase tracking-[0.22em] text-gold/70">{t("lottery.zone_next")}</h2>
          <span className="text-[10px] tabular-nums text-white/40">
            {upcoming.length > 0 && nextUpcomingDrawTime ? formatCountdown(upcomingCountdown) : ""}
          </span>
        </div>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {upcoming.map((u) => (
            <NextDrawZone
              key={u.key}
              keyName={u.key}
              drawsAt={u.drawsAt}
              drawn={u.drawn}
              now={now}
              th={th}
              tiers={tiers}
            />
          ))}
          {upcoming.length === 0 && (
            <div className="rounded-xl border border-dashed border-white/10 bg-black/20 px-4 py-6 text-center text-[11px] text-white/35">
              {thText("กำลังโหลดรอบถัดไป", "Loading upcoming draws")}
            </div>
          )}
        </div>
      </div>

      {/* ===== 4. scroll cue ===== */}
      <button
        type="button"
        onClick={() => document.getElementById("buy")?.scrollIntoView({ behavior: "smooth", block: "start" })}
        className="group mx-auto mt-5 flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.3em] text-gold/80 transition hover:text-gold"
      >
        {t("lottery.scroll_to_buy")}
        <ChevronDown className="h-4 w-4 animate-bounce" />
      </button>

      {/* ===== 5. purchase section ===== */}
      <div id="buy" className="mt-3 scroll-mt-16">
        <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr]">
          {/* buy column */}
          <Card className="p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg font-extrabold text-[#f4ecda]">{t("lottery.buy_slip")}</h2>
              <Badge>
                {lang === "th" ? "ใบละ" : "per slip"} {fmt(price)} <span className="text-white/40">pts</span>
              </Badge>
            </div>

            {/* pick mode toggle */}
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setPickSystem(true);
                  sfx.select();
                }}
                className={cn(
                  "rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition",
                  pickSystem
                    ? "border-gold/70 bg-gold/15 text-gold"
                    : "border-white/10 bg-black/30 text-white/55 hover:bg-white/[0.06]",
                )}
              >
                <div className="flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5" />
                  {t("lottery.pick_system")}
                </div>
                <div className="mt-0.5 text-[10px] font-normal text-white/45">{t("lottery.system_note")}</div>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPickSystem(false);
                  sfx.select();
                }}
                className={cn(
                  "rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition",
                  !pickSystem
                    ? "border-gold/70 bg-gold/15 text-gold"
                    : "border-white/10 bg-black/30 text-white/55 hover:bg-white/[0.06]",
                )}
              >
                <div className="flex items-center gap-1.5">
                  <Ticket className="h-3.5 w-3.5" />
                  {t("lottery.pick_own")}
                </div>
                <div className="mt-0.5 text-[10px] font-normal text-white/45">{t("lottery.own_note")}</div>
              </button>
            </div>

            {/* digits */}
            {!pickSystem ? (
              <div className="mt-4">
                <div className="text-[11px] uppercase tracking-widest text-white/45">{t("lottery.enter_digits")}</div>
                <div className="mt-2 flex gap-1.5 sm:gap-2">
                  {tplDigits.map((d, i) => (
                    <input
                      key={i}
                      ref={(el) => {
                        cellRefs.current[i] = el;
                      }}
                      value={d}
                      onChange={(e) => setDigit(i, e.target.value)}
                      onKeyDown={(e) => onCellKeyDown(i, e)}
                      onPaste={onPaste}
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={1}
                      aria-label={`${t("lottery.enter_digits")} ${i + 1}`}
                      placeholder="·"
                      className={cn(
                        "h-14 w-full rounded-[10px] border-2 bg-black/40 text-center font-mono text-2xl font-black text-[#f4ecda] outline-none transition focus:border-gold focus:ring-2 focus:ring-gold/25 sm:h-16 sm:text-3xl",
                        d ? "border-gold/60" : "border-white/15",
                      )}
                    />
                  ))}
                </div>
                {!ownPickReady && <p className="mt-2 text-[11px] text-white/40">{t("lottery.empty_digits")}</p>}
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-dashed border-white/15 bg-black/30 px-4 py-3 text-center text-xs text-white/50">
                {t("lottery.system_note")}
              </div>
            )}

            {/* slip preview */}
            <div className="mt-4 flex items-center justify-center">
              <div className="w-full max-w-[240px]">
                <LotterySlip
                  digits={slipPreviewDigits}
                  key={current?.key ?? "preview"}
                  slot={current?.slot ?? "noon"}
                  status={current?.status === "drawn" ? "drawn" : "active"}
                  price={price}
                  small
                />
              </div>
            </div>

            {/* price + rules */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/45">
              <span className="inline-flex items-center gap-1.5">
                <Lock className="h-3 w-3" /> {thText(`ปิดรับซื้อก่อนหวย ${config.closeMinutes} นาที`, `Purchases close ${config.closeMinutes} minutes before`)}
              </span>
              <span>{t("lottery.one_slip")}</span>
            </div>

            {/* buy button */}
            {profile ? (
              <>
                <Button
                  variant="gold"
                  size="lg"
                  loading={buyPending}
                  disabled={!canBuy}
                  onClick={() => void doBuy()}
                  className="mt-4 w-full"
                >
                  {t("lottery.buy_slip")} · {fmt(price)} {t("common.points")}
                </Button>
                {lastBuy && (
                  <p className="mt-2 text-center text-xs text-emerald-300/90">
                    {lastBuy.wasReplayed ? t("lottery.already_bought") : thText("ซื้อสำเร็จ — สลากของคุณพร้อมรอหวยออก", "Bought — your slip is in the draw")}
                  </p>
                )}
                {!pickSystem && tplDigits.every((d) => d) && (
                  <button type="button" onClick={resetForm} className="mt-2 w-full text-center text-[11px] text-white/40 underline-offset-2 hover:text-white/70 hover:underline">
                    {thText("เริ่มใหม่ — ล้างเลข", "Start over — clear digits")}
                  </button>
                )}
              </>
            ) : (
              <Link
                href="/login"
                className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-[10px] bg-[#e0a82e] text-sm font-semibold text-[#1a1408] shadow-[3px_3px_0_rgba(0,0,0,0.45)] transition hover:bg-[#edbb4a]"
              >
                {t("lottery.not_signed_in")}
                <ChevronRight className="h-4 w-4" />
              </Link>
            )}

            {/* disabled reason line */}
            {profile && !enabled ? null : profile && current && currentState === "closing" ? (
              <p className="mt-2 flex items-center justify-center gap-1.5 text-xs text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5" /> {t("lottery.window_closed_err")}
              </p>
            ) : profile && current && (currentState === "closed" || currentState === "drawn") ? (
              <p className="mt-2 flex items-center justify-center gap-1.5 text-xs text-red-300">
                <AlertTriangle className="h-3.5 w-3.5" /> {t("lottery.draw_closed_err")}
              </p>
            ) : null}
          </Card>

          {/* right column: latest result & claim */}
          <div className="flex flex-col gap-4">
            {lastDrawn ? (
              <Card className="p-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-base font-extrabold text-[#f4ecda]">{t("lottery.results")}</h2>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                    <Sparkles className="h-3 w-3" /> {t("lottery.drawn")}
                  </span>
                </div>
                <div className="mt-3 text-center text-[11px] uppercase tracking-widest text-white/45">
                  {drawDateLabel(lastDrawn.key, th ? "th" : "en")} · {slotText(lastDrawn.slot, th ? "th" : "en")}
                </div>
                {/* result slip */}
                <div className="mt-3 flex justify-center">
                  <div className="w-full max-w-[230px]">
                    <LotterySlip
                      digits={lastDrawn.numbers ?? ["0", "0", "0", "0", "0", "0"]}
                      key={lastDrawn.key}
                      slot={lastDrawn.slot}
                      status="drawn"
                      dateLabel={drawDateLabel(lastDrawn.key, th ? "th" : "en")}
                      small
                      th={th}
                    />
                  </div>
                </div>
                {/* my winning slips */}
                <div className="mt-4">
                  {myWinForDrawn(lastDrawn) ? (
                    <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/10 p-3 text-center">
                      <Trophy className="mx-auto h-5 w-5 text-emerald-300" />
                      <div className="mt-1 text-xs font-semibold text-emerald-200">
                        {t("lottery.you_won")} · {winLabel(myWinForDrawn(lastDrawn)?.wins?.tier)} — {fmt(myWinForDrawn(lastDrawn)?.payout_points ?? 0)} pts
                      </div>
                    </div>
                  ) : (
                    <p className="text-center text-xs text-white/40">{t("lottery.no_wins")}</p>
                  )}
                </div>
                {/* claim button */}
                <Button
                  variant="primary"
                  loading={claimPending}
                  onClick={() => void doClaim(lastDrawn.key)}
                  disabled={claimPending || !profile}
                  className="mt-3 w-full"
                >
                  {t("lottery.claim")}
                </Button>
              </Card>
            ) : (
              <Card className="p-6">
                <div className="flex flex-col items-center gap-3 text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-full border border-gold/30 bg-gold/10">
                    <Timer className="h-7 w-7 text-gold" />
                  </div>
                  <h2 className="font-display text-base font-extrabold text-[#f4ecda]">{t("lottery.no_draws")}</h2>
                  <p className="max-w-xs text-xs leading-relaxed text-white/45">{thText("สลากของคุณจะถูกหวยออก", "Slips get drawn automatically")}</p>
                </div>
              </Card>
            )}

            {/* history */}
            <Card className="p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-extrabold text-[#f4ecda]">{t("lottery.draws")}</h2>
                <Button variant="ghost" size="sm" onClick={() => void load()} loading={reloading}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  {t("lottery.refresh")}
                </Button>
              </div>
              <ul className="mt-3 space-y-2">
                {history.map((d) => (
                  <li key={d.key} className="flex items-center justify-between gap-2 rounded-lg border border-white/8 bg-black/30 px-3 py-2">
                    <div className="min-w-0">
                      <div className="truncate text-[11px] text-white/65">
                        {drawDateLabel(d.key, th ? "th" : "en")} · {slotText(d.slot, th ? "th" : "en")}
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] text-white/35">{d.key}</div>
                    </div>
                    {d.status === "drawn" && d.numbers ? (
                      <div className="flex shrink-0 items-center gap-1 font-mono text-sm font-bold tracking-widest text-gold">
                        {d.numbers.map((n, i) => (
                          <span key={i} className="flex h-6 w-5 items-center justify-center rounded bg-gold/10 text-[13px]">
                            {n}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/8 px-2 py-1 text-[10px] font-semibold text-white/50">
                        <Clock className="h-3 w-3" /> {t("lottery.hold")}
                      </span>
                    )}
                  </li>
                ))}
                {history.length === 0 && <li className="px-2 py-3 text-center text-xs text-white/35">{t("lottery.no_draws")}</li>}
              </ul>
            </Card>
          </div>
        </div>
      </div>

      {/* ===== my slips ===== */}
      {profile && (
        <Card className="mt-4 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-extrabold text-[#f4ecda]">{t("lottery.my_slips")}</h2>
            <Badge>{todaysTickets.length} {thText("ใบรอบนี้", "this draw")}</Badge>
          </div>
          {tickets.length === 0 ? (
            <div className="mt-4 rounded-xl border border-dashed border-white/12 px-4 py-8 text-center">
              <PartyPopper className="mx-auto h-6 w-6 text-white/25" />
              <p className="mt-2 text-xs text-white/45">{t("lottery.no_slips")}</p>
              <p className="mt-0.5 text-[11px] text-white/30">{t("lottery.no_slips_sub")}</p>
            </div>
          ) : (
            <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {tickets.slice(0, 18).map((tk) => {
                const drawn = history.find((d) => d.key === tk.draw_key && d.status === "drawn");
                const won = tk.payout_points > 0;
                const isPending = tk.status === "active" && !drawn;
                return (
                  <li key={tk.id} className={cn("rounded-xl border p-2.5", won ? "border-emerald-400/30 bg-emerald-500/10" : "border-white/10 bg-black/25")}>
                    <LotterySlip
                      digits={tk.numbers}
                      key={tk.draw_key}
                      slot={drawn?.slot ?? "noon"}
                      price={tk.price_points}
                      payout={tk.payout_points}
                      status={tk.status === "settled" ? "settled" : "active"}
                      small
                      th={th}
                      dateLabel={drawDateLabel(tk.draw_key, th ? "th" : "en")}
                      prizeLabel={tk.wins?.tier ? winLabel(tk.wins.tier) : null}
                    />
                    <div className="mt-1.5 flex items-center justify-between px-1">
                      <span className={cn("text-[10px] font-semibold uppercase tracking-wider", won ? "text-emerald-300" : isPending ? "text-gold/80" : "text-white/40")}>
                        {tk.status === "settled" ? (won ? `+${fmt(tk.payout_points)} pts` : t("lottery.settled")) : t("lottery.hold")}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      )}

      {/* ===== rules ===== */}
      <Card className="mt-4 p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-gold" />
          <h2 className="font-display text-base font-extrabold text-[#f4ecda]">{t("lottery.rules_title")}</h2>
        </div>
        <ol className="mt-3 grid gap-2 text-xs leading-relaxed text-white/65 sm:grid-cols-2">
          {[
            thText(`หวยออกทุก ${config.noonTime} และ ${config.midnightTime} เวลาไทย`, `Draws run every ${config.noonTime} and ${config.midnightTime}, Bangkok time`),
            thText(`ปิดรับซื้อก่อนหวย ${config.closeMinutes} นาที`, `Purchases close ${config.closeMinutes} minutes before the draw`),
            t("lottery.rule3"),
            t("lottery.rule4"),
          ].map((line, i) => (
            <li key={i} className="flex gap-2 rounded-lg border border-white/8 bg-black/25 p-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gold/15 font-mono text-[10px] font-bold text-gold">{i + 1}</span>
              {line}
            </li>
          ))}
        </ol>
        <p className="mt-3 rounded-lg border border-red-400/25 bg-red-500/10 px-3 py-2 text-[11px] leading-relaxed text-red-200/85">
          {t("lottery.disclaimer")}
        </p>
      </Card>
    </div>
  );
}

/* ---------- small subcomponents ---------- */

function StateBadge({ state, enabled, now, draw, th }: { state: WindowState | null; enabled: boolean; now: Date; draw: LotteryDraw | null; th: boolean }) {
  void now;
  const base = "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-black uppercase tracking-widest";
  if (!enabled) {
    return <span className={cn(base, "bg-red-500/15 text-red-300")}>{th ? "ปิดระบบ" : "Disabled"}</span>;
  }
  if (!draw) return <span className={cn(base, "bg-white/8 text-white/50")}>{th ? "รอ" : "Pending"}</span>;
  const map: Record<WindowState, [string, string]> = {
    open: ["bg-emerald-500/15 text-emerald-300 border border-emerald-400/30", th ? `เปิดรับซื้อ · ${drawDateLabel(draw.key, "th")}` : `OPEN · ${drawDateLabel(draw.key, "en")}`],
    closing: ["bg-amber-500/15 text-amber-300 border border-amber-400/30", th ? "ใกล้ปิด" : "CLOSING"],
    closed: ["bg-red-500/15 text-red-300 border border-red-400/30", th ? "ปิดรับซื้อ" : "CLOSED"],
    drawn: ["bg-emerald-500/15 text-emerald-300 border border-emerald-400/30", th ? `ออกแล้ว · ${drawDateLabel(draw.key, "th")}` : `DRAWN · ${drawDateLabel(draw.key, "en")}`],
  };
  const [cls, text] = map[state ?? "closed"];
  return <span className={cn(base, cls)}>{text}</span>;
}

function NextDrawZone({
  keyName,
  drawsAt,
  drawn,
  now,
  th,
  tiers,
}: {
  keyName: string;
  drawsAt: Date | null;
  drawn: LotteryDraw | null;
  now: Date;
  th: boolean;
  tiers: PrizeTier[];
}) {
  const rel = relativeDayLabel(keyName, th ? "th" : "en", now);
  const label = drawDateLabel(keyName, th ? "th" : "en");
  const slot = keyName.endsWith("-noon") ? "noon" : "midnight";
  const secLeft = drawsAt ? Math.max(0, Math.floor((drawsAt.getTime() - now.getTime()) / 1000)) : 0;
  const isDrawn = drawn && drawn.status === "drawn" && drawn.numbers;
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-[16px] border p-3 transition",
        isDrawn
          ? "border-emerald-400/25 bg-emerald-500/[0.07]"
          : "border-white/10 bg-black/25",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="rounded-full border border-gold/35 bg-gold/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-[0.18em] text-gold/95">
              {rel}
            </span>
            <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[9px] font-bold uppercase tracking-widest text-white/55">
              {slotText(slot, th ? "th" : "en")}
            </span>
          </div>
          <div className="mt-1 truncate text-[11px] text-white/65">{label}</div>
        </div>
        <div className="text-right font-mono text-[13px] font-black tabular-nums">
          {isDrawn ? (
            <span className="inline-flex items-center gap-1 text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" /> {th ? "ออกแล้ว" : "Drawn"}
            </span>
          ) : (
            <span className="text-gold/90">{formatCountdown(secLeft)}</span>
          )}
        </div>
      </div>
      <div className="mt-2 flex justify-center gap-1">
        {(isDrawn && drawn?.numbers ? drawn.numbers : ["?", "?", "?", "?", "?", "?"]).map((n, i) => (
          <span
            key={i}
            className={cn(
              "flex h-8 w-6 items-center justify-center rounded-md font-mono text-sm font-bold",
              isDrawn ? "bg-emerald-300/15 text-emerald-200" : "bg-white/[0.05] text-white/40",
            )}
          >
            {n}
          </span>
        ))}
      </div>
      {/* this draw's prize strip — วันพรุ่งนี้/วันมะรืน/... */}
      <div className="mt-2 grid grid-cols-3 gap-1.5">
        {tiers.slice(0, 3).map((dz) => (
          <div
            key={dz.tier}
            className={cn(
              "rounded-[10px] border px-1.5 py-1 text-center",
              dz.tier === "1"
                ? "border-gold/40 bg-gold/10"
                : "border-white/10 bg-black/35",
            )}
          >
            <div className="truncate text-[8px] font-black uppercase tracking-[0.12em] text-gold/70">
              {th ? dz.label : dz.labelEn}
            </div>
            <div className={cn("font-display text-[11px] font-extrabold tabular-nums sm:text-xs", dz.tier === "1" ? "text-gold" : "text-white/75")}>
              {fmt(dz.prize)}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-2">
        <span className="text-[9px] text-white/35">
          {th ? "เวลาออก" : "Due at"} {drawTimeLabel(keyName, th ? "th" : "en")}
        </span>
        {isDrawn && <span className="text-[9px] font-bold uppercase tracking-widest text-emerald-300/80">{th ? "ครบแล้ว" : "Complete"}</span>}
      </div>
    </div>
  );
}

function prizeStripRowInner(dz: PrizeTier, th: boolean) {
  return (
    <div className="rounded-xl border border-white/10 bg-black/35 p-2.5 text-center sm:p-3">
      <div className="text-[8.5px] font-black uppercase tracking-[0.15em] text-white/45">{th ? dz.label : dz.labelEn}</div>
      <div className="mt-1 font-display text-sm font-extrabold tabular-nums text-gold sm:text-base">{dz.prize.toLocaleString("th-TH")}</div>
      <div className="mt-0.5 text-[9px] text-white/40">{th ? dz.desc : dz.descEn}</div>
    </div>
  );
}
