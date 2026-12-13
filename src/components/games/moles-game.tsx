"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Shovel } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobileBarButton, MobilePlayBar, scrollToGameStage, ResultBanner, useArcadeWallet } from "@/components/arcade-ui";
import { fmtMult, originalsError, useIdem, useOriginalsConfig, type Settle } from "@/components/games/originals-kit";
import { useAuth, useToast } from "@/components/providers";
import { StakeAmountInput } from "@/components/stake-amount-input";
import { ConfigWarning } from "@/components/stake-builder";
import { Button, Card } from "@/components/ui";
import { useDemoWallet, usePlayMode } from "@/lib/demo";
import { useI18n } from "@/lib/i18n";
import { sfx, tableSfx } from "@/lib/sound";
import { MoleHole } from "@/lib/table-art";
import { useMotionScale, useShake, useSleep } from "@/lib/table-fx";
import { supabase } from "@/lib/supabase";
import { useRoundHistory, type RoundRow } from "@/lib/use-game-config";
import { cn, fmt } from "@/lib/utils";
import { useWinCelebration } from "@/lib/win-animations";
import { particlePresets, useFullscreenParticles } from "@/lib/particles";
import { rtpEngine } from "@/lib/rtp-stats";
import { usePublicRtp } from "@/lib/use-public-rtp";

/**
 * Moles. Ten holes dug in a hexagon cluster inside a pit, 1–6 of them hold a
 * mole. Whack a mole and the multiplier climbs the published table;
 * whack bare dirt and the round is over. Clearing every mole pays the top rung
 * automatically, and cashing out before that pays the rung you reached.
 *
 * CHANGED (Round 76): the field is a hexagon cluster of ten holes, not a 1–7
 * strip. Three rows (3-4-3) stagger half a hole apart, so the board reads as a
 * fairground whack-a-mole pit and each hole is twice the old size. The rung table was rebuilt for N = 10 at the
 * same 98% return: rung(j) = 0.98 · C(10,j) / C(m,j), which now reaches 246.96×
 * at five moles and 205.8× at four and six.
 */

const HOLES = 10;

/**
 * The ten holes, in three staggered rows inside the pit: 3 on top, 4 in the
 * middle, 3 at the foot. That is a hexagon cluster — every hole keeps a gap
 * from its neighbours, the whole figure is convex, and each hole can be more
 * than twice the size a ring-and-plate layout allows (a plate in the middle
 * forces the holes down to ~46px on a phone; this fits them at ~78px).
 * Percentages: x of the pit width, y of the pit height.
 */
const HOLE_ROWS: Array<{ y: number; xs: number[] }> = [
  { y: 17, xs: [25, 50, 75] },
  { y: 50, xs: [12.5, 37.5, 62.5, 87.5] },
  { y: 83, xs: [25, 50, 75] },
];
const HOLE_POINTS = HOLE_ROWS.flatMap((row) => row.xs.map((x) => ({ x, y: row.y })));

/** Hole width, as a percentage of the pit. */
const HOLE_W = 23;
/** The pit keeps a wide letterbox so the three rows read as one field. */
const PIT_RATIO = 0.85;

/**
 * Mirror of tcg_moles_multiplier, kept as the literal table rather than computed.
 *
 * The m holes you pick ARE the moles: whack a mole and the rung climbs, whack
 * bare dirt and the round is gone. The rung for the j-th hit is
 * 0.98 · C(10,j) / C(m,j), so P(reach j) = C(m,j)/C(10,j) and rung · P = 0.98
 * at every cash-out point. Ten holes at the same 2% edge keep the game's return
 * identical to the old seven-hole build while every rung gets easier to reach;
 * the top rungs are written as literals because Postgres rounds numeric halves
 * up where JS would round them to even.
 */
const MOLES_TABLE: Record<number, number[]> = {
  1: [9.8],
  2: [4.9, 44.1],
  3: [3.27, 14.7, 117.6],
  4: [2.45, 7.35, 29.4, 205.8],
  5: [1.96, 4.41, 11.76, 41.16, 246.96],
  6: [1.63, 2.94, 5.88, 13.72, 41.16, 205.8],
};

export function molesMultiplier(moles: number, hits: number): number {
  if (hits <= 0) return 1;
  const row = MOLES_TABLE[moles];
  if (!row) return 0;
  return row[Math.min(hits, row.length) - 1];
}

type Payload = Settle & {
  round_id?: string;
  moles?: number;
  hits?: number[];
  hits_count?: number;
  next_multiplier?: number;
  potential?: number;
  mole_holes?: number[];
  hit_hole?: number;
};

export function MolesGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const rtpMap = usePublicRtp();
  const { profile } = useAuth();
  const { push } = useToast();
  const { config, loading: configLoading, usingDefaults } = useOriginalsConfig();
  const { demo } = usePlayMode();
  const demoWallet = useDemoWallet();
  const { wallet, setWallet } = useArcadeWallet(profile?.id ?? null);
  const { rows: history, reload: reloadHistory } = useRoundHistory("moles", profile?.id ?? null);
  const idem = useIdem();
  const [demoRounds, setDemoRounds] = useState<RoundRow[]>([]);

  const [pointsText, setPointsText] = useState("100");
  const [molesChoice, setMolesChoice] = useState(3);
  const [busy, setBusy] = useState(false);
  const [roundId, setRoundId] = useState<string | null>(null);
  const [moles, setMoles] = useState(3);
  const [hits, setHits] = useState<number[]>([]);
  const [moleHoles, setMoleHoles] = useState<number[] | null>(null);
  const [mult, setMult] = useState(1);
  const [nextMult, setNextMult] = useState(1);
  const [banner, setBanner] = useState<{ won: boolean; text: string; sub?: string } | null>(null);
  /** Which hole was struck last, and how — drives the pop/hit/miss animation. */
  const [struck, setStruck] = useState<{ hole: number; kind: "mole" | "miss" } | null>(null);
  /** Holes whose mole is currently showing (a short pop before the strike). */
  const [popped, setPopped] = useState<number[]>([]);
  const [floaty, setFloaty] = useState<string | null>(null);
  /** Holes showing a mole purely for atmosphere before a round starts. */
  const [hasStarted, setHasStarted] = useState(false);
  const [peek, setPeek] = useState<number[]>([]);
  // demo only: the hidden mole layout, never sent to the server
  const demoPool = useRef<number[] | null>(null);

  const motion = useMotionScale();
  const sleep = useSleep();
  const { offset: shakeOffset, shake } = useShake();

  const points = Math.max(0, Math.floor(Number(pointsText) || 0));
  const maxStake = Number(config.moles.max_stake || 10000);
  const balance = demo ? demoWallet.balance : wallet;
  const live = roundId !== null;
  /* Before the first round the field is just holes. A couple of moles surfacing
     and ducking makes it obvious what the game is before anyone has to read a
     rule, and keeps the board from looking like an empty grid. */
  useEffect(() => {
    if (hasStarted || busy || live || banner) return;
    let cancelled = false;
    let timers: number[] = [];
    const showOne = () => {
      if (cancelled) return;
      // Two at a time: ten holes is a wide field, and one lone mole reads as a
      // decoration rather than a game waiting for the first whack.
      const a = Math.floor(Math.random() * HOLES);
      let b = Math.floor(Math.random() * HOLES);
      if (b === a) b = (a + 3) % HOLES;
      setPeek([a, b]);
      timers.push(window.setTimeout(() => {
        if (!cancelled) setPeek([]);
      }, 1250));
      timers.push(window.setTimeout(showOne, 2100));
    };
    timers.push(window.setTimeout(showOne, 500));
    return () => {
      cancelled = true;
      timers.forEach((t) => window.clearTimeout(t));
      timers = [];
    };
  }, [hasStarted, busy, live, banner]);

  const hitsNeeded = moles;

  const canStart =
    config.moles.enabled && !configLoading && !busy && !live && points >= config.min_points && points <= maxStake &&
    (demo ? points <= demoWallet.balance : Boolean(profile) && (wallet === null || points <= wallet));

  const reset = () => {
    setRoundId(null);
    setHits([]);
    setMoleHoles(null);
    setMult(1);
    setNextMult(1);
  };

  const finish = (won: boolean, payout: number, stake: number, pool: number[] | null, finalHits: number[], multiplier: number) => {
    setMoleHoles(pool);
    setMult(multiplier);
    setStruck(null);
    setPopped([]);
    if (won) {
      tableSfx.payout();
      sfx.win(multiplier >= 8);
      setFloaty(`+${fmt(payout)}`);
    } else {
      sfx.lose();
      setFloaty(th ? "ทุบพลาด!" : "whiffed!");
      void shake(9);
    }
    window.setTimeout(() => setFloaty(null), 1150);
    setBanner({
      won,
      text: won ? (th ? "เก็บกำไร" : "Cashed out") : th ? "เจอตุ่น!" : "Hit a mole",
      sub: `×${fmtMult(multiplier)} · ${payout > 0 ? "+" : ""}${fmt(payout)}`,
    });
    if (demo) {
      if (payout > 0) demoWallet.gain(payout);
      setDemoRounds((r) =>
        [{ created_at: new Date().toISOString(), won, stake_value: stake, payout_value: payout, detail: { moles, hits: finalHits } } as RoundRow, ...r].slice(0, 8),
      );
    }
    setBusy(false);
    setRoundId(null);
  };

  const start = async () => {
    if (!canStart) return;
    setHasStarted(true);
    setPeek([]);
    setBusy(true);
    setBanner(null);
    setHits([]);
    setMoleHoles(null);
    setMult(1);
    sfx.bet();

    if (demo) {
      demoWallet.spend(points);
      // Fisher–Yates: a random comparator is not a uniform shuffle and browsers
      // have changed its behaviour between engine versions.
      const order = Array.from({ length: HOLES }, (_, i) => i);
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      const pool = order.slice(0, molesChoice);
      setRoundId(`demo-${Date.now()}`);
      setMoles(molesChoice);
      setMoleHoles(null);
      setNextMult(molesMultiplier(molesChoice, 1));
      setBusy(false);
      // remember the pool privately for the demo picks
      demoPool.current = pool;
      return;
    }

    const { data, error } = await supabase.rpc("tcg_moles_start", {
      p_points: points,
      p_moles: molesChoice,
      p_idem: idem.take(),
      p_legal_confirmed: true,
    });
    if (error) {
      setBusy(false);
      push(originalsError(error.message, th), "error");
      sfx.error();
      return;
    }
    idem.clear();
    const p = data as Payload;
    setRoundId(p.round_id!);
    setMoles(Number(p.moles));
    setNextMult(Number(p.next_multiplier));
    setBusy(false);
  };

  const pick = async (hole: number) => {
    if (!live || busy || hits.includes(hole)) return;
    setBusy(true);

    if (demo) {
      const isMole = (demoPool.current ?? []).includes(hole);
      const nextHits = isMole ? [...hits, hole] : hits;
      const m = molesMultiplier(moles, isMole ? nextHits.length : hits.length);
      const pool = [...(demoPool.current ?? [])].sort((a, b) => a - b);
      if (!isMole) {
        // bare dirt: nothing pops, the mallet hits the ground and the round dies
        setStruck({ hole, kind: "miss" });
        tableSfx.moleMiss();
        void shake(8);
        await sleep(300 * motion);
        finish(false, 0, points, pool, hits, m);
        return;
      }
      // a mole is up: pop it, then smash it
      setPopped([hole]);
      tableSfx.molePop();
      await sleep(190 * motion);
      setStruck({ hole, kind: "mole" });
      tableSfx.moleHit();
      await sleep(280 * motion);
      setPopped([]);
      setHits(nextHits);
      setMult(m);
      setFloaty(`×${fmtMult(m)}`);
      window.setTimeout(() => setFloaty(null), 1000);
      if (nextHits.length >= hitsNeeded) {
        await sleep(360 * motion);
        finish(true, Math.floor(points * m), points, pool, nextHits, m);
      } else {
        setNextMult(molesMultiplier(moles, nextHits.length + 1));
        setStruck(null);
        setBusy(false);
      }
      return;
    }

    const { data, error } = await supabase.rpc("tcg_moles_pick", { p_round_id: roundId, p_hole: hole });
    if (error) {
      setBusy(false);
      push(originalsError(error.message, th), "error");
      return;
    }
    const p = data as Payload;
    if (p.status === "busted") {
      // hit dirt — the mallet lands on empty ground
      setStruck({ hole, kind: "miss" });
      tableSfx.moleMiss();
      void shake(8);
      await sleep(320 * motion);
      finish(false, 0, points, (p.mole_holes ?? []) as number[], (p.hits ?? []) as number[], Number(p.multiplier ?? 1));
      return;
    }
    // a mole was hit
    setPopped([hole]);
    tableSfx.molePop();
    await sleep(180 * motion);
    setStruck({ hole, kind: "mole" });
    tableSfx.moleHit();
    await sleep(290 * motion);
    setPopped([]);
    setHits((p.hits ?? []) as number[]);
    setMult(Number(p.multiplier ?? 1));
    if (p.status === "cashed") {
      if (typeof p.balance === "number") setWallet(p.balance);
      await sleep(360 * motion);
      finish(true, Number(p.payout_points ?? 0), points, (p.mole_holes ?? []) as number[], (p.hits ?? []) as number[], Number(p.multiplier ?? 1));
      void reloadHistory();
      return;
    }
    setFloaty(`×${fmtMult(Number(p.multiplier ?? 1))}`);
    window.setTimeout(() => setFloaty(null), 1000);
    setNextMult(Number(p.next_multiplier ?? 1));
    setStruck(null);
    setBusy(false);
  };

  const cashout = async () => {
    if (!live || busy || hits.length === 0) return;
    setBusy(true);

    if (demo) {
      const m = molesMultiplier(moles, hits.length);
      const payout = Math.floor(points * m);
      finish(true, payout, points, [...(demoPool.current ?? [])].sort((a, b) => a - b), hits, m);
      return;
    }

    const { data, error } = await supabase.rpc("tcg_moles_cashout", { p_round_id: roundId });
    if (error) {
      setBusy(false);
      push(originalsError(error.message, th), "error");
      return;
    }
    const p = data as Payload;
    if (typeof p.balance === "number") setWallet(p.balance);
    finish(true, Number(p.payout_points ?? 0), points, (p.mole_holes ?? null) as number[] | null, (p.hits ?? hits) as number[], Number(p.multiplier ?? 1));
    void reloadHistory();
  };

  return (
    <ArcadeLayout
      compactLayout
      title={th ? "ทุบตุ่น" : "Whack-a-Mole"}
      sub={th ? `ตุ่นโผล่ 1–6 ตัว · ทุบให้โดนทุกตัวที่เลือก ตัวคูณไต่ขึ้น · ทุบพลาดจบรอบ` : "One to six moles surface — whack every one you named to climb; miss and the round is gone"}
      stage={
        <div className="relative flex w-full flex-col items-center justify-center gap-4 px-3 py-5 sm:px-5">
          <ResultBanner compact mobileLast won={banner ? banner.won : null} text={banner?.text ?? ""} sub={banner?.sub} />

          {/* CHANGED (Round 76): the field is a hexagon cluster of ten holes in a
              dug-earth pit, not a row of seven dice. Every hole is sized from the pit
              width (23%, so ~147px on a desktop card and ~78px on a 360px phone)
              instead of a fixed 72px svg — that is what makes the desktop board
              finally read at arm's length rather than as seven tokens in the middle
              of a wide card. Rows: 3, 4, 3; the odd rows are inset half a hole, so
              the figure keeps an even gap all the way round. */}
          <div
            className="relative w-full max-w-[32rem]"
            style={{ transform: `translate(${shakeOffset.x}px, ${shakeOffset.y}px)` }}
          >
            <div
              className="relative overflow-hidden rounded-[1.6rem] px-2 pb-5 pt-6 sm:px-3 sm:pt-7"
              style={{
                background:
                  "radial-gradient(120% 90% at 50% 0%, #6b4a2a 0%, #503620 40%, #3a2814 72%, #251a0c 100%)",
                boxShadow: "inset 0 2px 0 rgba(255,214,160,0.18), inset 0 -8px 24px rgba(0,0,0,0.6), 0 24px 60px -26px rgba(0,0,0,0.9)",
              }}
            >
              {/* clods and pebbles on the surface */}
              {[...Array(34)].map((_, i) => {
                const x = (i * 37) % 97;
                const y = (i * 61) % 93;
                const r = 0.6 + ((i * 13) % 9) / 6;
                return (
                  <span
                    key={i}
                    className="pointer-events-none absolute rounded-full"
                    style={{
                      left: `${x}%`,
                      top: `${y}%`,
                      width: `${r * 5}px`,
                      height: `${r * 4}px`,
                      background: i % 3 === 0 ? "rgba(0,0,0,0.28)" : "rgba(190,150,100,0.16)",
                    }}
                  />
                );
              })}

              {/* the field: three staggered rows of holes */}
              <div className="relative mx-auto w-full" style={{ aspectRatio: `1 / ${PIT_RATIO}` }}>
                {HOLE_POINTS.map(({ x, y }, idx) => {
                  const hit = hits.includes(idx);
                  const isMole = Boolean(moleHoles?.includes(idx)) || (!hasStarted && !busy && !live && !banner && peek.includes(idx));
                  const isStruck = struck?.hole === idx;
                  const whacked = isStruck && struck?.kind === "mole";
                  const dirt = isStruck && struck?.kind === "miss";
                  const armed = live && !hit;
                  const up = isMole && !hit;
                  const state: "idle" | "mole" | "hit" | "miss" | "revealed" = whacked
                    ? "hit"
                    : dirt
                      ? "miss"
                      : up
                        ? "mole"
                        : hit && isMole
                          ? "revealed"
                          : "idle";
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => void pick(idx)}
                      data-hole-state={state}
                      disabled={!live || busy || hit}
                      aria-label={`${th ? "หลุม" : "Hole"} ${idx + 1}`}
                      className={cn(
                        "group absolute -translate-x-1/2 -translate-y-1/2 rounded-2xl p-0 transition-transform",
                        armed && "hover:z-10 hover:brightness-110 active:scale-95",
                        hit && "opacity-60",
                      )}
                      style={{
                        left: `${x}%`,
                        top: `${y}%`,
                        width: `${HOLE_W}%`,
                        aspectRatio: "120 / 103",
                      }}
                    >
                      {up && armed ? (
                        <span className="pointer-events-none absolute inset-x-[14%] bottom-[26%] h-[10%] rounded-full bg-emerald-300/30 blur-[5px] fx-tap-pulse" />
                      ) : null}
                      <span className={cn("block h-full w-full", whacked && "animate-[mole-struck_300ms_ease-in_both]")}>
                        <MoleHole state={state} size={120} uid={`h${idx}`} className="h-full w-full" />
                      </span>
                      {hit && isMole ? (
                        <span className="absolute right-[6%] top-[2%] flex h-[22%] min-h-4 w-[22%] min-w-4 items-center justify-center rounded-full bg-emerald-400 text-[10px] font-black text-emerald-950 shadow">
                          ✓
                        </span>
                      ) : null}
                      {dirt ? (
                        <span className="absolute right-[6%] top-[2%] flex h-[22%] min-h-4 w-[22%] min-w-4 items-center justify-center rounded-full bg-rose-500 text-[10px] font-black text-white shadow">
                          ✕
                        </span>
                      ) : null}
                      <span className="pointer-events-none absolute inset-x-0 bottom-0 text-center text-[10px] font-bold uppercase tracking-[0.14em] text-amber-200/30 sm:text-[10px]">
                        {idx + 1}
                      </span>
                    </button>
                  );
                })}
              </div>

            </div>

            {/* CHANGED (Round 76): the round's numbers live in one compact bar under
                the pit — hits, the rung you are on and the rung the next mole pays.
                The old meter repeated the panel and pushed the board off-centre. */}
            <div className="mt-3 flex w-full items-center gap-2 rounded-xl border border-white/[0.07] bg-black/35 px-3 py-2">
              <Shovel className="h-4 w-4 shrink-0 text-amber-300/70" />
              <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/35">
                  {th ? "ทุบโดน" : "Hits"}{" "}
                  <span className="font-mono text-[11px] text-white/70">
                    {hits.length}/{hitsNeeded}
                  </span>
                </span>
                <span className="flex items-center gap-2 font-mono text-[11px] font-bold">
                  <span className="text-gold">×{fmtMult(mult)}</span>
                  {live && hits.length > 0 && hits.length < hitsNeeded ? (
                    <span className="inline-flex items-center gap-0.5 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-1.5 py-0.5 text-emerald-300">
                      <ArrowUpRight className="h-3 w-3" />×{fmtMult(nextMult)}
                    </span>
                  ) : null}
                </span>
              </div>
            </div>

            {/* progress bar fills as the moles are cleared */}
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-gold transition-[width] duration-400"
                style={{ width: `${hitsNeeded ? (hits.length / hitsNeeded) * 100 : 0}%` }}
              />
            </div>

            {/* floating multiplier / payout over the field */}
            {floaty ? (
              <div className="pointer-events-none absolute inset-x-0 top-1/3 flex justify-center">
                <span
                  className={cn(
                    "animate-[floaty-rise_1050ms_ease-out_both] rounded-full px-3.5 py-1.5 font-mono text-xl font-black shadow-xl",
                    banner && !banner.won
                      ? "bg-rose-950/85 text-rose-200 ring-1 ring-rose-400/40"
                      : "bg-black/75 text-gold ring-1 ring-gold/40",
                  )}
                >
                  {floaty}
                </span>
              </div>
            ) : null}
          </div>
        </div>
      }
      below={
        <ArcadeHistory compact rows={demo ? demoRounds : history} th={th} detail={(row) => `${fmt(row.stake_value)} → ${fmt(row.payout_value)}`} />
      }
      panel={
        <>
          <Card className="flex flex-col gap-3 p-4">
            <BalanceLine balance={balance} demo={demo} th={th} />
            <StakeAmountInput
              value={pointsText}
              onChange={setPointsText}
              th={th}
              max={maxStake}
              disabled={busy || live}
              rtpPercent={rtpMap.moles}
            />
            <div>
              <div className="mb-1.5 flex items-center justify-between text-[12px] font-semibold uppercase tracking-[0.14em] text-white/40">
                <span>{th ? "จำนวนตุ่น" : "Moles"}</span>
                <span className="text-white/55">{th ? `ต้องทุบให้โดน ${molesChoice} ตัว` : `land ${molesChoice} hits`}</span>
              </div>
              <div className="grid grid-cols-6 gap-1 rounded-xl border border-white/[0.07] bg-black/25 p-1">
                {[1, 2, 3, 4, 5, 6].map((m) => (
                  <button
                    key={m}
                    type="button"
                    disabled={busy || live}
                    onClick={() => setMolesChoice(m)}
                    className={cn("rounded-lg px-1 py-1.5 text-xs font-bold transition", molesChoice === m ? "bg-white/10 text-white" : "text-white/45 hover:bg-white/[0.06]")}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-white/[0.05] bg-black/20 px-3 py-2">
                <div className="text-[10px] uppercase tracking-wider text-white/35">{th ? "ตอนนี้" : "Now"}</div>
                <div className="font-mono text-sm font-bold text-white/80">×{fmtMult(mult)}</div>
              </div>
              <div className="rounded-xl border border-white/[0.05] bg-black/20 px-3 py-2">
                <div className="text-[10px] uppercase tracking-wider text-white/35">{th ? "ถัดไป" : "Next"}</div>
                <div className="font-mono text-sm font-bold text-emerald-300">×{fmtMult(live ? nextMult : molesMultiplier(molesChoice, 1))}</div>
              </div>
            </div>
            {!demo && !profile ? (
              <p className="rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2.5 text-center text-sm text-white/55">
                {th ? "เข้าสู่ระบบเพื่อเล่นจริง หรือใช้โหมดทดลอง" : "Sign in to play for real, or switch to demo"}
              </p>
            ) : live ? (
              <Button onClick={() => void cashout()} disabled={busy || hits.length === 0} className="w-full">
                {hits.length === 0
                  ? th ? "เปิดหลุมแรกก่อน" : "Open a hole first"
                  : busy ? "…" : `${th ? "เก็บ" : "Cash out"} ×${fmtMult(mult)}`}
              </Button>
            ) : (
              <Button onClick={() => void start()} disabled={!canStart} className="w-full">
                {busy ? (th ? "กำลังเริ่ม…" : "Starting…") : th ? "เริ่ม" : "Start"}
              </Button>
            )}
            <ConfigWarning show={usingDefaults} th={th} />
          </Card>
        </>
      }
      mobileBar={
        <MobilePlayBar
          result={banner}
          label={live ? (th ? "ถอนได้ตอนนี้" : "Cash-out value") : th ? "เดิมพัน" : "Stake"}
          value={live ? `${fmt(Math.floor(points * mult))} ${th ? "พอยต์" : "pts"} · ×${mult.toFixed(2)}` : `${fmt(points)} ${th ? "พอยต์" : "pts"}`}
          actionLabel={live ? hits.length === 0 ? (th ? "เลือกหลุม" : "Choose a hole") : th ? "ถอน" : "Cash out" : th ? "เริ่ม" : "Start"}
          onAction={() => {
            if (!live) void start();
            else if (hits.length === 0) scrollToGameStage();
            else void cashout();
          }}
          disabled={busy || (!live && !canStart)}
          loading={busy}
          secondary={live ? (
            <MobileBarButton label={th ? "ไปยังกระดานหลุม" : "Go to the mole board"} onClick={scrollToGameStage}>
              {th ? "กระดาน" : "Board"}
            </MobileBarButton>
          ) : null}
        />
      }
    />
  );
}
