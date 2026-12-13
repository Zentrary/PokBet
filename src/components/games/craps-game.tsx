"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Info, RotateCcw, Undo2 } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobilePlayBar, ResultBanner, arcadeError, useArcadeWallet } from "@/components/arcade-ui";
import { BetPlaque, Chip, CoinSplash } from "@/components/games/casino/stage";
import { CrapsFelt, DiceTray } from "@/components/games/casino/craps-table";
import { useAuth, useToast } from "@/components/providers";
import { Button, Card } from "@/components/ui";
import { useDemoWallet, usePlayMode } from "@/lib/demo";
import { useI18n } from "@/lib/i18n";
import { casinoChips } from "@/lib/casino-chips";
import {
  CRAPS_RETURN,
  crapsStake,
  settleCraps,
  simulateHand,
  type CrapsBetType,
  type CrapsRoll,
} from "@/lib/craps";
import { sfx, tableSfx } from "@/lib/sound";
import { supabase } from "@/lib/supabase";
import { useCasinoConfig } from "@/lib/use-casino-config";
import { useRoundHistory, type RoundRow } from "@/lib/use-game-config";
import { cn, fmt, uid } from "@/lib/utils";
import { useWinCelebration } from "@/lib/win-animations";
import { particlePresets, useFullscreenParticles } from "@/lib/particles";
import { rtpEngine } from "@/lib/rtp-stats";

/**
 * แครปส์ (Craps) — the whole hand in one bet.
 *
 * The player covers the pass line, the don't, the field or any of the proposition
 * boxes; `tcg_craps_hand` resolves the come-out and every point roll and returns
 * the full roll list, which the table then replays as two dice thrown down the
 * felt. A puck flips to ON while a point is live, exactly like the felt table.
 */

const CHIPS = [10, 25, 50, 100, 250, 500];
const FINE_CHIPS = [1, 5, 10, 25, 50, 100, 250, 500];

type BetMap = Partial<Record<CrapsBetType, number>>;
type BetLogEntry = { key: CrapsBetType; amount: number };

type CrapsPayload = {
  rolls: CrapsRoll[];
  point: number | null;
  seven_out: boolean;
  rows: { id: CrapsBetType; stake: number; outcome: "win" | "lose" | "push"; payout: number; reason: string }[];
  payout_points: number;
  balance?: number;
};

const PROPS: CrapsBetType[] = ["any7", "anycraps", "yo", "aces", "twelve"];

export function CrapsGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile } = useAuth();
  const { push } = useToast();
  const { config, loading: configLoading } = useCasinoConfig();
  const { demo } = usePlayMode();
  const demoWallet = useDemoWallet();
  const { wallet, setWallet } = useArcadeWallet(profile?.id ?? null);
  const { rows: realHistory, reload: reloadHistory } = useRoundHistory("craps", profile?.id ?? null);
  const [demoRounds, setDemoRounds] = useState<RoundRow[]>([]);

  const minBet = Number(config.craps_min_bet || 10);
  const maxBet = Number(config.craps_max_bet || 50_000);
  const chips = useMemo(() => casinoChips(minBet, maxBet, CHIPS, FINE_CHIPS), [minBet, maxBet]);

  const [chip, setChip] = useState(chips[0]);
  const [bets, setBets] = useState<BetMap>({});
  const [betLog, setBetLog] = useState<BetLogEntry[]>([]);
  const [throwing, setThrowing] = useState(false);
  const [dice, setDice] = useState<[number, number]>([3, 4]);
  const [spin, setSpin] = useState(0);
  const [point, setPoint] = useState<number | null>(null);
  const [phase, setPhase] = useState<"comeout" | "point">("comeout");
  const [rollIndex, setRollIndex] = useState(0);
  const [totalRolls, setTotalRolls] = useState(0);
  const [banner, setBanner] = useState<{ won: boolean; text: string; sub?: string } | null>(null);
  const [splash, setSplash] = useState(0);
  const [removeMode, setRemoveMode] = useState(false);
  const timers = useRef<number[]>([]);
  const flash = useRef<number | null>(null);
  const busy = useRef(false);
  const operationKey = useRef<string | null>(null);

  useEffect(
    () => () => {
      timers.current.forEach((id) => window.clearTimeout(id));
      if (flash.current) window.clearInterval(flash.current);
    },
    [],
  );
  const activeChip = chips.includes(chip) ? chip : chips[0];

  const total = useMemo(() => crapsStake(bets), [bets]);
  const balance = demo ? demoWallet.balance : wallet;
  const canRoll =
    config.craps_enabled &&
    !configLoading &&
    !throwing &&
    total >= minBet &&
    total <= maxBet &&
    (demo ? total <= demoWallet.balance : Boolean(profile) && (wallet === null || total <= wallet));

  const addChip = (key: CrapsBetType) => {
    if (throwing) return;
    const next = total + activeChip;
    if (next > maxBet) {
      push(th ? "เดิมพันรวมเกินเพดานของโต๊ะนี้" : "Total stake above this table's maximum", "error");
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

  const pullChip = (key: CrapsBetType) => {
    if (throwing) return;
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
    if (throwing || betLog.length === 0) return;
    pullChip(betLog[betLog.length - 1].key);
  };
  const clear = () => {
    if (throwing) return;
    setBets({});
    setBetLog([]);
  };

  const stopFlash = () => {
    if (flash.current) {
      window.clearInterval(flash.current);
      flash.current = null;
    }
  };

  const finish = (stakeValue: number, payout: number, balanceAfter: number | undefined, rolls: CrapsRoll[], demoRound: boolean) => {
    const net = payout - stakeValue;
    setThrowing(false);
    stopFlash();
    busy.current = false;
    setBanner({
      won: net > 0,
      text: net > 0 ? (th ? "ได้เงิน!" : "Paid!") : net === 0 ? (th ? "คืนทุน" : "Push") : th ? "เจ็ดออก" : "Seven out",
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
            detail: { rolls, point },
          } as RoundRow,
          ...rows,
        ].slice(0, 8),
      );
    } else {
      if (typeof balanceAfter === "number") setWallet(balanceAfter);
      void reloadHistory();
    }
  };

  const playRolls = (rolls: CrapsRoll[], stakeValue: number, payout: number, balanceAfter: number | undefined, demoRound: boolean) => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const list = rolls.length ? rolls : [{ a: 3, b: 4, sum: 7, phase: "comeout" as const }];
    // Long hands would take a minute to replay roll by roll; keep the opening and
    // the finish in full and fast-forward the middle.
    const shown = list.length <= 8 ? list.map((_, i) => i) : [...list.slice(0, 3).map((_, i) => i), ...list.slice(-3).map((_, i) => list.length - 3 + i)];
    const step = reduced ? 180 : 900;
    setThrowing(true);
    setBanner(null);
    setTotalRolls(list.length);
    setPoint(null);
    setPhase("comeout");
    setRollIndex(0);
    setSpin((n) => n + 1);
    tableSfx.diceShake();
    if (!reduced) {
      flash.current = window.setInterval(() => {
        setDice([1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)]);
      }, 130);
    }

    shown.forEach((rollNo, i) => {
      timers.current.push(
        window.setTimeout(() => {
          const roll = list[rollNo];
          stopFlash();
          setDice([roll.a, roll.b]);
          tableSfx.diceLand();
          timers.current.push(window.setTimeout(() => tableSfx.diceLand(), reduced ? 55 : 90));
          setRollIndex(rollNo + 1);
          setPhase(roll.phase);
          // the puck goes ON when the come-out establishes a point
          if (rollNo === 0) {
            const first = list[0].sum;
            setPoint(first === 7 || first === 11 || [2, 3, 12].includes(first) ? null : first);
          }
          if (i < shown.length - 1 && !reduced) {
            flash.current = window.setInterval(() => {
              setDice([1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)]);
            }, 130);
            tableSfx.diceShake();
          }
        }, step * i + (reduced ? 0 : 420)),
      );
    });

    timers.current.push(
      window.setTimeout(
        () => finish(stakeValue, payout, balanceAfter, list, demoRound),
        step * shown.length + (reduced ? 240 : 900),
      ),
    );
  };

  const play = async () => {
    if (!canRoll || busy.current) return;
    busy.current = true;
    const stakeValue = total;
    sfx.bet();

    if (demo) {
      demoWallet.spend(stakeValue);
      const { rolls } = simulateHand(Math.random);
      const settled = settleCraps(rolls, bets);
      playRolls(rolls, stakeValue, settled.payout, undefined, true);
      return;
    }

    const idem = operationKey.current ?? uid();
    operationKey.current = idem;
    const { data, error } = await supabase.rpc("tcg_craps_hand", {
      p_bets: bets,
      p_idem: idem,
      p_legal: true,
    });
    if (error) {
      busy.current = false;
      operationKey.current = null;
      push(arcadeError(error, th), "error");
      sfx.error();
      return;
    }
    operationKey.current = null;
    const payload = data as CrapsPayload;
    playRolls((payload.rolls ?? []) as CrapsRoll[], stakeValue, Number(payload.payout_points ?? 0), payload.balance, false);
  };

  const spot = (id: CrapsBetType, label: React.ReactNode, hint: React.ReactNode, className?: string) => (
    <BetPlaque
      key={id}
      amount={bets[id] ?? 0}
      hint={hint}
      disabled={throwing}
      state={removeMode ? "selected" : "idle"}
      onClick={() => (removeMode ? pullChip(id) : addChip(id))}
      onContextMenu={(e) => {
        e.preventDefault();
        pullChip(id);
      }}
      className={cn("min-h-[4rem] border-[#e9d59a]/35 bg-[#07281d]/90 text-[#f6efdb] hover:bg-[#0d3a2a]/95", className)}
      ariaLabel={id}
    >
      {label}
    </BetPlaque>
  );

  const propMeta: Record<CrapsBetType, [string, string, number]> = {
    pass: ["Pass", "ผ่าน", CRAPS_RETURN.pass],
    dontpass: ["Don't pass", "ไม่ผ่าน", CRAPS_RETURN.dontpass],
    field: ["Field", "ฟิลด์", CRAPS_RETURN.field],
    any7: ["Any 7", "เจ็ด", CRAPS_RETURN.any7],
    anycraps: ["Any Craps", "เครปส์", CRAPS_RETURN.anycraps],
    yo: ["Yo 11", "โย", CRAPS_RETURN.yo],
    aces: ["Aces 2", "เอซ", CRAPS_RETURN.aces],
    twelve: ["Twelve 12", "สิบสอง", CRAPS_RETURN.twelve],
  };

  return (
    <ArcadeLayout
      title={th ? "แครปส์" : "Craps"}
      sub={th ? "ทอยลูกเต๋าสองลูก เลือกแทง pass, don't pass หรือ field" : "Two dice, with pass, don't pass and field bets."}
      stage={
        <div className="relative flex w-full flex-col items-center overflow-hidden px-2 py-4 sm:px-5">
          <ResultBanner mobileLast won={banner ? banner.won : null} text={banner?.text ?? ""} sub={banner?.sub} />

          {/* the table, looked at from above: rail, felt, printed layout, dice on the cloth */}
          <div className="relative w-full max-w-[46rem]">
            <CrapsFelt>
              {/* the cloth, printed the way a real table is: the proposition box
                  beside the come area, the field band across the middle, and the two
                  pass/don't-pass strips along the player's rail */}
              <div className="relative flex flex-col gap-[6px] px-[5.5%] py-[4.5%]">
                <div className="flex items-start justify-between gap-3 pb-0.5 pt-1">
                  <div className="flex items-center gap-3">
                    <DiceTray faces={dice} rolling={throwing} size={52} />
                    <div className="font-mono text-[11px] leading-tight text-[#e9f7ee]/70">
                      <div className="text-[10.5px] uppercase tracking-[0.14em] text-[#e9f7ee]/75">{th ? "รวมแต้ม" : "Total"}</div>
                      <div className="text-lg font-black text-white">{dice[0] + dice[1]}</div>
                    </div>
                  </div>
                  <div className="flex flex-col items-center">
                    <div
                      className="relative flex h-11 w-11 items-center justify-center rounded-full border-[3px] transition-all duration-500"
                      style={{
                        borderColor: point ? "#e8f5ee" : "#1d2723",
                        background: point
                          ? "radial-gradient(circle at 34% 28%, #ffffff, #d7e6dd 60%, #a9bfb4)"
                          : "radial-gradient(circle at 34% 28%, #4a5751, #232c28 60%, #101614)",
                        boxShadow: "0 6px 12px -6px rgba(0,0,0,0.9), inset 0 -3px 6px rgba(0,0,0,0.45)",
                      }}
                    >
                      <span className="font-display text-[12px] font-black" style={{ color: point ? "#0d2a20" : "#8ff0bf" }}>
                        {point ?? "OFF"}
                      </span>
                    </div>
                    <span className="mt-1 text-[10px] font-bold uppercase tracking-[0.16em] text-[#8ff0bf]/60">
                      {point ? (th ? "แต้มเป้า" : "POINT") : th ? "เปิดรอบ" : "COME OUT"}
                    </span>
                  </div>
                </div>

                {/* the proposition box: the cluster of one-roll bets a dealer keeps at
                    the end of the table, one cell each, pays printed underneath */}
                <div className="rounded-[7px] border border-[#e9d59a]/25 bg-[#2a0d18]/60 p-1.5">
                  <div className="mb-1 flex items-baseline justify-between px-0.5">
                    <span className="font-display text-[10.5px] font-bold uppercase tracking-[0.2em] text-[#f3d9a0]/85">
                      {th ? "โพซิชั่น" : "PROPOSITION BETS"}
                    </span>
                    <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#f3d9a0]/45">
                      {th ? "รอบเดียว" : "ONE ROLL"}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1 sm:grid-cols-5">
                    {PROPS.map((id) => {
                      const [en, thaName] = propMeta[id];
                      const pays = CRAPS_RETURN[id];
                      return spot(
                        id,
                        <span className="flex flex-col items-center gap-0.5">
                          <span className="font-display text-[11px] font-bold leading-tight sm:text-[12px]">{th ? thaName : en}</span>
                        </span>,
                        `${pays - 1}:1`,
                        "min-h-[2.9rem] rounded-[6px] border-[#f0b0b0]/25 bg-[#3a1220]/80",
                      );
                    })}
                  </div>
                </div>

                {/* FIELD — the gold band that carries 2 3 4 9 10 11 12 */}
                {spot(
                  "field",
                  <span className="flex w-full items-center justify-between gap-2 px-1">
                    <span className="font-display text-[11px] font-bold uppercase tracking-[0.18em] text-[#ffe6a6]/90">
                      {th ? "ฟิลด์" : "FIELD"}
                    </span>
                    <span className="flex flex-1 items-center justify-center gap-2 font-display text-[13px] font-black tracking-wide text-[#fff3cf] sm:text-[15px]">
                      {[2, 3, 4, 9, 10, 11, 12].map((n) => (
                        <span key={n} className={cn("px-0.5", (n === 2 || n === 12) && "text-[#ffd166]")}>
                          {n}
                        </span>
                      ))}
                    </span>
                    <span className="hidden font-mono text-[10px] uppercase tracking-[0.14em] text-[#ffe6a6]/45 sm:block">
                      2 · 12 {th ? "จ่ายคู่" : "PAYS DOUBLE"}
                    </span>
                  </span>,
                  `1:${CRAPS_RETURN.field - 1}`,
                  "min-h-[3.1rem] rounded-[6px] border-[#e2b865]/45 bg-[#4a3410]/60",
                )}

                {/* DON'T PASS BAR — the thin strip above the pass line */}
                {spot(
                  "dontpass",
                  <span className="flex w-full items-center justify-between gap-2 px-1">
                    <span className="font-display text-[11px] font-bold uppercase tracking-[0.18em] text-[#dbe8ff]/90 sm:text-[12px]">
                      {th ? "ไม่ผ่าน" : "DON'T PASS"} <span className="opacity-60">BAR 12</span>
                    </span>
                    <span className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-[#dbe8ff]/70">
                      {th ? "12 เสมอ · 7 ชนะ" : "12 PUSHES · SEVEN-OUT WINS"}
                    </span>
                  </span>,
                  `1:${CRAPS_RETURN.dontpass - 1}`,
                  "min-h-[2.5rem] rounded-[6px] border-[#9fc4e8]/35 bg-[#0b2b40a0]",
                )}

                {/* PASS LINE — the widest strip, right on the player's rail */}
                {spot(
                  "pass",
                  <span className="flex w-full items-center justify-center gap-2 px-1">
                    <span className="font-display text-[13px] font-extrabold uppercase tracking-[0.3em] text-[#f4ffe9] sm:text-[15px]">
                      {th ? "ผ่าน" : "PASS LINE"}
                    </span>
                    <span className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-[#dcefe4]/70">
                      {th ? "7 / 11 ออกก่อน" : "7 / 11 ON THE COME OUT"}
                    </span>
                  </span>,
                  `1:${CRAPS_RETURN.pass - 1}`,
                  "min-h-[3.4rem] rounded-[6px] border-[#d9f2e2]/35 bg-[#0b3a2b]/90",
                )}
              </div>
            </CrapsFelt>

            {/* Beginner legend. The table has five bet families that a new player cannot
                decode from English-only felt printing; a native <details> keeps the felt
                clean for regulars and gives everyone else the rules in one tap. */}
            <details className="craps-help">
              <summary className="craps-help__summary">
                <Info className="h-3.5 w-3.5" />
                {th ? "วิธีอ่านโต๊ะนี้" : "How to read this table"}
              </summary>
              <ul className="craps-help__list">
                <li>
                  <b>{th ? "ผ่าน (PASS)" : "PASS"}</b>{" "}
                  {th ? "รอบเปิดออก 7 หรือ 11 ชนะทันที · ออก 2/3/12 แพ้ · อื่น ๆ ตั้งแต้มเป้าแล้วทอยซ้ำจนออก 7" : "7 or 11 wins on the come-out · 2/3/12 loses · anything else sets a point"}
                </li>
                <li>
                  <b>{th ? "ไม่ผ่าน (DON'T PASS)" : "DON'T PASS"}</b>{" "}
                  {th ? "กลับด้านกับ PASS แต่ 12 เสมอ (คืนเงิน)" : "The mirror of PASS, but a 12 pushes"}
                </li>
                <li>
                  <b>{th ? "ฟิลด์ (FIELD)" : "FIELD"}</b>{" "}
                  {th ? "จ่ายครั้งเดียว: 2/3/4/9/10/11/12 (2 กับ 12 จ่ายคู่)" : "One roll: 2/3/4/9/10/11/12, with 2 and 12 paying double"}
                </li>
                <li>
                  <b>{th ? "โพซิชัน" : "PROPOSITION"}</b>{" "}
                  {th ? "เดิมพันรอบเดียว อัตราจ่ายพิมพ์ใต้ช่อง" : "One-roll bets — the odds are printed under each cell"}
                </li>
              </ul>
            </details>

            {/* the roll readout sits under the rail, off the felt */}
            <div className="mx-auto mt-1 flex items-center justify-between gap-2 rounded-full border border-[#e9d59a]/20 bg-black/35 px-3 py-1 font-mono text-[10px] text-[#dcefe4]/70">
              <span>
                {th ? "ผลรอบที่" : "Roll"} {rollIndex}/{totalRolls || "—"}
              </span>
              <span>{phase === "comeout" ? (th ? "รอบเปิด" : "COME OUT") : `${th ? "แต้มเป้า" : "POINT"} ${point ?? ""}`}</span>
              <span>
                {dice[0]} + {dice[1]} = <b className="text-white">{dice[0] + dice[1]}</b>
              </span>
            </div>
          </div>
          {banner?.won && <CoinSplash seed={splash} count={18} className="z-30" />}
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
                    disabled={throwing}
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
              <button type="button" onClick={undo} disabled={throwing || betLog.length === 0}
                className="flex items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] py-2 text-[11px] font-semibold text-white/70 transition hover:bg-white/10 disabled:opacity-35">
                <Undo2 className="h-3.5 w-3.5" /> {th ? "ถอน" : "Undo"}
              </button>
              <button type="button" onClick={clear} disabled={throwing || total === 0}
                className="flex items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] py-2 text-[11px] font-semibold text-white/70 transition hover:bg-white/10 disabled:opacity-35">
                <RotateCcw className="h-3.5 w-3.5" /> {th ? "ล้าง" : "Clear"}
              </button>
              <button type="button" onClick={() => setRemoveMode((v) => !v)} disabled={throwing} aria-pressed={removeMode}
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
              <Button onClick={play} disabled={!canRoll} className="w-full bg-[linear-gradient(180deg,#ffd9a0,#b8571f)] text-[#231204] hover:brightness-105">
                {throwing ? (th ? "กำลังทอย…" : "Rolling…") : th ? "โยนลูกเต๋า" : "Throw the dice"}
              </Button>
            )}
            <p className="text-center text-[11.5px] leading-5 text-white/55">
              {th ? `ขั้นต่ำ ${fmt(minBet)} · สูงสุด ${fmt(maxBet)} พอยต์` : `Min ${fmt(minBet)} · max ${fmt(maxBet)} points`}
            </p>
          </Card>
          <ArcadeHistory
            rows={demo ? demoRounds : realHistory}
            th={th}
            detail={(row) => {
              const d = row.detail as { rolls?: { sum: number }[]; point?: number | null } | null;
              const last = d?.rolls?.[d.rolls.length - 1]?.sum;
              return `${fmt(row.stake_value)} → ${fmt(row.payout_value)}${last ? ` · ${last}` : ""}`;
            }}
          />
        </>
      }
      mobileBar={
        <MobilePlayBar
          label={th ? "เดิมพัน" : "Stake"}
          value={`${fmt(total)}`}
          actionLabel={th ? "โยน" : "Throw"}
          onAction={play}
          disabled={!canRoll}
          loading={throwing}
          result={banner ? { won: banner.won, text: banner.text, sub: banner.sub } : null}
        />
      }
      fillStage
    />
  );
}
