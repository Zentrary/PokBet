"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDeferredEffect } from "@/lib/use-deferred-effect";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Dices,
  RefreshCw,
  Crown,
  ShieldCheck,
  ShoppingBag,
  Ticket,
  Trophy,
  Timer,
  Wallet,
} from "lucide-react";
import { useAuth, useToast } from "@/components/providers";
import { useArcadeWallet, arcadeError } from "@/components/arcade-ui";
import { Card, Button, Badge } from "@/components/ui";
import { LotterySlip } from "@/components/lottery-slip";
import { Avatar } from "@/components/avatar";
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
  relativeDayLabel,
  formatCountdown,
  prizeTiers,
  slotText,
  bkkDate,
  drawTimeFor,
  nextDrawKey,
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
 * Self-drawn slips, N draws per day (configurable by admin), evenly spaced within each
 * Bangkok day. The page is split into two tabs: "หวย" (buy / watch the next draw — hero,
 * prize ledger, purchase console, draw history), "หวยของฉัน" (my latest result + claim
 * and my slips, nine per page) and "ผู้ชนะ" (the latest public winners feed, served by
 * the tcg_lottery_recent_winners RPC). Draws are produced lazily here (via ensure + trigger)
 * when the due time passes.
 */

function newIdem(): string {
  return typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

type WinnerRow = {
  draw_key: string;
  draws_at: string;
  draw_numbers: string[] | null;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  ticket_numbers: string[] | null;
  tier: string | null;
  payout: number;
  settled_at: string;
};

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
  const [loadError, setLoadError] = useState<string | null>(null);
  const [buyPending, setBuyPending] = useState(false);
  const [claimPending, setClaimPending] = useState(false);
  const [tplDigits, setTplDigits] = useState<string[]>(["", "", "", "", "", ""]);
  const [pickSystem, setPickSystem] = useState(true);
  const [lastBuy, setLastBuy] = useState<{ ticket: LotteryTicket; wasReplayed: boolean } | null>(null);
  const idemRef = useRef<string>(newIdem());
  const cellRefs = useRef<(HTMLInputElement | null)[]>([]);
  const drawnRef = useRef(false);
  const attemptedRef = useRef(new Set<string>());

  const [tab, setTab] = useState<"draw" | "mine" | "winners">("draw");
  const [slipPage, setSlipPage] = useState(0);
  const [winners, setWinners] = useState<WinnerRow[]>([]);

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

  const loadWinners = useCallback(async () => {
    const { data, error } = await supabase.rpc("tcg_lottery_recent_winners", { p_limit: 12 });
    if (!error && Array.isArray(data)) setWinners(data as WinnerRow[]);
  }, []);

  const loadDraws = useCallback(async () => {
    // Pass p_now explicitly — the function takes a timestamptz default but some
    // PostgREST clients reject a bare `{}` body for a parameterised function.
    const { data: nextKey, error: nextKeyErr } = await supabase.rpc("tcg_lottery_next_key", {
      p_now: new Date().toISOString(),
    });
    const k = String(nextKey ?? "");
    setKey(k);

    const [ensureRes, historyRes] = await Promise.all([
      k ? supabase.rpc("tcg_lottery_ensure_draw", { p_key: k }) : Promise.resolve({ data: null, error: null }),
      supabase
        .from("tcg_lottery_draws")
        .select("key,draw_date,slot,draws_at,numbers,status,created_at,updated_at")
        .order("key", { ascending: false })
        .limit(6),
    ]);

    const row = (ensureRes.data as LotteryDraw | null) ?? null;
    if (row?.key) setCurrent(row);
    // Only a failure that leaves us with *no* draw row is worth blocking the page
    // with a banner: the buy button can still work off the locally-derived key.
    // History/ensure errors where the draw itself is fine now degrade quietly.
    const failed = Boolean(nextKeyErr) || (Boolean(ensureRes.error) && !row?.key);
    if (failed) {
      const detail = (ensureRes.error ?? nextKeyErr)?.message ?? "";
      setLoadError(
        th
          ? `โหลดรอบหวยไม่สำเร็จ — กดลองใหม่ได้เลย${detail ? ` (${detail})` : ""}`
          : `Could not load the draw — retry below${detail ? ` (${detail})` : ""}`,
      );
    } else {
      setLoadError(null);
    }

    const hist = (historyRes.data as LotteryDraw[] | null) ?? [];
    setHistory(hist);

    const cfg = await supabase.rpc("tcg_lottery_public_config");
    if (cfg.data) {
      setConfig(configFromSettings(cfg.data as Record<string, unknown>));
    }
    setReloading(false);
  }, [th]);

  const load = useCallback(async () => {
    setLoading(true);
    setReloading(true);
    try {
      await loadDraws();
      await loadTickets();
      await loadWinners();
    } finally {
      setLoading(false);
      setReloading(false);
    }
  }, [loadDraws, loadTickets, loadWinners]);

  useDeferredEffect(() => {
    void load();
  }, [load]);

  /* Countdown tick. Triggers the earliest overdue draw lazily — but only once per key,
     so a retry loop can never spam the RPC endpoints. */
  useEffect(() => {
    const id = setInterval(() => {
      const n = new Date();
      setNow(n);
      if (drawnRef.current) return;
      const rows = [current, ...history].filter((d): d is LotteryDraw => Boolean(d));
      const due = rows
        .filter((d) => d.status !== "drawn" && new Date(d.draws_at).getTime() <= n.getTime())
        .sort((a, b) => new Date(a.draws_at).getTime() - new Date(b.draws_at).getTime())
        .map((d) => d.key);
      // a still-missing server-side row (ensure failed or is in flight) must not stop the
      // lazy draw: give the next-key fallback the same due check so the draw still fires.
      if (!current && key) {
        const t = drawTimeFor(key, config);
        if (t && t.getTime() <= n.getTime() && !due.includes(key)) due.push(key);
      }
      // trigger one overdue draw at a time, and never the same key within 5s
      const nextKeyToDraw = due.find((k) => !attemptedRef.current.has(k));
      if (!nextKeyToDraw) return;
      attemptedRef.current.add(nextKeyToDraw);
      setTimeout(() => attemptedRef.current.delete(nextKeyToDraw), 5000);
      drawnRef.current = true;
      void (async () => {
        try {
          await supabase.rpc("tcg_lottery_ensure_draw", { p_key: nextKeyToDraw });
          const { data } = await supabase.rpc("tcg_lottery_trigger_draw", { p_key: nextKeyToDraw });
          if ((data as LotteryDraw | null)?.status === "drawn") void loadDraws();
        } finally {
          drawnRef.current = false;
        }
      })();
    }, 1000);
    return () => clearInterval(id);
  }, [current, history, loadDraws, key, config]);

  /* auto-refresh as the draw approaches */
  useEffect(() => {
    const id = setInterval(() => {
      void loadDraws();
      void loadWinners();
      void loadTickets();
    }, 30_000);
    return () => clearInterval(id);
  }, [loadDraws, loadWinners, loadTickets]);

  /* ---------- my slips pagination ---------- */
  const SLIPS_PER_PAGE = 9;
  const totalSlipPages = Math.max(1, Math.ceil(tickets.length / SLIPS_PER_PAGE));
  const safeSlipPage = Math.min(slipPage, totalSlipPages - 1);
  const pageSlips = tickets.slice(safeSlipPage * SLIPS_PER_PAGE, (safeSlipPage + 1) * SLIPS_PER_PAGE);


  /* ---------- derived content ---------- */

  /*
   * The draw row is normally created server-side by tcg_lottery_ensure_draw when this page
   * loads. If that call fails or is still in flight we still know the next key (from the
   * `tcg_lottery_next_key` RPC — falling back to the same computation locally — plus the
   * configured draw time), so derive the draw locally. Letting the buy button depend on the
   * server round-trip used to leave it disabled forever, with no reason shown.
   */
  const effectiveKey = key || nextDrawKey(now, config);

  const fallbackDraw = useMemo<LotteryDraw | null>(() => {
    if (!effectiveKey) return null;
    const drawsAt = drawTimeFor(effectiveKey, config);
    if (!drawsAt) return null;
    const slot = effectiveKey.split("-").pop() ?? "d0";
    return {
      key: effectiveKey,
      draw_date: bkkDate(drawsAt),
      slot,
      draws_at: drawsAt.toISOString(),
      numbers: null,
      status: "open",
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
    } as LotteryDraw;
  }, [effectiveKey, config, now]);

  const currentEffective = current ?? fallbackDraw;

  const currentKey = currentEffective?.key ?? effectiveKey;
  const currentState: WindowState | null = currentEffective ? windowState(currentEffective, now, config) : null;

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

  /* tickets still claimable for the latest drawn round — normally zero, because the
     database now settles tickets automatically the moment a draw runs */
  const claimableForDrawn = useMemo(
    () =>
      lastDrawn
        ? tickets.filter((tk) => tk.draw_key === lastDrawn.key && tk.status === "active").length
        : 0,
    [lastDrawn, tickets],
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

  const primaryDraw = lastDrawn ?? currentEffective;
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
    currentEffective &&
    !currentDrawn &&
    windowNow !== null &&
    windowNow !== "closed" &&
    windowNow !== "drawn" &&
    windowNow === "open" &&
    (pickSystem || ownPickReady) &&
    (wallet === null || (wallet ?? 0) >= price) &&
    !buyPending &&
    !loading;

  /* why the buy is blocked right now — shown so the disabled button is never a mystery */
  const buyBlockReason: { tone: "warn" | "info" | "error"; text: string } | null = (() => {
    if (!profile || buyPending) return null;
    if (loading) return { tone: "info", text: thText("กำลังโหลด…", "Loading…") };
    if (!enabled) return { tone: "error", text: t("lottery.disabled") };
    if (!currentEffective) return { tone: "info", text: thText("กำลังโหลดรอบถัดไป…", "Loading the next draw…") };
    if (currentDrawn) return { tone: "error", text: t("lottery.draw_closed_err") };
    if (windowNow === "closed" || windowNow === "drawn") return { tone: "error", text: t("lottery.draw_closed_err") };
    if (windowNow === "closing") return { tone: "warn", text: t("lottery.window_closed_err") };
    if (!pickSystem && !ownPickReady) return { tone: "warn", text: t("lottery.empty_digits") };
    if (wallet !== null && (wallet ?? 0) < price)
      return { tone: "error", text: thText(`พอยต์ไม่พอ — มี ${fmt(wallet ?? 0)} พอยต์ ต้องการ ${fmt(price)}`, `Not enough points — you have ${fmt(wallet ?? 0)}, need ${fmt(price)}`) };
    return null;
  })();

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
    if (m.includes("GAME_DISABLED")) return thText("ระบบหวยปิดชั่วคราว", "Lottery is paused");
    if (m.includes("DAILY_LIMIT_REACHED")) return thText("ถึงเพดานการซื้อต่อวันแล้ว", "Daily purchase limit reached");
    if (m.includes("AGE_RESTRICTED")) return thText("บัญชีนี้ยังเล่นไม่ได้ — กรุณาให้ผู้ดูแลตรวจสอบอายุในโปรไฟล์", "This account cannot play yet — ask the admin to check your age in the profile");
    if (m.includes("ACCOUNT_INACTIVE")) return thText("บัญชีของคุณยังเล่นไม่ได้ กรุณาติดต่อผู้ดูแล", "Your account cannot play — contact the admin");
    return arcadeError(error, th);
  };

  const doBuy = async () => {
    if (!canBuy || !currentEffective) return;
    setBuyPending(true);
    setLastBuy(null);
    const idem = idemRef.current;
    const { data, error } = await supabase.rpc("tcg_lottery_buy", {
      p_key: currentEffective.key,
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
      <div className="mx-auto max-w-6xl px-4 pb-24 pt-5 sm:px-6">
        <div className="h-12 rounded-2xl shimmer" />
        <div className="mt-4 h-[340px] rounded-[26px] shimmer sm:h-[360px]" />
        <div className="mt-4 grid grid-cols-2 gap-2">
          <div className="col-span-2 h-[96px] rounded-2xl shimmer" />
          <div className="h-[96px] rounded-2xl shimmer" />
          <div className="h-[96px] rounded-2xl shimmer" />
        </div>
        <div className="mt-4 h-[380px] rounded-[26px] shimmer" />
      </div>
    );
  }

  const drawnNumberCells = primaryDrawn && primaryDraw?.numbers ? primaryDraw.numbers : ["?", "?", "?", "?", "?", "?"];
  const tierCards = tiers.slice(0, 7);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-28 sm:px-6 lg:pb-16">
      {/* ===== tab bar — หวยของฉัน vs หวย ===== */}
      <div className="sticky top-2 z-30">
        <div
          role="tablist"
          aria-label={thText("แท็บหวย", "Lottery tabs")}
          className="grid grid-cols-3 gap-1.5 rounded-2xl border border-white/10 bg-[#0f0d0a]/90 p-1.5 shadow-[0_10px_30px_-16px_rgba(0,0,0,0.8)] backdrop-blur-md"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "draw"}
            onClick={() => {
              setTab("draw");
              sfx.select();
            }}
            className={cn(
              "flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-1.5 text-[12.5px] font-bold leading-none transition sm:h-12 sm:gap-2 sm:px-3 sm:text-sm",
              tab === "draw"
                ? "bg-gold text-[#1a1408] shadow-[0_6px_18px_-8px_rgba(224,168,46,0.7)]"
                : "text-white/55 hover:bg-white/[0.06] hover:text-white",
            )}
          >
            <ShoppingBag className="h-4 w-4 shrink-0" />
            {thText("หวย", "Lottery")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "mine"}
            onClick={() => {
              setTab("mine");
              sfx.select();
            }}
            className={cn(
              "flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-1.5 text-[12.5px] font-bold leading-none transition sm:h-12 sm:gap-2 sm:px-3 sm:text-sm",
              tab === "mine"
                ? "bg-gold text-[#1a1408] shadow-[0_6px_18px_-8px_rgba(224,168,46,0.7)]"
                : "text-white/55 hover:bg-white/[0.06] hover:text-white",
            )}
          >
            <Wallet className="h-4 w-4 shrink-0" />
            <span className="whitespace-nowrap">{thText("หวยของฉัน", "My slips")}</span>
            {tickets.length > 0 && (
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[10px] font-black tabular-nums leading-none sm:text-[11px]",
                  tab === "mine" ? "bg-black/20 text-[#1a1408]" : "bg-white/10 text-white/70",
                )}
              >
                {tickets.length}
              </span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "winners"}
            onClick={() => {
              setTab("winners");
              sfx.select();
            }}
            className={cn(
              "flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-1.5 text-[12.5px] font-bold leading-none transition sm:h-12 sm:gap-2 sm:px-3 sm:text-sm",
              tab === "winners"
                ? "bg-gold text-[#1a1408] shadow-[0_6px_18px_-8px_rgba(224,168,46,0.7)]"
                : "text-white/55 hover:bg-white/[0.06] hover:text-white",
            )}
          >
            <Trophy className="h-4 w-4 shrink-0" />
            {thText("ผู้ชนะ", "Winners")}
          </button>
        </div>
      </div>

      {loadError && (
        <div className="mt-2 flex items-center justify-center gap-2 rounded-[12px] border border-red-400/25 bg-red-500/10 px-3 py-1.5 text-[12px] text-red-200">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          {loadError}
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void load();
            }}
            className="ml-1 inline-flex items-center gap-1 rounded-md border border-red-300/30 bg-red-400/10 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-red-100 transition hover:bg-red-400/20"
          >
            <RefreshCw className="h-3 w-3" /> {thText("ลองใหม่", "Retry")}
          </button>
        </div>
      )}

      {tab === "draw" && (
        <div className="mt-4 flex flex-col gap-4">
          <section className="relative overflow-hidden rounded-[26px] border border-gold/25 bg-[#1b140c]">
            <Image
              src="/games/lottery-ticket.jpg"
              alt=""
              aria-hidden
              fill
              sizes="(max-width: 1024px) 100vw, 1080px"
              priority
              className="pointer-events-none object-cover object-[72%_42%] opacity-75 [mask-image:linear-gradient(100deg,transparent_24%,#000_74%)]"
            />
            <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#1b140c] via-[#1b140c]/80 to-[#1b140c]/15" />
            <div aria-hidden className="dot-grid pointer-events-none absolute inset-0 opacity-60" />
            <div aria-hidden className="grain pointer-events-none absolute inset-0" />

            <div className="relative grid gap-6 p-5 sm:p-7 lg:grid-cols-[1.08fr_1fr] lg:gap-9">
              {/* left: status + headline + countdown */}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-gold/30 bg-black/40 px-3 py-1 text-[11px] font-black uppercase tracking-[0.22em] text-gold">
                    {primaryDraw ? slotText(primaryDraw.slot, th ? "th" : "en") : ""}
                  </span>
                  <StateBadge state={primaryState} enabled={enabled} th={th} />
                </div>
                <h1 className="text-fluid-display mt-4 font-display font-black text-[#f4ecda]">
                  {primaryDrawn ? thText("หวยออกแล้ว", "Draw complete") : thText("รอหวยออก", "Waiting for the draw")}
                </h1>
                <p className="mt-3 max-w-md text-sm leading-relaxed text-white/60">
                  {primaryDraw
                    ? thText(
                        `${drawDateLabel(primaryDraw.key, "th")} · ${drawTimeLabel(primaryDraw.key, "th")} น. — รับรางวัลได้ทันทีที่หวยออก`,
                        `Draws on ${drawDateLabel(primaryDraw.key, "en")} at ${drawTimeLabel(primaryDraw.key, "en")} Bangkok — prizes claim after the draw`,
                      )
                    : thText("สลากจะถูกหวยออกโดยอัตโนมัติ", "Slips are drawn automatically")}
                </p>

                {!primaryDrawn && primaryDraw ? (
                  <div className="mt-5 inline-flex flex-col rounded-2xl border border-gold/30 bg-black/45 px-5 py-3.5 backdrop-blur-sm">
                    <span className="text-[10px] font-black uppercase tracking-[0.32em] text-gold/70">{thText("หวยออกใน", "Draw in")}</span>
                    <span className="mt-1 font-mono text-4xl font-black tabular-nums leading-none text-gold drop-shadow-[0_2px_14px_rgba(224,168,46,0.4)] sm:text-5xl">
                      {formatCountdown(primarySecLeft)}
                    </span>
                  </div>
                ) : primaryDrawn ? (
                  <div className="mt-5 inline-flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-4 py-2.5 text-emerald-200">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span className="text-xs font-semibold">{thText("ออกแล้ว — จ่ายรางวัลอัตโนมัติ", "Drawn — prizes pay automatically")}</span>
                  </div>
                ) : null}

                <dl className="mt-6 grid grid-cols-3 gap-2 text-left">
                  <div className="rounded-xl border border-white/10 bg-black/30 px-3 py-2.5">
                    <dt className="text-[10px] font-black uppercase tracking-[0.18em] text-white/40">{thText("ต่อใบ", "Per slip")}</dt>
                    <dd className="mt-0.5 font-display text-lg font-extrabold tabular-nums text-[#f4ecda]">{fmt(price)} <span className="text-[11px] font-semibold text-white/40">pts</span></dd>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-black/30 px-3 py-2.5">
                    <dt className="text-[10px] font-black uppercase tracking-[0.18em] text-white/40">{thText("หน้าต่างรับซื้อ", "Window")}</dt>
                    <dd className="mt-0.5 font-display text-lg font-extrabold tabular-nums text-[#f4ecda]">{config.closeMinutes} <span className="text-[11px] font-semibold text-white/40">{thText("นาที", "min")}</span></dd>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-black/30 px-3 py-2.5">
                    <dt className="text-[10px] font-black uppercase tracking-[0.18em] text-white/40">{thText("รางวัล", "Tiers")}</dt>
                    <dd className="mt-0.5 font-display text-lg font-extrabold tabular-nums text-gold">{tiers.length} <span className="text-[11px] font-semibold text-white/40">{thText("ระดับ", "tiers")}</span></dd>
                  </div>
                </dl>
              </div>

              {/* right: the six-digit stage */}
              <div className="min-w-0 lg:pt-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-black uppercase tracking-[0.3em] text-gold/70">
                    {primaryDrawn ? thText("ผลการหวย", "Draw result") : thText("สลาก — 6 ตัวเลข", "Slip — 6 digits")}
                  </span>
                  {primaryDrawn ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                      <CheckCircle2 className="h-3 w-3" /> {t("lottery.drawn")}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/30 bg-gold/10 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-gold">
                      <Timer className="h-3 w-3" /> {thText("รอผล", "Pending")}
                    </span>
                  )}
                </div>
                <div className="mt-2.5 grid grid-cols-6 gap-1.5 sm:gap-2">
                  {drawnNumberCells.map((n, i) => (
                    <div
                      key={i}
                      className={cn(
                        "flex h-16 items-center justify-center font-mono font-black sm:h-[5.2rem]",
                        primaryDrawn
                          ? "rounded-xl border-2 border-[#8e1e18] bg-[#faf1dc] text-2xl text-[#2a1210] shadow-[0_14px_30px_-14px_rgba(0,0,0,0.8)] sm:text-4xl"
                          : "rounded-xl border-2 border-dashed border-gold/40 bg-gradient-to-b from-[#2a241c] to-[#171310] text-2xl text-gold shadow-[0_14px_30px_-18px_rgba(0,0,0,0.85)] sm:text-3xl",
                      )}
                    >
                      {n}
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-[12px] leading-relaxed text-white/45">
                  {primaryDrawn
                    ? thText(`หวยออกแล้ว — ใบของคุณจะถูกจ่ายรางวัลอัตโนมัติ`, `Drawn — winnings pay automatically after the draw`)
                    : thText(`สลากของคุณจะถูกจ่ายเมื่อหวยออก (วันเดียวกับการซื้อ)`, `Prizes pay once the draw completes`)}
                </p>
              </div>
            </div>
          </section>

      <section aria-label={thText("รางวัล", "Prizes")} className="rounded-[24px] border border-gold/20 bg-[#1a1512] p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-sm font-extrabold uppercase tracking-[0.18em] text-[#f4ecda]">{t("lottery.prizes")}</h2>
          <span className="text-[11px] font-semibold text-white/40">
            {thText(
              `รับรางวัลเมื่อหวยออก — ปิดรับซื้อ ${config.closeMinutes} นาทีก่อนหวยออก`,
              `Prizes pay when the draw completes — purchases close ${config.closeMinutes} minutes before`,
            )}
          </span>
        </div>
        <div className="mt-3 grid gap-3 md:grid-cols-[1.05fr_1.5fr]">
          {/* tier 1 — hero prize card */}
          <div className="relative flex flex-col items-center justify-center overflow-hidden rounded-2xl border border-gold/50 bg-gradient-to-b from-[#2c2110] via-[#241b0e] to-[#17130a] p-5 text-center shadow-[4px_4px_0_rgba(0,0,0,0.35)]">
            <div aria-hidden className="pointer-events-none absolute -right-6 -top-6 h-24 w-24 rounded-full bg-gold/15 blur-xl" />
            <div className="mt-2 text-[11px] font-black uppercase tracking-[0.26em] text-gold/80">
              {tierCards[0] ? (th ? tierCards[0].label : tierCards[0].labelEn) : ""}
            </div>
            <div className="mt-2 font-display text-4xl font-black tabular-nums leading-none text-gold sm:text-5xl">
              {fmt(tierCards[0]?.prize ?? 0)}
            </div>
            <div className="mt-2 text-[12px] text-gold/60">
              {tierCards[0] ? (th ? tierCards[0].desc : tierCards[0].descEn) : ""}
            </div>
          </div>
          {/* tiers 2-7 — six compact cards, 3 columns × 2 rows on sm+ */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {tierCards.slice(1).map((dz) => (
              <div
                key={dz.tier}
                className="rounded-xl border border-emerald-400/25 bg-emerald-500/[0.08] p-3 text-center"
              >
                <div className="text-[9px] font-black uppercase tracking-[0.14em] text-emerald-200/70">
                  {th ? dz.label : dz.labelEn}
                </div>
                <div className="mt-1 font-display text-base font-extrabold tabular-nums leading-none text-emerald-100 sm:text-lg">
                  {fmt(dz.prize)}
                </div>
                <div className="mt-1 text-[10px] text-emerald-100/50">{th ? dz.desc : dz.descEn}</div>
              </div>
            ))}
          </div>
        </div>
      </section>
          <section id="buy" className="scroll-mt-16">
            <div className="overflow-hidden rounded-[26px] border border-gold/25 bg-[#1b1510]">
              <div className="grid lg:grid-cols-[1.3fr_1fr]">
                {/* pick zone */}
                <div className="p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display text-lg font-extrabold text-[#f4ecda]">{t("lottery.buy_slip")}</h2>
                    <Badge>
                      {lang === "th" ? "ใบละ" : "per slip"} {fmt(price)} <span className="text-white/40">pts</span>
                    </Badge>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPickSystem(true);
                        sfx.select();
                      }}
                      className={cn(
                        "rounded-xl border px-3 py-3 text-left transition",
                        pickSystem
                          ? "border-gold/70 bg-gold/15 text-gold"
                          : "border-white/10 bg-black/30 text-white/55 hover:bg-white/[0.06]",
                      )}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-bold">
                        <Dices className="h-3.5 w-3.5" />
                        {t("lottery.pick_system")}
                      </div>
                      <div className="mt-1 text-[11px] font-normal leading-relaxed text-white/45">{t("lottery.system_note")}</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPickSystem(false);
                        sfx.select();
                      }}
                      className={cn(
                        "rounded-xl border px-3 py-3 text-left transition",
                        !pickSystem
                          ? "border-gold/70 bg-gold/15 text-gold"
                          : "border-white/10 bg-black/30 text-white/55 hover:bg-white/[0.06]",
                      )}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-bold">
                        <Ticket className="h-3.5 w-3.5" />
                        {t("lottery.pick_own")}
                      </div>
                      <div className="mt-1 text-[11px] font-normal leading-relaxed text-white/45">{t("lottery.own_note")}</div>
                    </button>
                  </div>

                  {!pickSystem ? (
                    <div className="mt-4">
                      <div className="text-[11px] font-black uppercase tracking-[0.22em] text-white/45">{t("lottery.enter_digits")}</div>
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
                            placeholder="?"
                            className={cn(
                              "h-14 w-full rounded-[10px] border-2 bg-black/40 text-center font-mono text-2xl font-black text-[#f4ecda] outline-none transition focus:border-gold focus:ring-2 focus:ring-gold/25 sm:h-16 sm:text-3xl",
                              d ? "border-gold/60" : "border-white/15",
                            )}
                          />
                        ))}
                      </div>
                      {!ownPickReady && <p className="mt-2 text-[12px] text-white/40">{t("lottery.empty_digits")}</p>}
                    </div>
                  ) : (
                    <div className="mt-4 rounded-xl border border-dashed border-white/15 bg-black/30 px-4 py-3 text-center text-xs text-white/50">
                      {t("lottery.system_note")}
                    </div>
                  )}

                  <div className="mt-4 flex items-center justify-center">
                    <div className="w-full max-w-[240px]">
                      <LotterySlip
                        digits={slipPreviewDigits}
                        key={currentEffective?.key ?? "preview"}
                        timeLabel={currentEffective ? drawTimeLabel(currentEffective.key, th ? "th" : "en") : undefined}
                        status={currentEffective?.status === "drawn" ? "drawn" : "active"}
                        price={price}
                        small
                      />
                    </div>
                  </div>
                </div>

                {/* action rail */}
                <div className="relative border-t border-gold/15 bg-[#221a10]/70 p-5 sm:p-6 lg:border-l lg:border-t-0">
                  <div className="flex items-end justify-between gap-2">
                    <div>
                      <div className="text-[10px] font-black uppercase tracking-[0.26em] text-white/40">{thText("ราคาต่อใบ", "Price per slip")}</div>
                      <div className="mt-1 font-display text-3xl font-black tabular-nums leading-none text-[#f4ecda]">
                        {fmt(price)} <span className="text-sm font-semibold text-white/40">{t("common.points")}</span>
                      </div>
                    </div>
                    <Badge>{todaysTickets.length} {thText("ใบรอบนี้", "this draw")}</Badge>
                  </div>

                  <p className="mt-2 text-[12px] leading-relaxed text-white/45">
                    {t("lottery.one_slip")} — {thText(`ปิดรับซื้อ ${config.closeMinutes} นาทีก่อนหวยออก`, `Purchases close ${config.closeMinutes} minutes before`)}
                  </p>
                  {lastDrawn && currentEffective && lastDrawn.key !== currentEffective.key && (
                    <p className="mt-1 text-[11px] leading-snug text-white/35">
                      {thText(
                        `ผลรอบ ${drawTimeLabel(lastDrawn.key, "th")} น. ออกแล้ว — ปุ่มซื้อนี้คือรอบ ${drawDateLabel(currentEffective.key, "th")} ${drawTimeLabel(currentEffective.key, "th")} น.`,
                        `Results for ${drawTimeLabel(lastDrawn.key, "en")} are out — this buys the ${drawDateLabel(currentEffective.key, "en")} ${drawTimeLabel(currentEffective.key, "en")} draw`,
                      )}
                    </p>
                  )}

                  {profile ? (
                    <>
                      <Button
                        variant="gold"
                        size="lg"
                        loading={buyPending}
                        disabled={!canBuy}
                        onClick={() => void doBuy()}
                        className="mt-4 hidden h-14 w-full text-base font-bold lg:inline-flex"
                      >
                        <Ticket className="h-4 w-4" />
                        {t("lottery.buy_slip")} {fmt(price)} {t("common.points")}
                      </Button>
                      {lastBuy && (
                        <p className="mt-2 text-center text-xs text-emerald-300/90">
                          {lastBuy.wasReplayed ? t("lottery.already_bought") : thText("ซื้อสำเร็จ — สลากของคุณอยู่รอหวยออก", "Bought — your slip is in the draw")}
                        </p>
                      )}
                      {!pickSystem && tplDigits.every((d) => d) && (
                        <button type="button" onClick={resetForm} className="mt-2 w-full text-center text-[12px] text-white/40 underline-offset-2 hover:text-white/70 hover:underline">
                          {thText("เริ่มใหม่ — ล้างเลข", "Start over — clear digits")}
                        </button>
                      )}
                    </>
                  ) : (
                    <Link
                      href="/login"
                      className="mt-4 flex h-14 w-full items-center justify-center gap-2 rounded-[10px] bg-[#e0a82e] text-base font-bold text-[#1a1408] shadow-[3px_3px_0_rgba(0,0,0,0.45)] transition hover:bg-[#edbb4a]"
                    >
                      {t("lottery.not_signed_in")}
                      <ChevronRight className="h-4 w-4" />
                    </Link>
                  )}

                  {buyBlockReason && (
                    <p
                      className={cn(
                        "mt-2 flex items-center justify-center gap-1.5 text-center text-xs",
                        buyBlockReason.tone === "warn" ? "text-amber-300" : buyBlockReason.tone === "error" ? "text-red-300" : "text-white/40",
                      )}
                    >
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> {buyBlockReason.text}
                    </p>
                  )}

                  <div className="mt-auto pt-4">
                    <div className="flex items-center justify-between text-[11px] uppercase tracking-widest text-white/40">
                      <span>{thText("รับรางวัลหลังหวยออก", "Prizes claim after the draw")}</span>
                      <ShieldCheck className="h-3.5 w-3.5 text-gold/70" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
            {/* history */}
            <Card className="p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-extrabold text-[#f4ecda]">{t("lottery.draws")}</h2>
                <Button variant="ghost" size="sm" onClick={() => void load()} loading={reloading}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  {t("lottery.refresh")}
                </Button>
              </div>
              <ul className="mt-3 space-y-2">
                {history.map((d) => (
                  <li key={d.key} className="flex items-center justify-between gap-2 rounded-lg border border-white/8 bg-black/30 px-3 py-2">
                    <div className="min-w-0">
                      <div className="truncate text-[12px] text-white/65">
                        {drawDateLabel(d.key, th ? "th" : "en")}, {drawTimeLabel(d.key, th ? "th" : "en")}
                      </div>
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
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/8 px-2 py-1 text-[11px] font-semibold text-white/50">
                        <Clock className="h-3 w-3" /> {t("lottery.hold")}
                      </span>
                    )}
                  </li>
                ))}
                {history.length === 0 && <li className="px-2 py-3 text-center text-xs text-white/35">{t("lottery.no_draws")}</li>}
              </ul>
            </Card>
        </div>
      )}

      {tab === "mine" && (
        <div className="mt-4 flex flex-col gap-4">
            {/* latest drawn */}
            <Card className="p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-extrabold text-[#f4ecda]">{t("lottery.results")}</h2>
                {lastDrawn ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" /> {t("lottery.drawn")}
                  </span>
                ) : null}
              </div>
              {lastDrawn ? (
                <>
                  <div className="mt-3 text-center text-[12px] uppercase tracking-widest text-white/45">
                    {drawDateLabel(lastDrawn.key, th ? "th" : "en")}, {drawTimeLabel(lastDrawn.key, th ? "th" : "en")}
                  </div>
                  <div className="mt-3 flex justify-center">
                    <div className="w-full max-w-[230px]">
                      <LotterySlip
                        digits={lastDrawn.numbers ?? ["0", "0", "0", "0", "0", "0"]}
                        key={lastDrawn.key}
                        timeLabel={drawTimeLabel(lastDrawn.key, th ? "th" : "en")}
                        status="drawn"
                        dateLabel={drawDateLabel(lastDrawn.key, th ? "th" : "en")}
                        small
                        th={th}
                      />
                    </div>
                  </div>
                  <div className="mt-4">
                    {myWinForDrawn(lastDrawn) ? (
                      <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/10 p-3 text-center">
                        <Trophy className="mx-auto h-5 w-5 text-emerald-300" />
                        <div className="mt-1 text-xs font-semibold text-emerald-200">
                          {t("lottery.you_won")}: {winLabel(myWinForDrawn(lastDrawn)?.wins?.tier)} — {fmt(myWinForDrawn(lastDrawn)?.payout_points ?? 0)} pts
                        </div>
                      </div>
                    ) : (
                      <p className="text-center text-xs text-white/40">{t("lottery.no_wins")}</p>
                    )}
                  </div>
                  <Button
                    variant="primary"
                    loading={claimPending}
                    onClick={() => void doClaim(lastDrawn.key)}
                    disabled={claimPending || !profile || claimableForDrawn === 0}
                    className="mt-3 w-full"
                  >
                    {claimableForDrawn === 0
                      ? thText("รับรางวัลแล้ว", "Claimed")
                      : t("lottery.claim")}
                  </Button>
                </>
              ) : (
                <div className="mt-2 flex flex-col items-center gap-4 py-5 text-center">
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-gold/30 bg-gradient-to-b from-gold/25 to-gold/5 shadow-[0_12px_30px_-12px_rgba(224,168,46,0.45)]">
                    <Timer className="h-8 w-8 text-gold" />
                  </div>
                  <h3 className="font-display text-lg font-extrabold text-[#f4ecda]">{t("lottery.no_draws")}</h3>
                  {currentEffective && config.drawsPerDay > 0 ? (
                    <div className="w-full max-w-xs overflow-hidden rounded-2xl border border-gold/25 bg-black/40">
                      <div className="border-b border-gold/15 bg-gold/[0.07] px-4 py-1.5 text-[10px] font-black uppercase tracking-[0.32em] text-gold/80">
                        {thText("รอบถัดไป", "Next draw")}
                      </div>
                      <div className="px-4 py-3">
                        <div className="font-display text-xl font-black leading-tight text-[#f4ecda]">
                          {relativeDayLabel(currentEffective.key, th ? "th" : "en", now)}
                          <span className="mx-1.5 text-white/30">·</span>
                          <span className="tabular-nums text-gold">{drawTimeLabel(currentEffective.key, th ? "th" : "en")}</span>
                          {th && <span className="ml-1 text-sm font-bold text-white/50">น.</span>}
                        </div>
                        <div className="mt-2.5 flex items-center justify-center gap-1.5 border-t border-white/8 pt-2.5 text-[12px] text-white/50">
                          <Clock className="h-3.5 w-3.5 text-gold/60" />
                          {thText("ผลจะขึ้นที่นี่ทันทีที่หวยออก", "Results appear here the moment the draw runs")}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="max-w-xs text-xs leading-relaxed text-white/45">
                      {thText("สลากของคุณจะถูกหวยออกโดยอัตโนมัติ", "Slips get drawn automatically")}
                    </p>
                  )}
                </div>
              )}
            </Card>

      {profile && (
        <section>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-extrabold text-[#f4ecda]">{t("lottery.my_slips")}</h2>
            <div className="flex items-center gap-2">
              <Badge>{todaysTickets.length} {thText("ใบรอบนี้", "this draw")}</Badge>
              {tickets.length > SLIPS_PER_PAGE && (
                <span className="text-[11px] font-semibold text-white/40">
                  {thText(`ทั้งหมด ${tickets.length} ใบ`, `${tickets.length} slips`)}
                </span>
              )}
            </div>
          </div>
          {tickets.length === 0 ? (
            <div className="mt-3 rounded-2xl border border-dashed border-white/12 px-4 py-10 text-center">
              <Ticket className="mx-auto h-6 w-6 text-white/25" />
              <p className="mt-2 text-xs text-white/45">{t("lottery.no_slips")}</p>
              <p className="mt-0.5 text-[12px] text-white/30">{t("lottery.no_slips_sub")}</p>
            </div>
          ) : (
            <>
              <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {pageSlips.map((tk) => {
                  const drawn = history.find((d) => d.key === tk.draw_key && d.status === "drawn");
                  const won = tk.payout_points > 0;
                  const isPending = tk.status === "active" && !drawn;
                  return (
                    <li
                      key={tk.id}
                      className={cn(
                        "rounded-xl border p-2.5",
                        won ? "border-emerald-400/30 bg-emerald-500/10" : "border-white/10 bg-black/25",
                      )}
                    >
                      <LotterySlip
                        digits={tk.numbers}
                        key={tk.id}
                        timeLabel={drawTimeLabel(tk.draw_key, th ? "th" : "en")}
                        price={tk.price_points}
                        payout={tk.payout_points}
                        status={tk.status === "settled" ? "settled" : "active"}
                        small
                        th={th}
                        dateLabel={drawDateLabel(tk.draw_key, th ? "th" : "en")}
                        prizeLabel={tk.wins?.tier ? winLabel(tk.wins.tier) : null}
                      />
                      <div className="mt-1.5 flex items-center justify-between px-1">
                        <span
                          className={cn(
                            "text-[11px] font-semibold uppercase tracking-wider",
                            won ? "text-emerald-300" : isPending ? "text-gold/80" : "text-white/40",
                          )}
                        >
                          {tk.status === "settled" ? (won ? `+${fmt(tk.payout_points)} pts` : t("lottery.settled")) : t("lottery.hold")}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {totalSlipPages > 1 && (
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2 sm:gap-3">
                  <Button variant="ghost" size="sm" onClick={() => setSlipPage((p) => Math.max(0, p - 1))} disabled={safeSlipPage <= 0}>
                    <ChevronLeft className="h-3.5 w-3.5" /> {thText("ก่อนหน้า", "Previous")}
                  </Button>
                  <span className="min-w-[8rem] text-center text-xs font-semibold tabular-nums text-white/55">
                    {thText(`หน้า ${safeSlipPage + 1} จาก ${totalSlipPages}`, `Page ${safeSlipPage + 1} of ${totalSlipPages}`)}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setSlipPage((p) => Math.min(totalSlipPages - 1, p + 1))}
                    disabled={safeSlipPage >= totalSlipPages - 1}
                  >
                    {thText("ถัดไป", "Next")} <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
            </>
          )}
        </section>
      )}
        </div>
      )}

      {tab === "winners" && (
        <div className="mt-4 flex flex-col gap-4">
          {/* hero strip — same ticket artwork as the draw tab */}
          <section className="relative overflow-hidden rounded-[26px] border border-gold/30 bg-[#1b140c]">
            <Image
              src="/games/lottery-ticket.jpg"
              alt=""
              aria-hidden
              fill
              sizes="(max-width: 1024px) 100vw, 1080px"
              className="pointer-events-none object-cover object-[74%_45%] opacity-80 [mask-image:linear-gradient(100deg,transparent_10%,#000_62%)]"
            />
            <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#1b140c] via-[#1b140c]/75 to-[#1b140c]/5" />
            <div aria-hidden className="grain pointer-events-none absolute inset-0" />
            <div className="relative flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:gap-6 sm:p-6">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-gold/40 bg-gradient-to-b from-gold/30 to-gold/10 shadow-[0_12px_32px_-12px_rgba(224,168,46,0.55)] sm:h-16 sm:w-16">
                <Crown className="h-7 w-7 text-gold sm:h-8 sm:w-8" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-black uppercase tracking-[0.32em] text-gold/80">
                  {thText("ประกาศผลผู้โชคดี", "Winners announced")}
                </div>
                <h1 className="mt-1 font-display text-2xl font-black leading-[1.08] text-[#f4ecda] sm:text-3xl">
                  {thText("ผู้ชนะรางวัลหวย", "Lottery winners")}
                </h1>
                <p className="mt-1.5 max-w-md text-xs leading-relaxed text-white/60">
                  {thText(
                    "รายชื่อผู้ถูกรางวัลล่าสุด — ประกาศอัตโนมัติทันทีที่หวยออกในแต่ละรอบ",
                    "The latest winners — published automatically the moment each draw completes",
                  )}
                </p>
              </div>
              <div className="flex gap-2 sm:ml-auto">
                <div className="rounded-xl border border-gold/20 bg-black/45 px-3.5 py-2.5 text-center backdrop-blur-sm">
                  <div className="font-display text-xl font-black tabular-nums leading-none text-gold">{winners.length}</div>
                  <div className="mt-1 text-[10px] font-black uppercase tracking-[0.18em] text-white/40">{thText("ผู้ถูกรางวัล", "Winners")}</div>
                </div>
                <div className="rounded-xl border border-gold/20 bg-black/45 px-3.5 py-2.5 text-center backdrop-blur-sm">
                  <div className="font-display text-xl font-black tabular-nums leading-none text-gold">
                    {fmt(winners.reduce((sum, w) => sum + (w.payout || 0), 0))}
                  </div>
                  <div className="mt-1 text-[10px] font-black uppercase tracking-[0.18em] text-white/40">{thText("พอยต์ที่จ่าย", "Points paid")}</div>
                </div>
              </div>
            </div>
          </section>

          {/* the winners feed */}
          <section className="overflow-hidden rounded-[24px] border border-gold/20 bg-[#1a1512]">
            <div className="flex items-center justify-between gap-2 border-b border-white/8 px-4 py-3 sm:px-5">
              <h2 className="font-display text-sm font-extrabold uppercase tracking-[0.2em] text-[#f4ecda]">
                {thText("ผู้โชคดีล่าสุด", "Latest lucky winners")}
              </h2>
              <button
                type="button"
                onClick={() => void loadWinners()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-white/55 transition hover:border-gold/40 hover:text-gold"
              >
                <RefreshCw className="h-3 w-3" />
                {thText("รีเฟรช", "Refresh")}
              </button>
            </div>
            {winners.length > 0 ? (
              <ol className="divide-y divide-white/5">
                {winners.map((w, i) => {
                  const tier1 = String(w.tier) === "1";
                  const tierChip =
                    tier1
                      ? "border-gold/50 bg-gold/15 text-gold"
                      : String(w.tier) === "2" || String(w.tier) === "3"
                        ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-300"
                        : "border-white/15 bg-white/5 text-white/55";
                  return (
                    <li
                      key={`${w.draw_key}-${w.username}-${i}`}
                      className={cn(
                        "flex items-center gap-3 px-3 py-3.5 transition sm:gap-4 sm:px-5",
                        tier1 ? "bg-gold/[0.06]" : "hover:bg-white/[0.03]",
                      )}
                    >
                      <div className="flex w-7 shrink-0 items-center justify-center">
                        {tier1 ? (
                          <Crown className="h-4 w-4 text-gold" aria-label={thText("รางวัลที่หนึ่ง", "First prize")} />
                        ) : (
                          <span className="font-mono text-xs font-bold tabular-nums text-white/30">#{i + 1}</span>
                        )}
                      </div>
                      <Avatar src={w.avatar_url} name={w.display_name || w.username} size={40} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-bold text-[#f4ecda]">
                          {w.display_name || w.username}
                          <span className="ml-1.5 text-[11px] font-semibold text-white/30">@{w.username}</span>
                        </div>
                        <div className="mt-0.5 text-[11px] font-medium text-white/40">
                          {drawDateLabel(w.draw_key, th ? "th" : "en")} · {drawTimeLabel(w.draw_key, th ? "th" : "en")}
                          {th && " น."}
                        </div>
                        <div className="mt-1.5 flex gap-1">
                          {(w.ticket_numbers ?? []).map((d, j) => {
                            const hit = w.draw_numbers?.[j] != null && w.draw_numbers[j] === d;
                            return (
                              <span
                                key={j}
                                className={cn(
                                  "flex h-6 w-5 items-center justify-center rounded font-mono text-[12px] font-bold",
                                  hit ? "bg-gold text-[#1a1408]" : "bg-white/8 text-white/40",
                                )}
                              >
                                {d}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <span className={cn("inline-block rounded-full border px-2 py-0.5 text-[10px] font-black uppercase tracking-[0.12em]", tierChip)}>
                          {winLabel(w.tier)}
                        </span>
                        <div className="mt-1 font-display text-sm font-extrabold tabular-nums leading-none text-gold sm:text-base">
                          +{fmt(w.payout)}
                        </div>
                        <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-widest text-white/30">
                          {t("common.points")}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-gold/25 bg-gradient-to-b from-gold/15 to-transparent">
                  <Trophy className="h-8 w-8 text-gold/80" />
                </div>
                <h3 className="font-display text-lg font-extrabold text-[#f4ecda]">
                  {thText("ยังไม่มีผู้โชคดี", "No winners yet")}
                </h3>
                <p className="max-w-xs text-xs leading-relaxed text-white/45">
                  {thText(
                    "รางวัลจะประกาศที่นี่ทันทีที่หวยออก — รอบถัดไปอาจเป็นคุณ",
                    "Winners are announced here the moment the draw runs — the next one could be you",
                  )}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setTab("draw");
                    sfx.select();
                  }}
                  className="mt-1 inline-flex items-center gap-2 rounded-xl bg-gold px-5 py-2.5 text-sm font-bold text-[#1a1408] shadow-[0_10px_26px_-12px_rgba(224,168,46,0.6)] transition hover:bg-[#edbb4a]"
                >
                  <Ticket className="h-4 w-4" />
                  {thText("ซื้อสลากรอบถัดไป", "Buy the next slip")}
                </button>
              </div>
            )}
          </section>
        </div>
      )}

      {/* mobile sticky CTA — draw tab only */}
      {tab === "draw" && profile && (
        <div className="fixed inset-x-0 bottom-0 z-40 lg:hidden" style={{ paddingBottom: "max(0px, env(safe-area-inset-bottom))" }}>
          <div className="m-3 flex items-center gap-3 rounded-2xl border border-gold/30 bg-[#16120c]/95 px-3 py-2.5 shadow-[0_18px_44px_-18px_rgba(0,0,0,0.85)] backdrop-blur">
            {!primaryDrawn && primaryDraw ? (
              <div className="shrink-0 leading-tight">
                <div className="text-[10px] font-black uppercase tracking-[0.2em] text-white/45">{thText("ออกใน", "Draw in")}</div>
                <div className="font-mono text-sm font-bold tabular-nums text-gold">{formatCountdown(primarySecLeft)}</div>
              </div>
            ) : null}
            <Button
              variant="gold"
              loading={buyPending}
              disabled={!canBuy}
              onClick={() => void doBuy()}
              className="h-12 flex-1 text-sm font-bold"
            >
              <Ticket className="h-4 w-4" /> {t("lottery.buy_slip")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- small subcomponents ---------- */

function StateBadge({ state, enabled, th }: { state: WindowState | null; enabled: boolean; th: boolean }) {
  const base = "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-black uppercase tracking-widest";
  if (!enabled) {
    return <span className={cn(base, "bg-red-500/15 text-red-300")}>{th ? "ปิดระบบ" : "Disabled"}</span>;
  }
  if (state === null) return <span className={cn(base, "bg-white/8 text-white/50")}>{th ? "รอ" : "Pending"}</span>;
  const map: Record<WindowState, [string, string]> = {
    open: ["bg-emerald-500/15 text-emerald-300 border border-emerald-400/30", th ? "เปิดรับซื้อ" : "OPEN"],
    closing: ["bg-amber-500/15 text-amber-300 border border-amber-400/30", th ? "ใกล้ปิด" : "CLOSING"],
    closed: ["bg-red-500/15 text-red-300 border border-red-400/30", th ? "ปิดรับซื้อ" : "CLOSED"],
    drawn: ["bg-emerald-500/15 text-emerald-300 border border-emerald-400/30", th ? "ออกแล้ว" : "DRAWN"],
  };
  const [cls, text] = map[state ?? "closed"];
  return <span className={cn(base, cls)}>{text}</span>;
}
