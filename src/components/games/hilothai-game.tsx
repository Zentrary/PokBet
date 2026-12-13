"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Dices, RotateCcw, Undo2 } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobilePlayBar, ResultBanner, arcadeError, useArcadeWallet } from "@/components/arcade-ui";
import { BetPlaque, Chip, CoinSplash } from "@/components/games/casino/stage";
import { BrassBowl, HiLoMat, TriangleDice } from "@/components/games/casino/hilothai-board";
import { useAuth, useToast } from "@/components/providers";
import { Button, Card } from "@/components/ui";
import { useDemoWallet, usePlayMode } from "@/lib/demo";
import { useI18n } from "@/lib/i18n";
import { casinoChips } from "@/lib/casino-chips";
import {
  parseBetKey,
  settleHiLoThai,
  type HiLoThaiBet,
  type HiLoThaiPayouts,
} from "@/lib/hilothai";
import { sfx, tableSfx } from "@/lib/sound";
import { supabase } from "@/lib/supabase";
import { useCasinoConfig } from "@/lib/use-casino-config";
import { useRoundHistory, type RoundRow } from "@/lib/use-game-config";
import { cn, fmt, uid } from "@/lib/utils";
import { useWinCelebration } from "@/lib/win-animations";
import { particlePresets, useFullscreenParticles } from "@/lib/particles";
import { rtpEngine } from "@/lib/rtp-stats";

/**
 * ไฮโลไทย — the Thai hi-lo mat, with the local board and the local paytable.
 *
 * A woven rattan mat on a teak floor, a coconut-shell bowl and three ivory dice.
 * The bowl rattles, lifts, and the dice settle on the mat; every printed area the
 * player covered pays the Thai way (ต่ำ/สูง void on a triple, a single number paid
 * per die). Rolls come from `tcg_hilothai_play`; demo settles with the same maths.
 */

const CHIPS = [10, 25, 50, 100, 250, 500];
const FINE_CHIPS = [1, 5, 10, 25, 50, 100, 250, 500];

type BetMap = Record<string, number>;
type BetLogEntry = { key: string; amount: number };

type HiLoPayload = {
  dice: number[];
  sum: number;
  triple: boolean;
  rows: { type: string; value: number | null; points: number; multiplier: number; won: boolean; payout: number }[];
  payout_points: number;
  balance?: number;
};

const PIPS: Record<number, [number, number][]> = {
  1: [[0.5, 0.5]],
  2: [[0.28, 0.28], [0.72, 0.72]],
  3: [[0.26, 0.26], [0.5, 0.5], [0.74, 0.74]],
  4: [[0.28, 0.28], [0.72, 0.28], [0.28, 0.72], [0.72, 0.72]],
  5: [[0.27, 0.27], [0.73, 0.27], [0.5, 0.5], [0.27, 0.73], [0.73, 0.73]],
  6: [[0.28, 0.22], [0.72, 0.22], [0.28, 0.5], [0.72, 0.5], [0.28, 0.78], [0.72, 0.78]],
};

/** A die face drawn small for the betting plaques. */
function MiniFace({ value, size = 20 }: { value: number; size?: number }) {
  return (
    <span
      className="relative inline-block rounded-[4px] border border-[#d9c79a]/70 bg-[#f7f1e1]"
      style={{ width: size, height: size, boxShadow: "inset 0 -2px 3px rgba(120,100,60,0.35)" }}
      aria-hidden
    >
      {PIPS[value].map(([x, y], i) => (
        <span
          key={i}
          className="absolute rounded-full bg-[#2a2318]"
          style={{ left: `${x * 100}%`, top: `${y * 100}%`, width: 3.2, height: 3.2, transform: "translate(-50%,-50%)" }}
        />
      ))}
    </span>
  );
}

export function HiLoThaiGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile } = useAuth();
  const { push } = useToast();
  const { config, loading: configLoading } = useCasinoConfig();
  const { demo } = usePlayMode();
  const demoWallet = useDemoWallet();
  const { wallet, setWallet } = useArcadeWallet(profile?.id ?? null);
  const { rows: realHistory, reload: reloadHistory } = useRoundHistory("hilothai", profile?.id ?? null);
  const [demoRounds, setDemoRounds] = useState<RoundRow[]>([]);

  const minBet = Number(config.hilothai_min_bet || 10);
  const maxBet = Number(config.hilothai_max_bet || 50_000);
  const payouts = useMemo<HiLoThaiPayouts>(
    () => ({
      lowHigh: Number(config.hilothai_lowhigh_payout ?? 1),
      oddEven: Number(config.hilothai_oddeven_payout ?? 1),
      single1: Number(config.hilothai_single1_payout ?? 1),
      single2: Number(config.hilothai_single2_payout ?? 2),
      single3: Number(config.hilothai_single3_payout ?? 3),
      pair: Number(config.hilothai_pair_payout ?? 10),
      triple: Number(config.hilothai_triple_payout ?? 150),
      anyTriple: Number(config.hilothai_anytriple_payout ?? 30),
      sums: { 4: 60, 5: 30, 6: 17, 7: 12, 8: 8, 9: 6, 10: 6, 11: 6, 12: 6, 13: 8, 14: 12, 15: 17, 16: 30, 17: 60 },
    }),
    [
      config.hilothai_lowhigh_payout, config.hilothai_oddeven_payout,
      config.hilothai_single1_payout, config.hilothai_single2_payout, config.hilothai_single3_payout,
      config.hilothai_pair_payout, config.hilothai_triple_payout, config.hilothai_anytriple_payout,
    ],
  );
  const chips = useMemo(() => casinoChips(minBet, maxBet, CHIPS, FINE_CHIPS), [minBet, maxBet]);

  const [chip, setChip] = useState(chips[0]);
  const [bets, setBets] = useState<BetMap>({});
  const [betLog, setBetLog] = useState<BetLogEntry[]>([]);
  const [rolling, setRolling] = useState(false);
  const [covered, setCovered] = useState(false);
  const [dice, setDice] = useState<number[]>([2, 5, 3]);
  const [spin, setSpin] = useState(0);
  const [result, setResult] = useState<{ dice: number[]; sum: number; triple: boolean } | null>(null);
  const [banner, setBanner] = useState<{ won: boolean; text: string; sub?: string } | null>(null);
  const [splash, setSplash] = useState(0);
  const [removeMode, setRemoveMode] = useState(false);
  const timers = useRef<number[]>([]);
  const busy = useRef(false);
  const operationKey = useRef<string | null>(null);

  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), []);
  const activeChip = chips.includes(chip) ? chip : chips[0];

  const total = useMemo(() => Object.values(bets).reduce((a, b) => a + b, 0), [bets]);
  const balance = demo ? demoWallet.balance : wallet;
  const canRoll =
    config.hilothai_enabled &&
    !configLoading &&
    !rolling &&
    total >= minBet &&
    total <= maxBet &&
    (demo ? total <= demoWallet.balance : Boolean(profile) && (wallet === null || total <= wallet));

  const addChip = (key: string) => {
    if (rolling) return;
    const next = total + activeChip;
    if (next > maxBet) {
      push(th ? "เดิมพันรวมเกินเพดานของเกมนี้" : "Total stake above this table's maximum", "error");
      return;
    }
    if (demo ? next > demoWallet.balance : wallet !== null && next > wallet) {
      push(th ? "พอยต์ไม่พอ" : "Not enough points", "error");
      return;
    }
    sfx.click();
    setBets((prev) => ({ ...prev, [key]: (prev[key] ?? 0) + activeChip }));
    setBetLog((prev) => [...prev, { key, amount: activeChip }]);
  };

  const pullChip = (key: string) => {
    if (rolling) return;
    const index = betLog.map((entry) => entry.key).lastIndexOf(key);
    if (index < 0) return;
    const entry = betLog[index];
    sfx.click();
    setBetLog((prev) => [...prev.slice(0, index), ...prev.slice(index + 1)]);
    setBets((prev) => {
      const left = (prev[key] ?? 0) - entry.amount;
      const next = { ...prev };
      if (left <= 0) delete next[key];
      else next[key] = left;
      return next;
    });
  };

  const undo = () => {
    if (rolling || betLog.length === 0) return;
    pullChip(betLog[betLog.length - 1].key);
  };

  const clear = () => {
    if (rolling) return;
    setBets({});
    setBetLog([]);
  };

  const finish = (finalDice: number[], stakeValue: number, payout: number, balanceAfter: number | undefined, demoRound: boolean) => {
    const sum = finalDice.reduce((a, b) => a + b, 0);
    const triple = finalDice[0] === finalDice[1] && finalDice[1] === finalDice[2];
    const net = payout - stakeValue;
    setRolling(false);
    setCovered(false);
    setResult({ dice: finalDice, sum, triple });
    busy.current = false;
    setBanner({
      won: net > 0,
      text: `${sum} · ${triple ? (th ? "ตอง!" : "Triple!") : sum >= 11 ? (th ? "สูง" : "High") : th ? "ต่ำ" : "Low"}`,
      sub: `${net >= 0 ? "+" : "−"}${fmt(Math.abs(net))} ${th ? "พอยต์" : "points"}`,
    });
    if (net > 0) {
      sfx.win();
      setSplash((n) => n + 1);
    } else sfx.lose();
    setBets({});
    setBetLog([]);
    setRemoveMode(false);

    if (demoRound) {
      if (payout > 0) demoWallet.gain(payout);
      setDemoRounds((rows) =>
        [
          {
            created_at: new Date().toISOString(),
            won: net > 0,
            stake_value: stakeValue,
            payout_value: payout,
            detail: { dice: finalDice, sum },
          } as RoundRow,
          ...rows,
        ].slice(0, 8),
      );
    } else {
      if (typeof balanceAfter === "number") setWallet(balanceAfter);
      void reloadHistory();
    }
  };

  const rollTo = (finalDice: number[], stakeValue: number, payout: number, balanceAfter: number | undefined, demoRound: boolean) => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const rattleMs = reduced ? 180 : 1050;
    setRolling(true);
    setResult(null);
    setBanner(null);
    setCovered(true);
    setSpin((n) => n + 1);
    tableSfx.diceShake();
    timers.current.push(
      window.setTimeout(() => {
        // The lid comes off; land the three confirmed dice in a readable rhythm.
        setCovered(false);
        setDice(finalDice);
        tableSfx.diceLand();
        timers.current.push(window.setTimeout(() => tableSfx.diceLand(), reduced ? 55 : 90));
        timers.current.push(window.setTimeout(() => tableSfx.diceLand(), reduced ? 110 : 180));
        timers.current.push(
          window.setTimeout(() => finish(finalDice, stakeValue, payout, balanceAfter, demoRound), reduced ? 220 : 460),
        );
      }, rattleMs),
    );
  };

  const roll = async () => {
    if (!canRoll || busy.current) return;
    busy.current = true;
    const stakeValue = total;
    const betList: HiLoThaiBet[] = Object.entries(bets)
      .filter(([, points]) => points > 0)
      .map(([key, points]) => ({ ...parseBetKey(key), points }));

    sfx.bet();

    if (demo) {
      demoWallet.spend(stakeValue);
      const finalDice = [1, 1, 1].map(() => 1 + Math.floor(Math.random() * 6));
      const settled = settleHiLoThai(finalDice, betList, payouts);
      rollTo(finalDice, stakeValue, settled.payout, undefined, true);
      return;
    }

    const idem = operationKey.current ?? uid();
    operationKey.current = idem;
    const { data, error } = await supabase.rpc("tcg_hilothai_play", {
      p_bets: betList,
      p_idem: idem,
      p_legal: true,
    });
    if (error) {
      busy.current = false;
      operationKey.current = null;
      setRolling(false);
      push(arcadeError(error, th), "error");
      sfx.error();
      return;
    }
    operationKey.current = null;
    const payload = data as HiLoPayload;
    rollTo((payload.dice ?? []).map(Number), stakeValue, Number(payload.payout_points ?? 0), payload.balance, false);
  };

  const spot = (key: string, node: React.ReactNode, hint: React.ReactNode, className?: string, ariaLabel?: string) => (
    <BetPlaque
      key={key}
      amount={bets[key] ?? 0}
      hint={hint}
      disabled={rolling}
      state={removeMode ? "selected" : "idle"}
      onClick={() => (removeMode ? pullChip(key) : addChip(key))}
      onContextMenu={(e) => {
        e.preventDefault();
        pullChip(key);
      }}
      tone="paper"
      className={cn("min-h-[3.3rem]", className)}
      ariaLabel={ariaLabel}
    >
      {node}
    </BetPlaque>
  );

  const sumPayout = (n: number) => `${payouts.sums[n]}×`;
  const dieValue = (n: number) => <MiniFace value={n} size={22} />;

  return (
    <ArcadeLayout
      title={th ? "ไฮโลไทย" : "Thai Hi-Lo"}
      sub={th ? "ไฮโลไทยบนเสื่อสาน ถ้วยมะพร้าว และลูกเต๋าสามลูก" : "Thai hi-lo on a woven mat with a coconut bowl and three dice."}
      stage={
        <div className="relative flex w-full flex-col items-center overflow-hidden px-2 py-4 sm:px-5">
          <ResultBanner mobileLast won={banner ? banner.won : null} text={banner?.text ?? ""} sub={banner?.sub} />

          <div className="relative w-full max-w-[46rem]">
            <HiLoMat>
              {/* flow layout: every printed row keeps its size and the cloth grows with it */}
              <div className="relative flex flex-col gap-1.5 px-[4%] py-[4%]">
                {/* the board's printed head, set as type so it keeps its proportion on a
                    phone and the dice can never land on top of it */}
                <div className="flex flex-col items-center pb-0.5">
                  <div className="font-display text-[24px] font-extrabold leading-none tracking-[0.34em] text-[#8e2418] sm:text-[38px] sm:tracking-[0.4em]">
                    HI · LO
                  </div>
                  <div className="mt-1.5 h-px w-3/5 bg-[#8e2418]/30" />
                </div>
                <div className="flex items-center justify-center pb-1 pt-1">
                  <div className="relative flex items-center justify-center">
                    <div className={cn("transition-opacity duration-200", covered && "opacity-0")}>
                      <TriangleDice faces={dice} rolling={rolling} size={50} />
                    </div>
                    {(covered || rolling) && (
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                        <BrassBowl rattling={rolling && covered} lifting={!covered && rolling} className="h-[190%] w-[190%]" />
                      </div>
                    )}
                  </div>
                  {result && (
                    <span className="ml-3 rounded-full border border-[#8e2418]/35 bg-[#f8f2e2]/90 px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#8e2418]">
                      {result.sum}
                      {result.triple && <span className="ml-1 text-[#2f7a4a]">· {th ? "ตอง" : "TRIPLE"}</span>}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  {spot(
                    "low",
                    <span className="flex flex-col items-center">
                      <span className="whitespace-nowrap font-display text-[13px] font-extrabold text-[#8e2418] sm:text-[15px]">{th ? "ต่ำ 4–10" : "LOW 4–10"}</span>
                      <span className="text-[10.5px] text-[#8e2418]/70">{th ? "ตองเสีย" : "triple loses"}</span>
                    </span>,
                    `1:${payouts.lowHigh}`,
                    "bg-[#e8efdb]",
                  )}
                  {spot(
                    "high",
                    <span className="flex flex-col items-center">
                      <span className="whitespace-nowrap font-display text-[13px] font-extrabold text-[#8e2418] sm:text-[15px]">{th ? "สูง 11–17" : "HIGH 11–17"}</span>
                      <span className="text-[10.5px] text-[#8e2418]/70">{th ? "ตองเสีย" : "triple loses"}</span>
                    </span>,
                    `1:${payouts.lowHigh}`,
                    "bg-[#f7e1d9]",
                  )}
                  {spot("odd", <span className="font-display text-[12px] font-bold sm:text-[13px]">{th ? "คี่" : "ODD"}</span>, `1:${payouts.oddEven}`, "bg-[#f7eed6]")}
                  {spot("even", <span className="font-display text-[12px] font-bold sm:text-[13px]">{th ? "คู่" : "EVEN"}</span>, `1:${payouts.oddEven}`, "bg-[#f2e2e4]")}
                </div>

                <div className="mt-0.5 flex items-center gap-2 px-0.5">
                  <span className="font-display text-[10.5px] font-bold uppercase tracking-[0.16em] text-[#8e2418]/95">{th ? "หน้าเดียว" : "SINGLE"}</span>
                  <span className="h-px flex-1 bg-[#8e2418]/25" />
                  <span className="text-[10.5px] text-[#8e2418]/70">{th ? "ออกกี่ลูกก็ได้" : "every die counts"}</span>
                </div>
                <div className="grid grid-cols-6 gap-1">
                  {[1, 2, 3, 4, 5, 6].map((n) =>
                    spot(`single:${n}`, <span className="flex flex-col items-center gap-0.5">{dieValue(n)}</span>, `${payouts.single3}:1`, "py-1", `${th ? "หน้า" : "Face"} ${n}`),
                  )}
                </div>

                <div className="mt-0.5 flex items-center gap-2 px-0.5">
                  <span className="font-display text-[10.5px] font-bold uppercase tracking-[0.16em] text-[#8e2418]/95">{th ? "คู่" : "PAIR"}</span>
                  <span className="h-px flex-1 bg-[#8e2418]/25" />
                  <span className="text-[10.5px] text-[#8e2418]/70">{th ? "ออกอย่างน้อย 2 ลูก" : "at least two dice"}</span>
                </div>
                <div className="grid grid-cols-6 gap-1">
                  {[1, 2, 3, 4, 5, 6].map((n) =>
                    spot(`pair:${n}`, <span className="flex items-center gap-1 opacity-90">{dieValue(n)}<MiniFace value={n} size={20} /></span>, `${payouts.pair}:1`, "py-1", `${th ? "คู่" : "Pair"} ${n}`),
                  )}
                </div>

                <div className="mt-0.5 flex items-center gap-2 px-0.5">
                  <span className="font-display text-[10.5px] font-bold uppercase tracking-[0.16em] text-[#8e2418]/95">{th ? "ตอง" : "TRIPLE"}</span>
                  <span className="h-px flex-1 bg-[#8e2418]/25" />
                  <span className="text-[10.5px] text-[#8e2418]/70">{th ? "ออกเหมือนกันทั้ง 3 ลูก" : "all three the same"}</span>
                </div>
                <div className="grid grid-cols-7 gap-1">
                  {spot(
                    "anytriple",
                    <span className="font-display text-[11px] font-bold leading-tight">{th ? "ตองรวม" : "ANY TRIPLE"}</span>,
                    `${payouts.anyTriple}:1`,
                    "bg-[#e8efdb]",
                  )}
                  {[1, 2, 3, 4, 5, 6].map((n) =>
                    spot(`triple:${n}`, <span className="flex items-center justify-center gap-0.5">{dieValue(n)}{dieValue(n)}</span>, `${payouts.triple}:1`, "px-1 py-1"),
                  )}
                </div>

                <div className="mt-0.5 flex items-center gap-2 px-0.5">
                  <span className="font-display text-[10.5px] font-bold uppercase tracking-[0.16em] text-[#8e2418]/95">{th ? "แตงแต้ม" : "TOTAL"}</span>
                  <span className="h-px flex-1 bg-[#8e2418]/25" />
                  <span className="text-[10.5px] text-[#8e2418]/70">{th ? "ทายผลรวม 4–17" : "call the total"}</span>
                </div>
                {/* Printed the way a real sic-bo mat is: LOW runs 4→10 across the top and HIGH
                    runs back 17→11 underneath, so every column holds a mirrored pair with the
                    same chance (4/17, 5/16 …). Sequential numbering made the board look like a
                    plain list and hid that symmetry. */}
                <div className="grid grid-cols-7 gap-1">
                  {[
                    [4, 5, 6, 7, 8, 9, 10],
                    [17, 16, 15, 14, 13, 12, 11],
                  ].flat().map((n) =>
                    spot(
                      `sum:${n}`,
                      <span className="flex flex-col items-center leading-none">
                        <span className="font-mono text-[13px] font-black">{n}</span>
                        <span className="text-[10.5px] font-semibold text-[#8e2418]/70">{sumPayout(n)}</span>
                      </span>,
                      null,
                      "py-1 bg-[#f7f2e6]",
                    ),
                  )}
                </div>
                <div className="flex items-center justify-between px-0.5 text-[10.5px] font-semibold text-[#8e2418]/65">
                  <span>{th ? "ต่ำ 4–10" : "LOW 4–10"}</span>
                  <span>{th ? "จ่ายเท่ากันทุกคู่" : "mirrored pairs pay alike"}</span>
                  <span>{th ? "สูง 11–17" : "HIGH 11–17"}</span>
                </div>
              </div>
            </HiLoMat>
          </div>
          {banner?.won && <CoinSplash seed={splash} count={16} className="z-30" />}
        </div>
      }
      panel={
        <>
          <Card className="flex flex-col gap-3 p-4">
            <BalanceLine balance={balance} demo={demo} th={th} />
            <div>
              <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.16em] text-white/40">
                <span>{th ? "ชิป" : "Chips"}</span>
                <span className="font-mono text-[11px] tracking-normal text-white/55">
                  {th ? "รวม" : "Total"} <span className="text-gold">{fmt(total)}</span>
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {chips.map((value) => (
                  <button
                    key={value}
                    type="button"
                    disabled={rolling}
                    onClick={() => {
                      setChip(value);
                      sfx.click();
                    }}
                    aria-pressed={activeChip === value}
                    className={cn("rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[#080b0f] disabled:cursor-not-allowed disabled:opacity-40", activeChip === value ? "ring-2 ring-gold/80" : "opacity-80 hover:opacity-100")}
                  >
                    <Chip value={value} size={38} />
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <button type="button" onClick={undo} disabled={rolling || betLog.length === 0}
                className="flex items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] py-2 text-[11px] font-semibold text-white/70 transition hover:bg-white/10 disabled:opacity-35">
                <Undo2 className="h-3.5 w-3.5" /> {th ? "ถอน" : "Undo"}
              </button>
              <button type="button" onClick={clear} disabled={rolling || total === 0}
                className="flex items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] py-2 text-[11px] font-semibold text-white/70 transition hover:bg-white/10 disabled:opacity-35">
                <RotateCcw className="h-3.5 w-3.5" /> {th ? "ล้าง" : "Clear"}
              </button>
              <button type="button" onClick={() => setRemoveMode((v) => !v)} disabled={rolling} aria-pressed={removeMode}
                className={cn("rounded-lg border py-2 text-[11px] font-semibold transition disabled:opacity-35",
                  removeMode ? "border-rose-400/60 bg-rose-500/15 text-rose-200" : "border-white/10 bg-white/[0.04] text-white/70 hover:bg-white/10")}>
                {th ? "เลิกชิป" : "Pull"}
              </button>
            </div>
            {!demo && !profile ? (
              <p className="rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2.5 text-center text-sm text-white/55">
                {th ? "เข้าสู่ระบบเพื่อเล่นจริง หรือใช้โหมดทดลอง" : "Sign in to play for real points, or switch to demo"}
              </p>
            ) : (
              <Button onClick={roll} disabled={!canRoll} className="w-full bg-[linear-gradient(180deg,#ffd9a0,#c9762c)] text-[#231204] hover:brightness-105">
                {rolling ? (th ? "เขย่า…" : "Shaking…") : th ? "เขย่าถ้วย" : "Shake the bowl"}
              </Button>
            )}
            <p className="text-center text-[11px] leading-4 text-white/35">
              {th ? `ขั้นต่ำ ${fmt(minBet)} · สูงสุด ${fmt(maxBet)} พอยต์` : `Min ${fmt(minBet)} · max ${fmt(maxBet)} points`}
            </p>
          </Card>
          <ArcadeHistory
            rows={demo ? demoRounds : realHistory}
            th={th}
            detail={(row) => {
              const d = row.detail as { dice?: number[]; sum?: number } | null;
              return `${fmt(row.stake_value)} → ${fmt(row.payout_value)}${d?.sum ? ` · ${d.sum}` : ""}`;
            }}
          />
        </>
      }
      mobileBar={
        <MobilePlayBar
          label={th ? "เดิมพัน" : "Stake"}
          value={`${fmt(total)}`}
          actionLabel={th ? "เขย่า" : "Shake"}
          onAction={roll}
          disabled={!canRoll}
          loading={rolling}
          result={banner ? { won: banner.won, text: banner.text, sub: banner.sub } : null}
        />
      }
      fillStage
    />
  );
}
