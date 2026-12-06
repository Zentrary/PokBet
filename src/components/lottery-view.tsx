"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDeferredEffect } from "@/lib/use-deferred-effect";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Clock,
  Coins,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Ticket,
  Trophy,
  Timer,
} from "lucide-react";
import { useAuth, useToast } from "@/components/providers";
import { useArcadeWallet, arcadeError } from "@/components/arcade-ui";
import { Card, Button, Badge } from "@/components/ui";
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
 * Self-drawn slips at Bangkok noon and midnight (configurable by admin). This page owns:
 * the draw-zone hero (the next draw's slip silhouette — six "?" cells — flips to the real
 * result the moment the draw fires), the purchase
 * form, the drawn-result panel with the "stake back" claim, the player's own slips and
 * the draw history. Draws themselves are produced lazily here (via ensure + trigger)
 * when the due time passes.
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
  const [loadError, setLoadError] = useState<string | null>(null);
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
    const failed = Boolean(ensureRes.error) || Boolean(historyRes.error) || Boolean(nextKeyErr);
    if (failed) {
      setLoadError(th ? "โหลดรอบหวยไม่สำเร็จ" : "Could not load the draw");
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
      // a still-missing server-side row (ensure failed or is in flight) must not stop the
      // lazy draw: give the next-key fallback the same due check so the draw still fires.
      if (!current && key) {
        const t = drawTimeFor(key, config);
        if (t && t.getTime() <= n.getTime() && !due.includes(key)) due.push(key);
      }
      if (!due.length) return;
      drawnRef.current = true;
      void Promise.all(
        due.map(async (k) => {
          await supabase.rpc("tcg_lottery_ensure_draw", { p_key: k });
          return supabase.rpc("tcg_lottery_trigger_draw", { p_key: k });
        }),
      )
        .then((results) => {
          const anyDrawn = results.some((r) => (r.data as LotteryDraw | null)?.status === "drawn");
          if (anyDrawn) void loadDraws();
          drawnRef.current = false;
        })
        .catch(() => {
          // a failed trigger (e.g. draw not due yet) must not lock the guard forever
          drawnRef.current = false;
        });
    }, 1000);
    return () => clearInterval(id);
  }, [current, history, loadDraws, key, config]);

  /* auto-refresh as the draw approaches */
  useEffect(() => {
    const id = setInterval(() => {
      void loadDraws();
    }, 30_000);
    return () => clearInterval(id);
  }, [loadDraws]);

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
    const slot = effectiveKey.endsWith("-midnight") ? "midnight" : "noon";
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
  const secLeft = currentEffective ? countdownOf(currentEffective, now) : 0;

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
    windowNow !== "closing" &&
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
      {/* ===== 1. slim live bar ===== */}
      <div className="sticky top-2 z-30">
        <div className="flex items-center gap-2.5 rounded-[14px] border border-gold/40 bg-gradient-to-r from-[#2a1c0e] via-[#33230f] to-[#2a1c0e] px-3.5 py-2 shadow-[0_10px_30px_-14px_rgba(224,168,46,0.5)]">
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            {enabled ? (
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-gold opacity-70" />
            ) : (
              <span className="absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-60" aria-hidden />
            )}
            <span className={cn("relative inline-flex h-2.5 w-2.5 rounded-full", enabled ? "bg-gold" : "bg-rose-400")} />
          </span>
          <p className="min-w-0 truncate text-[11px] font-semibold leading-5 text-gold/90">
            <span className="font-black uppercase tracking-widest text-[#f4ecda]">{thText("หวยเว็บ", "Lottery")}</span>
            <span className="mx-1.5 text-gold/40">·</span>
            <span className="hidden sm:inline">{thText(`ออกทุก ${config.noonTime} และ ${config.midnightTime} เวลาไทย`, `Draws every ${config.noonTime} and ${config.midnightTime}, Bangkok`)}</span>
            <span className="sm:hidden">{thText("ออกทุกวัน", "Daily draw")}</span>
          </p>
          <span className="ml-auto flex shrink-0 items-center gap-2">
            {enabled && currentEffective && !currentDrawn && currentState !== "closed" && (
              <span className="hidden items-center gap-1.5 rounded-lg border border-gold/30 bg-black/40 px-2.5 py-1 text-[10px] font-bold tabular-nums text-gold md:inline-flex">
                <Clock className="h-3 w-3" /> {formatCountdown(secLeft)}
              </span>
            )}
            {profile ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-gold/25 bg-black/40 px-2.5 py-1 text-[11px] font-semibold text-[#f4ecda]/85">
                <Coins className="h-3.5 w-3.5 text-gold" />
                <span className="font-mono tabular-nums">{fmt(wallet)}</span>
              </span>
            ) : (
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 rounded-lg border border-gold/40 bg-gold/10 px-2.5 py-1 text-[11px] font-bold text-gold transition hover:bg-gold/20"
              >
                <Ticket className="h-3 w-3" /> {t("lottery.not_signed_in")}
                <ChevronRight className="h-3 w-3" />
              </Link>
            )}
          </span>
        </div>
        {loadError && (
          <div className="mt-2 flex items-center justify-center gap-2 rounded-[12px] border border-red-400/25 bg-red-500/10 px-3 py-1.5 text-[11px] text-red-200">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            {loadError}
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                void load();
              }}
              className="ml-1 inline-flex items-center gap-1 rounded-md border border-red-300/30 bg-red-400/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-red-100 transition hover:bg-red-400/20"
            >
              <RefreshCw className="h-3 w-3" /> {thText("ลองใหม่", "Retry")}
            </button>
          </div>
        )}
      </div>

      {/* ===== 2. hero — editorial stage with the six-digit box ===== */}
      <section className="relative mt-4 overflow-hidden rounded-[26px] border border-gold/25 bg-[#1b140c]">
        <Image
          src="/games/lottery.jpg"
          alt=""
          aria-hidden
          fill
          sizes="64vw"
          priority
          className="pointer-events-none object-cover object-top opacity-30 [mask-image:linear-gradient(to_left,#000_20%,transparent_92%)]"
        />
        <div aria-hidden className="dot-grid pointer-events-none absolute inset-0 opacity-60" />
        <div aria-hidden className="grain pointer-events-none absolute inset-0" />

        <div className="relative grid gap-6 p-5 sm:p-7 lg:grid-cols-[1.08fr_1fr] lg:gap-9">
          {/* left: status + headline + countdown */}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-gold/30 bg-black/40 px-3 py-1 text-[10px] font-black uppercase tracking-[0.22em] text-gold">
                {primaryDraw ? slotText(primaryDraw.slot, th ? "th" : "en") : ""}
              </span>
              <StateBadge state={primaryState} enabled={enabled} th={th} />
            </div>
            <h1 className="mt-4 font-display text-[28px] font-black leading-[1.05] text-[#f4ecda] sm:text-5xl">
              {primaryDrawn ? thText("หวยออกแล้ว", "Draw complete") : thText("รอหวยออก", "Waiting for the draw")}
            </h1>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-white/60">
              {primaryDraw
                ? thText(
                    `ออกเวลา ${drawTimeLabel(primaryDraw.key, "th")} เวลาไทย · ${drawDateLabel(primaryDraw.key, "th")} · รับรางวัลเมื่อหวยออก`,
                    `Draws at ${drawTimeLabel(primaryDraw.key, "en")} Bangkok · ${drawDateLabel(primaryDraw.key, "en")} · prizes claim after the draw`,
                  )
                : thText("สลากจะถูกหวยออกโดยอัตโนมัติ", "Slips are drawn automatically")}
            </p>

            {!primaryDrawn && primaryDraw ? (
              <div className="mt-5 inline-flex flex-col rounded-2xl border border-gold/30 bg-black/45 px-5 py-3.5 backdrop-blur-sm">
                <span className="text-[9px] font-black uppercase tracking-[0.32em] text-gold/70">{thText("หวยออกใน", "Draw in")}</span>
                <span className="mt-1 font-mono text-4xl font-black tabular-nums leading-none text-gold drop-shadow-[0_2px_14px_rgba(224,168,46,0.4)] sm:text-5xl">
                  {formatCountdown(primarySecLeft)}
                </span>
              </div>
            ) : primaryDrawn ? (
              <div className="mt-5 inline-flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-4 py-2.5 text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span className="text-xs font-semibold">{thText("ออกแล้ว — รับรางวัลได้", "Drawn — claim prizes")}</span>
              </div>
            ) : null}

            <dl className="mt-6 grid grid-cols-3 gap-2 text-left">
              <div className="rounded-xl border border-white/10 bg-black/30 px-3 py-2.5">
                <dt className="text-[9px] font-black uppercase tracking-[0.18em] text-white/40">{thText("ต่อใบ", "Per slip")}</dt>
                <dd className="mt-0.5 font-display text-lg font-extrabold tabular-nums text-[#f4ecda]">{fmt(price)} <span className="text-[10px] font-semibold text-white/40">pts</span></dd>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/30 px-3 py-2.5">
                <dt className="text-[9px] font-black uppercase tracking-[0.18em] text-white/40">{thText("หน้าต่างรับซื้อ", "Window")}</dt>
                <dd className="mt-0.5 font-display text-lg font-extrabold tabular-nums text-[#f4ecda]">{config.closeMinutes} <span className="text-[10px] font-semibold text-white/40">{thText("นาที", "min")}</span></dd>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/30 px-3 py-2.5">
                <dt className="text-[9px] font-black uppercase tracking-[0.18em] text-white/40">{thText("รางวัล", "Tiers")}</dt>
                <dd className="mt-0.5 font-display text-lg font-extrabold tabular-nums text-gold">{tiers.length} <span className="text-[10px] font-semibold text-white/40">{thText("ระดับ", "tiers")}</span></dd>
              </div>
            </dl>
          </div>

          {/* right: the six-digit stage */}
          <div className="min-w-0 lg:pt-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-black uppercase tracking-[0.3em] text-gold/70">
                {primaryDrawn ? thText("ผลการหวย", "Draw result") : thText("สลาก — 6 ตัวเลข", "Slip — 6 digits")}
              </span>
              {primaryDrawn ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                  <Sparkles className="h-3 w-3" /> {t("lottery.drawn")}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/30 bg-gold/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-gold">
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
            <p className="mt-3 text-[11px] leading-relaxed text-white/45">
              {primaryDrawn
                ? thText(`หวยออกแล้ว — ใบของคุณจะถูกจ่ายรางวัลอัตโนมัติ`, `Drawn — winnings pay automatically after the draw`)
                : thText(`สลากของคุณจะถูกจ่ายเมื่อหวยออก (วันเดียวกับการซื้อ)`, `Prizes pay once the draw completes`)}
            </p>
          </div>
        </div>
      </section>

      {/* ===== 3. prize ledger ===== */}
      <section aria-label={thText("รางวัล", "Prizes")} className="mt-4 rounded-[24px] border border-gold/20 bg-[#1a1512] p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-sm font-extrabold uppercase tracking-[0.18em] text-[#f4ecda]">{t("lottery.prizes")}</h2>
          <span className="text-[10px] font-semibold text-white/40">
            {thText(`รับรางวัลเมื่อหวยออก · ปิดรับซื้อก่อนหวย ${config.closeMinutes} นาที`, `Prizes pay when the draw completes · purchases close ${config.closeMinutes} minutes before`)}
          </span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-2.5">
          <div className="col-span-2 rounded-2xl border border-gold/50 bg-gradient-to-b from-[#2c2110] via-[#241b0e] to-[#17130a] p-4 text-center shadow-[4px_4px_0_rgba(0,0,0,0.35)] sm:p-5">
            <div className="text-[10px] font-black uppercase tracking-[0.24em] text-gold/80">{tierCards[0] ? (th ? tierCards[0].label : tierCards[0].labelEn) : ""}</div>
            <div className="mt-1 font-display text-3xl font-black tabular-nums leading-none text-gold sm:text-4xl">
              {fmt(tierCards[0]?.prize ?? 0)}
            </div>
            <div className="mt-1.5 text-[10px] text-gold/60">{tierCards[0] ? (th ? tierCards[0].desc : tierCards[0].descEn) : ""}</div>
          </div>
          {[1, 2, 3, 4].map((i) => {
            const dz = tierCards[i];
            if (!dz) return null;
            return (
              <div
                key={dz.tier}
                className="rounded-2xl border border-emerald-400/25 bg-emerald-500/[0.08] p-3 text-center sm:p-3.5"
              >
                <div className="text-[9px] font-black uppercase tracking-[0.18em] text-emerald-200/80">{th ? dz.label : dz.labelEn}</div>
                <div className="mt-1 font-display text-lg font-extrabold tabular-nums leading-none text-emerald-100 sm:text-xl">
                  {fmt(dz.prize)}
                </div>
                <div className="mt-1 text-[9px] text-emerald-100/50">{th ? dz.desc : dz.descEn}</div>
              </div>
            );
          })}
          {[5, 6].map((i) => {
            const dz = tierCards[i];
            if (!dz) return null;
            return (
              <div key={dz.tier} className="rounded-xl border border-white/10 bg-black/35 p-2.5 text-center sm:p-3">
                <div className="text-[8px] font-black uppercase tracking-[0.15em] text-white/45">{th ? dz.label : dz.labelEn}</div>
                <div className="mt-0.5 font-display text-sm font-extrabold tabular-nums text-gold sm:text-base">{fmt(dz.prize)}</div>
                <div className="text-[9px] text-white/40">{th ? dz.desc : dz.descEn}</div>
              </div>
            );
          })}
        </div>
      </section>

      {/* ===== 4. buy console ===== */}
      <section id="buy" className="mt-4 scroll-mt-16">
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
                    <Sparkles className="h-3.5 w-3.5" />
                    {t("lottery.pick_system")}
                  </div>
                  <div className="mt-1 text-[10px] font-normal leading-relaxed text-white/45">{t("lottery.system_note")}</div>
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
                  <div className="mt-1 text-[10px] font-normal leading-relaxed text-white/45">{t("lottery.own_note")}</div>
                </button>
              </div>

              {!pickSystem ? (
                <div className="mt-4">
                  <div className="text-[10px] font-black uppercase tracking-[0.22em] text-white/45">{t("lottery.enter_digits")}</div>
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

              <div className="mt-4 flex items-center justify-center">
                <div className="w-full max-w-[240px]">
                  <LotterySlip
                    digits={slipPreviewDigits}
                    key={currentEffective?.key ?? "preview"}
                    slot={currentEffective?.slot ?? "noon"}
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
                  <div className="text-[9px] font-black uppercase tracking-[0.26em] text-white/40">{thText("ราคาต่อใบ", "Price per slip")}</div>
                  <div className="mt-1 font-display text-3xl font-black tabular-nums leading-none text-[#f4ecda]">
                    {fmt(price)} <span className="text-sm font-semibold text-white/40">{t("common.points")}</span>
                  </div>
                </div>
                <Badge>{todaysTickets.length} {thText("ใบรอบนี้", "this draw")}</Badge>
              </div>

              <p className="mt-2 text-[11px] leading-relaxed text-white/45">
                {t("lottery.one_slip")} · {thText(`ปิดรับซื้อก่อนหวย ${config.closeMinutes} นาที`, `Purchases close ${config.closeMinutes} minutes before`)}
              </p>

              {profile ? (
                <>
                  <Button
                    variant="gold"
                    size="lg"
                    loading={buyPending}
                    disabled={!canBuy}
                    onClick={() => void doBuy()}
                    className="mt-4 h-14 w-full text-base font-bold"
                  >
                    <Ticket className="h-4 w-4" />
                    {t("lottery.buy_slip")} · {fmt(price)} {t("common.points")}
                  </Button>
                  {lastBuy && (
                    <p className="mt-2 text-center text-xs text-emerald-300/90">
                      {lastBuy.wasReplayed ? t("lottery.already_bought") : thText("ซื้อสำเร็จ — สลากของคุณอยู่รอหวยออก", "Bought — your slip is in the draw")}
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
                <div className="flex items-center justify-between text-[10px] uppercase tracking-widest text-white/40">
                  <span>{thText("รับรางวัลหลังหวยออก", "Prizes claim after the draw")}</span>
                  <ShieldCheck className="h-3.5 w-3.5 text-gold/70" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ===== 5. result + history ===== */}
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        {/* latest drawn */}
        <Card className="p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-extrabold text-[#f4ecda]">{t("lottery.results")}</h2>
            {lastDrawn ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                <Sparkles className="h-3 w-3" /> {t("lottery.drawn")}
              </span>
            ) : null}
          </div>
          {lastDrawn ? (
            <>
              <div className="mt-3 text-center text-[11px] uppercase tracking-widest text-white/45">
                {drawDateLabel(lastDrawn.key, th ? "th" : "en")} · {slotText(lastDrawn.slot, th ? "th" : "en")}
              </div>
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
              <Button
                variant="primary"
                loading={claimPending}
                onClick={() => void doClaim(lastDrawn.key)}
                disabled={claimPending || !profile}
                className="mt-3 w-full"
              >
                {t("lottery.claim")}
              </Button>
            </>
          ) : (
            <div className="mt-2 flex flex-col items-center gap-3 py-6 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-full border border-gold/30 bg-gold/10">
                <Timer className="h-7 w-7 text-gold" />
              </div>
              <h3 className="font-display text-base font-extrabold text-[#f4ecda]">{t("lottery.no_draws")}</h3>
              <p className="max-w-xs text-xs leading-relaxed text-white/45">{thText("สลากของคุณจะถูกหวยออกโดยอัตโนมัติ", "Slips get drawn automatically")}</p>
            </div>
          )}
        </Card>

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

      {/* ===== 6. my slips ===== */}
      {profile && (
        <section className="mt-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-extrabold text-[#f4ecda]">{t("lottery.my_slips")}</h2>
            <Badge>{todaysTickets.length} {thText("ใบรอบนี้", "this draw")}</Badge>
          </div>
          {tickets.length === 0 ? (
            <div className="mt-3 rounded-2xl border border-dashed border-white/12 px-4 py-10 text-center">
              <Ticket className="mx-auto h-6 w-6 text-white/25" />
              <p className="mt-2 text-xs text-white/45">{t("lottery.no_slips")}</p>
              <p className="mt-0.5 text-[11px] text-white/30">{t("lottery.no_slips_sub")}</p>
            </div>
          ) : (
            <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {tickets.slice(0, 18).map((tk) => {
                const drawn = history.find((d) => d.key === tk.draw_key && d.status === "drawn");
                const won = tk.payout_points > 0;
                const isPending = tk.status === "active" && !drawn;
                return (
                  <li key={tk.id} className={cn("rounded-xl border p-2.5", won ? "border-emerald-400/30 bg-emerald-500/10" : "border-white/10 bg-black/25")}>
                    <LotterySlip
                      digits={tk.numbers}
                      key={tk.id}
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
        </section>
      )}

      {/* ===== 7. mobile sticky CTA ===== */}
      {profile && (
        <div className="fixed inset-x-0 bottom-0 z-40 lg:hidden">
          <div className="m-3 flex items-center gap-3 rounded-2xl border border-gold/30 bg-[#16120c]/95 px-3 py-2.5 shadow-[0_18px_44px_-18px_rgba(0,0,0,0.85)] backdrop-blur">
            {!primaryDrawn && primaryDraw ? (
              <div className="shrink-0 leading-tight">
                <div className="text-[9px] font-black uppercase tracking-[0.2em] text-white/45">{thText("ออกใน", "Draw in")}</div>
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
  const base = "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-black uppercase tracking-widest";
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
