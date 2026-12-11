"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RotateCcw, Sparkles, Undo2 } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobilePlayBar, ResultBanner, arcadeError, useArcadeWallet } from "@/components/arcade-ui";
import { BetPlaque, Chip, ChipStack, CoinSplash, LampCone, Rivet, RoomGlow } from "@/components/games/casino/stage";
import { FpcArt, SymbolTile } from "@/components/games/casino/fpc-art";
import { FpcCloth, FpcTray } from "@/components/games/casino/fpc-board";
import { useAuth, useToast } from "@/components/providers";
import { Button, Card } from "@/components/ui";
import { useDemoWallet, usePlayMode } from "@/lib/demo";
import { useI18n } from "@/lib/i18n";
import { casinoChips } from "@/lib/casino-chips";
import { FPC_SYMBOLS, fpcStake, settleFpc, type FpcSymbol } from "@/lib/fpc";
import { sfx, tableSfx } from "@/lib/sound";
import { supabase } from "@/lib/supabase";
import { useCasinoConfig } from "@/lib/use-casino-config";
import { useRoundHistory, type RoundRow } from "@/lib/use-game-config";
import { cn, fmt, uid } from "@/lib/utils";
import { useWinCelebration } from "@/lib/win-animations";
import { particlePresets, useFullscreenParticles } from "@/lib/particles";
import { rtpEngine } from "@/lib/rtp-stats";

/**
 * น้ำเต้า ปู ปลา (Fish–Prawn–Crab) — the Thai fairground table, rebuilt for the
 * casino shelf.
 *
 * Three dice under a brass dome, six symbol plaques printed on the felt, chips
 * you can stack and pull back. The dome rattles, lifts off the tray, and the
 * three faces flip over one at a time; every plaque whose symbol landed lights
 * up and pays. The roll comes from `tcg_fpc_play`; demo mode settles the same
 * arithmetic from `@/lib/fpc`.
 */

const CHIPS = [10, 25, 50, 100, 250, 500];
const FINE_CHIPS = [1, 5, 10, 25, 50, 100, 250, 500];

type BetMap = Partial<Record<FpcSymbol, number>>;
type BetLogEntry = { key: FpcSymbol; amount: number };

type FpcPayload = {
  dice: string[];
  rows: { symbol: FpcSymbol; stake: number; hits: number; won: boolean; payout: number }[];
  payout_points: number;
  balance?: number;
};

export function FpcGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile } = useAuth();
  const { push } = useToast();
  const { config, loading: configLoading } = useCasinoConfig();
  const { demo } = usePlayMode();
  const demoWallet = useDemoWallet();
  const { wallet, setWallet } = useArcadeWallet(profile?.id ?? null);
  const { rows: realHistory, reload: reloadHistory } = useRoundHistory("fpc", profile?.id ?? null);
  const [demoRounds, setDemoRounds] = useState<RoundRow[]>([]);

  const minBet = Number(config.fpc_min_bet || 10);
  const maxBet = Number(config.fpc_max_bet || 50_000);
  const payPerDie = Number(config.fpc_pay_per_die ?? 1.06);
  const tripleBonus = Number(config.fpc_triple_bonus ?? 2);
  const chips = useMemo(() => casinoChips(minBet, maxBet, CHIPS, FINE_CHIPS), [minBet, maxBet]);

  const [chip, setChip] = useState(chips[0]);
  const [bets, setBets] = useState<BetMap>({});
  const [betLog, setBetLog] = useState<BetLogEntry[]>([]);
  const [phase, setPhase] = useState<"idle" | "shake" | "reveal">("idle");
  const [dice, setDice] = useState<FpcSymbol[] | null>(null);
  const [revealed, setRevealed] = useState(0);
  const [banner, setBanner] = useState<{ won: boolean; text: string; sub?: string } | null>(null);
  const [splash, setSplash] = useState(0);
  const [removeMode, setRemoveMode] = useState(false);
  const operationKey = useRef<string | null>(null);
  const busy = useRef(false);
  const timers = useRef<number[]>([]);

  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), []);
  // A chip whose denomination is no longer offered (the admin lowered the max) falls
  // back to the smallest one — derived at render, never copied through an effect.
  const activeChip = chips.includes(chip) ? chip : chips[0];

  const total = useMemo(() => fpcStake(bets), [bets]);
  const balance = demo ? demoWallet.balance : wallet;
  const playing = phase !== "idle";
  const canShake =
    config.fpc_enabled &&
    !configLoading &&
    !playing &&
    total >= minBet &&
    total <= maxBet &&
    (demo ? total <= demoWallet.balance : Boolean(profile) && (wallet === null || total <= wallet));

  const addChip = useCallback(
    (symbol: FpcSymbol) => {
      if (playing) return;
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
      setBets((prev) => ({ ...prev, [symbol]: (prev[symbol] ?? 0) + activeChip }));
      setBetLog((prev) => [...prev, { key: symbol, amount: activeChip }]);
    },
    [activeChip, demo, demoWallet.balance, maxBet, playing, push, th, total, wallet],
  );

  const pullChip = useCallback(
    (symbol: FpcSymbol) => {
      if (playing) return;
      const index = betLog.map((entry) => entry.key).lastIndexOf(symbol);
      if (index < 0) return;
      const entry = betLog[index];
      sfx.click();
      setBetLog((prev) => [...prev.slice(0, index), ...prev.slice(index + 1)]);
      setBets((prev) => {
        const left = (prev[symbol] ?? 0) - entry.amount;
        const next = { ...prev };
        if (left <= 0) delete next[symbol];
        else next[symbol] = left;
        return next;
      });
    },
    [betLog, playing],
  );

  const undo = () => {
    if (playing) return;
    const last = betLog[betLog.length - 1];
    if (!last) return;
    pullChip(last.key);
  };

  const clear = () => {
    if (playing) return;
    setBets({});
    setBetLog([]);
  };

  const finish = (
    finalDice: FpcSymbol[],
    settledRows: { symbol: FpcSymbol; stake: number; hits: number; won: boolean; payout: number }[],
    payout: number,
    stakeValue: number,
    balanceAfter: number | undefined,
    demoRound: boolean,
  ) => {
    const net = payout - stakeValue;
    const won = net > 0;
    const triple = finalDice[0] === finalDice[1] && finalDice[1] === finalDice[2];
    const label = triple
      ? th ? "ตองสาม!" : "Triple!"
      : finalDice.map((s) => {
          const found = FPC_SYMBOLS.find((x) => x.id === s);
          return th ? found?.th : found?.en;
        }).join(" · ");
    setPhase("idle");
    setRevealed(3);
    busy.current = false;
    setBanner({
      won,
      text: won ? `${label}` : th ? "ไม่ถูกเลย" : "No match",
      sub: `${net >= 0 ? "+" : "−"}${fmt(Math.abs(net))} ${th ? "พอยต์" : "points"}`,
    });
    if (won) {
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
            won,
            stake_value: stakeValue,
            payout_value: payout,
            detail: { dice: finalDice, rows: settledRows },
          } as RoundRow,
          ...rows,
        ].slice(0, 8),
      );
    } else {
      if (typeof balanceAfter === "number") setWallet(balanceAfter);
      void reloadHistory();
    }
  };

  const reveal = (
    finalDice: FpcSymbol[],
    settledRows: { symbol: FpcSymbol; stake: number; hits: number; won: boolean; payout: number }[],
    payout: number,
    stakeValue: number,
    balanceAfter: number | undefined,
    demoRound: boolean,
  ) => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setPhase("shake");
    setDice(null);
    setRevealed(0);
    setBanner(null);
    tableSfx.diceShake();
    const shakeMs = reduced ? 160 : 1150;
    const stepMs = reduced ? 90 : 300;
    timers.current.push(
      window.setTimeout(() => {
        setDice(finalDice);
        setPhase("reveal");
        for (let i = 1; i <= 3; i += 1) {
          timers.current.push(
            window.setTimeout(() => {
              setRevealed(i);
              tableSfx.diceLand(reduced ? 0 : i - 1);
            }, stepMs * i),
          );
        }
        timers.current.push(
          window.setTimeout(
            () => finish(finalDice, settledRows, payout, stakeValue, balanceAfter, demoRound),
            stepMs * 3 + (reduced ? 120 : 420),
          ),
        );
      }, shakeMs),
    );
  };

  const shake = async () => {
    if (!canShake || busy.current) return;
    busy.current = true;
    const stakeValue = total;
    setBanner(null);
    sfx.bet();

    if (demo) {
      demoWallet.spend(stakeValue);
      const finalDice = Array.from({ length: 3 }, () => FPC_SYMBOLS[Math.floor(Math.random() * 6)].id) as FpcSymbol[];
      const settled = settleFpc(finalDice, bets, { payPerDie, tripleBonus });
      reveal(finalDice, settled.rows, settled.payout, stakeValue, undefined, true);
      return;
    }

    const idem = operationKey.current ?? uid();
    operationKey.current = idem;
    const { data, error } = await supabase.rpc("tcg_fpc_play", {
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
    const payload = data as FpcPayload;
    const finalDice = (payload.dice ?? []).map((d) => d as FpcSymbol);
    reveal(finalDice, payload.rows ?? [], Number(payload.payout_points ?? 0), stakeValue, payload.balance, false);
  };

  const stateFor = (symbol: FpcSymbol): "idle" | "win" | "lose" | "selected" => {
    if (removeMode) return "selected";
    if (!dice || phase !== "idle") return "idle";
    const hits = dice.filter((d) => d === symbol).length;
    if (hits > 0) return "win";
    return (bets[symbol] ?? 0) > 0 ? "lose" : "idle";
  };

  const history = demo ? demoRounds : realHistory;
  const hitLabel = th ? "ต่อลูก" : "per die";
  const plaquePayout = `×${(1 + payPerDie).toFixed(2)}`;

  return (
    <ArcadeLayout
      title={th ? "น้ำเต้า ปู ปลา" : "Fish–Prawn–Crab"}
      sub={th ? "ลูกเต๋าสามลูกใต้ฝาทองเหลือง · วางชิปได้ทุกหน้า" : "Three dice under the brass dome · bet any symbol"}
      stage={
        <div className="relative flex w-full flex-col items-center overflow-hidden px-2 py-4 sm:px-5">
          <ResultBanner mobileLast won={banner ? banner.won : null} text={banner?.text ?? ""} sub={banner?.sub} />

          <div className="relative w-full max-w-[44rem]">
            <FpcCloth>
              <div className="relative flex flex-col gap-2 px-[5%] py-[4%]">
                {/* the tray at the head of the cloth: the dice sit on the plate, the dome
                    drops over them (fixed-size block so the two stay locked together) */}
                <div className="relative mx-auto mt-1 h-[132px] w-[186px] max-w-full">
                  <FpcTray
                    shaking={phase === "shake"}
                    lifted={phase === "reveal"}
                    className="absolute inset-x-0 top-0 mx-auto w-[92%]"
                  />
                  <div className="absolute inset-x-0 top-[58px] flex items-end justify-center gap-1.5">
                    {(dice ?? [FPC_SYMBOLS[0].id, FPC_SYMBOLS[2].id, FPC_SYMBOLS[4].id]).map((symbol, i) => {
                      const shown = phase === "reveal" ? i < revealed : false;
                      return (
                        <div
                          key={i}
                          className="relative transition-transform duration-300"
                          style={{
                            transform: shown ? "rotateY(0deg)" : "rotateY(90deg)",
                            transformStyle: "preserve-3d",
                            opacity: shown ? 1 : 0.14,
                          }}
                        >
                          <SymbolTile symbol={symbol as FpcSymbol} size={46} glow={shown} />
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* six symbol cards, two rows of three, like the paper boards */}
                <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                  {[0, 1, 2, 3, 4, 5].map((i) => {
                    const symbol = FPC_SYMBOLS[i];
                    const amount = bets[symbol.id] ?? 0;
                    const state = stateFor(symbol.id);
                    return (
                      <BetPlaque
                        key={symbol.id}
                        amount={amount}
                        state={state}
                        disabled={playing}
                        ariaLabel={th ? symbol.th : symbol.en}
                        onClick={() => (removeMode ? pullChip(symbol.id) : addChip(symbol.id))}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          pullChip(symbol.id);
                        }}
                        className={cn("min-h-[5.2rem] overflow-visible border-[#ffe9ae]/30 bg-[#052a1d]/55", removeMode && "ring-1 ring-rose-400/40")}
                      >
                        <span className="flex flex-col items-center gap-0.5">
                          {/* the symbol sits in a printed medallion, the way a paper board
                              rings each figure — it gives the mark something to sit on */}
                          <span
                            className="relative mb-0.5 flex h-[3.1rem] w-[3.1rem] items-center justify-center rounded-full"
                            style={{
                              background: "radial-gradient(circle at 38% 30%, #0f4a35 0%, #08301f 62%, #041a11 100%)",
                              boxShadow:
                                "inset 0 0 0 1.5px rgba(255,233,174,0.32), inset 0 3px 7px rgba(0,0,0,0.5), 0 1px 0 rgba(255,255,255,0.06)",
                            }}
                          >
                            <span
                              aria-hidden
                              className="pointer-events-none absolute inset-[3px] rounded-full"
                              style={{ boxShadow: "inset 0 0 10px rgba(0,0,0,0.55)" }}
                            />
                            <FpcArt symbol={symbol.id} size={40} className="relative drop-shadow-[0_3px_4px_rgba(0,0,0,0.6)]" />
                          </span>
                          <span className="font-display text-[12px] font-bold leading-tight text-[#fff6dc] sm:text-[13px]">
                            {th ? symbol.th : symbol.en}
                          </span>
                          <span className="font-mono text-[9px] font-semibold text-[#ffe9ae]/80">
                            {plaquePayout} {hitLabel}
                          </span>
                        </span>
                        {state === "win" && (
                          <span className="pointer-events-none absolute -top-1 left-1/2 -translate-x-1/2">
                            <Sparkles className="h-3.5 w-3.5 text-[#8affc0]" />
                          </span>
                        )}
                      </BetPlaque>
                    );
                  })}
                </div>
              </div>
            </FpcCloth>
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
                    disabled={playing}
                    onClick={() => {
                      setChip(value);
                      sfx.click();
                    }}
                    aria-pressed={activeChip === value}
                    className={cn(
                      "relative rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[#080b0f] disabled:cursor-not-allowed disabled:opacity-40",
                      activeChip === value ? "ring-2 ring-gold/80" : "opacity-80 hover:opacity-100",
                    )}
                  >
                    <Chip value={value} size={38} />
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={undo}
                disabled={playing || betLog.length === 0}
                className="flex items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] py-2 text-[11px] font-semibold text-white/70 transition hover:bg-white/10 disabled:opacity-35"
              >
                <Undo2 className="h-3.5 w-3.5" /> {th ? "ถอน" : "Undo"}
              </button>
              <button
                type="button"
                onClick={clear}
                disabled={playing || total === 0}
                className="flex items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] py-2 text-[11px] font-semibold text-white/70 transition hover:bg-white/10 disabled:opacity-35"
              >
                <RotateCcw className="h-3.5 w-3.5" /> {th ? "ล้าง" : "Clear"}
              </button>
              <button
                type="button"
                onClick={() => setRemoveMode((v) => !v)}
                disabled={playing}
                aria-pressed={removeMode}
                className={cn(
                  "rounded-lg border py-2 text-[11px] font-semibold transition disabled:opacity-35",
                  removeMode
                    ? "border-rose-400/60 bg-rose-500/15 text-rose-200"
                    : "border-white/10 bg-white/[0.04] text-white/70 hover:bg-white/10",
                )}
              >
                {th ? "เลิกชิป" : "Pull"}
              </button>
            </div>

            {!demo && !profile ? (
              <p className="rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2.5 text-center text-sm text-white/55">
                {th ? "เข้าสู่ระบบเพื่อเล่นจริง หรือใช้โหมดทดลอง" : "Sign in to play for real points, or switch to demo"}
              </p>
            ) : (
              <Button
                onClick={shake}
                disabled={!canShake}
                className="w-full bg-[linear-gradient(180deg,#ffe6a6,#e0a53c)] text-[#20160a] shadow-[0_10px_24px_-12px_rgba(255,196,90,0.9)] hover:brightness-105"
              >
                {playing ? (th ? "เขย่าถ้วย…" : "Shaking…") : th ? "เขย่าลูกเต๋า" : "Shake the dice"}
              </Button>
            )}
            {total > 0 && total < minBet && (
              <p className="text-center text-[11px] text-amber-200/80">
                {th ? `ขั้นต่ำ ${fmt(minBet)} พอยต์` : `Minimum ${fmt(minBet)} points`}
              </p>
            )}
            <p className="text-center text-[11px] leading-4 text-white/35">
              {th
                ? `จ่าย ×${(1 + payPerDie).toFixed(2)} ต่อลูกที่ออก · ตองสามเพิ่ม ×${tripleBonus}`
                : `Pays ×${(1 + payPerDie).toFixed(2)} per matching die · triple adds ×${tripleBonus}`}
            </p>
          </Card>
          <ArcadeHistory
            rows={history}
            th={th}
            detail={(row) => {
              const detail = row.detail as { dice?: string[] } | null;
              const line = (detail?.dice ?? [])
                .map((id) => {
                  const s = FPC_SYMBOLS.find((x) => x.id === id);
                  return s ? (th ? s.th : s.en) : id;
                })
                .join(" · ");
              return `${fmt(row.stake_value)} → ${fmt(row.payout_value)}${line ? ` · ${line}` : ""}`;
            }}
          />
        </>
      }
      mobileBar={
        <MobilePlayBar
          label={th ? "วางเดิมพัน" : "Stake"}
          value={`${fmt(total)}`}
          actionLabel={th ? "เขย่า" : "Shake"}
          onAction={shake}
          disabled={!canShake}
          loading={playing}
          result={banner ? { won: banner.won, text: banner.text, sub: banner.sub } : null}
        />
      }
      fillStage
    />
  );
}
