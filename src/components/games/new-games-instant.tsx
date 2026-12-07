"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Dices } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobilePlayBar, ResultBanner, arcadeError, useArcadeWallet, type ArcadeHistoryRow } from "@/components/arcade-ui";
import { useAuth } from "@/components/providers";
import { StakeAmountInput } from "@/components/stake-amount-input";
import { ConfigWarning } from "@/components/stake-builder";
import { Button, Card } from "@/components/ui";
import { useDemoWallet, usePlayMode } from "@/lib/demo";
import { useI18n } from "@/lib/i18n";
import { sfx } from "@/lib/sound";
import { supabase } from "@/lib/supabase";
import { useRoundHistory } from "@/lib/use-game-config";
import { cn, fmt, uid } from "@/lib/utils";
import {
  BIG_SIX,
  CRAZY_TIME,
  NEW_GAME_META,
  SLOT_SYMBOLS,
  crapsRoll,
  slotSpin,
  wheelSpin,
  type CrapsBet,
  type InstantGameId,
  type WheelSegment,
} from "@/lib/new-games";

/**
 * The four instant boards: Craps, Crazy Time, Big Six and Slots.
 *
 * One RPC returns the whole round, so the board animates the committed result and only then
 * lands the balance — the browser never decides an outcome. Demo mode runs the same tables
 * locally against the pretend wallet.
 */

type Config = {
  craps_enabled: boolean;
  crazytime_enabled: boolean;
  bigsix_enabled: boolean;
  slots_enabled: boolean;
  craps_max_stake: number;
  crazytime_max_stake: number;
  bigsix_max_stake: number;
  slots_max_stake: number;
  min_stake: number;
  max_stake: number;
};

const DEFAULT_CONFIG: Config = {
  craps_enabled: false,
  crazytime_enabled: false,
  bigsix_enabled: false,
  slots_enabled: false,
  craps_max_stake: 10000,
  crazytime_max_stake: 10000,
  bigsix_max_stake: 10000,
  slots_max_stake: 10000,
  min_stake: 1,
  max_stake: 100000,
};

type Pending = { user: string; game: string; payload: Record<string, unknown>; idem: string };

function usePending(game: string, userId: string | null) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [loaded, setLoaded] = useState(false);
  const storageKey = `pokbet-newgame-pending:${game}`;
  useEffect(() => {
    let active = true;
    // Read in a microtask so the reset is not a synchronous setState inside the effect.
    void Promise.resolve().then(() => {
      if (!active) return;
      let row: Pending | null = null;
      if (userId) {
        try {
          const raw = localStorage.getItem(`${storageKey}:${userId}`);
          if (raw) {
            const parsed = JSON.parse(raw) as Pending;
            if (parsed.user === userId && parsed.game === game && typeof parsed.idem === "string") row = parsed;
          }
        } catch {
          /* storage unavailable — the real path refuses to bet without it */
        }
      }
      setPending(row);
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, [userId, game, storageKey]);
  const save = useCallback(
    (row: Pending) => {
      try {
        localStorage.setItem(`${storageKey}:${row.user}`, JSON.stringify(row));
      } catch {
        /* ignore */
      }
    },
    [storageKey],
  );
  const clear = useCallback(() => {
    if (!userId) return;
    try {
      localStorage.removeItem(`${storageKey}:${userId}`);
    } catch {
      /* ignore */
    }
  }, [storageKey, userId]);
  return { pending, loaded, save, clear };
}

const isDefinitive = (message: string) =>
  /POINTS_BELOW_MIN|STAKE_ABOVE_MAX|INSUFFICIENT_POINTS|GAME_DISABLED|AGE_RESTRICTED|ACCOUNT_INACTIVE|AUTH_REQUIRED|INVALID_|IDEMPOTENCY_CONFLICT|LEGAL_CONFIRMATION_REQUIRED|DAILY_LIMIT_REACHED/.test(
    message,
  );

function DiceFace({ value, rolling }: { value: number; rolling: boolean }) {
  const dots: Record<number, number[]> = {
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8],
  };
  return (
    <div
      className={cn(
        "grid h-20 w-20 grid-cols-3 grid-rows-3 gap-0.5 rounded-2xl border border-white/15 bg-gradient-to-br from-white to-slate-300 p-2.5 shadow-[0_12px_28px_-10px_rgba(0,0,0,0.8)] sm:h-24 sm:w-24",
        rolling && "animate-[dice-shake_0.35s_linear_infinite]",
      )}
    >
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i} className={cn("rounded-full", dots[value]?.includes(i) ? "bg-slate-900" : "bg-transparent")} />
      ))}
    </div>
  );
}

const WHEEL_COLORS: Record<number, string> = {
  1: "#2f6fed",
  2: "#22a06b",
  3: "#e0a114",
  4: "#c2410c",
  5: "#db2777",
  6: "#7c3aed",
  7: "#0ea5e9",
  8: "#dc2626",
};

function WheelScene({
  segments,
  spinning,
  segmentIndex,
  th,
}: {
  segments: WheelSegment[];
  spinning: boolean;
  segmentIndex: number | null;
  th: boolean;
}) {
  const step = 360 / segments.length;
  const target = segmentIndex === null ? 0 : -(segmentIndex * step + step / 2);
  const angle = spinning ? target + 360 * 5 : target;
  return (
    <div className="relative mx-auto h-64 w-64 sm:h-80 sm:w-80">
      <div className="absolute left-1/2 top-0 z-10 -translate-x-1/2 -translate-y-2">
        <div className="h-0 w-0 border-x-[10px] border-t-[16px] border-x-transparent border-t-amber-300 drop-shadow-[0_2px_6px_rgba(0,0,0,0.6)]" />
      </div>
      {/* rotate the wrapper, not an ellipse: a circle is symmetric, so rotating it cannot
          distort the rim or stretch the segments */}
      <div className="absolute inset-0 transition-transform duration-[2600ms] ease-[cubic-bezier(0.15,0.85,0.2,1)]" style={{ transform: `rotate(${angle}deg)` }}>
        <div className="absolute inset-0 rounded-full border-4 border-white/15 bg-black/40 shadow-[0_0_60px_-18px_rgba(124,92,255,0.7)]" />
        <svg viewBox="0 0 200 200" className="h-full w-full">
          {segments.map((s, i) => {
            const a0 = (i * step * Math.PI) / 180;
            const a1 = ((i + 1) * step * Math.PI) / 180;
            const x0 = 100 + 98 * Math.sin(a0);
            const y0 = 100 - 98 * Math.cos(a0);
            const x1 = 100 + 98 * Math.sin(a1);
            const y1 = 100 - 98 * Math.cos(a1);
            // a single 1/54 wedge spans ~6.7°, so largeArcFlag stays 0
            return (
              <path
                key={i}
                d={`M100,100 L${x0.toFixed(2)},${y0.toFixed(2)} A98,98 0 0 1 ${x1.toFixed(2)},${y1.toFixed(2)} Z`}
                fill={WHEEL_COLORS[s.choice] ?? "#334155"}
                stroke="rgba(0,0,0,0.35)"
                strokeWidth={0.4}
              />
            );
          })}
        </svg>
      </div>
      <div className="pointer-events-none absolute inset-0 grid place-items-center">
        <div className="grid h-20 w-20 place-items-center rounded-full border border-white/20 bg-black/60 text-center">
          <span className="text-[10px] font-bold uppercase tracking-widest text-white/50">{th ? "วงล้อ" : "WHEEL"}</span>
        </div>
      </div>
      <div className="absolute -bottom-7 left-1/2 -translate-x-1/2 text-xs font-semibold text-white/45">
        {spinning ? (th ? "กำลังหมุน..." : "Spinning...") : segmentIndex === null ? "" : (th ? "หยุดที่" : "Stopped on")}
      </div>
    </div>
  );
}

function SlotsScene({ grid, spinning, th }: { grid: number[]; spinning: boolean; th: boolean }) {
  return (
    <div className="mx-auto w-full max-w-xl rounded-2xl border border-white/10 bg-black/45 p-3 sm:p-4">
      <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
        {Array.from({ length: 15 }, (_, i) => {
          const symbol = grid[i] ?? 0;
          return (
            <div
              key={i}
              className={cn(
                "grid aspect-square place-items-center rounded-xl border border-white/10 bg-gradient-to-b from-white/[0.07] to-white/[0.02] text-2xl sm:text-4xl",
                spinning && "animate-pulse",
              )}
            >
              {SLOT_SYMBOLS[symbol]?.glyph ?? "·"}
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-center text-xs text-white/40">{spinning ? (th ? "กำลังหมุนวงรีล..." : "Reels spinning...") : ""}</p>
    </div>
  );
}

export function NewGamesInstant({ game }: { game: InstantGameId }) {
  const { lang } = useI18n();
  const th = lang === "th";
  const meta = NEW_GAME_META[game];
  const { profile } = useAuth();
  const { demo } = usePlayMode();
  const demoWallet = useDemoWallet();
  const { wallet, setWallet } = useArcadeWallet(profile?.id ?? null);
  const { rows: history, reload: reloadHistory } = useRoundHistory(game, profile?.id ?? null);
  const [demoRows, setDemoRows] = useState<ArcadeHistoryRow[]>([]);

  const [cfg, setCfg] = useState<Config>(DEFAULT_CONFIG);
  const [cfgError, setCfgError] = useState(false);
  const [stakeText, setStakeText] = useState("100");
  const [crapsBet, setCrapsBet] = useState<CrapsBet>(1);
  const [picked, setPicked] = useState<number[]>([1]);
  const [busy, setBusy] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const [banner, setBanner] = useState<{ won: boolean; text: string; sub?: string } | null>(null);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ title: string; sub: string; won: boolean } | null>(null);

  const [dice, setDice] = useState<[number, number]>([3, 4]);
  const [rolls, setRolls] = useState<number[]>([]);
  const [slotGrid, setSlotGrid] = useState<number[]>([]);
  const [wheelIndex, setWheelIndex] = useState<number | null>(null);

  const { pending, loaded, save, clear } = usePending(game, profile?.id ?? null);
  const lock = useRef(false);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    let active = true;
    void supabase.rpc("tcg_eight_games_config").then(({ data, error: rpcError }) => {
      if (!active) return;
      if (rpcError || !data) setCfgError(true);
      else setCfg({ ...DEFAULT_CONFIG, ...(data as Partial<Config>) });
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  const enabled = cfg[`${game}_enabled` as const] ?? false;
  const maxStake = Math.min(cfg.max_stake, cfg[`${game}_max_stake` as const] ?? 10000);
  const min = Math.max(1, cfg.min_stake);
  const stake = Math.max(0, Math.floor(Number(stakeText) || 0));
  const isWheel = game === "crazytime" || game === "bigsix";
  const total = isWheel ? stake * picked.length : stake;
  const balance = demo ? demoWallet.balance : wallet;

  const canPlay =
    loaded &&
    !busy &&
    !spinning &&
    !pending &&
    stake >= min &&
    (isWheel ? picked.length > 0 && total <= maxStake : stake <= maxStake) &&
    (demo ? total <= demoWallet.balance : Boolean(profile) && (wallet === null || total <= wallet)) &&
    (demo || enabled);

  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };

  const settle = (args: { won: boolean; title: string; sub: string; payout: number; stakeValue: number; balanceAfter?: number; label: string }) => {
    setBanner({ won: args.won, text: args.title, sub: args.sub });
    setResult({ title: args.title, sub: args.sub, won: args.won });
    if (demo) {
      if (args.payout > 0) demoWallet.gain(args.payout);
      setDemoRows((rows) =>
        [
          { id: uid(), stake: args.stakeValue, payout: args.payout, net: args.payout - args.stakeValue, label: args.label, createdAt: new Date().toISOString() },
          ...rows,
        ].slice(0, 8),
      );
    } else {
      if (typeof args.balanceAfter === "number") setWallet(args.balanceAfter);
      void reloadHistory();
    }
  };

  const play = async () => {
    if (!canPlay || lock.current) return;
    lock.current = true;
    setBusy(true);
    setBanner(null);
    setResult(null);
    setError("");
    sfx.bet();

    const finish = (payload: Record<string, unknown>, stakeValue: number, balanceAfter?: number) => {
      const payout = Number(payload.payout_points ?? 0);
      const net = payout - stakeValue;
      const won = net > 0;
      if (game === "craps") {
        const rollsOut = (payload.rolls as number[]) ?? [];
        const outcome = String(payload.outcome ?? "");
        const title = outcome === "win" ? (th ? "ชนะ!" : "You win!") : outcome === "push" ? (th ? "เสมอ — คืนทุน" : "Push — stake back") : (th ? "แพ้" : "You lose");
        const sub = `${th ? "ผลรอบนี้" : "Rolls"} ${rollsOut.join(" · ")}`;
        setRolls(rollsOut);
        setDice((payload.faces as [number, number] | undefined) ?? facesOf(rollsOut[rollsOut.length - 1] ?? 7));
        settle({ won: outcome !== "lose", title, sub, payout, stakeValue, balanceAfter, label: `${th ? "คราปส์" : "Craps"} ${rollsOut.join("/")}` });
      } else if (game === "slots") {
        const grid = (payload.grid as number[]) ?? [];
        setSlotGrid(grid);
        const lines = Array.isArray(payload.paylines) ? (payload.paylines as unknown[]) : [];
        const title = won ? (th ? "ชนะ!" : "You win!") : th ? "ไม่มีเส้นตรง" : "No line hit";
        const sub = lines.length > 0 ? `+${fmt(payout)} ${th ? "พอยต์" : "points"}` : `${fmt(stakeValue)} ${th ? "พอยต์" : "points"}`;
        settle({ won, title, sub, payout, stakeValue, balanceAfter, label: `${th ? "สล็อต" : "Slots"} ${lines.length} ${th ? "เส้น" : "lines"}` });
      } else {
        const label = String(payload.label ?? "");
        const top = Number(payload.top_multiplier ?? 1);
        const bonus = payload.bonus_multiplier == null ? null : Number(payload.bonus_multiplier);
        const mult = bonus != null ? bonus * top : Number((Array.isArray(payload.bets) && payload.bets.length > 0 ? (payload.bets as { multiplier: number }[])[0]?.multiplier : 0) ?? 0);
        const title = won ? (th ? "ชนะ!" : "You win!") : th ? "ไม่ตรง" : "No match";
        const sub = `${label}${mult > 0 ? ` · ${mult.toFixed(2)}×` : ""}`;
        settle({ won, title, sub, payout, stakeValue, balanceAfter, label: `${th ? "วงล้อ" : "Wheel"} ${label}` });
      }
      if (payout > 0) sfx.win(won && payout >= stakeValue * 5);
      else sfx.land(false);
    };

    // ---- demo ----
    if (demo) {
      if (game === "craps") {
        const r = crapsRoll(Math.random, crapsBet);
        const last = r.rolls[r.rolls.length - 1] ?? 7;
        demoWallet.spend(stake);
        setSpinning(true);
        const interval = window.setInterval(() => {
          setDice([1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)]);
          sfx.spinTick();
        }, 120);
        later(() => {
          window.clearInterval(interval);
          setSpinning(false);
          finish({ rolls: r.rolls, outcome: r.outcome, payout_points: r.multiplier * stake, faces: facesOf(last) }, stake);
        }, 1200);
        return;
      }
      if (game === "slots") {
        demoWallet.spend(stake);
        setSpinning(true);
        setSlotGrid(Array.from({ length: 15 }, () => Math.floor(Math.random() * SLOT_SYMBOLS.length)));
        const interval = window.setInterval(() => {
          setSlotGrid(Array.from({ length: 15 }, () => Math.floor(Math.random() * SLOT_SYMBOLS.length)));
          sfx.spinTick();
        }, 90);
        later(() => {
          window.clearInterval(interval);
          const r = slotSpin(Math.random, stake);
          setSpinning(false);
          finish({ grid: r.grid, paylines: r.paylines, payout_points: r.payout }, stake);
        }, 1400);
        return;
      }
      const bets = picked.map((c) => ({ choice: c, points: stake }));
      demoWallet.spend(total);
      setSpinning(true);
      setWheelIndex(null);
      const r = wheelSpin(Math.random, game, bets);
      later(() => {
        setWheelIndex(r.segmentIndex);
        sfx.spinStart();
      }, 60);
      later(() => {
        setSpinning(false);
        finish(
          {
            label: r.segment.label,
            top_multiplier: r.topMultiplier,
            bonus_multiplier: r.bonusMultiplier,
            bets: r.payouts,
            payout_points: r.payout,
          },
          total,
        );
      }, 2900);
      return;
    }

    // ---- real ----
    if (!profile) return;
    const resuming = pending as Pending | null;
    const idem = resuming ? resuming.idem : uid();
    const payload: Record<string, unknown> =
      !resuming
        ? {
            p_game: game,
            ...(isWheel
              ? { p_bets: picked.map((c) => ({ c, p: stake })) }
              : { p_choice: game === "craps" ? crapsBet : 1, p_stake: stake }),
          }
        : resuming.payload;
    try {
      save({ user: profile.id, game, payload, idem });
    } catch {
      setError(th ? "บันทึกรายการเพื่อกู้คืนไม่ได้ จึงยังไม่ส่งเดิมพัน" : "Could not save recovery data; bet was not sent.");
      setBusy(false);
      lock.current = false;
      return;
    }
    const rpc = isWheel ? "tcg_eight_wheel_play" : "tcg_eight_play";
    const args = isWheel
      ? { p_game: game, p_bets: (payload.p_bets as { c: number; p: number }[]) ?? [], p_idem: idem, p_legal_confirmed: true }
      : {
          p_game: game,
          p_choice: (payload.p_choice as number) ?? 1,
          p_stake: (payload.p_stake as number) ?? stake,
          p_idem: idem,
          p_legal_confirmed: true,
        };
    let { data, error: rpcError } = await supabase.rpc(rpc, args);
    if (rpcError && /LEGAL_CONFIRMATION_REQUIRED/.test(rpcError.message ?? "")) {
      ({ data, error: rpcError } = await supabase.rpc(rpc, { ...args, p_legal_confirmed: true }));
    }
    if (rpcError || !data) {
      const message = rpcError?.message ?? "";
      if (isDefinitive(message)) {
        clear();
        setError(th ? `เดิมพันไม่สำเร็จ (${arcadeError(rpcError, th)})` : `Bet rejected (${arcadeError(rpcError, th)})`);
      } else {
        setError(th ? "ยังยืนยันผลไม่ได้ กรุณากดตรวจสอบรายการเดิมอีกครั้ง" : "Result not confirmed. Retry the pending request.");
      }
      sfx.error();
      setBusy(false);
      lock.current = false;
      return;
    }
    clear();
    const payload2 = data as { payout_points: number; balance?: number };
    const stakeValue = isWheel ? total : stake;
    if (game === "craps") {
      setSpinning(true);
      const interval = window.setInterval(() => {
        setDice([1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)]);
        sfx.spinTick();
      }, 120);
      later(() => {
        window.clearInterval(interval);
        setSpinning(false);
        finish(data as Record<string, unknown>, stakeValue, payload2.balance);
      }, 1200);
    } else if (game === "slots") {
      setSpinning(true);
      setSlotGrid(Array.from({ length: 15 }, () => Math.floor(Math.random() * SLOT_SYMBOLS.length)));
      const interval = window.setInterval(() => {
        setSlotGrid(Array.from({ length: 15 }, () => Math.floor(Math.random() * SLOT_SYMBOLS.length)));
        sfx.spinTick();
      }, 90);
      later(() => {
        window.clearInterval(interval);
        setSpinning(false);
        finish(data as Record<string, unknown>, stakeValue, payload2.balance);
      }, 1400);
    } else {
      setSpinning(true);
      setWheelIndex(null);
      later(() => {
        const d = data as { segment?: number };
        setWheelIndex(typeof d.segment === "number" ? d.segment - 1 : null);
        sfx.spinStart();
      }, 60);
      later(() => {
        setSpinning(false);
        finish(data as Record<string, unknown>, stakeValue, payload2.balance);
      }, 2900);
    }
    setBusy(false);
    lock.current = false;
  };

  const table = game === "crazytime" ? CRAZY_TIME : BIG_SIX;
  const title = th ? meta.title[0] : meta.title[1];

  return (
    <ArcadeLayout
      title={title}
      sub={th ? meta.sub[0] : meta.sub[1]}
      playModeDisabled={busy || spinning}
      stage={
        <div className="relative flex min-h-[26rem] flex-col items-center justify-center gap-6 overflow-hidden px-4 py-8 sm:px-8">
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "radial-gradient(ellipse 80% 60% at 50% 0%, rgba(124,92,255,0.20), transparent 60%), radial-gradient(circle at 50% 115%, rgba(245,194,75,0.10), transparent 55%)",
            }}
          />
          <ResultBanner mobileLast won={banner ? banner.won : null} text={banner?.text ?? ""} sub={banner?.sub} />
          <style>{`@keyframes dice-shake { 0%,100% { transform: rotate(-6deg); } 50% { transform: rotate(6deg); } }`}</style>

          {game === "craps" && (
            <div className="relative flex flex-col items-center gap-5">
              <div className="flex items-center gap-4">
                <DiceFace value={dice[0]} rolling={spinning} />
                <DiceFace value={dice[1]} rolling={spinning} />
              </div>
              <div className="flex items-center gap-2 text-sm font-semibold text-white/60">
                <Dices className="h-4 w-4 text-amber-300" />
                {rolls.length === 0 ? (
                  th ? "เลือกฝั่งแล้ววางเดิมพัน" : "Pick a side and place your bet"
                ) : (
                  <span className="font-mono tabular-nums text-white/80">{rolls.join(" · ")}</span>
                )}
              </div>
            </div>
          )}

          {game === "slots" && <SlotsScene grid={slotGrid} spinning={spinning} th={th} />}

          {isWheel && <WheelScene segments={table.segments} spinning={spinning} segmentIndex={wheelIndex} th={th} />}

          <div role="status" aria-live="polite" className="relative min-h-16 text-center">
            {result ? (
              <div>
                <p className="text-xs uppercase tracking-widest text-white/40">{th ? "ผลรอบล่าสุด" : "Latest result"}</p>
                <p className={cn("mt-1 font-display text-xl font-black", result.won ? "text-emerald-300" : "text-white/70")}>{result.title}</p>
                <p className="mt-1 text-sm text-white/55">{result.sub}</p>
              </div>
            ) : (
              <p className="pt-4 text-sm text-white/40">{th ? "เลือกเดิมพันแล้วเริ่มเล่นเพื่อดูผล" : "Place a bet and play to see the result."}</p>
            )}
          </div>
        </div>
      }
      panel={
        <>
          <Card className="flex flex-col gap-3 p-4">
            <BalanceLine balance={busy || spinning ? null : balance} demo={demo} th={th} />
            <StakeAmountInput
              value={stakeText}
              onChange={setStakeText}
              th={th}
              min={min}
              max={isWheel ? Math.max(min, Math.floor(maxStake / Math.max(1, picked.length))) : maxStake}
              disabled={busy || spinning || !!pending}
              label={isWheel ? (th ? "เดิมพันต่อช่อง" : "Stake per spot") : th ? "จำนวนเดิมพัน" : "Stake amount"}
            />
            {isWheel && (
              <div className="text-xs text-white/45">
                {th ? `รวม ${fmt(total)} พอยต์ · ${picked.length} ช่อง` : `${fmt(total)} pts total · ${picked.length} spots`}
              </div>
            )}
            {game === "craps" && (
              <div className="grid grid-cols-2 gap-2">
                {([1, 2] as CrapsBet[]).map((b) => (
                  <button
                    key={b}
                    type="button"
                    disabled={busy || spinning || !!pending}
                    aria-pressed={crapsBet === b}
                    onClick={() => {
                      sfx.select();
                      setCrapsBet(b);
                    }}
                    className={cn(
                      "rounded-xl border px-3 py-2.5 text-sm font-bold transition disabled:opacity-50",
                      crapsBet === b ? "border-amber-300 bg-amber-300/15 text-amber-100" : "border-white/10 bg-white/[0.04] text-white/60 hover:text-white",
                    )}
                  >
                    {b === 1 ? (th ? "ผ่าน" : "Pass line") : th ? "ไม่ผ่าน" : "Don't pass"}
                  </button>
                ))}
              </div>
            )}
            {isWheel && (
              <div className="grid grid-cols-4 gap-1.5">
                {table.choices.map((c) => {
                  const active = picked.includes(c.choice);
                  return (
                    <button
                      key={c.choice}
                      type="button"
                      disabled={busy || spinning || !!pending}
                      aria-pressed={active}
                      onClick={() => {
                        sfx.select();
                        setPicked((prev) => (active ? prev.filter((x) => x !== c.choice) : [...prev, c.choice].sort((a, b) => a - b)));
                      }}
                      className={cn(
                        "rounded-xl border px-2 py-2 text-xs font-black transition disabled:opacity-50",
                        active ? "text-white" : "border-white/10 bg-white/[0.04] text-white/55 hover:text-white",
                      )}
                      style={active ? { borderColor: WHEEL_COLORS[c.choice], background: `${WHEEL_COLORS[c.choice]}33` } : undefined}
                    >
                      {c.label}
                    </button>
                  );
                })}
              </div>
            )}
            {!demo && !profile ? (
              <p className="rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2.5 text-center text-sm text-white/55">
                {th ? "เข้าสู่ระบบเพื่อเล่นด้วยพอยต์จริง หรือสลับเป็นโหมดทดลอง" : "Sign in to play for real points, or switch to demo mode"}
              </p>
            ) : (
              <Button size="lg" className="w-full" onClick={() => void play()} disabled={!canPlay} loading={busy || spinning}>
                {pending ? th ? "ตรวจสอบรายการเดิม" : "Retry pending round" : spinning ? (th ? "กำลังเล่น..." : "Playing...") : th ? "ยืนยันเดิมพัน" : "Place bet"}
              </Button>
            )}
            {!demo && !enabled && !pending && (
              <p className="text-xs text-amber-200">
                {cfgError ? th ? "โหลดการตั้งค่าไม่สำเร็จ เดิมพันจริงปิดอยู่" : "Configuration unavailable; real play is disabled." : th ? "เกมเงินจริงยังไม่เปิดให้บริการ" : "Real play is not yet available."}
              </p>
            )}
            {pending && (
              <p role="alert" className="text-xs text-amber-200">
                {th ? "มีรายการค้าง กรุณาใช้โหมดเล่นจริงเพื่อตรวจสอบรายการเดิม" : "A round is pending — switch to real mode to retry the same request."}
              </p>
            )}
            {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
            <ConfigWarning show={cfgError} th={th} />
          </Card>
          <ArcadeHistory rows={spinning ? (demo ? demoRows.slice(1) : []) : demo ? demoRows : history} th={th} />
        </>
      }
      mobileBar={
        <MobilePlayBar
          label={th ? "เดิมพัน" : "Stake"}
          value={`${fmt(total)} pts`}
          actionLabel={pending ? (th ? "ตรวจสอบรายการเดิม" : "Retry") : spinning ? (th ? "กำลังเล่น..." : "Playing...") : th ? "เริ่มเล่น" : "Play"}
          onAction={() => void play()}
          disabled={!canPlay}
          loading={busy || spinning}
        />
      }
    />
  );
}

/** Split a two-dice total into two drawn faces (any split is equally true visually). */
function facesOf(total: number): [number, number] {
  const first = Math.min(6, Math.max(1, total - 1));
  return [first, Math.min(6, Math.max(1, total - first))];
}
