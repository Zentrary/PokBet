"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Coins, Hand, MousePointerClick } from "lucide-react";
import {
  ArcadeHistory,
  ArcadeLayout,
  BalanceLine,
  MobileBarButton,
  MobilePlayBar,
  arcadeError,
  scrollToGameStage,
  useArcadeWallet,
} from "@/components/arcade-ui";
import { CoinSplash, ChipStack, LampCone, RoomGlow, TableStatus } from "@/components/games/casino/stage";
import { useAuth, useToast } from "@/components/providers";
import { StakeAmountInput } from "@/components/stake-amount-input";
import { Button, Card } from "@/components/ui";
import { useDemoWallet, usePlayMode } from "@/lib/demo";
import { useI18n } from "@/lib/i18n";
import { sfx, tableSfx } from "@/lib/sound";
import { supabase } from "@/lib/supabase";
import { useCasinoConfig } from "@/lib/use-casino-config";
import { useRoundHistory, type RoundRow } from "@/lib/use-game-config";
import {
  SHELL_CUPS,
  SHELL_SWAPS,
  buildShuffle,
  mulberry32,
  shellMultiplier,
  shellPayout,
} from "@/lib/shell";
import { cn, fmt, uid } from "@/lib/utils";

/**
 * ถ้วยสลับ (Shell shuffle) — a first-person table, three brass cups and one red ball.
 *
 * The round reads like the real fairground trick, in three beats:
 *
 *   1. the player presses Play and the stake is committed,
 *   2. the dealer lifts all three cups so the red ball is visible under the middle one,
 *      then drops the cups over the felt and shuffles them fast (the ball is hidden for
 *      the whole shuffle, so nobody can track it),
 *   3. the player picks a cup. Correct cup = win, wrong cup = lose.
 *
 * Only the pick is sent to `tcg_shell_play`. The server decides the winning slot with
 * its own draw at that moment, so the pre-pick shuffle on screen is pure theatre — it
 * carries no information the player (or a modified client) could use, and the stake is
 * settled at pick time against the server's result. That keeps the odds honest on both
 * ends without a second pending-round table to babysit abandoned rounds.
 */

type Phase = "idle" | "reveal" | "close" | "shuffle" | "pick" | "settle";

type ShellPayload = {
  ball: number;
  won: boolean;
  payout_points: number;
  balance?: number;
};

/** Fast, but still readable as a shuffle — the ball is hidden, so speed is not a giveaway. */
const SWAP_MS = 190;
/** Cup centres across the table, in % of the scene width. */
const CUP_X = [20, 50, 80];

/** Deterministic bokeh so the room never flickers between renders. */
const BOKEH = [
  { x: 12, y: 14, s: 20, o: 0.45 },
  { x: 21, y: 27, s: 12, o: 0.32 },
  { x: 33, y: 11, s: 9, o: 0.26 },
  { x: 67, y: 13, s: 11, o: 0.3 },
  { x: 78, y: 24, s: 17, o: 0.4 },
  { x: 89, y: 9, s: 8, o: 0.24 },
  { x: 47, y: 8, s: 7, o: 0.2 },
];

/**
 * Demo-only dealer randomness. Kept at module scope so a component render never touches
 * impure globals (the React compiler's purity rule), and so both demo branches draw from
 * the same helpers the maths tests already use.
 */
function demoShuffle() {
  return buildShuffle(mulberry32((Date.now() ^ 0x9e3779b9) >>> 0), SHELL_SWAPS);
}

function demoBallSlot() {
  return 1 + Math.floor(Math.random() * SHELL_CUPS);
}

const reducedMotion = () =>
  typeof window !== "undefined" && (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);

export function ShellGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile } = useAuth();
  const { push } = useToast();
  const { config, loading: configLoading } = useCasinoConfig();
  const { demo } = usePlayMode();
  const demoWallet = useDemoWallet();
  const { wallet, setWallet } = useArcadeWallet(profile?.id ?? null);
  const { rows: realHistory, reload: reloadHistory } = useRoundHistory("shell", profile?.id ?? null);
  const [demoRounds, setDemoRounds] = useState<RoundRow[]>([]);

  const minBet = Number(config.shell_min_bet || 10);
  const maxBet = Number(config.shell_max_bet || 25_000);
  const payoutPercent = Number(config.shell_payout_percent ?? 285);
  const mult = shellMultiplier(payoutPercent);

  const [pointsText, setPointsText] = useState(String(minBet));
  const [phase, setPhase] = useState<Phase>("idle");
  /** cup index sitting in each slot: order[slot] = cup */
  const [order, setOrder] = useState<number[]>([0, 1, 2]);
  const [moving, setMoving] = useState<{ cups: number[]; front: number }>({ cups: [], front: -1 });
  /** cup indices currently lifted off the felt (all three on the reveal, then the picked one) */
  const [raised, setRaised] = useState<number[]>([]);
  const [ballCup, setBallCup] = useState<number | null>(null);
  const [ballVisible, setBallVisible] = useState(false);
  /** the slot (1..3) the player tapped this round */
  const [pick, setPick] = useState<number | null>(null);
  /** stake locked in when Play was pressed */
  const [stake, setStake] = useState<number | null>(null);
  const [banner, setBanner] = useState<{ won: boolean; text: string; sub?: string } | null>(null);
  const [splash, setSplash] = useState(0);
  const [hoverCup, setHoverCup] = useState<number | null>(null);

  const timers = useRef<number[]>([]);
  const busy = useRef(false);
  const operationKey = useRef<string | null>(null);
  const sceneRef = useRef<HTMLDivElement>(null);

  const clearTimers = useCallback(() => {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
  }, []);
  const later = useCallback((ms: number, fn: () => void) => {
    timers.current.push(window.setTimeout(fn, ms));
  }, []);
  useEffect(() => clearTimers, [clearTimers]);

  const points = Math.max(0, Math.floor(Number(pointsText) || 0));
  const balance = demo ? demoWallet.balance : wallet;
  const playing = phase !== "idle";
  const picking = phase === "pick";
  const canStart =
    config.shell_enabled &&
    !configLoading &&
    !playing &&
    points >= minBet &&
    points <= maxBet &&
    (demo ? points <= demoWallet.balance : Boolean(profile) && (wallet === null || points <= wallet));

  /* The stake is committed when Play is pressed, but the wallet only moves when the
     round settles. Show the committed stake straight away so the balance line tells the
     truth while the cups are in the air. */
  const stakeCommitted =
    typeof balance === "number" &&
    stake !== null &&
    phase !== "idle" &&
    phase !== "settle" &&
    // demo points are already spent the moment the cup is tapped, so stop subtracting then
    !(demo && pick !== null);
  const shownBalance = stakeCommitted && typeof balance === "number" ? Math.max(0, balance - (stake ?? 0)) : balance;

  const resetTable = () => {
    clearTimers();
    busy.current = false;
    operationKey.current = null;
    setRaised([]);
    setBallVisible(false);
    setBallCup(null);
    setPick(null);
    setStake(null);
    setMoving({ cups: [], front: -1 });
    setOrder([0, 1, 2]);
    setPhase("idle");
  };

  const runShuffle = (reduced: boolean) => {
    const swaps = demoShuffle();
    const step = reduced ? 70 : SWAP_MS;
    swaps.forEach((swap, i) => {
      later(i * step, () => {
        setMoving({ cups: [swap.a, swap.b], front: i % 2 === 0 ? swap.a : swap.b });
        if (!reduced) tableSfx.cupSlide(i);
        setOrder((prev) => {
          const next = [...prev];
          [next[swap.a], next[swap.b]] = [next[swap.b], next[swap.a]];
          return next;
        });
      });
    });
    later(swaps.length * step + (reduced ? 140 : 280), () => {
      setMoving({ cups: [], front: -1 });
      setPhase("pick");
      sfx.select();
    });
  };

  const startRound = () => {
    if (!canStart) return;
    clearTimers();
    const reduced = reducedMotion();
    const stakeValue = points;
    busy.current = false;
    operationKey.current = null;
    setBanner(null);
    setPick(null);
    setStake(stakeValue);
    setMoving({ cups: [], front: -1 });
    setOrder([0, 1, 2]);
    setBallCup(1); // the red ball starts under the middle cup
    setBallVisible(true);
    setRaised([0, 1, 2]); // the dealer opens all three cups
    setPhase("reveal");
    sfx.bet();
    tableSfx.cupReveal();
    scrollToGameStage();

    later(reduced ? 950 : 1450, () => {
      // the cups come down over the felt: the ball disappears behind them
      setRaised([]);
      setPhase("close");
      tableSfx.cupSlide(2);
      later(reduced ? 170 : 460, () => {
        setBallVisible(false);
        setPhase("shuffle");
        runShuffle(reduced);
      });
    });
  };

  const settle = (
    pickedSlot: number,
    ballSlot: number,
    won: boolean,
    payout: number,
    stakeValue: number,
    balanceAfter: number | undefined,
    demoRound: boolean,
  ) => {
    const finalOrder = order;
    const pickedCup = finalOrder[pickedSlot - 1] ?? 0;
    const ballCupIndex = finalOrder[ballSlot - 1] ?? 0;

    setBallCup(ballCupIndex);
    setBallVisible(won);
    setRaised([pickedCup]);
    setPhase("settle");
    tableSfx.cupReveal();

    if (!won) {
      // show where the ball actually was, a beat after the empty picked cup
      later(520, () => {
        setRaised((prev) => (prev.includes(ballCupIndex) ? prev : [...prev, ballCupIndex]));
        setBallVisible(true);
        tableSfx.cupReveal();
      });
    }

    later(won ? 340 : 920, () => {
      if (won) {
        sfx.win();
        setSplash((n) => n + 1);
        setBanner({
          won: true,
          text: th ? "ถ้วยนี้! เจอลูกบอล" : "You found the ball!",
          sub: `+${fmt(payout - stakeValue)} ${th ? "พอยต์" : "points"}`,
        });
      } else {
        sfx.lose();
        setBanner({
          won: false,
          text: th ? `ลูกบอลอยู่ถ้วย ${ballSlot}` : `The ball was in cup ${ballSlot}`,
          sub: `−${fmt(stakeValue)} ${th ? "พอยต์" : "points"}`,
        });
      }
      busy.current = false;
      operationKey.current = null;

      if (demoRound) {
        if (payout > 0) demoWallet.gain(payout);
        setDemoRounds((rows) =>
          [
            {
              created_at: new Date().toISOString(),
              won,
              stake_value: stakeValue,
              payout_value: payout,
              detail: { ball: ballSlot, pick: pickedSlot },
            } as RoundRow,
            ...rows,
          ].slice(0, 8),
        );
      } else {
        if (typeof balanceAfter === "number") setWallet(balanceAfter);
        void reloadHistory();
      }
      later(won ? 2500 : 2900, resetTable);
    });
  };

  const choose = async (slot: number) => {
    if (phase !== "pick" || busy.current) return;
    const stakeValue = stake ?? points;
    if (!stakeValue) return;
    busy.current = true;
    setPick(slot);
    sfx.click();
    tableSfx.cupSlide(0);

    if (demo) {
      demoWallet.spend(stakeValue);
      const ballSlot = demoBallSlot();
      const won = ballSlot === slot;
      const payout = won ? shellPayout(stakeValue, payoutPercent) : 0;
      later(320, () => settle(slot, ballSlot, won, payout, stakeValue, undefined, true));
      return;
    }

    const idem = operationKey.current ?? uid();
    operationKey.current = idem;
    const { data, error } = await supabase.rpc("tcg_shell_play", {
      p_pick: slot,
      p_points: stakeValue,
      p_idem: idem,
      p_legal: true,
    });
    if (error) {
      busy.current = false;
      operationKey.current = null;
      setPick(null);
      push(arcadeError(error, th), "error");
      sfx.error();
      return;
    }
    const payload = data as ShellPayload;
    settle(
      slot,
      Number(payload.ball ?? slot),
      Boolean(payload.won),
      Number(payload.payout_points ?? 0),
      stakeValue,
      payload.balance,
      false,
    );
  };

  /* ---------------- copy ---------------- */

  const steps = th ? ["เดิมพัน", "สลับ", "เลือก"] : ["Bet", "Shuffle", "Pick"];
  const activeStep = phase === "idle" ? 0 : picking || phase === "settle" ? 2 : 1;

  const statusLabel = playing
    ? phase === "settle"
      ? th
        ? "เปิดถ้วย"
        : "Reveal"
      : phase === "shuffle" || phase === "close"
        ? th
          ? "กำลังสลับ"
          : "Shuffling"
        : picking
          ? th
            ? "เลือกถ้วย"
            : "Pick a cup"
          : th
            ? "กำลังเล่น"
            : "In play"
    : banner
      ? banner.won
        ? th
          ? "ชนะ"
          : "Won"
        : th
          ? "แพ้"
          : "Lost"
      : th
        ? "พร้อมเล่น"
        : "Ready";

  const chip = banner
    ? { tone: banner.won ? "won" : "lost", text: banner.text, sub: banner.sub }
    : phase === "reveal"
      ? {
          tone: "gold",
          text: th ? "ลูกบอลสีแดงอยู่ใต้ถ้วยกลาง" : "The red ball is under the middle cup",
        }
      : phase === "close"
        ? { tone: "play", text: th ? "ปิดถ้วย…" : "Cups coming down…" }
        : phase === "shuffle"
          ? { tone: "play", text: th ? "สลับถ้วยเร็ว…" : "Fast shuffle…" }
          : picking
            ? {
                tone: "gold",
                text: th ? "เลือกถ้วยที่มีลูกบอล" : "Pick the cup with the ball",
              }
            : phase === "settle"
              ? { tone: "play", text: th ? "เปิดถ้วย…" : "Opening the cup…" }
              : {
                  tone: "idle",
                  text: th ? "กดเล่น · ลูกบอลสีแดง 1 ลูก ใต้ 3 ถ้วย" : "Press play · one red ball, three cups",
                };

  /* ---------------- scene ---------------- */

  const scene = (
    <div
      ref={sceneRef}
      className="relative mx-auto aspect-[4/5] w-full overflow-hidden rounded-[1.1rem] border border-[#e0b268]/20 shadow-[inset_0_0_70px_rgba(0,0,0,0.72),0_24px_50px_-30px_#000] sm:aspect-[16/11]"
      style={{ touchAction: "manipulation" }}
      onPointerMove={(e) => {
        const el = sceneRef.current;
        if (!el || e.pointerType !== "mouse") return;
        const r = el.getBoundingClientRect();
        el.style.setProperty("--px", (((e.clientX - r.left) / r.width - 0.5) * 2).toFixed(3));
        el.style.setProperty("--py", (((e.clientY - r.top) / r.height - 0.5) * 2).toFixed(3));
      }}
      onPointerLeave={() => {
        const el = sceneRef.current;
        if (!el) return;
        el.style.setProperty("--px", "0");
        el.style.setProperty("--py", "0");
      }}
    >
      {/* ── room behind the table ───────────────────────────────────────── */}
      <div
        aria-hidden
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(120% 80% at 50% -12%, #33203a 0%, #1d1224 42%, #0c0710 78%, #060407 100%)",
        }}
      />
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          className="absolute left-1/2 top-[-14%] h-[46%] w-[62%] -translate-x-1/2 rounded-[50%]"
          style={{
            background:
              "radial-gradient(ellipse at 50% 45%, rgba(255,216,158,0.38) 0%, rgba(255,182,112,0.12) 44%, transparent 72%)",
            filter: "blur(9px)",
            transform: "translate3d(calc(-50% + var(--px, 0) * -5px), calc(var(--py, 0) * -4px), 0)",
          }}
        />
        {/* velvet drapes on both wings */}
        <div
          className="absolute inset-y-0 left-0 w-[17%]"
          style={{
            background:
              "repeating-linear-gradient(96deg, rgba(134,44,70,0.55) 0 9px, rgba(44,12,24,0.78) 9px 21px)",
            boxShadow: "inset -22px 0 34px -14px rgba(0,0,0,0.85)",
          }}
        />
        <div
          className="absolute inset-y-0 right-0 w-[17%]"
          style={{
            background:
              "repeating-linear-gradient(84deg, rgba(134,44,70,0.55) 0 9px, rgba(44,12,24,0.78) 9px 21px)",
            boxShadow: "inset 22px 0 34px -14px rgba(0,0,0,0.85)",
          }}
        />
        {/* the lamp's beam falling through the smoke of the room onto the felt */}
        <div
          className="absolute left-1/2 top-0 h-[74%] w-[78%] -translate-x-1/2"
          style={{
            clipPath: "polygon(43% 0%, 57% 0%, 100% 100%, 0% 100%)",
            background:
              "linear-gradient(180deg, rgba(255,228,176,0.20) 0%, rgba(255,214,160,0.07) 44%, rgba(255,200,140,0.02) 74%, transparent 100%)",
            filter: "blur(5px)",
          }}
        />
        {BOKEH.map((b) => (
          <span
            key={`${b.x}-${b.y}`}
            className="absolute rounded-full"
            style={{
              left: `${b.x}%`,
              top: `${b.y}%`,
              width: b.s,
              height: b.s,
              opacity: b.o,
              background: "radial-gradient(circle, rgba(255,222,166,0.85), rgba(255,190,120,0.15) 62%, transparent 72%)",
              filter: "blur(1.5px)",
            }}
          />
        ))}
        <div
          className="absolute inset-x-0 top-[30%] h-[26%]"
          style={{ background: "radial-gradient(58% 70% at 50% 40%, rgba(255,196,140,0.12), transparent 72%)" }}
        />
      </div>

      {/* ── the table ───────────────────────────────────────────────────── */}
      <div
        className="absolute inset-0"
        style={{
          transform:
            "translate3d(calc(var(--px, 0) * 2.5px), calc(var(--py, 0) * 1.5px), 0)",
        }}
      >
        {/* far edge rail */}
        <div
          aria-hidden
          className="absolute bottom-[54%] left-1/2 h-[2.6%] w-[86%] -translate-x-1/2 rounded-[50%]"
          style={{
            background: "linear-gradient(180deg, #9a6a3c 0%, #5a3418 48%, #2a1609 100%)",
            boxShadow: "0 10px 20px -4px rgba(0,0,0,0.7), inset 0 1px 0 rgba(255,214,150,0.4)",
          }}
        />

        {/* felt */}
        <div
          aria-hidden
          className="absolute inset-x-0 bottom-0 h-[54.5%] overflow-hidden"
          style={{
            clipPath: "polygon(7% 0%, 93% 0%, 100% 100%, 0% 100%)",
            background:
              "radial-gradient(130% 95% at 50% 0%, #6a2a63 0%, #4a1a47 34%, #33122f 66%, #1c0a1c 100%)",
          }}
        >
          <div
            className="absolute inset-0"
            style={{
              background:
                "repeating-linear-gradient(112deg, rgba(255,255,255,0.035) 0 1.5px, rgba(0,0,0,0.055) 1.5px 4px)",
            }}
          />
          {/* the pool of lamp light on the felt */}
          <div
            className="absolute inset-x-0 top-0 h-[86%]"
            style={{
              background:
                "radial-gradient(62% 76% at 50% 6%, rgba(255,232,182,0.30) 0%, rgba(255,198,140,0.10) 46%, transparent 74%)",
            }}
          />
          {/* the gold inlay ring the cups are shuffled inside */}
          <div
            className="absolute left-1/2 bottom-[38%] h-[44%] w-[72%] -translate-x-1/2 rounded-[50%] border border-[#f0c987]/25"
            style={{ boxShadow: "inset 0 0 44px rgba(0,0,0,0.25)" }}
          />
          <div className="absolute left-1/2 bottom-[41%] h-[38%] w-[64%] -translate-x-1/2 rounded-[50%] border border-[#f0c987]/12" />
          {/* near felt shading, so the table reads as receding */}
          <div
            className="absolute inset-x-0 bottom-0 h-[46%]"
            style={{ background: "linear-gradient(0deg, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.18) 42%, transparent 100%)" }}
          />
        </div>

        {/* the cups */}
        <div className="absolute inset-x-0 bottom-[21%] z-20 h-[36%]">
          {[0, 1, 2].map((cup) => {
            const slot = order.indexOf(cup);
            const isMoving = moving.cups.includes(cup);
            const isFront = moving.front === cup;
            const isRaised = raised.includes(cup);
            const isBall = ballCup === cup;
            const isPicked = pick !== null && order[pick - 1] === cup;
            const lit = picking && hoverCup === cup;
            return (
              <div
                key={cup}
                className="absolute bottom-0 w-[25%] max-w-[9.5rem] -translate-x-1/2 sm:w-[20%]"
                style={{
                  left: `${CUP_X[slot] ?? 50}%`,
                  zIndex: isRaised || isPicked ? 26 : isFront ? 24 : isMoving ? 22 : 20,
                  transition: `left ${isMoving ? SWAP_MS - 15 : 420}ms cubic-bezier(0.45,0.05,0.55,0.95)`,
                }}
              >
                {/* contact shadow stays on the felt while the cup lifts */}
                <span
                  aria-hidden
                  className="absolute inset-x-[10%] bottom-[0.5%] h-[7%] rounded-[50%] bg-black/60 blur-[3px]"
                  style={{
                    opacity: isRaised ? 0.45 : 0.9,
                    transform: `scale(${isRaised ? 0.82 : isMoving ? 1.06 : 1})`,
                    transition: "transform 320ms ease, opacity 320ms ease",
                  }}
                />
                {/* the red ball, on the felt, painted behind the cup */}
                <span
                  aria-hidden
                  className="absolute left-1/2 bottom-[4%] z-0 block w-[36%] -translate-x-1/2"
                  style={{
                    opacity: isBall && ballVisible ? 1 : 0,
                    transform: `translateX(-50%) scale(${isBall && ballVisible ? 1 : 0.72})`,
                    transition: "opacity 160ms ease, transform 300ms cubic-bezier(0.22,1.4,0.4,1)",
                  }}
                >
                  <span
                    className="block aspect-square w-full rounded-full"
                    style={{
                      background:
                        "radial-gradient(circle at 34% 26%, #ff9d94 0%, #ef3f3f 34%, #c01818 64%, #6d0505 100%)",
                      boxShadow:
                        "0 0 20px 3px rgba(255,74,74,0.55), inset -2px -3px 7px rgba(0,0,0,0.5), inset 2px 2px 5px rgba(255,255,255,0.28)",
                    }}
                  />
                  <span
                    className="absolute left-[24%] top-[20%] h-[22%] w-[22%] rounded-full bg-white/85 blur-[1px]"
                    aria-hidden
                  />
                </span>

                <button
                  type="button"
                  disabled={!picking}
                  onClick={() => choose(slot + 1)}
                  onPointerEnter={() => setHoverCup(cup)}
                  onPointerLeave={() => setHoverCup((c) => (c === cup ? null : c))}
                  aria-label={
                    th
                      ? `ถ้วยที่ ${slot + 1}${isBall && ballVisible ? " · มีลูกบอล" : ""}`
                      : `Cup ${slot + 1}${isBall && ballVisible ? " · holds the ball" : ""}`
                  }
                  aria-pressed={isPicked}
                  className={cn(
                    "group relative z-10 block aspect-[120/156] w-full origin-bottom transition-[transform,filter] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166]/80",
                    picking ? "cursor-pointer" : "cursor-default",
                  )}
                  style={{
                    transform: isRaised
                      ? "translateY(-30%) rotate(-6deg)"
                      : isMoving
                        ? "translateY(-9%)"
                        : lit || isPicked
                          ? "translateY(-3%)"
                          : "none",
                    filter: isPicked
                      ? "drop-shadow(0 0 18px rgba(255,209,102,0.75))"
                      : lit
                        ? "drop-shadow(0 0 14px rgba(255,209,102,0.5))"
                        : undefined,
                    transition: `transform ${isMoving ? SWAP_MS - 15 : 380}ms cubic-bezier(0.3,1.15,0.45,1)`,
                  }}
                >
                  <CupArt glow={lit || isPicked} bob={picking && !isPicked && !lit} />
                  {isPicked && (
                    <span
                      aria-hidden
                      className="pointer-events-none absolute inset-x-0 bottom-full mb-1 flex justify-center"
                    >
                      <span className="rounded-full border border-[#ffd166]/70 bg-[#2c1c06]/90 px-2 py-[1px] text-[9px] font-black uppercase tracking-[0.12em] text-[#ffe6a6] shadow-[0_4px_10px_rgba(0,0,0,0.6)]">
                        {th ? "ที่เลือก" : "Yours"}
                      </span>
                    </span>
                  )}
                </button>

                {/* tap affordance on the felt while the table is waiting for a pick */}
                {picking && (
                  <>
                    <span
                      aria-hidden
                      className="pointer-events-none absolute inset-x-[6%] bottom-[-3%] h-[13%] rounded-[50%]"
                      style={{
                        background:
                          "radial-gradient(ellipse at center, rgba(255,209,102,0.5) 0%, rgba(255,209,102,0.18) 52%, transparent 76%)",
                        animation: "shell-pick-pulse 1.7s ease-in-out infinite",
                      }}
                    />
                    <span
                      aria-hidden
                      className="pointer-events-none absolute inset-x-[10%] bottom-[-2%] h-[9%] rounded-[50%] border border-[#ffd166]/55"
                      style={{ animation: "shell-pick-pulse 1.7s ease-in-out infinite" }}
                    />
                  </>
                )}

              </div>
            );
          })}
        </div>

        {/* your stake, pushed out on the felt as chips */}
        {stake !== null && (
          <div className="pointer-events-none absolute bottom-[11%] left-[4%] z-20 flex flex-col items-start gap-1">
            <span className="rounded-full border border-[#ffd166]/30 bg-black/45 px-2 py-[1px] font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-[#ffe0a3]">
              {th ? "เดิมพัน" : "Stake"} {fmt(stake)}
            </span>
            <ChipStack amount={stake} size={20} max={4} />
          </div>
        )}

        {/* the front rail: closest thing to the camera, so it laps over the felt */}
        <div
          aria-hidden
          className="absolute inset-x-[-4%] bottom-0 z-30 h-[10.5%]"
          style={{
            borderTopLeftRadius: "44% 22%",
            borderTopRightRadius: "44% 22%",
            background:
              "linear-gradient(180deg, #b07a42 0%, #8a5628 16%, #61371a 48%, #3a1e0d 78%, #201006 100%)",
            boxShadow:
              "0 -12px 26px -8px rgba(0,0,0,0.75), inset 0 2px 0 rgba(255,224,168,0.45), inset 0 -10px 18px rgba(0,0,0,0.6)",
          }}
        >
          <span
            className="absolute inset-x-[8%] top-[26%] h-[2px] rounded-full"
            style={{ background: "linear-gradient(90deg, transparent, rgba(255,226,175,0.5), transparent)" }}
          />
        </div>

        {/* instruction / result chip */}
        <div className="pointer-events-none absolute inset-x-0 top-[3.5%] z-40 flex justify-center px-3">
          <div
            role="status"
            aria-live="polite"
            aria-atomic="true"
            className={cn(
              "max-w-[94%] rounded-full border px-3 py-1 text-center text-[11px] font-bold leading-tight shadow-[0_8px_20px_-8px_rgba(0,0,0,0.9)] backdrop-blur-sm sm:text-xs",
              chip.tone === "won" && "border-emerald-300/60 bg-[#06382c]/85 text-emerald-50",
              chip.tone === "lost" && "border-rose-300/60 bg-[#3d1419]/85 text-rose-50",
              chip.tone === "gold" && "border-[#ffd166]/60 bg-[#241505]/85 text-[#ffe6a6]",
              chip.tone === "play" && "border-sky-300/40 bg-[#071a26]/85 text-sky-100",
              chip.tone === "idle" && "border-white/15 bg-black/45 text-white/60",
            )}
          >
            {chip.text}
            {chip.sub && <span className="ml-1.5 font-mono text-[10px] font-black opacity-90">{chip.sub}</span>}
          </div>
        </div>

        {banner?.won && <CoinSplash seed={splash} count={16} className="z-40" />}
      </div>
    </div>
  );

  return (
    <ArcadeLayout
      title={th ? "ถ้วยสลับ" : "Shell Shuffle"}
      sub={
        th
          ? `ลูกบอลสีแดงใต้ถ้วยทองเหลือง · จ่าย ×${mult.toFixed(2)}`
          : `Red ball under a brass cup · pays ×${mult.toFixed(2)}`
      }
      stage={
        <RoomGlow className="casino-fx relative flex w-full flex-col overflow-hidden px-2 pb-2 pt-3 sm:px-4 sm:pb-3" warm="#ffd9a0" cool="#6a3a8f" vignette={0.8}>
          <LampCone x="50%" width={74} intensity={0.95} />

          {/* the three beats of the round, always in the same place */}
          <ol className="relative z-30 mx-auto mb-2 flex w-full max-w-[44rem] items-center gap-1.5 px-1">
            {steps.map((label, i) => (
              <li
                key={label}
                className={cn(
                  "flex min-w-0 flex-1 items-center gap-1.5 rounded-full border px-2 py-1 text-[10px] font-bold uppercase tracking-[0.1em] transition sm:text-[11px]",
                  i === activeStep
                    ? "border-[#ffd166]/60 bg-[#ffd166]/12 text-[#ffe6a6]"
                    : i < activeStep
                      ? "border-emerald-300/25 bg-emerald-400/10 text-emerald-100/80"
                      : "border-white/10 bg-black/25 text-white/35",
                )}
              >
                <span
                  className={cn(
                    "flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-black",
                    i === activeStep ? "bg-[#ffd166] text-[#2a1b02]" : i < activeStep ? "bg-emerald-400/80 text-[#04241a]" : "bg-white/10 text-white/45",
                  )}
                >
                  {i + 1}
                </span>
                <span className="truncate">{label}</span>
              </li>
            ))}
          </ol>

          {scene}

          <TableStatus
            state={playing ? "active" : banner ? (banner.won ? "won" : "lost") : "ready"}
            label={statusLabel}
            icon={<Hand className="h-3.5 w-3.5 text-gold" />}
            className="relative z-30 mx-auto mb-1 mt-2 max-w-[44rem]"
          >
            <span className="flex min-w-0 flex-wrap items-center gap-x-2">
              <span>
                {picking
                  ? th
                    ? "แตะถ้วยบนโต๊ะได้เลย — ถูก = ชนะ, ผิด = เสียเดิมพัน"
                    : "Tap a cup on the table — right wins, wrong loses the stake"
                  : phase === "reveal"
                    ? th
                      ? "ลูกบอลอยู่ใต้ถ้วยกลาง"
                      : "The ball sits under the middle cup"
                    : phase === "shuffle" || phase === "close"
                      ? th
                        ? "ปิดถ้วยแล้วสลับเร็ว ผู้เล่นมองไม่เห็นลูกบอล"
                        : "Cups closed and shuffling fast — the ball is hidden"
                      : phase === "settle"
                        ? th
                          ? "เปิดถ้วยที่เลือก"
                          : "Opening your cup"
                        : th
                          ? "กดเล่นก่อน แล้วค่อยเลือกถ้วยหลังสลับ"
                          : "Press play, then pick a cup after the shuffle"}
              </span>
              <span className="flex items-center gap-1 font-mono text-[10px] text-[#f0cf85]/85">
                <Coins className="h-3 w-3 text-gold" /> ×{mult.toFixed(2)}
              </span>
            </span>
          </TableStatus>
        </RoomGlow>
      }
      panel={
        <>
          <Card className="flex flex-col gap-3 p-4">
            <BalanceLine balance={shownBalance} demo={demo} th={th} />
            <StakeAmountInput value={pointsText} onChange={setPointsText} th={th} max={maxBet} disabled={playing} min={minBet} />

            {picking ? (
              <div>
                <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#ffd166]">
                  <MousePointerClick className="h-3.5 w-3.5" />
                  {th ? "เลือกถ้วย" : "Pick a cup"}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {[1, 2, 3].map((n) => (
                    <button
                      key={n}
                      type="button"
                      disabled={pick !== null}
                      onClick={() => choose(n)}
                      aria-pressed={pick === n}
                      className={cn(
                        "rounded-lg border py-2 text-sm font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b0d14]",
                        pick === n
                          ? "border-[#ffd166] bg-[#ffd166]/15 text-[#ffe6a6] shadow-[0_0_18px_-6px_rgba(255,209,102,0.9)]"
                          : "border-white/10 bg-white/[0.04] text-white/70 hover:border-[#ffd166]/50 hover:bg-white/10",
                      )}
                    >
                      {th ? "ถ้วย" : "Cup"} {n}
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-center text-[11px] text-white/35">
                  {th ? `เดิมพันที่ล็อกไว้ ${fmt(stake ?? points)} พอยต์` : `Stake locked: ${fmt(stake ?? points)} points`}
                </p>
              </div>
            ) : (
              <p className="rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2.5 text-[12px] leading-5 text-white/50">
                {phase === "idle"
                  ? th
                    ? "กดเล่นเพื่อวางเดิมพัน — ถ้วยทั้งสามจะเปิดให้เห็นลูกบอลก่อน จากนั้นปิดและสลับเร็ว แล้วคุณค่อยเลือกถ้วย"
                    : "Press play to place the bet — the cups open to show the ball, close, shuffle fast, and only then do you pick."
                  : th
                    ? "รอระบบสลับถ้วยเสร็จ แล้วเลือกถ้วยได้เลย"
                    : "Waiting for the shuffle to finish, then pick your cup."}
              </p>
            )}

            {!demo && !profile ? (
              <p className="rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2.5 text-center text-sm text-white/55">
                {th ? "เข้าสู่ระบบเพื่อเล่นจริง หรือใช้โหมดทดลอง" : "Sign in to play for real points, or switch to demo"}
              </p>
            ) : picking ? (
              <Button variant="gold" onClick={scrollToGameStage} className="w-full">
                {th ? "แตะถ้วยบนโต๊ะเพื่อเลือก" : "Tap a cup on the table"}
              </Button>
            ) : (
              <Button onClick={startRound} disabled={!canStart} loading={playing} className="w-full">
                {playing
                  ? phase === "reveal" || phase === "close"
                    ? th
                      ? "กำลังเปิดถ้วย…"
                      : "Opening the cups…"
                    : th
                      ? "กำลังสลับถ้วย…"
                      : "Shuffling…"
                  : th
                    ? `เล่น · จ่าย ×${mult.toFixed(2)}`
                    : `Play · pays ×${mult.toFixed(2)}`}
              </Button>
            )}

            <p className="text-center text-[11px] leading-4 text-white/35">
              {th
                ? `เดิมพัน ${fmt(minBet)}–${fmt(maxBet)} พอยต์ · ถูกถ้วยเดียวจบ`
                : `Stake ${fmt(minBet)}–${fmt(maxBet)} · one cup out of three pays`}
            </p>
          </Card>

          <ArcadeHistory
            rows={demo ? demoRounds : realHistory}
            th={th}
            detail={(row) => {
              const d = row.detail as { ball?: number; pick?: number } | null;
              return `${fmt(row.stake_value)} → ${fmt(row.payout_value)}${
                d?.ball ? ` · ${th ? "ถ้วย" : "cup"} ${d.ball}` : ""
              }`;
            }}
          />
        </>
      }
      mobileBar={
        <MobilePlayBar
          label={picking ? (th ? "เลือกถ้วย" : "Pick a cup") : th ? "ถ้วยสลับ" : "Shell shuffle"}
          value={`${fmt(stake ?? points)} · ×${mult.toFixed(2)}`}
          actionLabel={picking ? (th ? "ไปที่โต๊ะ" : "Table") : th ? "เล่น" : "Play"}
          onAction={picking ? scrollToGameStage : startRound}
          disabled={!picking && !canStart}
          loading={!picking && playing}
          secondary={
            picking ? (
              <div className="flex shrink-0 items-center gap-1.5">
                {[1, 2, 3].map((n) => (
                  <MobileBarButton
                    key={n}
                    label={th ? `ถ้วย ${n}` : `Cup ${n}`}
                    active={pick === n}
                    onClick={() => choose(n)}
                  >
                    {n}
                  </MobileBarButton>
                ))}
              </div>
            ) : null
          }
          result={banner ? { won: banner.won, text: banner.text, sub: banner.sub } : null}
        />
      }
      fillStage
    />
  );
}

/**
 * The cup prop: a hammered brass tumbler with a rolled rim, a specular slab down the
 * left shoulder and a felt shadow. Drawn in a 120×170 viewBox so it can be scaled by
 * the table without ever distorting. `glow` lights the rim while the table waits for a
 * pick.
 */
function CupArt({ glow, bob = false }: { glow: boolean; bob?: boolean }) {
  return (
    <svg
      viewBox="0 0 120 156"
      className="absolute inset-0 h-full w-full"
      style={{
        filter: glow ? "drop-shadow(0 0 16px rgba(255,209,102,0.6))" : undefined,
        // a shallow breath while the table waits for a pick — motion-safe only
        animation: bob ? "shell-bob 2.6s ease-in-out infinite" : undefined,
      }}
      aria-hidden
    >
      <defs>
        <linearGradient id="cupBrass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fff6d6" />
          <stop offset="16%" stopColor="#f4d085" />
          <stop offset="42%" stopColor="#c1903a" />
          <stop offset="60%" stopColor="#efc46d" />
          <stop offset="82%" stopColor="#a06f22" />
          <stop offset="100%" stopColor="#6a450f" />
        </linearGradient>
        <linearGradient id="cupShade" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#000000" stopOpacity="0.4" />
          <stop offset="24%" stopColor="#000000" stopOpacity="0" />
          <stop offset="74%" stopColor="#000000" stopOpacity="0" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.48" />
        </linearGradient>
        <radialGradient id="cupMouth" cx="50%" cy="50%" r="60%">
          <stop offset="0%" stopColor="#120a03" />
          <stop offset="70%" stopColor="#2a1a08" />
          <stop offset="100%" stopColor="#4a3010" />
        </radialGradient>
      </defs>
      {/* a whisper of ambient occlusion at the base — the cast shadow lives on the felt
          (outside this SVG) so it stays put while the cup lifts */}
      <ellipse cx="60" cy="152" rx="33" ry="5" fill="rgba(0,0,0,0.35)" />
      {/* body */}
      <path d="M19 29h82l-10 102c-1 12-16 21-31 21s-30-9-31-21z" fill="url(#cupBrass)" />
      <path d="M19 29h82l-10 102c-1 12-16 21-31 21s-30-9-31-21z" fill="url(#cupShade)" />
      {/* inside the mouth, so an open cup reads as hollow */}
      <ellipse cx="60" cy="29" rx="41" ry="10" fill="url(#cupBrass)" />
      <ellipse cx="60" cy="30" rx="35" ry="6.4" fill="url(#cupMouth)" />
      <ellipse cx="60" cy="29" rx="41" ry="10" fill="none" stroke="#5c3b0c" strokeOpacity="0.6" strokeWidth="1.6" />
      <ellipse cx="60" cy="30" rx="35" ry="6.4" fill="none" stroke="#ffe9ac" strokeOpacity="0.4" strokeWidth="1" />
      {/* specular sweep */}
      <path d="M31 40c2 24 3 50 5 72 1 8 3 14 6 18-9-8-14-20-15-34z" fill="#fff9e3" opacity="0.55" />
      <path d="M88 44c-2 22-4 44-6 64" stroke="#fff3cd" strokeOpacity="0.3" strokeWidth="5" strokeLinecap="round" fill="none" />
      {/* base ring */}
      <ellipse cx="60" cy="149" rx="31" ry="7" fill="#6a450f" opacity="0.85" />
      <ellipse cx="60" cy="148" rx="26" ry="5" fill="#c99a45" opacity="0.6" />
      {/* rim sparkle */}
      <circle cx="33" cy="25" r="2.4" fill="#fffdf0" opacity="0.95" />
      <circle cx="85" cy="27" r="1.7" fill="#fffdf0" opacity="0.7" />
    </svg>
  );
}
