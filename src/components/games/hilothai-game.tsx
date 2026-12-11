"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Dices, RotateCcw, Undo2 } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobilePlayBar, ResultBanner, arcadeError, useArcadeWallet } from "@/components/arcade-ui";
import { BetPlaque, Chip, CoinSplash, LampCone, Rivet, RoomGlow, TableStatus } from "@/components/games/casino/stage";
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
import { Die3D } from "@/lib/table-art";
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
      className={cn("min-h-[3.3rem] border-[#d8b25c]/35 bg-[#33110a]/55 text-[#f8ecd4] hover:bg-[#431708]/70", className)}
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
      sub={th ? "เสื่อสาน · ถ้วยมะพร้าว · ลูกเต๋าสามลูก" : "Rattan mat · coconut bowl · three dice"}
      stage={
        <RoomGlow className="casino-fx relative flex min-h-[40rem] flex-col items-center overflow-hidden px-2 py-6 sm:px-5" warm="#ffc47a" cool="#3f6f4f">
          <LampCone x="50%" width={80} intensity={0.8} />
          <ResultBanner mobileLast won={banner ? banner.won : null} text={banner?.text ?? ""} sub={banner?.sub} />

          {/* ── the mat ─────────────────────────────────────────────── */}
          <div className="relative w-full max-w-[46rem]" style={{ perspective: "1400px" }}>
            {/* dice + bowl sit above the mat, upright */}
            <div className="relative z-20 mx-auto mb-[-3.4rem] flex h-[7.5rem] items-end justify-center gap-3 sm:mb-[-3.8rem]">
              {dice.map((value, i) => (
                <div
                  key={i}
                  className="relative transition-transform duration-300"
                  style={{ transform: rolling ? "translateY(-4px)" : "translateY(0)" }}
                >
                  <Die3D face={value} size={56} rolling={rolling} spin={spin + i} />
                </div>
              ))}
            </div>

            {/* coconut-shell bowl */}
            {covered && (
              <div className="pointer-events-none absolute inset-x-0 top-[-0.6rem] z-30 flex justify-center">
                <div style={{ animation: "shell-rattle 520ms cubic-bezier(0.36,0.07,0.19,0.97) 1 both" }}>
                  <svg viewBox="0 0 220 130" className="w-[16rem] drop-shadow-[0_18px_18px_rgba(0,0,0,0.7)] sm:w-[19rem]" aria-hidden>
                    <defs>
                      <linearGradient id="woodBowl" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stopColor="#c98a4b" />
                        <stop offset="30%" stopColor="#8d5525" />
                        <stop offset="62%" stopColor="#5a3315" />
                        <stop offset="100%" stopColor="#331a08" />
                      </linearGradient>
                    </defs>
                    <ellipse cx="110" cy="118" rx="96" ry="11" fill="rgba(0,0,0,0.55)" />
                    <path d="M10 112c0-52 45-96 100-96s100 44 100 96z" fill="url(#woodBowl)" />
                    <path d="M28 96c16-30 46-50 82-50 18 0 34 5 48 14-20-4-44-2-64 8-24 12-40 32-46 52-8-6-14-14-20-24z" fill="#e0a566" opacity="0.35" />
                    <path d="M34 74c22-30 52-46 86-46" stroke="#f0c08a" strokeOpacity="0.35" strokeWidth="3" fill="none" strokeLinecap="round" />
                    <ellipse cx="110" cy="112" rx="100" ry="10" fill="none" stroke="#2a1606" strokeWidth="3" />
                    <ellipse cx="110" cy="110" rx="92" ry="7" fill="#1b0d03" opacity="0.8" />
                    <ellipse cx="110" cy="12" rx="16" ry="6" fill="#8d5525" />
                  </svg>
                </div>
              </div>
            )}

            {/* felt → mat */}
            <div
              className="relative overflow-hidden rounded-[1.6rem] border border-[#e3c07a]/30"
              style={{
                transform: "rotateX(15deg)",
                transformOrigin: "50% 0%",
                background:
                  "linear-gradient(178deg, #6b3a15 0%, #7c4519 22%, #8b4f1d 46%, #743d14 74%, #572a0c 100%)",
                boxShadow:
                  "inset 0 1px 0 rgba(255,220,160,0.3), inset 0 -26px 46px rgba(0,0,0,0.6), 0 34px 56px -32px #000",
              }}
            >
              {/* woven rattan texture */}
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    "repeating-linear-gradient(90deg, rgba(255,214,150,0.10) 0 6px, rgba(90,45,10,0.16) 6px 12px), repeating-linear-gradient(0deg, rgba(255,214,150,0.07) 0 5px, rgba(60,28,6,0.2) 5px 11px)",
                  backgroundBlendMode: "overlay",
                }}
              />
              <div
                aria-hidden
                className="pointer-events-none absolute inset-[10px] rounded-[1.2rem] border border-[#f3d79b]/25"
                style={{ boxShadow: "inset 0 0 0 1px rgba(90,45,10,0.5)" }}
              />
              <Rivet className="left-3 top-3" />
              <Rivet className="right-3 top-3" />
              <Rivet className="left-3 bottom-3" />
              <Rivet className="right-3 bottom-3" />

              <div className="relative px-3 pb-4 pt-[4.2rem] sm:px-5">
                {/* mat header */}
                <div className="mb-2 flex items-center justify-between rounded-lg border border-[#f3d79b]/25 bg-[#2a1206]/55 px-3 py-1.5">
                  <span className="font-display text-[12px] font-extrabold uppercase tracking-[0.2em] text-[#ffdc9a]">
                    {th ? "ไฮโลไทย" : "HI-LO THAI"}
                  </span>
                  <span className="flex items-center gap-1.5 font-mono text-[11px] font-bold text-[#ffe9bd]">
                    <Dices className="h-3.5 w-3.5 text-[#ffcf7a]" />
                    {result ? `${result.sum}` : th ? "—" : "—"}
                    {result?.triple && <span className="text-[#8affc0]">· {th ? "ตอง" : "TRIPLE"}</span>}
                  </span>
                </div>

                {/* low / high */}
                <div className="grid grid-cols-2 gap-1.5">
                  {spot(
                    "low",
                    <span className="flex flex-col items-center">
                      <span className="font-display text-[15px] font-extrabold text-[#ffe2ab]">{th ? "ต่ำ 4–10" : "LOW 4–10"}</span>
                      <span className="text-[10px] text-[#f0cf85]/70">{th ? "ตองเสีย" : "triple loses"}</span>
                    </span>,
                    `1:${payouts.lowHigh}`,
                    "min-h-[4.1rem] bg-[#123f2c]/55 hover:bg-[#174e37]/70",
                  )}
                  {spot(
                    "high",
                    <span className="flex flex-col items-center">
                      <span className="font-display text-[15px] font-extrabold text-[#ffe2ab]">{th ? "สูง 11–17" : "HIGH 11–17"}</span>
                      <span className="text-[10px] text-[#f0cf85]/70">{th ? "ตองเสีย" : "triple loses"}</span>
                    </span>,
                    `1:${payouts.lowHigh}`,
                    "min-h-[4.1rem] bg-[#4a1220]/55 hover:bg-[#5c182a]/70",
                  )}
                </div>

                {/* odd / even */}
                <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                  {spot("odd", <span className="font-display text-[13px] font-bold">{th ? "คี่" : "ODD"}</span>, `1:${payouts.oddEven}`, "min-h-[2.9rem] bg-[#1e2a4a]/50")}
                  {spot("even", <span className="font-display text-[13px] font-bold">{th ? "คู่" : "EVEN"}</span>, `1:${payouts.oddEven}`, "min-h-[2.9rem] bg-[#2c1e46]/50")}
                </div>

                {/* singles */}
                <div className="mt-2">
                  <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.16em] text-[#ffdc9a]/70">
                    <span>{th ? "หน้าเดียว · จ่ายตามจำนวนลูก" : "Single face · paid per die"}</span>
                    <span className="font-mono normal-case tracking-normal">{payouts.single1}:{payouts.single2}:{payouts.single3}</span>
                  </div>
                  <div className="grid grid-cols-6 gap-1">
                    {[1, 2, 3, 4, 5, 6].map((n) =>
                      spot(`single:${n}`, <span className="flex flex-col items-center gap-0.5">{dieValue(n)}</span>, null, "min-h-[3.1rem] py-1.5", `${th ? "หน้า" : "Face"} ${n}`),
                    )}
                  </div>
                </div>

                {/* pair */}
                <div className="mt-1.5">
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#ffdc9a]/70">
                    {th ? `คู่เหมือน · ${payouts.pair}:1` : `Pair · ${payouts.pair}:1`}
                  </div>
                  <div className="grid grid-cols-6 gap-1">
                    {[1, 2, 3, 4, 5, 6].map((n) =>
                      spot(`pair:${n}`, <span className="flex items-center gap-1 opacity-90">{dieValue(n)}<MiniFace value={n} size={22} /></span>, null, "min-h-[2.6rem] py-1", `${th ? "คู่" : "Pair"} ${n}`),
                    )}
                  </div>
                </div>

                {/* triples */}
                <div className="mt-1.5 grid grid-cols-4 gap-1">
                  {spot(
                    "anytriple",
                    <span className="font-display text-[11px] font-bold leading-tight">{th ? "ตองใดก็ได้" : "ANY TRIPLE"}</span>,
                    `${payouts.anyTriple}:1`,
                    "min-h-[2.5rem] bg-[#123f2c]/45",
                  )}
                  {[1, 2, 3].map((n) =>
                    spot(`triple:${n}`, <span className="flex items-center gap-1">{dieValue(n)}{dieValue(n)}</span>, `${payouts.triple}:1`, "min-h-[2.5rem] py-1"),
                  )}
                </div>
                <div className="mt-1 grid grid-cols-4 gap-1">
                  <span className="col-span-1 flex items-center justify-center rounded-lg border border-[#f3d79b]/15 bg-[#2a1206]/40 text-[10px] font-semibold text-[#ffdc9a]/60">
                    {th ? "ตองเฉพาะ" : "TRIPLE"}
                  </span>
                  {[4, 5, 6].map((n) => spot(`triple:${n}`, <span className="flex items-center gap-1">{dieValue(n)}{dieValue(n)}</span>, `${payouts.triple}:1`, "min-h-[2.5rem] py-1"))}
                </div>

                {/* sums */}
                <div className="mt-2">
                  <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.16em] text-[#ffdc9a]/70">
                    <span>{th ? "แต้มรวม" : "Total sum"}</span>
                    <span className="normal-case tracking-normal text-[#ffdc9a]/45">{th ? "จ่ายรวมเงินเดิมพัน" : "total return"}</span>
                  </div>
                  <div className="grid grid-cols-7 gap-1">
                    {Array.from({ length: 14 }, (_, i) => i + 4).map((n) =>
                      spot(`sum:${n}`, <span className="font-mono text-[13px] font-black">{n}</span>, sumPayout(n), "min-h-[2.4rem] py-1 bg-[#241005]/60"),
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* front rail */}
            <div
              aria-hidden
              className="relative mx-auto -mt-2 h-4 w-[94%] rounded-b-[1.2rem]"
              style={{ background: "linear-gradient(180deg, #7a4a1f 0%, #43250d 60%, #221205 100%)", boxShadow: "0 14px 24px -14px #000" }}
            />
          </div>

          {banner?.won && <CoinSplash seed={splash} count={16} className="z-30" />}

          <TableStatus
            state={rolling ? "active" : banner ? banner.won ? "won" : "lost" : "ready"}
            label={rolling ? (th ? "กำลังทอย" : "Rolling") : banner ? (banner.won ? (th ? "ชนะ" : "Won") : (th ? "จบรอบ" : "Settled")) : (th ? "พร้อมเดิมพัน" : "Ready")}
            icon={<Dices className="h-3.5 w-3.5 text-gold" />}
            className="mt-auto"
          >
            {rolling ? (th ? "กำลังเขย่าถ้วย…" : "Rattling the bowl…") : th ? "เลือกชิปแล้ววางเดิมพันบนเสื่อ" : "Pick a chip and cover any area"}
          </TableStatus>
        </RoomGlow>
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
