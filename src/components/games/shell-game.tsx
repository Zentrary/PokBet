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

  /* `keepKey` is for the failure path: if the RPC reply was lost *after* the server
     committed, replaying the same idempotency key returns that round instead of charging a
     second stake. A round that settles clears the key through the normal reset. */
  const resetTable = (keepKey = false) => {
    clearTimers();
    busy.current = false;
    if (!keepKey) operationKey.current = null;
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
      // Nothing was charged: the stake only leaves the wallet when the RPC commits. Put the
      // table back to idle (keeping the key, see resetTable) so a failure can never leave
      // the player staring at a dead pick screen.
      push(arcadeError(error, th), "error");
      sfx.error();
      resetTable(true);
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
      {/* ── the room: a dark hall with one lamp hanging over the table ──── */}
      <div
        aria-hidden
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(120% 90% at 50% -8%, #2b1c33 0%, #1a1122 40%, #0b0711 74%, #050308 100%)",
        }}
      />
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        {/* the light pool thrown up onto the back wall */}
        <div
          className="absolute left-1/2 top-[-16%] h-[44%] w-[64%] -translate-x-1/2 rounded-[50%]"
          style={{
            background:
              "radial-gradient(ellipse at 50% 45%, rgba(255,216,158,0.34) 0%, rgba(255,182,112,0.11) 46%, transparent 74%)",
            filter: "blur(10px)",
            transform: "translate3d(calc(-50% + var(--px, 0) * -5px), calc(var(--py, 0) * -4px), 0)",
          }}
        />
        {/* the cone of lamplight falling from the shade onto the felt */}
        <div
          className="absolute left-1/2 top-0 h-[62%] w-[80%] -translate-x-1/2"
          style={{
            clipPath: "polygon(42% 0%, 58% 0%, 100% 100%, 0% 100%)",
            background:
              "linear-gradient(180deg, rgba(255,232,184,0.22) 0%, rgba(255,214,160,0.08) 46%, rgba(255,200,140,0.02) 76%, transparent 100%)",
            filter: "blur(6px)",
          }}
        />
        {/* dust hanging in the beam */}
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
          aria-hidden
          className="absolute inset-0"
          style={{ background: "radial-gradient(118% 100% at 50% 44%, transparent 40%, rgba(0,0,0,0.58) 100%)" }}
        />
      </div>

      {/* ── the table ──────────────────────────────────────────────────────
          Drawn, not painted: one oval slab whose near edge runs off the bottom
          of the camera (so the player is clearly sitting at the table), a
          leather-padded rail around it, green baize, and the three spots the
          cups live on marked with two concentric rings each. Everything is a
          gradient or a border, so it scales to any screen without an image. */}
      <div
        className="absolute inset-0"
        style={{
          transform: "translate3d(calc(var(--px, 0) * 2.5px), calc(var(--py, 0) * 1.5px), 0)",
        }}
      >
        <div aria-hidden className="absolute inset-x-[-16%] bottom-[-54%] h-[128%]">
          {/* the padded rail: leather over timber, catching the lamp on its lip */}
          <div
            className="absolute inset-0"
            style={{
              borderRadius: "50% / 36%",
              background: "linear-gradient(180deg, #8a5a2e 0%, #6a3f1e 26%, #45260f 62%, #25130a 100%)",
              boxShadow: "0 -14px 34px -8px rgba(0,0,0,0.75), inset 0 3px 0 rgba(255,220,168,0.3)",
            }}
          />
          {/* gold piping between rail and felt */}
          <div
            className="absolute inset-[4.6%]"
            style={{
              borderRadius: "50% / 36%",
              background: "linear-gradient(180deg, #f7db9f 0%, #c2943f 38%, #7a4f17 72%, #4a2c0c 100%)",
              opacity: 0.9,
            }}
          />
          {/* green baize */}
          <div
            className="absolute inset-[6.6%] overflow-hidden"
            style={{
              borderRadius: "50% / 36%",
              background:
                "radial-gradient(72% 78% at 50% 24%, #1e7d54 0%, #15614a 34%, #0e4231 66%, #06251a 100%)",
              boxShadow: "inset 0 20px 48px rgba(0,0,0,0.55), inset 0 -12px 34px rgba(0,0,0,0.45)",
            }}
          >
            {/* the weave of the cloth */}
            <div
              className="absolute inset-0"
              style={{
                background:
                  "repeating-linear-gradient(112deg, rgba(255,255,255,0.035) 0 1.5px, rgba(0,0,0,0.055) 1.5px 4px)",
              }}
            />
            {/* the pool of lamp light on the cloth */}
            <div
              className="absolute inset-x-0 top-0 h-[84%]"
              style={{
                background:
                  "radial-gradient(56% 70% at 50% 2%, rgba(255,238,200,0.26) 0%, rgba(255,208,150,0.08) 48%, transparent 76%)",
              }}
            />
            {/* the dealer's ring, inlaid in gold */}
            <div className="absolute left-1/2 top-[24%] h-[54%] w-[72%] -translate-x-1/2 rounded-[50%] border border-[#f0c987]/22" />
            <div className="absolute left-1/2 top-[29%] h-[44%] w-[62%] -translate-x-1/2 rounded-[50%] border border-[#f0c987]/13" />
            {/* shading where the cloth tucks under the near rail */}
            <div
              className="absolute inset-x-0 bottom-0 h-[34%]"
              style={{ background: "linear-gradient(0deg, rgba(0,0,0,0.5) 0%, rgba(0,0,0,0.14) 46%, transparent 100%)" }}
            />
          </div>
        </div>

        {/* the three spots: two concentric rings each, one per cup */}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-[21%] z-10">
          {CUP_X.map((x) => (
            <div key={x} className="absolute w-[27%] -translate-x-1/2 -translate-y-1/2" style={{ left: `${x}%` }}>
              <div
                className={cn(
                  "shell-spot relative aspect-[4/1] w-full rounded-[50%] border border-[#f0c987]/40",
                  picking && "shell-spot-live",
                )}
                style={{
                  background:
                    "radial-gradient(ellipse at 50% 50%, rgba(0,0,0,0.26) 0%, rgba(0,0,0,0.12) 58%, transparent 78%)",
                  boxShadow: "inset 0 1px 2px rgba(0,0,0,0.45), 0 0 0 1px rgba(255,214,150,0.08)",
                }}
              >
                <div className="absolute inset-[19%] rounded-[50%] border border-[#f0c987]/30" />
              </div>
            </div>
          ))}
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
                  className="absolute left-1/2 bottom-[6%] z-0 block w-[34%] -translate-x-1/2"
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
                      ? "translateY(-26%) rotate(-3deg)"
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

              </div>
            );
          })}
        </div>

        {/* your stake, pushed out on the felt as chips */}
        {stake !== null && (
          <div className="pointer-events-none absolute bottom-[2.5%] right-[4%] z-40 flex flex-col items-end gap-1">
            <span className="rounded-full border border-[#ffd166]/30 bg-black/50 px-2 py-[1px] font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-[#ffe0a3]">
              {th ? "เดิมพัน" : "Stake"} {fmt(stake)}
            </span>
            <ChipStack amount={stake} size={20} max={4} />
          </div>
        )}

        {/* the player's armrest: the closest thing to the camera, so it laps over
            the cloth. Leather, with the stitching you would run a thumb along */}
        <div
          aria-hidden
          className="absolute inset-x-[-4%] bottom-0 z-30 h-[10.5%]"
          style={{
            borderTopLeftRadius: "44% 22%",
            borderTopRightRadius: "44% 22%",
            background:
              "linear-gradient(180deg, #6e4622 0%, #573417 20%, #3a2110 56%, #241208 82%, #150b05 100%)",
            boxShadow:
              "0 -14px 30px -8px rgba(0,0,0,0.8), inset 0 2px 0 rgba(255,214,150,0.35), inset 0 -10px 18px rgba(0,0,0,0.65)",
          }}
        >
          {/* a seam of stitching along the leather */}
          <span
            className="absolute inset-x-[7%] top-[22%] h-[1px]"
            style={{
              backgroundImage:
                "repeating-linear-gradient(90deg, rgba(255,226,175,0.55) 0 5px, transparent 5px 11px)",
            }}
          />
          {/* the lamp catching the rolled edge */}
          <span
            className="absolute inset-x-[6%] top-0 h-[2px] rounded-full"
            style={{ background: "linear-gradient(90deg, transparent, rgba(255,226,175,0.6), transparent)" }}
          />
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

          {/* the one line of narration under the table. The pill that used to sit
              on top of the cloth said the same thing twice, so it is gone. */}
          <div role="status" aria-live="polite" aria-atomic="true" className="relative z-30 mx-auto mb-1 mt-2 w-full max-w-[44rem]">
          <TableStatus
            state={playing ? "active" : banner ? (banner.won ? "won" : "lost") : "ready"}
            label={statusLabel}
            icon={<Hand className="h-3.5 w-3.5 text-gold" />}
            className="mx-auto"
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
          </div>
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
  // An INVERTED cup: mouth down on the cloth, closed base facing the lamp, bell profile with
  // a real lip. It has to read as a shell you could put your hand over — never as an open
  // vessel — so there is no dark opening anywhere in this drawing.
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
        <linearGradient id="cupBrass" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#5d3a0b" />
          <stop offset="8%" stopColor="#a97a28" />
          <stop offset="24%" stopColor="#eccb87" />
          <stop offset="38%" stopColor="#fff6da" />
          <stop offset="54%" stopColor="#e6bb6a" />
          <stop offset="72%" stopColor="#a97a28" />
          <stop offset="88%" stopColor="#d8ae64" />
          <stop offset="100%" stopColor="#573508" />
        </linearGradient>
        <linearGradient id="cupShade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff3cd" stopOpacity="0.4" />
          <stop offset="46%" stopColor="#000000" stopOpacity="0" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.42" />
        </linearGradient>
        <radialGradient id="cupBase" cx="40%" cy="26%" r="80%">
          <stop offset="0%" stopColor="#f6e7bf" />
          <stop offset="46%" stopColor="#dcb877" />
          <stop offset="82%" stopColor="#a87c30" />
          <stop offset="100%" stopColor="#6b4611" />
        </radialGradient>
      </defs>

      {/* the mouth, planted on the cloth */}
      <ellipse cx="60" cy="146" rx="45" ry="8" fill="rgba(0,0,0,0.34)" />

      {/* bell body: curved flanks, rounded shoulder */}
      <path
        d="M32 36 C 26 66, 18 110, 14 142 Q 60 161 106 142 C 102 110, 94 66, 88 36 Q 60 25 32 36 Z"
        fill="url(#cupBrass)"
      />
      <path
        d="M32 36 C 26 66, 18 110, 14 142 Q 60 161 106 142 C 102 110, 94 66, 88 36 Q 60 25 32 36 Z"
        fill="url(#cupShade)"
      />

      {/* the lip: dark band, bright catch on its front edge */}
      <path d="M14 142 Q 60 161 106 142" fill="none" stroke="#4d2f07" strokeOpacity="0.5" strokeWidth="6" strokeLinecap="round" />
      <path d="M16 143 Q 60 158 104 143" fill="none" stroke="#fff3cd" strokeOpacity="0.55" strokeWidth="1.7" strokeLinecap="round" />

      {/* one crease of light down the left flank, one soft bounce on the right */}
      <path d="M37 48 C 31 80, 25 116, 22 137 C 27 114, 34 79, 41 48 Z" fill="#fffaea" opacity="0.45" />
      <path d="M82 52 C 89 94, 95 124, 99 137" stroke="#fff3cd" strokeOpacity="0.18" strokeWidth="5" strokeLinecap="round" fill="none" />

      {/* the base, now on top: a disc with a recessed foot */}
      <ellipse cx="60" cy="36" rx="28" ry="9" fill="url(#cupBase)" />
      <ellipse cx="60" cy="36" rx="28" ry="9" fill="none" stroke="#6b4611" strokeOpacity="0.45" strokeWidth="1.4" />
      <ellipse cx="60" cy="37" rx="19" ry="5.6" fill="none" stroke="#8a6423" strokeOpacity="0.4" strokeWidth="1.4" />
      <ellipse cx="60" cy="36.5" rx="12" ry="3.3" fill="#fff8e2" fillOpacity="0.22" />
      <ellipse cx="60" cy="34.6" rx="23" ry="6.4" fill="none" stroke="#fffdf2" strokeOpacity="0.42" strokeWidth="1.1" />

      {/* rim sparkle */}
      <circle cx="47" cy="31" r="1.9" fill="#fffdf0" opacity="0.8" />
    </svg>
  );
}
