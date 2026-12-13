"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDeferredEffect } from "@/lib/use-deferred-effect";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Dices,
  RefreshCw,
  Search,
  Crown,
  ShoppingBag,
  Ticket,
  Trophy,
  Timer,
  Wallet,
} from "lucide-react";
import { useAuth, useToast } from "@/components/providers";
import { useArcadeWallet, arcadeError } from "@/components/arcade-ui";
import { Card, Button, Badge } from "@/components/ui";
import { Pagination } from "@/components/pagination";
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
  drawDateLabel as formatDrawDateLabel,
  drawTimeLabel as formatDrawTimeLabel,
  formatCountdown,
  prizeTiers,
  slotText,
  bkkDate,
  drawTimeFor,
  nextDrawKey,
  validDigits,
  ticketMatchesQuery,
  matchLotteryTier,
  randomLotteryDigits,
  windowState,
  type LotteryConfig,
  type LotteryDraw,
  type LotteryTicket,
  type PrizeTier,
  type WindowState,
} from "@/lib/lottery";
import { cn } from "@/lib/utils";

/** Upper bound for one purchase: 30 slips is the most anyone has asked for by hand. */
const MAX_SLIPS_PER_BUY = 30;

/**
 * หวย — the app's Thai lottery.
 *
 * Self-drawn slips, N draws per day (configurable by admin), evenly spaced within each
 * Bangkok day. Draws and settlement run automatically via pg_cron (tcg_lottery_run_due);
 * the browser only nudges overdue draws as a fallback.
 *
 * Tabs: "หวย" (always focused on the CURRENT round — countdown hero, buy console, prize
 * ledger, draw history, plus a compact personal banner for the latest result), "หวยของฉัน"
 * (pending slips grouped by round, the latest result with per-slip outcomes, and collapsed
 * history for slips that expired with their round — expired slips never sit in the waiting
 * list, but rows are kept for audit) and "ผู้ชนะ" (public winners feed).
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

/** One row of the cumulative board: everything a player has won, all draws. */
type BoardRow = {
  rank: number;
  user_id: string;
  total_payout: number;
  wins: number;
  last_win_at: string | null;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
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
  const [ticketError, setTicketError] = useState(false);
  const [historyError, setHistoryError] = useState(false);
  const [config, setConfig] = useState<LotteryConfig>(DEFAULT_CONFIG);
  const [now, setNow] = useState<Date>(() => new Date());
  const [loading, setLoading] = useState(true);
  const [reloading, setReloading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [buyPending, setBuyPending] = useState(false);
  /* Slips per purchase. The owner wanted "one tap, thirty slips" instead of tapping the button
     thirty times; every slip is still priced and settled by the database one call at a time. */
  const [qty, setQty] = useState(1);
  const [buyProgress, setBuyProgress] = useState<{ done: number; total: number } | null>(null);
  const [claimPending, setClaimPending] = useState(false);
  const [tplDigits, setTplDigits] = useState<string[]>(["", "", "", "", "", ""]);
  const [pickSystem, setPickSystem] = useState(true);
  const [lastBuy, setLastBuy] = useState<{ ticket: LotteryTicket; wasReplayed: boolean } | null>(null);
  const idemRef = useRef<string>(newIdem());
  const cellRefs = useRef<(HTMLInputElement | null)[]>([]);
  const drawnRef = useRef(false);
  const attemptedRef = useRef(new Set<string>());

  const [tab, setTab] = useState<"draw" | "mine" | "winners">("draw");
  const [showExpired, setShowExpired] = useState(false);
  const [ticketSearch, setTicketSearch] = useState("");
  const [pendingPage, setPendingPage] = useState(1);
  const [latestPage, setLatestPage] = useState(1);
  const [expiredPage, setExpiredPage] = useState(1);
  const ticketPageSize = 12;
  function ticketPage<T>(rows: T[], page: number): T[] {
    const safe = Math.max(1, Math.min(page, Math.ceil(rows.length / ticketPageSize)));
    return rows.slice((safe - 1) * ticketPageSize, safe * ticketPageSize);
  }
  const [checkNumber, setCheckNumber] = useState("");
  const [checkDrawKey, setCheckDrawKey] = useState("");
  const [winners, setWinners] = useState<WinnerRow[]>([]);
  const [board, setBoard] = useState<BoardRow[] | null>(null);

  const thText = (thText: string, enText: string) => (th ? thText : enText);
  const drawInstant = (drawKey: string) =>
    (current?.key === drawKey ? current.draws_at : undefined) ??
    history.find((d) => d.key === drawKey)?.draws_at ??
    winners.find((w) => w.draw_key === drawKey)?.draws_at ??
    tickets.find((ticket) => ticket.draw_key === drawKey)?.draw_at ?? undefined;
  const drawDateLabel = (drawKey: string, language: "th" | "en") =>
    formatDrawDateLabel(drawKey, language, config, drawInstant(drawKey));
  const drawTimeLabel = (drawKey: string, language: "th" | "en") =>
    formatDrawTimeLabel(drawKey, language, config, drawInstant(drawKey));

  /* ---------- data loading ---------- */

  const loadTickets = useCallback(async () => {
    if (!profile?.id) {
      setTickets([]);
      return;
    }
    // Fetch all pages rather than silently hiding slips after the first 40.
    // Preserve previously loaded tickets if any page fails.
    const pageSize = 200;
    const rows: LotteryTicket[] = [];
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase
        .from("tcg_lottery_tickets")
        .select("id,user_id,draw_key,numbers,price_points,status,payout_points,wins,created_at,updated_at,tcg_lottery_draws(draws_at)")
        .eq("user_id", profile.id)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(offset, offset + pageSize - 1);
      if (error) {
        setTicketError(true);
        return;
      }
      const page = (data ?? []) as unknown as (LotteryTicket & { tcg_lottery_draws: { draws_at: string } | null })[];
      rows.push(...page.map(({ tcg_lottery_draws, ...ticket }) => ({ ...ticket, draw_at: tcg_lottery_draws?.draws_at ?? null })));
      if (page.length < pageSize) break;
    }
    setTicketError(false);
    setTickets(rows);
  }, [profile]);

  const loadWinners = useCallback(async () => {
    const [recent, boardRes] = await Promise.all([
      supabase.rpc("tcg_lottery_recent_winners", { p_limit: 12 }),
      supabase.rpc("tcg_lottery_winners_board", { p_limit: 10 }),
    ]);
    if (!recent.error && Array.isArray(recent.data)) setWinners(recent.data as WinnerRow[]);
    // Null means "the RPC is not deployed here yet" — the board then falls back to
    // adding up the recent feed, so the tab is never empty on an older database.
    if (!boardRes.error && Array.isArray(boardRes.data)) setBoard(boardRes.data as BoardRow[]);
    else setBoard(null);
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
        .eq("status", "drawn")
        .order("draws_at", { ascending: false })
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

    if (historyRes.error) setHistoryError(true);
    else { setHistoryError(false); setHistory((historyRes.data as LotteryDraw[] | null) ?? []); }

    const cfg = await supabase.rpc("tcg_lottery_public_config");
    if (cfg.error || !cfg.data) {
      setLoadError(th ? "โหลดการตั้งค่าหวยไม่สำเร็จ ลองใหม่อีกครั้ง" : "Could not verify lottery settings; retry before buying.");
    } else {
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
  /* Only slips whose round has not been drawn yet belong in the waiting list.
     Settled slips expired with their round — they live in the collapsed history, never deleted. */
  /* The slip list belongs to the round that is on sale right now. Earlier rounds are
     finished — their slips stay in the collapsed history below, but they no longer pile
     up here (a regular player was looking at ~200 rows of dead rounds). Typing in the
     search box still reaches the whole archive. */
  const currentDrawTickets = key ? tickets.filter((tk) => tk.draw_key === key) : tickets;
  const searchedTickets = tickets.filter((tk) => ticketMatchesQuery(tk, ticketSearch));
  // The waiting list is this round only; the collapsed history still reaches every
  // past round, and typing in the search box searches the whole archive.
  const pendingTickets = (ticketSearch.trim() ? searchedTickets : currentDrawTickets.filter((tk) => ticketMatchesQuery(tk, ticketSearch))).filter(
    (tk) => tk.status === "active",
  );
  const pendingCount = pendingTickets.length;
  const pendingGroups = (() => {
    const byKey = new Map<string, LotteryTicket[]>();
    for (const tk of ticketPage(pendingTickets, pendingPage)) {
      const arr = byKey.get(tk.draw_key) ?? [];
      arr.push(tk);
      byKey.set(tk.draw_key, arr);
    }
    return [...byKey.entries()]
      .sort((a, b) => (a[0] < b[0] ? -1 : 1))
      .map(([drawKey, list]) => {
        const instant = drawInstant(drawKey);
        const tDraw = instant ? new Date(instant) : drawTimeFor(drawKey, config);
        const secLeft = tDraw ? Math.max(0, Math.floor((tDraw.getTime() - now.getTime()) / 1000)) : null;
        return { key: drawKey, list, secLeft };
      });
  })();
  const expiredTickets = searchedTickets.filter((tk) => tk.status === "settled");
  const expiredGroups = (() => {
    const byKey = new Map<string, LotteryTicket[]>();
    for (const tk of ticketPage(expiredTickets, expiredPage)) {
      const arr = byKey.get(tk.draw_key) ?? [];
      arr.push(tk);
      byKey.set(tk.draw_key, arr);
    }
    return [...byKey.entries()]
      .sort((a, b) => (a[0] < b[0] ? 1 : -1))
      .map(([drawKey, list]) => ({
        key: drawKey,
        list,
        payout: expiredTickets.filter((tk) => tk.draw_key === drawKey).reduce((sum, tk) => sum + (tk.payout_points ?? 0), 0),
      }));
  })();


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

  const currentEffective = current?.key === effectiveKey ? current : fallbackDraw;

  const currentState: WindowState | null = currentEffective ? windowState(currentEffective, now, config) : null;

  const lastDrawn = useMemo(() => {
    const drawn = history.filter((d) => d.status === "drawn" && d.numbers);
    return (drawn[0] ?? null) as LotteryDraw | null;
  }, [history]);

  /* tickets still claimable for the latest drawn round — normally zero, because the
     database now settles tickets automatically the moment a draw runs */
  const claimableForDrawn = useMemo(
    () =>
      lastDrawn
        ? tickets.filter((tk) => tk.draw_key === lastDrawn.key && tk.status === "active").length
        : 0,
    [lastDrawn, tickets],
  );

  const lastDrawnTickets = lastDrawn ? tickets.filter((tk) => tk.draw_key === lastDrawn.key) : [];
  const lastDrawnPayout = lastDrawnTickets.reduce((sum, tk) => sum + (tk.payout_points ?? 0), 0);
  const boardRows: BoardRow[] = (() => {
    if (board && board.length) return board;
    // Fallback while the board RPC is not deployed: fold the recent feed by player so
    // the tab still shows totals rather than a single round.
    const byUser = new Map<string, BoardRow>();
    for (const w of winners) {
      const name = w.display_name || w.username || "player";
      const key = w.username || name;
      const row = byUser.get(key) ?? {
        rank: 0,
        user_id: key,
        total_payout: 0,
        wins: 0,
        last_win_at: null,
        username: w.username ?? null,
        display_name: w.display_name ?? null,
        avatar_url: w.avatar_url ?? null,
      };
      row.total_payout += w.payout || 0;
      row.wins += 1;
      const at = w.settled_at ?? null;
      if (at && (!row.last_win_at || at > row.last_win_at)) row.last_win_at = at;
      byUser.set(key, row);
    }
    return [...byUser.values()]
      .sort((a, b) => b.total_payout - a.total_payout)
      .slice(0, 10)
      .map((row, i) => ({ ...row, rank: i + 1 }));
  })();
  const boardTotal = boardRows.reduce((sum, row) => sum + row.total_payout, 0);
  const topWin = winners.length
    ? winners.reduce<WinnerRow>((best, w) => ((w.payout || 0) > (best.payout || 0) ? w : best), winners[0])
    : null;
  const lastResultSummary = (() => {
    if (!lastDrawn) return "";
    if (ticketError) return thText("ไม่สามารถยืนยันประวัติสลากได้ กรุณาลองใหม่", "Unable to verify your slips; please retry");
    if (lastDrawnTickets.length === 0) return thText("คุณไม่ได้ซื้อในงวดนี้", "You didn't play this round");
    if (lastDrawnTickets.some((ticket) => ticket.status === "active")) return thText("กำลังตรวจและจ่ายรางวัล", "Settlement in progress");
    if (lastDrawnPayout > 0)
      return thText(
        `ถูกรางวัล — จ่ายเข้ากระเป๋าแล้ว +${fmt(lastDrawnPayout)} พอยต์`,
        `You won — +${fmt(lastDrawnPayout)} points paid to your wallet`,
      );
    return thText(
      `ไม่ถูกรางวัล — สลาก ${lastDrawnTickets.length} ใบหมดอายุตามรอบแล้ว`,
      `Not this round — ${lastDrawnTickets.length} slip(s) expired with the round`,
    );
  })();

  const selectedCheckDraw = history.find(d => d.key === checkDrawKey) ?? lastDrawn;
  const checkedTier = selectedCheckDraw?.numbers && /^\d{6}$/.test(checkNumber)
    ? matchLotteryTier(selectedCheckDraw.numbers, checkNumber.split("")) : null;

  const tiers: PrizeTier[] = useMemo(() => prizeTiers({ tiers: currentEffective?.prize_tiers ?? config.tiers }), [config.tiers, currentEffective?.prize_tiers]);

  const winLabel = (tier: string | number | null | undefined): string => {
    if (!tier) return thText("ไม่ได้รางวัล", "No prize");
    const idx = Number(tier) - 1;
    if (idx >= 0 && idx < tiers.length) {
      const dz = tiers[idx];
      return lang === "th" ? dz.label : dz.labelEn;
    }
    return thText("รางวัล", "Prize");
  };

  const currentSecLeft = currentEffective ? countdownOf(currentEffective, now) : 0;
  const currentDrawnNow = Boolean(currentEffective && currentEffective.status === "drawn" && currentEffective.numbers);
  const overviewReady = !loading && !loadError && current?.key === effectiveKey;
  const overviewOpen = overviewReady && config.enabled && currentState === "open";

  const digits = tplDigits;
  const ownPickReady = !pickSystem && validDigits(digits);
  const enabled = config.enabled;
  const price = config.price;
  const slipPreviewDigits = pickSystem ? ["?", "?", "?", "?", "?", "?"] : digits.map((d) => d || "?");
  const currentDrawn = currentEffective?.status === "drawn" && Boolean(currentEffective?.numbers);

  const windowNow = currentState;
  /* How many slips this purchase will actually ask for. A hand-typed number is always a single
     slip — buying the same digits twice would just collide with the slip you already hold. */
  const maxSlips = MAX_SLIPS_PER_BUY;
  const affordableSlips =
    wallet === null ? maxSlips : Math.max(1, Math.min(maxSlips, Math.floor((wallet ?? 0) / Math.max(1, price))));
  const slipsWanted = pickSystem ? Math.min(qty, affordableSlips) : 1;
  const totalCost = slipsWanted * price;
  const canBuy =
    Boolean(profile) &&
    enabled &&
    !loadError &&
    current?.key === effectiveKey &&
    currentEffective &&
    !currentDrawn &&
    windowNow !== null &&
    windowNow !== "closed" &&
    windowNow !== "drawn" &&
    windowNow === "open" &&
    (pickSystem || ownPickReady) &&
    (wallet === null || (wallet ?? 0) >= totalCost) &&
    !buyPending &&
    !loading;

  /* why the buy is blocked right now — shown so the disabled button is never a mystery */
  const buyBlockReason: { tone: "warn" | "info" | "error"; text: string } | null = (() => {
    if (!profile || buyPending) return null;
    if (loading) return { tone: "info", text: thText("กำลังโหลด…", "Loading…") };
    if (loadError || current?.key !== effectiveKey) return { tone: "error", text: thText("ตรวจสอบรอบจากเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่", "Unable to verify the draw; please retry") };
    if (!enabled) return { tone: "error", text: t("lottery.disabled") };
    if (!currentEffective) return { tone: "info", text: thText("กำลังโหลดรอบถัดไป…", "Loading the next draw…") };
    if (currentDrawn) return { tone: "error", text: t("lottery.draw_closed_err") };
    if (windowNow === "closed" || windowNow === "drawn") return { tone: "error", text: t("lottery.draw_closed_err") };
    if (windowNow === "closing") return { tone: "warn", text: t("lottery.window_closed_err") };
    if (!pickSystem && !ownPickReady) return { tone: "warn", text: t("lottery.empty_digits") };
    if (wallet !== null && (wallet ?? 0) < totalCost)
      return { tone: "error", text: thText(`พอยต์ไม่พอ — มี ${fmt(wallet ?? 0)} พอยต์ ต้องการ ${fmt(totalCost)}`, `Not enough points — you have ${fmt(wallet ?? 0)}, need ${fmt(totalCost)}`) };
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
    const count = slipsWanted;
    setBuyPending(true);
    setLastBuy(null);
    setBuyProgress(count > 1 ? { done: 0, total: count } : null);

    // One RPC per slip: the wallet debit, the daily cap, the draw window and the random digits all
    // stay server-side. Looping here only saves the player the tapping.
    let bought = 0;
    let lastTicket: LotteryTicket | null = null;
    let replayed = 0;
    let failure: string | null = null;
    for (let i = 0; i < count; i += 1) {
      const { data, error } = await supabase.rpc("tcg_lottery_buy", {
        p_key: currentEffective.key,
        p_digits: pickSystem ? null : digits,
        p_idem: idemRef.current,
      });
      idemRef.current = newIdem();
      if (error) {
        failure = buyError(error, th);
        break;
      }
      const payload = data as { ok?: boolean; replayed?: boolean; ticket?: LotteryTicket };
      if (!payload?.ok || !payload.ticket) {
        failure = buyError(null, th);
        break;
      }
      bought += 1;
      lastTicket = payload.ticket;
      if (payload.replayed) replayed += 1;
      setBuyProgress({ done: bought, total: count });
    }

    setBuyPending(false);
    setBuyProgress(null);

    if (bought === 0) {
      push(failure ?? buyError(null, th), "error");
      sfx.error();
      return;
    }

    sfx.coin();
    setLastBuy({ ticket: lastTicket as LotteryTicket, wasReplayed: replayed > 0 && bought === replayed });
    if (replayed === bought) {
      push(th ? "เลขชุดนี้คุณซื้อไว้แล้ว" : "You already hold this slip", "info");
    } else if (bought === 1) {
      push(th ? "ซื้อสลากสำเร็จ" : "Slip bought", "success");
    } else {
      push(
        th
          ? `ซื้อแล้ว ${bought} ใบ (${fmt(bought * price)} พอยต์)`
          : `Bought ${bought} slips (${fmt(bought * price)} points)`,
        "success",
      );
    }
    if (failure && bought < count) {
      // Stopped early — say why instead of silently buying fewer slips than asked.
      push(failure, "error");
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
                ? "bg-gold text-[#0a1a12] shadow-[0_6px_18px_-8px_rgba(51,255,136,0.7)]"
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
                ? "bg-gold text-[#0a1a12] shadow-[0_6px_18px_-8px_rgba(51,255,136,0.7)]"
                : "text-white/55 hover:bg-white/[0.06] hover:text-white",
            )}
          >
            <Wallet className="h-4 w-4 shrink-0" />
            <span className="whitespace-nowrap">{thText("หวยของฉัน", "My slips")}</span>
            {currentDrawTickets.length > 0 && (
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[10px] font-black tabular-nums leading-none sm:text-[11px]",
                  tab === "mine" ? "bg-black/20 text-[#0a1a12]" : "bg-white/10 text-white/70",
                )}
              >
                {currentDrawTickets.length}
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
                ? "bg-gold text-[#0a1a12] shadow-[0_6px_18px_-8px_rgba(51,255,136,0.7)]"
                : "text-white/55 hover:bg-white/[0.06] hover:text-white",
            )}
          >
            <Trophy className="h-4 w-4 shrink-0" />
            {thText("ผู้ชนะ", "Winners")}
          </button>
        </div>
      </div>

      {ticketError && (
        <div role="alert" className="mb-4 rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-200">
          {thText("โหลดประวัติสลากไม่สำเร็จ ข้อมูลที่แสดงอาจไม่ครบ กรุณาลองใหม่", "Could not load all tickets. Displayed data may be incomplete; please retry.")}
        </div>
      )}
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
          {/* hero — always the CURRENT round. The last result lives in the banner below,
              never on the hero, so the page never sits on a stale "result" screen. */}
          <section className="relative overflow-hidden rounded-[26px] border border-gold/25 bg-[#0e1116]">
            <Image
              src="/images/lottery-thai-background.jpg"
              alt=""
              aria-hidden
              fill
              sizes="(max-width: 1024px) 100vw, 1080px"
              priority
              className="pointer-events-none object-cover object-[72%_42%] opacity-75 [mask-image:linear-gradient(100deg,transparent_24%,#000_74%)]"
            />
            <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0e1116] via-[#0e1116]/80 to-[#0e1116]/15" />
            <div aria-hidden className="dot-grid pointer-events-none absolute inset-0 opacity-60" />
            <div aria-hidden className="grain pointer-events-none absolute inset-0" />

            <div className="relative grid gap-6 p-5 sm:p-7 lg:grid-cols-[1.08fr_1fr] lg:gap-9">
              {/* left: the next round — always */}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-gold/30 bg-black/40 px-3 py-1 text-[11px] font-black uppercase tracking-[0.22em] text-gold">
                    {currentEffective ? slotText(currentEffective.slot, th ? "th" : "en") : thText("งวดถัดไป", "Next round")}
                  </span>
                  <StateBadge state={currentState} enabled={enabled} th={th} />
                </div>
                <h1 className="text-fluid-display mt-4 font-display font-black text-[#eef1f3]">
                  {!overviewReady ? thText("กำลังโหลดข้อมูลหวย", "Loading lottery") : currentDrawnNow ? thText("ผลหวยออกแล้ว", "Draw complete") : overviewOpen ? thText("หวยงวดถัดไป — เปิดรับซื้อ", "Next draw — sales open") : thText("หวยงวดถัดไป", "Next draw")}
                </h1>
                <p className="mt-3 max-w-md text-sm leading-relaxed text-white/60">
                  {currentEffective
                    ? thText(
                        `ออกวันที่ ${drawDateLabel(currentEffective.key, "th")} · ${drawTimeLabel(currentEffective.key, "th")} น.`,
                        `Draws on ${drawDateLabel(currentEffective.key, "en")} at ${drawTimeLabel(currentEffective.key, "en")} Bangkok`,
                      )
                    : thText("สลากจะถูกหวยออกโดยอัตโนมัติ", "Slips are drawn automatically")}
                </p>

                {currentEffective && currentState !== "drawn" ? (
                  <div className="mt-5 inline-flex flex-col rounded-2xl border border-gold/30 bg-black/45 px-5 py-3.5 backdrop-blur-sm">
                    <span className="text-[10px] font-black uppercase tracking-[0.32em] text-gold/70">{thText("หวยออกใน", "Draw in")}</span>
                    <span className="mt-1 font-mono text-4xl font-black tabular-nums leading-none text-gold drop-shadow-[0_2px_14px_rgba(51,255,136,0.4)] sm:text-5xl">
                      {formatCountdown(currentSecLeft)}
                    </span>
                  </div>
                ) : (
                  <div className="mt-5 inline-flex items-center gap-2 rounded-xl border border-gold/25 bg-gold/10 px-4 py-2.5 text-gold">
                    <Timer className="h-4 w-4 shrink-0" />
                    <span className="text-xs font-semibold">{thText("กำลังดึงผลหวยจากเซิร์ฟเวอร์…", "Fetching the result…")}</span>
                  </div>
                )}

                <dl className="mt-6 grid grid-cols-3 gap-2 text-left">
                  <div className="rounded-xl border border-white/10 bg-black/30 px-3 py-2.5">
                    <dt className="text-[10px] font-black uppercase tracking-[0.18em] text-white/40">{thText("ต่อใบ", "Per slip")}</dt>
                    <dd className="mt-0.5 font-display text-lg font-extrabold tabular-nums text-[#eef1f3]">{fmt(price)} <span className="text-[11px] font-semibold text-white/40">pts</span></dd>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-black/30 px-3 py-2.5">
                    <dt className="text-[10px] font-black uppercase tracking-[0.18em] text-white/40">{thText("หน้าต่างรับซื้อ", "Window")}</dt>
                    <dd className="mt-0.5 font-display text-lg font-extrabold tabular-nums text-[#eef1f3]">{config.closeMinutes} <span className="text-[11px] font-semibold text-white/40">{thText("นาที", "min")}</span></dd>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-black/30 px-3 py-2.5">
                    <dt className="text-[10px] font-black uppercase tracking-[0.18em] text-white/40">{thText("รางวัล", "Tiers")}</dt>
                    <dd className="mt-0.5 font-display text-lg font-extrabold tabular-nums text-gold">{tiers.length} <span className="text-[11px] font-semibold text-white/40">{thText("ระดับ", "tiers")}</span></dd>
                  </div>
                </dl>
              </div>

              {/* right: the six-digit stage — dashed, waiting */}
              <div className="min-w-0 lg:pt-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-black uppercase tracking-[0.3em] text-gold/70">
                    {thText("สลากของคุณ — 6 ตัวเลข", "Your slip — 6 digits")}
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/30 bg-gold/10 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-gold">
                    <Timer className="h-3 w-3" /> {thText("รอผล", "Pending")}
                  </span>
                </div>
                <div className="mt-2.5 grid grid-cols-6 gap-1.5 sm:gap-2">
                  {["?", "?", "?", "?", "?", "?"].map((n, i) => (
                    <div
                      key={i}
                      className="flex h-16 items-center justify-center rounded-xl border-2 border-dashed border-gold/40 bg-gradient-to-b from-[#2a241c] to-[#171310] font-mono text-2xl font-black text-gold shadow-[0_14px_30px_-18px_rgba(0,0,0,0.85)] sm:h-[5.2rem] sm:text-3xl"
                    >
                      {n}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* last result — compact, personal, never stale */}
          {lastDrawn && (
            <section aria-label={thText("ผลล่าสุด", "Latest result")} className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/10 bg-[#1e2026] px-4 py-3 sm:px-5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-emerald-400/25 bg-emerald-500/10">
                <CheckCircle2 className="h-5 w-5 text-emerald-300" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[10px] font-black uppercase tracking-[0.22em] text-white/40">
                  {thText("ผลล่าสุด", "Latest result")} · {drawDateLabel(lastDrawn.key, th ? "th" : "en")} {drawTimeLabel(lastDrawn.key, th ? "th" : "en")} น.
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 font-mono">
                  {(lastDrawn.numbers ?? []).map((n, i) => (
                    <span key={i} className="flex h-6 w-5 items-center justify-center rounded bg-gold/10 text-[13px] font-bold text-gold">
                      {n}
                    </span>
                  ))}
                </div>
                <p className="mt-1 text-[11px] leading-snug text-white/50">{lastResultSummary}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setTab("mine");
                  sfx.select();
                }}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-gold/30 bg-gold/10 px-3 py-2 text-[12px] font-bold text-gold transition hover:bg-gold/20"
              >
                {thText("ดูสลากของฉัน", "View my slips")} <ChevronRight className="h-4 w-4" />
              </button>
            </section>
          )}

          {/* prizes — 7 tiers */}
          <section aria-label={thText("รางวัล", "Prizes")} className="rounded-[24px] border border-gold/20 bg-[#1e2026] p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-sm font-extrabold uppercase tracking-[0.18em] text-[#eef1f3]">{t("lottery.prizes")}</h2>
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
                <div className="text-[10px] font-black uppercase tracking-[0.14em] text-emerald-200/70">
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
            <div className="overflow-hidden rounded-[26px] border border-gold/25 bg-[#1e2026]">
              <div className="grid lg:grid-cols-[1.3fr_1fr]">
                {/* pick zone */}
                <div className="p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display text-lg font-extrabold text-[#eef1f3]">{t("lottery.buy_slip")}</h2>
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
                        setQty(1);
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
                              "h-14 w-full rounded-[10px] border-2 bg-black/40 text-center font-mono text-2xl font-black text-[#eef1f3] outline-none transition focus:border-gold focus:ring-2 focus:ring-gold/25 sm:h-16 sm:text-3xl",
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

                  {!pickSystem && <div className="mt-3 flex gap-2"><button type="button" onClick={() => { setTplDigits(randomLotteryDigits()); }} className="rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-white/75 hover:bg-white/10">{thText("สุ่มเลขให้ฉัน", "Randomize digits")}</button><button type="button" onClick={() => { setTplDigits(Array(6).fill("")); cellRefs.current[0]?.focus(); }} className="rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-white/75 hover:bg-white/10">{thText("ล้างเลข", "Clear")}</button></div>}
                  <div className="mt-4 flex items-center justify-center">
                    <div className="w-full max-w-[240px]">
                      <LotterySlip
                        digits={slipPreviewDigits}
                        reference={currentEffective?.key ?? "preview"}
                        timeLabel={currentEffective ? drawTimeLabel(currentEffective.key, th ? "th" : "en") : undefined}
                        status={currentEffective?.status === "drawn" ? "drawn" : "active"}
                        price={price}
                        th={th}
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
                      <div className="mt-1 font-display text-3xl font-black tabular-nums leading-none text-[#eef1f3]">
                        {fmt(price)} <span className="text-sm font-semibold text-white/40">{t("common.points")}</span>
                      </div>
                    </div>
                    <Badge>{pendingCount} {thText("ใบรอผล", "pending")}</Badge>
                  </div>

                  <p className="mt-2 text-[12px] leading-relaxed text-white/45">
                    {t("lottery.one_slip")} — {thText(`ปิดรับซื้อ ${config.closeMinutes} นาทีก่อนหวยออก`, `Purchases close ${config.closeMinutes} minutes before`)}
                  </p>
                  {currentEffective && (
                    <p className="mt-1 text-[11px] leading-snug text-white/40">
                      {thText("สำหรับงวด", "For draw")}{" "}
                      <span className="font-semibold text-gold/80">
                        {drawDateLabel(currentEffective.key, th ? "th" : "en")} · {drawTimeLabel(currentEffective.key, th ? "th" : "en")} {thText("น.", "")}
                      </span>
                    </p>
                  )}

                  {profile ? (
                    <>
                      {/* Slip count — one tap buys the lot. Default stays at 1 slip. */}
                      {pickSystem && (
                        <div className="mt-4 rounded-xl border border-white/10 bg-black/25 p-3">
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-[11px] font-black uppercase tracking-[0.18em] text-white/45">
                              {thText("จำนวนสลาก", "Slips")}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setQty((q) => Math.max(1, q - 1))}
                                disabled={qty <= 1 || buyPending}
                                aria-label={thText("ลดจำนวนสลาก", "One slip fewer")}
                                className="grid h-9 w-9 place-items-center rounded-lg border border-white/15 text-lg font-bold text-white/70 transition hover:bg-white/10 disabled:opacity-35"
                              >
                                −
                              </button>
                              <input
                                value={qty}
                                onChange={(event) => {
                                  const next = Number.parseInt(event.target.value.replace(/\D/g, ""), 10);
                                  setQty(Number.isFinite(next) ? Math.max(1, Math.min(maxSlips, next)) : 1);
                                }}
                                disabled={buyPending}
                                inputMode="numeric"
                                aria-label={thText("จำนวนสลากที่ต้องการซื้อ", "Slips to buy")}
                                className="h-9 w-14 rounded-lg border border-white/15 bg-black/40 text-center font-mono text-base font-bold tabular-nums text-[#eef1f3] outline-none focus:border-gold"
                              />
                              <button
                                type="button"
                                onClick={() => setQty((q) => Math.min(maxSlips, q + 1))}
                                disabled={qty >= maxSlips || buyPending}
                                aria-label={thText("เพิ่มจำนวนสลาก", "One slip more")}
                                className="grid h-9 w-9 place-items-center rounded-lg border border-white/15 text-lg font-bold text-white/70 transition hover:bg-white/10 disabled:opacity-35"
                              >
                                +
                              </button>
                            </div>
                          </div>
                          <div className="mt-2 flex gap-1.5">
                            {[1, 5, 10, maxSlips].map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => setQty(preset)}
                                disabled={buyPending}
                                aria-pressed={qty === preset}
                                className={cn(
                                  "flex-1 rounded-lg border px-2 py-1.5 text-[12px] font-bold tabular-nums transition",
                                  qty === preset
                                    ? "border-gold/60 bg-gold/15 text-gold"
                                    : "border-white/10 bg-white/[0.04] text-white/55 hover:bg-white/10",
                                )}
                              >
                                {preset}
                              </button>
                            ))}
                          </div>
                          <div className="mt-2 flex items-center justify-between text-[12px]">
                            <span className="text-white/45">
                              {slipsWanted} × {fmt(price)}
                            </span>
                            <span className="font-mono font-bold tabular-nums text-[#eef1f3]">
                              {fmt(totalCost)} <span className="text-white/40">pts</span>
                            </span>
                          </div>
                          {affordableSlips < qty && (
                            <p className="mt-1 text-[11px] text-amber-300/80">
                              {thText(`พอยต์พอซื้อได้ ${affordableSlips} ใบ`, `Your balance covers ${affordableSlips}`)}
                            </p>
                          )}
                        </div>
                      )}
                      <Button
                        variant="gold"
                        size="lg"
                        loading={buyPending}
                        disabled={!canBuy}
                        onClick={() => void doBuy()}
                        className="mt-4 hidden h-14 w-full text-base font-bold lg:inline-flex"
                      >
                        <Ticket className="h-4 w-4" />
                        {buyPending && buyProgress
                          ? thText(`กำลังซื้อ ${buyProgress.done}/${buyProgress.total}`, `Buying ${buyProgress.done}/${buyProgress.total}`)
                          : slipsWanted > 1
                            ? thText(`ซื้อ ${slipsWanted} ใบ`, `Buy ${slipsWanted} slips`)
                            : t("lottery.buy_slip")}
                        {" "}
                        {fmt(totalCost)} {t("common.points")}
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
                      className="mt-4 flex h-14 w-full items-center justify-center gap-2 rounded-[10px] bg-[#33ff88] text-base font-bold text-[#0a1a12] shadow-[3px_3px_0_rgba(0,0,0,0.45)] transition hover:bg-[#34f089]"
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
                </div>
              </div>
            </div>
          </section>
            <Card className="p-5">
              <div className="flex items-center gap-2"><Search className="h-5 w-5 text-gold" /><h2 className="font-display text-base font-extrabold text-[#eef1f3]">{thText("ตรวจเลขย้อนหลัง", "Check a number")}</h2></div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-bold text-white/70">{thText("งวดที่ตรวจ", "Draw")}
                  <select aria-label={thText("งวดที่ตรวจ", "Draw to check")} value={selectedCheckDraw?.key ?? ""} onChange={e => setCheckDrawKey(e.target.value)} disabled={!lastDrawn} className="mt-1 block h-11 w-full rounded-xl border border-white/15 bg-[#17130f] px-3 text-sm text-white disabled:opacity-50">
                    {!lastDrawn && <option value="">{thText("ยังไม่มีผลหวย", "No results yet")}</option>}
                    {history.filter(d => d.status === "drawn" && validDigits(d.numbers ?? [])).map(d => <option key={d.key} value={d.key}>{drawDateLabel(d.key, th ? "th" : "en")} · {drawTimeLabel(d.key, th ? "th" : "en")}</option>)}
                  </select>
                </label>
                <label className="text-xs font-bold text-white/70">{thText("เลขที่ต้องการตรวจ", "Number to check")}
                  <input aria-label={thText("เลขที่ต้องการตรวจ", "Number to check")} type="text" inputMode="numeric" pattern="[0-9]*" maxLength={6} value={checkNumber} onChange={e => setCheckNumber(e.target.value.replace(/[^0-9]/g, "").slice(0,6))} placeholder="000000" className="mt-1 block h-11 w-full rounded-xl border border-white/15 bg-black/30 px-3 font-mono text-lg tracking-widest text-white focus:outline-none focus:ring-2 focus:ring-gold/70" />
                </label>
              </div>
              {checkNumber.length === 6 && selectedCheckDraw && <p role="status" className="mt-3 rounded-xl border border-gold/20 bg-gold/[0.06] p-3 text-sm text-white/80">{checkedTier ? thText(`ตรงเกณฑ์${winLabel(checkedTier)}`, `Matches ${winLabel(checkedTier)}`) : thText("ไม่ตรงเกณฑ์รางวัลในงวดนี้", "No prize match for this draw")}<span className="mt-1 block text-xs text-white/45">{thText("ผลอ้างอิงจากเลขที่ประกาศ · ตรวจสถานะสลากและยอดจริงใน ‘หวยของฉัน’", "Based on the published numbers. Check actual slip status and payment under My slips.")}</span></p>}
            </Card>
            {/* history */}
            <Card className="p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-extrabold text-[#eef1f3]">{t("lottery.draws")}</h2>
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
                    ) : current?.key === d.key ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-gold/30 bg-gold/10 px-2 py-1 text-[11px] font-bold text-gold">
                        <ShoppingBag className="h-3 w-3" /> {thText("กำลังเปิดขาย", "On sale")}
                      </span>
                    ) : (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/8 px-2 py-1 text-[11px] font-semibold text-white/50">
                        <Clock className="h-3 w-3" /> {t("lottery.hold")}
                      </span>
                    )}
                  </li>
                ))}
                {historyError && <li role="alert" className="px-2 py-3 text-center text-xs text-amber-200">{thText("โหลดผลย้อนหลังไม่สำเร็จ ข้อมูลที่แสดงอาจไม่ครบ กรุณาลองใหม่", "Could not load results; displayed history may be incomplete. Please retry.")}</li>}
                {!historyError && history.length === 0 && <li className="px-2 py-3 text-center text-xs text-white/35">{t("lottery.no_draws")}</li>}
              </ul>
            </Card>
        </div>
      )}

      {tab === "mine" && (
        <div className="mt-4 flex flex-col gap-4">
          {/* summary strip — what is riding on the upcoming draws at a glance */}
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-2xl border border-gold/20 bg-[#1e2026] px-3 py-3 text-center">
              <div className="font-display text-xl font-black tabular-nums leading-none text-gold">{pendingCount}</div>
              <div className="mt-1 text-[10px] font-bold uppercase tracking-[0.16em] text-white/40">
                {thText("สลากรอผล", "Pending slips")}
              </div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-[#1e2026] px-3 py-3 text-center">
              <div className="font-display text-xl font-black tabular-nums leading-none text-white/85">
                {fmt(pendingTickets.reduce((sum, tk) => sum + (tk.price_points ?? 0), 0))}
              </div>
              <div className="mt-1 text-[10px] font-bold uppercase tracking-[0.16em] text-white/40">
                {thText("พอยต์ที่ลง", "Points staked")}
              </div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-[#1e2026] px-3 py-3 text-center">
              <div className={`font-display text-xl font-black tabular-nums leading-none ${lastDrawnPayout > 0 ? "text-emerald-300" : "text-white/35"}`}>
                {lastDrawnPayout > 0 ? `+${fmt(lastDrawnPayout)}` : "—"}
              </div>
              <div className="mt-1 text-[10px] font-bold uppercase tracking-[0.16em] text-white/40">
                {thText("รางวัลล่าสุด", "Latest prize")}
              </div>
            </div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#1e2026] p-4">
            <label htmlFor="lottery-ticket-search" className="text-sm font-bold text-[#eef1f3]">{thText("ค้นหาสลากของฉัน", "Search my slips")}</label>
            <div className="relative mt-2">
              <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" />
              <input id="lottery-ticket-search" type="search" value={ticketSearch} onChange={(event) => { setTicketSearch(event.target.value); setPendingPage(1); setLatestPage(1); setExpiredPage(1); }} placeholder={thText("เลขสลาก รหัสงวด หรือรหัสรายการ", "Slip number, draw key or ticket ID")} className="h-11 w-full rounded-xl border border-white/15 bg-black/30 pl-10 pr-3 text-sm text-white placeholder:text-white/35 focus:outline-none focus:ring-2 focus:ring-gold/70" />
            </div>
            {ticketSearch.trim() && <p role="status" className="mt-2 text-xs text-white/50">{thText(`พบ ${searchedTickets.length} ใบ`, `${searchedTickets.length} matching slips`)}</p>}
          </div>
          {/* ===== สลากที่รอผล — เฉพาะงวดที่ยังไม่ออก แยกตามรอบ ===== */}
          <Card className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-extrabold text-[#eef1f3]">{thText("สลากที่รอผล", "Pending slips")}</h2>
              <Badge>{pendingCount} {thText("ใบรอผล", "pending")}</Badge>
            </div>
            {pendingGroups.length === 0 ? (
              <div className="mt-4 flex flex-col items-center gap-3 rounded-2xl border border-dashed border-white/12 px-4 py-10 text-center">
                <Ticket className="h-6 w-6 text-white/25" />
                <p className="text-xs leading-relaxed text-white/45">
                  {ticketSearch.trim() ? thText("ไม่พบสลากรอผลที่ตรงกับคำค้น", "No pending slips match your search") : thText("ไม่มีสลากรอผล", "No pending slips")}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setTab("draw");
                    sfx.select();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gold px-4 py-2 text-[12px] font-bold text-[#0a1a12] transition hover:bg-[#34f089]"
                >
                  <Ticket className="h-4 w-4" /> {thText("ไปซื้อสลาก", "Buy a slip")}
                </button>
              </div>
            ) : (
              pendingGroups.map((group) => (
                <div key={group.key} className="mt-4 border-t border-white/5 pt-4 first:mt-4 first:border-0 first:pt-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gold/20 bg-gold/[0.06] px-3 py-2">
                    <span className="text-[12px] font-bold text-gold/90">
                      {thText("งวด", "Draw")} {drawDateLabel(group.key, th ? "th" : "en")} · {drawTimeLabel(group.key, th ? "th" : "en")} {thText("น.", "")}
                    </span>
                    {group.secLeft !== null && group.secLeft > 0 ? (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums text-gold/80">
                        <Timer className="h-3 w-3" /> {thText("อีก", "in")} {formatCountdown(group.secLeft)}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-gold/80">
                        <Timer className="h-3 w-3" /> {thText("กำลังออก…", "Drawing…")}
                      </span>
                    )}
                  </div>
                  <ul className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {group.list.map((tk) => (
                      <li key={tk.id} className="rounded-xl border border-gold/15 bg-black/25 p-2.5">
                        <LotterySlip
                          digits={tk.numbers}
                          reference={tk.id}
                          timeLabel={drawTimeLabel(tk.draw_key, th ? "th" : "en")}
                          price={tk.price_points}
                          status="active"
                          small
                          th={th}
                          dateLabel={drawDateLabel(tk.draw_key, th ? "th" : "en")}
                        />
                      </li>
                    ))}
                  </ul>
                </div>
              ))
            )}
            <Pagination page={pendingPage} total={Math.ceil(pendingTickets.length / ticketPageSize)} onChange={setPendingPage} th={th} label={thText("หน้าสลากรอผล", "Pending ticket pages")} />
          </Card>

          {/* ===== ผลล่าสุด — งวดที่เพิ่งออก พร้อมผลของฉันรายใบ ===== */}
          {lastDrawn && (
            <Card className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-extrabold text-[#eef1f3]">{thText("ผลล่าสุด", "Latest result")}</h2>
                <span className="text-[11px] font-semibold text-white/40">
                  {drawDateLabel(lastDrawn.key, th ? "th" : "en")} · {drawTimeLabel(lastDrawn.key, th ? "th" : "en")} {thText("น.", "")}
                </span>
              </div>
              <div className="mt-3 flex justify-center">
                <div className="flex flex-wrap items-center justify-center gap-2 font-mono">
                  {(lastDrawn.numbers ?? []).map((n, i) => (
                    <span
                      key={i}
                      className="flex h-12 w-9 items-center justify-center rounded-lg border-2 border-[#8e1e18] bg-[#faf1dc] text-xl font-black text-[#2a1210] shadow-[0_10px_24px_-14px_rgba(0,0,0,0.8)] sm:h-14 sm:w-10 sm:text-2xl"
                    >
                      {n}
                    </span>
                  ))}
                </div>
              </div>
              <div className={cn("mt-4 rounded-xl border p-3 text-center", lastDrawnPayout > 0 ? "border-emerald-400/25 bg-emerald-500/10" : "border-white/10 bg-black/25")}>
                {ticketError ? (
                  <p className="text-xs text-red-200">{thText("ไม่สามารถยืนยันประวัติสลากได้ กรุณาลองใหม่", "Unable to verify your slips; please retry")}</p>
                ) : lastDrawnTickets.length === 0 ? (
                  <p className="text-xs text-white/45">{thText("คุณไม่ได้ซื้อในงวดนี้", "You didn't buy in this round")}</p>
                ) : lastDrawnTickets.some((ticket) => ticket.status === "active") ? (
                  <p className="text-xs text-gold">{thText("กำลังตรวจและจ่ายรางวัล", "Settlement in progress")}</p>
                ) : lastDrawnPayout > 0 ? (
                  <>
                    <Trophy className="mx-auto h-5 w-5 text-emerald-300" />
                    <p className="mt-1 text-xs font-semibold text-emerald-200">
                      {thText("ถูกรางวัล! จ่ายเข้ากระเป๋าแล้ว", "You won! Paid to your wallet")} +{fmt(lastDrawnPayout)} พอยต์
                    </p>
                  </>
                ) : (
                  <p className="text-xs text-white/45">
                    {thText(
                      `ไม่ถูกรางวัล — สลาก ${lastDrawnTickets.length} ใบหมดอายุตามรอบแล้ว`,
                      `No prize — ${lastDrawnTickets.length} slip(s) expired with the round`,
                    )}
                  </p>
                )}
              </div>
              {lastDrawnTickets.length > 0 && (
                <ul className="mt-3 divide-y divide-white/5 overflow-hidden rounded-xl border border-white/8 bg-black/20">
                  {ticketPage(lastDrawnTickets, latestPage).map((tk) => {
                    const payout = tk.payout_points ?? 0;
                    const won = payout > 0;
                    return (
                      <li key={tk.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                        <span className="font-mono text-[13px] tracking-[0.2em] text-white/75">{tk.numbers.join(" ")}</span>
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold",
                            won ? "bg-emerald-500/15 text-emerald-300" : "bg-white/5 text-white/40",
                          )}
                        >
                          {tk.status === "active" ? thText("รอตรวจผล", "Pending settlement") : won ? `+${fmt(payout)} พอยต์ · ${winLabel(tk.wins?.tier)}` : t("lottery.settled")}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
              <Pagination page={latestPage} total={Math.ceil(lastDrawnTickets.length / ticketPageSize)} onChange={setLatestPage} th={th} label={thText("หน้าผลล่าสุด", "Latest result pages")} />
              {/* legacy manual claim — in practice never shown; settlement runs automatically at draw time */}
              {claimableForDrawn > 0 && (
                <Button
                  variant="primary"
                  loading={claimPending}
                  onClick={() => void doClaim(lastDrawn.key)}
                  disabled={claimPending || !profile}
                  className="mt-3 w-full"
                >
                  {t("lottery.claim")}
                </Button>
              )}
            </Card>
          )}

          {/* ===== ประวัติสลากที่หมดอายุ — พับเก็บไว้ ไม่รบกวนสายตา แต่ไม่ลบข้อมูล ===== */}
          <div className="overflow-hidden rounded-[24px] border border-white/10 bg-[#1e2026]">
            <button
              type="button"
              onClick={() => {
                setShowExpired((v) => !v);
                sfx.select();
              }}
              aria-expanded={showExpired || Boolean(ticketSearch.trim())}
              className="flex w-full items-center justify-between gap-2 px-5 py-4 text-left transition hover:bg-white/[0.03]"
            >
              <span className="font-display text-sm font-extrabold text-[#d8cfbc]">
                {thText(`ประวัติสลาก (${expiredTickets.length} ใบ)`, `Ticket history (${expiredTickets.length})`)}
              </span>
              {showExpired || ticketSearch.trim() ? <ChevronUp className="h-4 w-4 shrink-0 text-white/45" /> : <ChevronDown className="h-4 w-4 shrink-0 text-white/45" />}
            </button>
            {(showExpired || Boolean(ticketSearch.trim())) && (
              <div className="border-t border-white/8 px-4 pb-4 pt-3 sm:px-5">
                {expiredGroups.length === 0 ? (
                  <p className="mt-3 text-center text-[12px] text-white/35">{ticketSearch.trim() ? thText("ไม่พบสลากที่ตรงกับคำค้น", "No slips match your search") : thText("ยังไม่มีประวัติ", "No history yet")}</p>
                ) : (
                  expiredGroups.map((group) => (
                    <div key={group.key} className="mt-3 border-t border-white/5 pt-3 first:mt-2 first:border-0 first:pt-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-white/55">
                          {drawDateLabel(group.key, th ? "th" : "en")} · {drawTimeLabel(group.key, th ? "th" : "en")} {thText("น.", "")}
                        </span>
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 text-[10px] font-bold",
                            group.payout > 0 ? "bg-emerald-500/15 text-emerald-300" : "bg-white/5 text-white/35",
                          )}
                        >
                          {group.payout > 0
                            ? thText(`ถูกรางวัล +${fmt(group.payout)} พอยต์`, `Won +${fmt(group.payout)} pts`)
                            : thText("ไม่ถูกรางวัล", "No prize")}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {group.list.map((tk) => (
                          <span
                            key={tk.id}
                            className={cn(
                              "rounded-md border px-2 py-1 font-mono text-[11px] tracking-[0.18em]",
                              (tk.payout_points ?? 0) > 0
                                ? "border-emerald-400/25 bg-emerald-500/10 text-emerald-200"
                                : "border-white/8 bg-white/[0.03] text-white/40",
                            )}
                          >
                            {tk.numbers.join(" ")}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))
                )}
                <Pagination page={expiredPage} total={Math.ceil(expiredTickets.length / ticketPageSize)} onChange={setExpiredPage} th={th} label={thText("หน้าประวัติสลาก", "Ticket history pages")} />
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "winners" && (
        <div className="mt-4 flex flex-col gap-4">
          {/* hero strip — same ticket artwork as the draw tab */}
          <section className="relative overflow-hidden rounded-[26px] border border-gold/30 bg-[#0e1116]">
            <Image
              src="/images/lottery-thai-background.jpg"
              alt=""
              aria-hidden
              fill
              sizes="(max-width: 1024px) 100vw, 1080px"
              className="pointer-events-none object-cover object-[74%_45%] opacity-80 [mask-image:linear-gradient(100deg,transparent_10%,#000_62%)]"
            />
            <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0e1116] via-[#0e1116]/75 to-[#0e1116]/5" />
            <div aria-hidden className="grain pointer-events-none absolute inset-0" />
            <div className="relative flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:gap-6 sm:p-6">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-gold/40 bg-gradient-to-b from-gold/30 to-gold/10 shadow-[0_12px_32px_-12px_rgba(51,255,136,0.55)] sm:h-16 sm:w-16">
                <Crown className="h-7 w-7 text-gold sm:h-8 sm:w-8" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-black uppercase tracking-[0.32em] text-gold/80">
                  {thText("ประกาศผลผู้โชคดี", "Winners announced")}
                </div>
                <h1 className="mt-1 font-display text-2xl font-black leading-[1.08] text-[#eef1f3] sm:text-3xl">
                  {thText("ผู้ชนะรางวัลหวย", "Lottery winners")}
                </h1>

              </div>
              <div className="flex gap-2 sm:ml-auto">
                <div className="rounded-xl border border-gold/20 bg-black/45 px-3.5 py-2.5 text-center backdrop-blur-sm">
                  <div className="font-display text-xl font-black tabular-nums leading-none text-gold">{boardRows.length}</div>
                  <div className="mt-1 text-[10px] font-black uppercase tracking-[0.18em] text-white/40">{thText("ผู้เล่นในตาราง", "Ranked players")}</div>
                </div>
                <div className="rounded-xl border border-gold/20 bg-black/45 px-3.5 py-2.5 text-center backdrop-blur-sm">
                  <div className="font-display text-xl font-black tabular-nums leading-none text-gold">{fmt(boardTotal)}</div>
                  <div className="mt-1 text-[10px] font-black uppercase tracking-[0.18em] text-white/40">{thText("รางวัลรวม", "Total paid")}</div>
                </div>
                <div className="rounded-xl border border-gold/20 bg-black/45 px-3.5 py-2.5 text-center backdrop-blur-sm">
                  <div className="font-display text-xl font-black tabular-nums leading-none text-gold">
                    {fmt(boardRows[0]?.total_payout ?? 0)}
                  </div>
                  <div className="mt-1 text-[10px] font-black uppercase tracking-[0.18em] text-white/40">{thText("อันดับ 1 สะสม", "Top total")}</div>
                </div>
              </div>
            </div>
          </section>

          {/* top win spotlight — the single biggest payout in the feed */}
          {topWin && (
            <section className="relative overflow-hidden rounded-[24px] border border-gold/35 bg-[#1e232e]o-[#16120c] p-4 sm:p-5">
              <div aria-hidden className="grain pointer-events-none absolute inset-0" />
              <div className="relative flex items-center gap-3 sm:gap-4">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-gold/45 bg-gradient-to-b from-gold/30 to-gold/10 shadow-[0_12px_28px_-12px_rgba(51,255,136,0.6)]">
                  <Trophy className="h-5 w-5 text-gold" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] font-black uppercase tracking-[0.26em] text-gold/75">
                    {thText("รางวัลสูงสุดล่าสุด", "Latest top prize")}
                  </div>
                  <div className="mt-0.5 truncate font-display text-lg font-black text-[#eef1f3]">
                    {topWin.display_name || topWin.username}
                  </div>
                  <div className="mt-0.5 text-[11px] font-medium text-white/40">
                    {drawDateLabel(topWin.draw_key, th ? "th" : "en")} · {drawTimeLabel(topWin.draw_key, th ? "th" : "en")}
                    {th && " น."}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="font-display text-xl font-black tabular-nums leading-none text-gold sm:text-2xl">
                    +{fmt(topWin.payout)}
                  </div>
                  <div className="mt-1 text-[10px] font-bold uppercase tracking-widest text-white/35">{t("common.points")}</div>
                </div>
              </div>
            </section>
          )}

          {/* the board: totals carried across every draw, so it does not vanish with the
              round the way the old feed did */}
          <section className="overflow-hidden rounded-[24px] border border-gold/25 bg-[#1e2026]">
            <div className="flex items-start justify-between gap-2 border-b border-white/8 px-4 py-3 sm:px-5">
              <div className="min-w-0">
                <h2 className="font-display text-sm font-extrabold uppercase tracking-[0.2em] text-[#eef1f3]">
                  {thText("10 อันดับผู้ชนะสะสม", "Top 10 all-time winners")}
                </h2>
                <p className="mt-0.5 text-[11px] font-medium text-white/40">
                  {thText("รวมรางวัลทุกงวดที่ผ่านมา ไม่รีเซ็ตรายรอบ", "Prize points totalled across every draw — never reset per round")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadWinners()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-white/55 transition hover:border-gold/40 hover:text-gold"
              >
                <RefreshCw className="h-3 w-3" />
                {thText("รีเฟรช", "Refresh")}
              </button>
            </div>
            {boardRows.length > 0 ? (
              <ol className="divide-y divide-white/5">
                {boardRows.map((row) => {
                  const medal =
                    row.rank === 1
                      ? "border-gold/60 bg-gold/15 text-gold"
                      : row.rank === 2
                        ? "border-white/30 bg-white/10 text-white/85"
                        : row.rank === 3
                          ? "border-amber-600/50 bg-amber-700/20 text-amber-300"
                          : "border-white/10 bg-white/[0.04] text-white/45";
                  const name = row.display_name || row.username || thText("ผู้เล่น", "Player");
                  return (
                    <li
                      key={`${row.user_id}-${row.rank}`}
                      className={cn(
                        "flex items-center gap-3 px-3 py-3 transition sm:gap-4 sm:px-5",
                        row.rank === 1 ? "bg-gold/[0.07]" : "hover:bg-white/[0.03]",
                      )}
                    >
                      <span
                        className={cn(
                          "flex h-8 w-8 shrink-0 items-center justify-center rounded-full border font-mono text-[13px] font-black tabular-nums",
                          medal,
                        )}
                      >
                        {row.rank === 1 ? <Crown className="h-4 w-4" /> : row.rank}
                      </span>
                      <Avatar src={row.avatar_url ?? undefined} name={name} size={38} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-bold text-[#eef1f3]">{name}</div>
                        <div className="mt-0.5 text-[11px] font-medium text-white/40">
                          {thText(`ถูกรางวัล ${fmt(row.wins)} ครั้ง`, `${fmt(row.wins)} winning slip${row.wins === 1 ? "" : "s"}`)}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="font-display text-base font-black tabular-nums leading-none text-gold sm:text-lg">
                          +{fmt(row.total_payout)}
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
              <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
                <Trophy className="h-7 w-7 text-gold/60" />
                <p className="text-sm font-bold text-[#eef1f3]">{thText("ยังไม่มีผู้ชนะสะสม", "No winnings yet")}</p>
                <p className="max-w-sm text-xs text-white/40">
                  {thText("ตารางนี้จะเริ่มนับทันทีที่งวดแรกออกรางวัล", "The board starts counting as soon as the first draw pays out.")}
                </p>
              </div>
            )}
          </section>

          {/* the old per-round feed, folded away — kept for transparency, not the headline */}
          <details className="group overflow-hidden rounded-[24px] border border-white/10 bg-[#1e2026]">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-[12px] font-bold text-white/55 marker:content-none hover:text-white sm:px-5">
              <span className="inline-flex items-center gap-2">
                <Ticket className="h-3.5 w-3.5 text-white/40" />
                {thText(`ผลรางวัลรายรอบล่าสุด (${winners.length})`, `Latest per-round results (${winners.length})`)}
              </span>
              <ChevronDown className="h-4 w-4 shrink-0 text-white/40 transition group-open:rotate-180" />
            </summary>
            <div className="border-t border-white/8">
          <section className="overflow-hidden border-0 bg-transparent">
            <div className="flex items-center justify-between gap-2 border-b border-white/8 px-4 py-3 sm:px-5">
              <h2 className="font-display text-sm font-extrabold uppercase tracking-[0.2em] text-[#eef1f3]">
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
                        <div className="truncate text-sm font-bold text-[#eef1f3]">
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
                                  hit ? "bg-gold text-[#0a1a12]" : "bg-white/8 text-white/40",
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
                <h3 className="font-display text-lg font-extrabold text-[#eef1f3]">
                  {thText("ยังไม่มีผู้โชคดี", "No winners yet")}
                </h3>

                <button
                  type="button"
                  onClick={() => {
                    setTab("draw");
                    sfx.select();
                  }}
                  className="mt-1 inline-flex items-center gap-2 rounded-xl bg-gold px-5 py-2.5 text-sm font-bold text-[#0a1a12] shadow-[0_10px_26px_-12px_rgba(51,255,136,0.6)] transition hover:bg-[#34f089]"
                >
                  <Ticket className="h-4 w-4" />
                  {thText("ซื้อสลากรอบถัดไป", "Buy the next slip")}
                </button>
              </div>
            )}
          </section>
            </div>
          </details>
        </div>
      )}

      {/* mobile sticky CTA — draw tab only */}
      {tab === "draw" && profile && (
        <div className="fixed inset-x-0 bottom-0 z-40 lg:hidden" style={{ paddingBottom: "max(0px, env(safe-area-inset-bottom))" }}>
          <div className="m-3 flex items-center gap-3 rounded-2xl border border-gold/30 bg-[#16120c]/95 px-3 py-2.5 shadow-[0_18px_44px_-18px_rgba(0,0,0,0.85)] backdrop-blur">
            {(currentState === "open" || currentState === "closing") && currentEffective ? (
              <div className="shrink-0 leading-tight">
                <div className="text-[10px] font-black uppercase tracking-[0.2em] text-white/45">{thText("ออกใน", "Draw in")}</div>
                <div className="font-mono text-sm font-bold tabular-nums text-gold">{formatCountdown(currentSecLeft)}</div>
              </div>
            ) : null}
            <Button
              variant="gold"
              loading={buyPending}
              disabled={!canBuy}
              onClick={() => void doBuy()}
              className="h-12 flex-1 text-sm font-bold"
            >
              <Ticket className="h-4 w-4" />{" "}
              {slipsWanted > 1 ? thText(`ซื้อ ${slipsWanted} ใบ · ${fmt(totalCost)}`, `${slipsWanted} slips · ${fmt(totalCost)}`) : `${t("lottery.buy_slip")} ${fmt(price)}`}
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
