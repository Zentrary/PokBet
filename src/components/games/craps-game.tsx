"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CircleDot, RotateCcw, Undo2 } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobilePlayBar, ResultBanner, arcadeError, useArcadeWallet } from "@/components/arcade-ui";
import { BetPlaque, Chip, CoinSplash, LampCone, Rivet, RoomGlow, TableStatus } from "@/components/games/casino/stage";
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
import { Die3D } from "@/lib/table-art";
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
      className={cn("min-h-[4rem] border-[#e9d59a]/35 bg-[#0a2a20]/60 text-[#f6efdb] hover:bg-[#0f3a2b]/75", className)}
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
      sub={th ? "ทอยลูกเต๋าสองลูก · pass · don't pass · field" : "Two dice · pass · don't pass · field"}
      stage={
        <RoomGlow className="casino-fx relative flex min-h-[38rem] flex-col items-center overflow-hidden px-2 py-6 sm:px-5" warm="#ffd79a" cool="#1f6f5a">
          <LampCone x="50%" width={82} intensity={0.72} />
          <ResultBanner mobileLast won={banner ? banner.won : null} text={banner?.text ?? ""} sub={banner?.sub} />

          <div className="relative w-full max-w-[47rem]" style={{ perspective: "1250px" }}>
            {/* dice + puck stand on the felt */}
            <div className="relative z-20 mx-auto mb-[-2.6rem] flex h-[7rem] items-center justify-center gap-5 sm:gap-8">
              <div className="relative flex items-end gap-3">
                <span className="absolute inset-x-0 -bottom-2 h-4 rounded-[50%] bg-black/50 blur-md" aria-hidden />
                {[0, 1].map((i) => (
                  <div
                    key={i}
                    className="relative"
                    style={{
                      animation: throwing ? `craps-toss 900ms cubic-bezier(0.22,0.9,0.3,1) ${i * 0.09}s both` : undefined,
                      transform: throwing ? undefined : "rotate(-6deg)",
                    }}
                  >
                    <Die3D face={dice[i]} size={62} rolling={throwing} spin={spin + i} />
                  </div>
                ))}
              </div>
              {/* the puck */}
              <div className="relative flex flex-col items-center">
                <div
                  className="relative flex h-12 w-12 items-center justify-center rounded-full border-[3px] transition-all duration-500"
                  style={{
                    borderColor: point ? "#e8f5ee" : "#222a26",
                    background: point
                      ? "radial-gradient(circle at 34% 28%, #ffffff, #d7e6dd 60%, #a9bfb4)"
                      : "radial-gradient(circle at 34% 28%, #4a5751, #232c28 60%, #101614)",
                    boxShadow: "0 8px 16px -8px rgba(0,0,0,0.9), inset 0 -3px 6px rgba(0,0,0,0.45)",
                    transform: point ? "rotateX(0deg)" : "rotateX(18deg)",
                  }}
                >
                  <span
                    className="font-display text-[13px] font-black"
                    style={{ color: point ? "#0d2a20" : "#8ff0bf" }}
                  >
                    {point ? point : "OFF"}
                  </span>
                </div>
                <span className="mt-1 text-[9px] font-bold uppercase tracking-[0.18em] text-[#8ff0bf]/70">
                  {point ? (th ? "แต้มเป้า" : "POINT") : th ? "เริ่มรอบ" : "COME OUT"}
                </span>
              </div>
            </div>

            {/* the felt */}
            <div
              className="relative overflow-hidden rounded-[1.4rem] border border-[#e9d59a]/25"
              style={{
                transform: "rotateX(21deg)",
                transformOrigin: "50% 0%",
                background:
                  "radial-gradient(ellipse at 50% 8%, #0f5a44 0%, #0b4938 38%, #073326 70%, #041f17 100%)",
                boxShadow: "inset 0 1px 0 rgba(255,236,190,0.28), inset 0 -28px 50px rgba(0,0,0,0.6), 0 36px 60px -34px #000",
              }}
            >
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0 opacity-[0.5]"
                style={{
                  background:
                    "repeating-linear-gradient(45deg, rgba(255,255,255,0.02) 0 1px, transparent 1px 3px), repeating-linear-gradient(-45deg, rgba(0,0,0,0.07) 0 1px, transparent 1px 3px)",
                }}
              />
              {/* printed arc lettering */}
              <svg viewBox="0 0 700 220" className="pointer-events-none absolute inset-x-0 -top-2 w-full opacity-90" aria-hidden>
                <defs>
                  <path id="crapsTopArc" d="M70 150C150 46 550 46 630 150" />
                  <path id="crapsBottomArc" d="M110 176C180 108 520 108 590 176" />
                </defs>
                <text fill="#f2e3b6" fontFamily="ui-sans-serif, system-ui" fontSize="30" fontWeight="800" letterSpacing="9">
                  <textPath href="#crapsTopArc" startOffset="50%" textAnchor="middle">CRAPS</textPath>
                </text>
                <text fill="#e2cf9a" fillOpacity="0.6" fontFamily="ui-sans-serif, system-ui" fontSize="12" fontWeight="600" letterSpacing="6">
                  <textPath href="#crapsBottomArc" startOffset="50%" textAnchor="middle">PASS LINE · DONT PASS · FIELD</textPath>
                </text>
              </svg>
              <Rivet className="left-3 top-3" />
              <Rivet className="right-3 top-3" />
              <Rivet className="left-3 bottom-3" />
              <Rivet className="right-3 bottom-3" />

              <div className="relative px-3 pb-4 pt-[8.6rem] sm:px-5 sm:pt-[9.6rem]">
                <div className="grid grid-cols-5 gap-1.5">
                  <div className="col-span-3">
                    {spot(
                      "pass",
                      <span className="flex flex-col items-center">
                        <span className="font-display text-[15px] font-extrabold tracking-wide text-[#fff6dc]">{th ? "ผ่าน (PASS)" : "PASS LINE"}</span>
                        <span className="text-[10px] text-[#dcefe4]/60">{th ? "7/11 ออกก่อน · แต้มเป้าออกก่อน 7" : "7/11 wins · make the point"}</span>
                      </span>,
                      `1:${CRAPS_RETURN.pass - 1}`,
                      "min-h-[5.4rem]",
                    )}
                  </div>
                  <div className="col-span-2">
                    {spot(
                      "dontpass",
                      <span className="flex flex-col items-center">
                        <span className="font-display text-[13px] font-extrabold tracking-wide text-[#ffd9d9]">{th ? "ไม่ผ่าน" : "DON'T PASS"}</span>
                        <span className="text-[10px] text-[#dcefe4]/60">{th ? "12 เสมอ · 7 ออกชนะ" : "12 pushes · seven-out wins"}</span>
                      </span>,
                      `1:${CRAPS_RETURN.dontpass - 1}`,
                      "min-h-[5.4rem] bg-[#3a0f18]/55",
                    )}
                  </div>
                </div>

                <div className="mt-1.5">
                  {spot(
                    "field",
                    <span className="flex w-full flex-col items-center">
                      <span className="font-display text-[12px] font-extrabold tracking-[0.2em] text-[#fff3cf]">{th ? "ฟิลด์" : "FIELD"}</span>
                      <span className="mt-0.5 flex flex-wrap items-center justify-center gap-1.5 font-mono text-[12px] font-black text-[#fff3cf]/90">
                        {[2, 3, 4, 9, 10, 11, 12].map((n) => (
                          <span key={n} className={cn("rounded px-1", n === 2 || n === 12 ? "bg-[#ffd166]/22 text-[#ffe6a6]" : "")}>{n}</span>
                        ))}
                      </span>
                      <span className="text-[10px] text-[#dcefe4]/55">{th ? "2 และ 12 จ่าย 2:1" : "2 and 12 pay 2:1"}</span>
                    </span>,
                    `1:${CRAPS_RETURN.field - 1}`,
                    "min-h-[4.4rem] bg-[#123b2f]/60",
                  )}
                </div>

                <div className="mt-2 grid grid-cols-5 gap-1.5">
                  {PROPS.map((id) => {
                    const [en, thaName, pays] = propMeta[id];
                    return spot(
                      id,
                      <span className="flex flex-col items-center">
                        <span className="font-display text-[11px] font-bold leading-tight">{th ? thaName : en}</span>
                      </span>,
                      `${pays - 1}:1`,
                      "min-h-[3.6rem]",
                    );
                  })}
                </div>

                <div className="mt-2 flex items-center justify-between rounded-lg border border-[#e9d59a]/20 bg-black/25 px-3 py-1.5 font-mono text-[10px] text-[#dcefe4]/70">
                  <span>{th ? "ผลรอบที่" : "Roll"} {rollIndex}/{totalRolls || "—"}</span>
                  <span>{phase === "comeout" ? th ? "รอบเปิด" : "COME OUT" : `${th ? "แต้มเป้า" : "POINT"} ${point ?? ""}`}</span>
                  <span>{dice[0]} + {dice[1]} = <b className="text-white">{dice[0] + dice[1]}</b></span>
                </div>
              </div>
            </div>

            {/* padded rail */}
            <div
              aria-hidden
              className="relative mx-auto -mt-2 h-5 w-[95%] rounded-b-[1.3rem]"
              style={{
                background: "linear-gradient(180deg, #7a2a2a 0%, #521414 46%, #2c0808 100%)",
                boxShadow: "inset 0 1px 0 rgba(255,180,160,0.35), 0 16px 26px -16px #000",
              }}
            />
          </div>

          {banner?.won && <CoinSplash seed={splash} count={18} className="z-30" />}

          <TableStatus
            state={throwing ? "active" : banner ? banner.won ? "won" : "lost" : "ready"}
            label={throwing ? (th ? "กำลังทอย" : "Rolling") : banner ? (banner.won ? (th ? "ชนะ" : "Won") : (th ? "จบรอบ" : "Settled")) : (point ? (th ? "แต้มเป้า" : "Point") : (th ? "เริ่มรอบ" : "Come out"))}
            icon={<CircleDot className="h-3.5 w-3.5 text-gold" />}
            className="mt-auto"
          >
            {throwing
              ? th ? `ทอย… ${rollIndex}/${totalRolls}` : `Rolling… ${rollIndex}/${totalRolls}`
              : th ? "วางชิปแล้วโยนลูกเต๋า" : "Cover your bets, then throw"}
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
            <p className="text-center text-[11px] leading-4 text-white/35">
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
