"use client";

import { useState } from "react";
import { BookOpen, Sparkles } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobileBarButton, MobilePlayBar, ResultBanner, useArcadeWallet } from "@/components/arcade-ui";
import { originalsError, useIdem, useOriginalsConfig, type Settle } from "@/components/games/originals-kit";
import { useAuth, useToast } from "@/components/providers";
import { StakeAmountInput } from "@/components/stake-amount-input";
import { ConfigWarning } from "@/components/stake-builder";
import { Button, Card } from "@/components/ui";
import { useDemoWallet, usePlayMode } from "@/lib/demo";
import { useI18n } from "@/lib/i18n";
import { sfx, tableSfx } from "@/lib/sound";
import { supabase } from "@/lib/supabase";
import { useRoundHistory, type RoundRow } from "@/lib/use-game-config";
import { cn, fmt } from "@/lib/utils";
import { useMotionScale, useSleep } from "@/lib/table-fx";
import { canAffordTomeBonus, TOME_BONUS_COST_MULTIPLIER, TOME_FREE_SPINS, tomeBonusCost } from "@/lib/tome-game";

/**
 * Tome of Life. A five-reel, three-row, twenty-line slot with healer scatters.
 * Three or more healers trigger eight free spins; their wins add to the base
 * result, with no multiplier or retrigger. The bonus can be bought for 7x stake.
 *
 * Reels are five fixed 60-stop strips (tcg_tome_reels) so the advertised 98%
 * RTP and the 1.75% bonus trigger are properties of the published strip, not of
 * a random draw the client could not verify.
 */

const REEL_STOP_MS = 92;
const FREE_SPIN_HOLD_MS = 145;

type Spin = {
  grid: string[][];
  win: number;
  scatters: number;
  wins?: { line: number; symbol: string; run: number; wilds?: number; mult: number }[];
};
type Payload = Settle & {
  base?: Spin;
  free?: Spin[];
  base_win?: number;
  free_win?: number;
  free_spins?: number;
  cost?: number;
  bought?: boolean;
  multiplier?: number;
  payout_points?: number;
};

/** The four schools of herb-craft; each symbol is drawn in its school's ink. */
const SCHOOLS = {
  purple: { ink: "#b28cf0", deep: "#4b2c86", soft: "#d8c2ff" },
  red: { ink: "#f07f8c", deep: "#7a1f2c", soft: "#ffc6cc" },
  blue: { ink: "#74b8f0", deep: "#1c436e", soft: "#c4e2ff" },
  green: { ink: "#68d69b", deep: "#175c3a", soft: "#b8f5d4" },
} as const;
type School = keyof typeof SCHOOLS;

type GlyphKind = "skull" | "rune" | "tome" | "wild" | "healer";

const SYMBOLS: Record<string, { kind: GlyphKind; school?: School; label: [string, string] }> = {
  purple_skull: { kind: "skull", school: "purple", label: ["กะโหลกม่วง", "Violet skull"] },
  red_skull: { kind: "skull", school: "red", label: ["กะโหลกแดง", "Crimson skull"] },
  blue_skull: { kind: "skull", school: "blue", label: ["กะโหลกน้ำเงิน", "Cobalt skull"] },
  green_skull: { kind: "skull", school: "green", label: ["กะโหลกเขียว", "Jade skull"] },
  purple_rune: { kind: "rune", school: "purple", label: ["อักขระม่วง", "Violet rune"] },
  red_rune: { kind: "rune", school: "red", label: ["อักขระแดง", "Crimson rune"] },
  blue_rune: { kind: "rune", school: "blue", label: ["อักขระน้ำเงิน", "Cobalt rune"] },
  green_rune: { kind: "rune", school: "green", label: ["อักขระเขียว", "Jade rune"] },
  tome: { kind: "tome", label: ["คัมภีร์", "Tome"] },
  wild: { kind: "wild", label: ["ไวลด์", "Wild"] },
  healer: { kind: "healer", school: "green", label: ["ผู้รักษา", "Healer"] },
};

/** A symbol drawn on the page: a pressed-herb skull, a carved rune, a tome. */
function Glyph({ symbol, size = 34 }: { symbol: string; size?: number }) {
  const spec = SYMBOLS[symbol];
  if (!spec) return <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden />;
  const ink = spec.school ? SCHOOLS[spec.school].ink : "#f5c24b";
  const deep = spec.school ? SCHOOLS[spec.school].deep : "#7a5410";
  const soft = spec.school ? SCHOOLS[spec.school].soft : "#fff0c0";
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden>
      {spec.kind === "skull" ? (
        <g>
          <path d="M20 5 C11 5 6.5 11 6.5 18.2 c0 4 1.7 6.9 4.2 8.9 v4.2 c0 1.5 1.1 2.6 2.6 2.6 h13.4 c1.5 0 2.6 -1.1 2.6 -2.6 v-4.2 c2.5 -2 4.2 -4.9 4.2 -8.9 C33.5 11 29 5 20 5 z" fill={soft} stroke={deep} strokeWidth="1.5" />
          <ellipse cx="14.4" cy="19" rx="3.5" ry="4.1" fill={deep} />
          <ellipse cx="25.6" cy="19" rx="3.5" ry="4.1" fill={deep} />
          <circle cx="14.4" cy="19" r="1.5" fill={ink} opacity="0.85" />
          <circle cx="25.6" cy="19" r="1.5" fill={ink} opacity="0.85" />
          <path d="M20 22.6 l-2.3 3.4 h4.6 z" fill={deep} />
          <path d="M14.6 29.5 v3.4 M20 29.5 v3.9 M25.4 29.5 v3.4" stroke={deep} strokeWidth="1.3" strokeLinecap="round" />
        </g>
      ) : spec.kind === "rune" ? (
        <g>
          <circle cx="20" cy="20" r="14.2" fill="none" stroke={ink} strokeWidth="1.5" opacity="0.55" />
          <circle cx="20" cy="20" r="10.4" fill="none" stroke={ink} strokeWidth="0.7" opacity="0.3" />
          <path d="M20 7.6 L29 23.4 H11 Z" fill="none" stroke={ink} strokeWidth="1.9" strokeLinejoin="round" />
          <circle cx="20" cy="19.4" r="2.1" fill={ink} />
          <path d="M20 22 v8.6 M16.6 27.2 h6.8" stroke={ink} strokeWidth="1.4" strokeLinecap="round" opacity="0.75" />
        </g>
      ) : spec.kind === "tome" ? (
        <g>
          <path d="M7 10.5 q6.5 -2.6 13 0 v22 q-6.5 -2.6 -13 0 z" fill="#f4e6c2" stroke="#8a6a2c" strokeWidth="1.4" />
          <path d="M33 10.5 q-6.5 -2.6 -13 0 v22 q6.5 -2.6 13 0 z" fill="#fbf3dc" stroke="#8a6a2c" strokeWidth="1.4" />
          <path d="M20 10.5 v22" stroke="#8a6a2c" strokeWidth="1.6" />
          <path d="M12 16.5 h5 M12 20.5 h5 M23 16.5 h5 M23 20.5 h5" stroke="#b39a63" strokeWidth="1.1" strokeLinecap="round" />
          <path d="M20 33 v4" stroke="#f5c24b" strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="20" cy="6.3" r="1.9" fill="#f5c24b" />
        </g>
      ) : spec.kind === "wild" ? (
        <g>
          <path d="M20 4 l3.6 10.6 L34 18 l-10.4 3.4 L20 32 l-3.6 -10.6 L6 18 l10.4 -3.4 z" fill="#ffe28a" stroke="#a97c14" strokeWidth="1.4" strokeLinejoin="round" />
          <circle cx="20" cy="18" r="3.1" fill="#fff8d8" stroke="#a97c14" strokeWidth="1" />
        </g>
      ) : (
        <g>
          <circle cx="20" cy="20" r="13.6" fill="#0e3a2c" stroke="#68d69b" strokeWidth="1.4" />
          <path d="M20 11 v18 M11 20 h18" stroke="#b8f5d4" strokeWidth="4.4" strokeLinecap="round" />
          <circle cx="20" cy="20" r="5.6" fill="#68d69b" opacity="0.28" />
        </g>
      )}
    </svg>
  );
}

/** One cell on the open page: parchment inlay, symbol pressed into it. */
function Cell({
  symbol,
  highlight,
  reveal,
  rolling,
  motionScale,
}: {
  symbol: string;
  highlight: boolean;
  reveal?: boolean;
  rolling?: boolean;
  motionScale: number;
}) {
  const showRoll = Boolean(rolling && motionScale > 0.25);
  return (
    <div
      className={cn(
        "relative flex aspect-square items-center justify-center overflow-hidden rounded-[0.45rem] border transition-all",
        highlight
          ? "border-gold/80 shadow-[0_0_16px_-1px_rgba(245,194,75,0.6)]"
          : rolling
            ? "border-teal-200/25"
            : "border-[#6d5730]/50",
      )}
      style={{
        background: highlight
          ? "radial-gradient(circle at 50% 40%, #5c4a22 0%, #2a2413 75%)"
          : rolling
            ? "radial-gradient(circle at 48% 38%, #264238 0%, #141b17 78%)"
            : "radial-gradient(circle at 48% 38%, #2a2417 0%, #14110c 78%)",
      }}
    >
      {highlight ? <span className="pointer-events-none absolute inset-0 bg-gold/[0.08]" /> : null}
      {rolling ? (
        <div
          className={cn("relative z-10", showRoll && "animate-[reel-roll_180ms_linear_infinite]")}
          style={{ animationDuration: `${Math.max(40, 180 * motionScale)}ms` }}
        >
          <Glyph symbol="wild" size={28} />
        </div>
      ) : SYMBOLS[symbol] ? (
        <div
          className={cn("relative z-10", reveal && "animate-[reel-settle_320ms_ease-out_both]")}
          style={reveal ? { animationDuration: `${320 * motionScale}ms` } : undefined}
        >
          <Glyph symbol={symbol} size={30} />
        </div>
      ) : null}
    </div>
  );
}

export function TomeGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile } = useAuth();
  const { push } = useToast();
  const { config, loading: configLoading, usingDefaults } = useOriginalsConfig();
  const { demo } = usePlayMode();
  const demoWallet = useDemoWallet();
  const { wallet, setWallet } = useArcadeWallet(profile?.id ?? null);
  const { rows: history, reload: reloadHistory } = useRoundHistory("tome", profile?.id ?? null);
  const idem = useIdem();
  const [demoRounds, setDemoRounds] = useState<RoundRow[]>([]);

  const [pointsText, setPointsText] = useState("100");
  const [busy, setBusy] = useState(false);
  const [base, setBase] = useState<Spin | null>(null);
  const [baseRevealed, setBaseRevealed] = useState(0);
  const [free, setFree] = useState<Spin[]>([]);
  const [freeShown, setFreeShown] = useState(0);
  const [freeRevealed, setFreeRevealed] = useState(0);
  const [banner, setBanner] = useState<{ won: boolean; text: string; sub?: string } | null>(null);
  const [bonusRows, setBonusRows] = useState(0);
  const motionScale = useMotionScale();
  const sleep = useSleep();

  const points = Math.max(0, Math.floor(Number(pointsText) || 0));
  const maxStake = Number(config.tome.max_stake || 10000);
  const balance = demo ? demoWallet.balance : wallet;
  const bonusBuy = Boolean(config.tome.bonus_buy);
  const cost = bonusBuy ? tomeBonusCost(points) : points;

  const canPlay =
    config.tome.enabled && !configLoading && !busy && points >= config.min_points && points <= maxStake &&
    (demo ? points <= demoWallet.balance : Boolean(profile) && (wallet === null || points <= wallet));
  const canBuyBonus =
    bonusBuy && canPlay &&
    (demo ? canAffordTomeBonus(demoWallet.balance, cost) : canAffordTomeBonus(wallet, cost));

  const animate = async (
    baseSpin: Spin | null,
    spins: Spin[],
    payout: number,
    mult: number,
    stake: number,
    balanceAfter?: number,
  ) => {
    setBase(baseSpin);
    setBaseRevealed(0);
    setFree(spins);
    setFreeShown(0);
    setFreeRevealed(0);
    setBonusRows(baseSpin ? 0 : spins.length);

    // Stop the five base reels from left to right. The outcome is already fixed;
    // only its presentation is animated, and the selected symbols never change.
    if (baseSpin) {
      for (let reel = 0; reel < 5; reel++) {
        await sleep(Math.round(REEL_STOP_MS * motionScale));
        setBaseRevealed(reel + 1);
        tableSfx.reelStop(reel);
      }
      if (baseSpin.scatters >= 3) {
        tableSfx.heal();
        tableSfx.page(false);
        setBonusRows(spins.length);
      }
      await sleep(Math.round(FREE_SPIN_HOLD_MS * motionScale));
    }

    // Each bonus spin gets its own five-beat reel stop. Keeping the board locked
    // through the sequence makes the free-spin counter, sounds and payout land
    // on the same beat rather than racing independently on timers.
    for (let index = 0; index < spins.length; index++) {
      setFreeShown(index);
      setFreeRevealed(0);
      for (let reel = 0; reel < 5; reel++) {
        await sleep(Math.round(REEL_STOP_MS * motionScale));
        setFreeRevealed(reel + 1);
        tableSfx.reelStop(reel);
      }
      if ((spins[index]?.win ?? 0) > 0) tableSfx.heal();
      await sleep(Math.round(FREE_SPIN_HOLD_MS * motionScale));
      setFreeShown(index + 1);
    }

    const won = payout > stake;
    if (won) { sfx.win(mult >= 6); tableSfx.payout(); } else sfx.land(false);
    setBanner({ won, text: won ? (th ? "ได้กำไร" : "Profit") : th ? "ขาดทุน" : "No profit", sub: `${payout > 0 ? "+" : ""}${fmt(payout)} ${th ? "พอยต์" : "pts"}` });
    setBusy(false);
    if (demo) {
      if (payout > 0) demoWallet.gain(payout);
      setDemoRounds((rounds) => [{ created_at: new Date().toISOString(), won, stake_value: stake, payout_value: payout, detail: { freeSpins: spins.length } } as RoundRow, ...rounds].slice(0, 8));
    } else {
      if (typeof balanceAfter === "number") setWallet(balanceAfter);
      void reloadHistory();
    }
  };

  const play = async (buy: boolean) => {
    if (buy ? !canBuyBonus : !canPlay) return;
    setBusy(true);
    setBanner(null);
    setBase(null);
    setBaseRevealed(0);
    setFree([]);
    setFreeShown(0);
    setFreeRevealed(0);
    setBonusRows(0);
    sfx.bet();

    const stake = points;

    if (demo) {
      demoWallet.spend(buy ? cost : stake);
      // Mirror the live strips and the live flat 8-spin bonus. A bonus buy does
      // not also run a base spin; the server skips that spin and charges 7x.
      const strips = DEMO_STRIPS;
      const spin = (): Spin => {
        const idx = strips.map(() => Math.floor(Math.random() * 60));
        const grid = [0, 1, 2].map((row) => strips.map((s, reel) => s[(idx[reel] + row) % 60]));
        const scatter = grid.flat().filter((s) => s === "healer").length;
        const { win, wins } = scoreDemoGrid(grid);
        return { grid, win, scatters: scatter, wins };
      };
      const baseSpin = buy ? null : spin();
      const spins: Spin[] = [];
      if (buy || (baseSpin?.scatters ?? 0) >= 3) {
        for (let i = 0; i < TOME_FREE_SPINS; i++) spins.push(spin());
      }
      const baseWin = Number(baseSpin?.win ?? 0);
      const total = Math.round(Math.min(10000, baseWin + spins.reduce((sum, current) => sum + current.win, 0)) * 100) / 100;
      await animate(baseSpin, spins, Math.floor(stake * total), total, buy ? cost : stake);
      return;
    }

    const { data, error } = await supabase.rpc("tcg_tome_play", {
      p_points: points,
      p_bonus: buy,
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
    const spins = (p.free ?? []) as Spin[];
    await animate(
      (p.base as Spin | null | undefined) ?? null,
      spins,
      Number(p.payout_points ?? 0),
      Number(p.multiplier ?? 0),
      Number(p.cost ?? stake),
      p.balance,
    );
  };

  const baseWinningCells = spinWinningCells(base);
  const activeFreeSpin = free.length ? free[Math.min(freeShown, free.length - 1)] : null;
  const freeWinningCells = spinWinningCells(activeFreeSpin);

  return (
    <ArcadeLayout
      compactLayout
      title={th ? "คัมภีร์สมุนไพร" : "Herbal Tome"}
      sub={
        th
          ? `5 วงล้อ 20 เพย์ไลน์ · ฮีลเลอร์ 3 ตัวขึ้นไปเปิดฟรีสปิน ${TOME_FREE_SPINS} ตา · ไม่มีรีทริกเกอร์${bonusBuy ? ` · ซื้อโบนัส ${TOME_BONUS_COST_MULTIPLIER} เท่า` : ""}`
          : `Five reels, twenty paylines · three healers trigger ${TOME_FREE_SPINS} free spins · no retrigger${bonusBuy ? ` · ${TOME_BONUS_COST_MULTIPLIER}× bonus buy` : ""}`
      }
      stage={
        <div className="relative flex w-full flex-col items-center justify-center gap-3 px-3 py-5 sm:px-5">
          <ResultBanner compact mobileLast won={banner ? banner.won : null} text={banner?.text ?? ""} sub={banner?.sub} />

          {/* the open book */}
          <div className="relative w-full max-w-[32rem]">
            <div
              className="relative rounded-[1rem] p-[0.55rem]"
              style={{
                background: "linear-gradient(150deg,#4a3418 0%,#31210e 48%,#22160a 100%)",
                boxShadow: "inset 0 1px 0 rgba(255,224,170,0.18), 0 26px 60px -26px rgba(0,0,0,0.95)",
              }}
            >
              {/* gilt corner bosses */}
              {["left-1.5 top-1.5", "right-1.5 top-1.5", "left-1.5 bottom-1.5", "right-1.5 bottom-1.5"].map((pos) => (
                <span key={pos} className={cn("absolute h-2 w-2 rounded-full border border-gold/50 bg-gold/25", pos)} />
              ))}

              {/* the page block */}
              <div
                className="relative overflow-hidden rounded-[0.6rem] p-[0.3rem]"
                style={{ background: "linear-gradient(180deg,#1d1810,#141009)" }}
              >
                <div className="grid grid-cols-5 gap-[0.28rem]">
                  {[0, 1, 2].map((row) =>
                    Array.from({ length: 5 }, (_, reel) => {
                      const cell = row * 5 + reel;
                      const revealed = Boolean(base && reel < baseRevealed);
                      return (
                        <Cell
                          key={`${row}-${reel}`}
                          symbol={revealed ? base?.grid?.[row]?.[reel] ?? "" : ""}
                          highlight={revealed && baseWinningCells.has(cell)}
                          reveal={revealed}
                          rolling={Boolean(base && !revealed && busy)}
                          motionScale={motionScale}
                        />
                      );
                    }),
                  )}
                </div>
              </div>

              {/* the spine, and the reading light */}
              <div className="pointer-events-none absolute inset-y-2 left-1/2 w-[2px] -translate-x-1/2 bg-gradient-to-b from-transparent via-gold/15 to-transparent" />
              <div
                className="pointer-events-none absolute inset-0 rounded-[1rem]"
                style={{ background: "radial-gradient(100% 70% at 50% 0%, rgba(255,214,150,0.10), transparent 70%)" }}
              />
            </div>

            {/* the healer's seal, showing the free-spin state */}
            <div className="mt-2 flex items-center justify-center gap-2">
              <div className="flex items-center gap-1.5 rounded-full border border-[#68d69b]/25 bg-[#68d69b]/[0.07] px-2.5 py-1">
                <Glyph symbol="healer" size={16} />
                <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#b8f5d4]/80">
                  {bonusRows > 0
                    ? `${Math.min(freeShown + 1, bonusRows)}/${bonusRows} ${th ? "ฟรีสปิน" : "free spins"}`
                    : th ? `ฟรีสปิน ${TOME_FREE_SPINS} ตา` : `${TOME_FREE_SPINS} free spins`}
                </span>
              </div>
            </div>
          </div>

          {/* the bonus page, when the healer lands */}
          {bonusRows > 0 ? (
            <div className="w-full max-w-[32rem] rounded-xl border border-teal-300/20 bg-teal-950/25 p-2">
              <div className="mb-1.5 flex items-center justify-between px-1 text-[10px]">
                <span className="flex items-center gap-1.5 font-semibold text-teal-200">
                  <Sparkles className="h-3 w-3" />
                  {th ? "หน้าคำสาป" : "The charmed page"}
                </span>
                <span className="font-mono text-white/45">{Math.min(freeShown + 1, bonusRows)}/{bonusRows}</span>
              </div>
              <div className="grid grid-cols-5 gap-[0.28rem]">
                {[0, 1, 2].map((row) =>
                  Array.from({ length: 5 }, (_, reel) => {
                    const cell = row * 5 + reel;
                    const revealed = Boolean(activeFreeSpin && reel < freeRevealed);
                    return (
                      <Cell
                        key={`f-${row}-${reel}`}
                        symbol={revealed ? activeFreeSpin?.grid?.[row]?.[reel] ?? "" : ""}
                        highlight={revealed && freeWinningCells.has(cell)}
                        reveal={revealed}
                        rolling={Boolean(activeFreeSpin && !revealed && busy)}
                        motionScale={motionScale}
                      />
                    );
                  }),
                )}
              </div>
              {activeFreeSpin && freeRevealed === 5 ? (
                <div className="mt-1 text-center font-mono text-[10px] text-teal-200/80">
                  +{activeFreeSpin.win.toFixed(2)} {th ? "ในตานี้" : "this spin"}
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="flex items-center gap-2 text-[10px] text-white/30">
            <BookOpen className="h-3 w-3 text-gold/60" />
            {th ? "RTP 98% · โบนัส 1.85% · 20 เส้นจ่าย" : "RTP 98% · bonus 1.85% · 20 paylines"}
          </div>
        </div>
      }
      below={
        <ArcadeHistory
          compact
          rows={demo ? demoRounds : history}
          th={th}
          detail={(row) => {
            const d = row.detail as { free_spins?: number; bought?: boolean } | null;
            return `${fmt(row.stake_value)} → ${fmt(row.payout_value)}${d?.free_spins ? ` · ${d.free_spins} FS` : ""}`;
          }}
        />
      }
      panel={
        <>
          <Card className="flex flex-col gap-3 p-4">
            <BalanceLine balance={balance} demo={demo} th={th} />
            <StakeAmountInput value={pointsText} onChange={setPointsText} th={th} max={maxStake} disabled={busy} />
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-white/[0.05] bg-black/20 px-3 py-2">
                <div className="text-[10px] uppercase tracking-wider text-white/35">{th ? "เดิมพัน" : "Stake"}</div>
                <div className="font-mono text-sm font-bold text-white/80">{fmt(points)}</div>
              </div>
              <div className="rounded-xl border border-white/[0.05] bg-black/20 px-3 py-2">
                <div className="text-[10px] uppercase tracking-wider text-white/35">{th ? "ซื้อโบนัส" : "Buy bonus"}</div>
                <div className="font-mono text-sm font-bold text-gold">{fmt(cost)}</div>
              </div>
            </div>
            {!demo && !profile ? (
              <p className="rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2.5 text-center text-sm text-white/55">
                {th ? "เข้าสู่ระบบเพื่อเล่นจริง หรือใช้โหมดทดลอง" : "Sign in to play for real, or switch to demo"}
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                <Button onClick={() => void play(false)} disabled={!canPlay} className="w-full">
                  {busy ? (th ? "กำลังหมุน…" : "Spinning…") : `${th ? "หมุน" : "Spin"} · ${fmt(points)}`}
                </Button>
                {bonusBuy ? (
                  <Button variant="ghost" onClick={() => void play(true)} disabled={!canBuyBonus} className="w-full">
                    {th ? "ซื้อฟรีสปิน" : "Buy free spins"} · {fmt(cost)}
                  </Button>
                ) : null}
              </div>
            )}
            <ConfigWarning show={usingDefaults} th={th} />
          </Card>
        </>
      }
      mobileBar={
        <MobilePlayBar
          result={banner}
          label={th ? "เดิมพัน" : "Stake"}
          value={`${fmt(points)} ${th ? "พอยต์" : "pts"}`}
          actionLabel={busy ? (th ? "กำลังหมุน…" : "Spinning…") : th ? "หมุน" : "Spin"}
          onAction={() => void play(false)}
          disabled={!canPlay}
          loading={busy}
          secondary={bonusBuy ? (
            <MobileBarButton label={th ? `ซื้อฟรีสปิน ${fmt(cost)} พอยต์` : `Buy free spins for ${fmt(cost)} points`} onClick={() => void play(true)} disabled={!canBuyBonus}>
              {th ? "ซื้อฟรีสปิน" : "Buy FS"}
            </MobileBarButton>
          ) : null}
        />
      }
    />
  );
}

// Demo only: the same 60-stop strips the server holds, inlined so demo mode
// spins the real distribution without a round trip. Never used for real play.
const DEMO_STRIPS: string[][] = (() => {
  /* Mirrors the five real strips (tcg_tome_reels) symbol for symbol. The old
     builder subtracted every symbol from 60 and filled the remainder with
     green_skull, which works out to ZERO greens: each reel held only 53 stops,
     so demo mode played a far deadlier board than the real game. Reel 3 also
     carries ten blue skulls where the rest carry nine, which a single shared
     builder could not express. Each reel is now written out in full.          */
  const build = (c: Record<string, number>): string[] => [
    ...Array(c.purple_skull).fill("purple_skull"),
    ...Array(c.red_skull).fill("red_skull"),
    ...Array(c.blue_skull).fill("blue_skull"),
    ...Array(c.green_skull).fill("green_skull"),
    ...Array(c.purple_rune).fill("purple_rune"),
    ...Array(c.red_rune).fill("red_rune"),
    ...Array(c.blue_rune).fill("blue_rune"),
    ...Array(c.green_rune).fill("green_rune"),
    ...Array(c.tome).fill("tome"),
    ...Array(c.wild).fill("wild"),
    ...Array(c.healer).fill("healer"),
  ];
  const base = {
    red_skull: 11, purple_rune: 4, red_rune: 3, blue_rune: 3,
    green_rune: 2, tome: 2, wild: 2,
  };
  return [
    build({ ...base, purple_skull: 16, blue_skull: 9, green_skull: 7, healer: 1 }),
    build({ ...base, purple_skull: 14, blue_skull: 9, green_skull: 8, healer: 2 }),
    build({ ...base, purple_skull: 14, blue_skull: 10, green_skull: 7, healer: 2 }),
    build({ ...base, purple_skull: 14, blue_skull: 9, green_skull: 8, healer: 2 }),
    build({ ...base, purple_skull: 16, blue_skull: 9, green_skull: 7, healer: 1 }),
  ];
})();

/** The live paytable (mirror of tcg_tome_paytable), in bet units. */
const DEMO_PAY: Record<string, number[]> = {
  green_rune: [0.2568, 1.2844, 4.1101],
  blue_rune: [0.2055, 1.0276, 4.1101],
  red_rune: [0.2055, 1.0276, 4.1101],
  purple_rune: [0.1027, 0.7707, 3.0827],
  green_skull: [0.1027, 1.2844, 4.1101],
  blue_skull: [0.1027, 1.0276, 4.1101],
  red_skull: [0.1027, 0.7707, 3.0827],
  purple_skull: [0.0514, 0.411, 1.5413],
  tome: [0.5137, 10.2754, 51.3772, 205.509],
};

/** The same 20 lines tcg_tome_lines() uses (row index per reel). */
const DEMO_LINES: number[][] = [
  [1, 1, 1, 1, 1], [0, 0, 0, 0, 0], [2, 2, 2, 2, 2], [0, 1, 2, 1, 0], [2, 1, 0, 1, 2],
  [0, 0, 1, 2, 2], [2, 2, 1, 0, 0], [1, 2, 2, 2, 1], [1, 0, 0, 0, 1], [1, 2, 1, 0, 1],
  [0, 1, 1, 1, 0], [2, 1, 1, 1, 2], [1, 1, 0, 1, 1], [1, 1, 2, 1, 1], [0, 1, 0, 1, 0],
  [2, 1, 2, 1, 2], [1, 0, 1, 0, 1], [1, 2, 1, 2, 1], [0, 2, 0, 2, 0], [2, 0, 2, 0, 2],
];

function spinWinningCells(spin: Spin | null): Set<number> {
  const cells = new Set<number>();
  if (!spin) return cells;
  for (const win of spin.wins ?? []) {
    const line = DEMO_LINES[win.line - 1];
    if (!line) continue;
    for (let reel = 0; reel < Math.min(5, win.run); reel++) cells.add(line[reel] * 5 + reel);
  }
  if (spin.scatters >= 3) {
    spin.grid.forEach((row, rowIndex) =>
      row.forEach((symbol, reel) => {
        if (symbol === "healer") cells.add(rowIndex * 5 + reel);
      }),
    );
  }
  return cells;
}

/**
 * Score one grid exactly the way tcg_tome_spin() does: left-to-right runs where
 * wild substitutes for anything, a wild pays only x2 on its own count, and
 * 3/4/5 healers add a scatter pay. The demo used to hardcode `win: 0`, so demo
 * mode never paid a single point.
 */
function scoreDemoGrid(grid: string[][]): { win: number; wins: { line: number; symbol: string; run: number; mult: number }[] } {
  let total = 0;
  const wins: { line: number; symbol: string; run: number; mult: number }[] = [];
  DEMO_LINES.forEach((line, i) => {
    const syms = line.map((row, reel) => grid[row][reel]);
    const first = syms.find((s) => s !== "wild" && s !== "healer");
    if (!first) return;
    let run = 0;
    let wilds = 0;
    for (const s of syms) {
      if (s === first) run++;
      else if (s === "wild") { run++; wilds++; }
      else break;
    }
    const pays = DEMO_PAY[first];
    if (!pays) return;
    const idx = first === "tome" ? run - 2 : run - 3;
    if (idx < 0 || idx >= pays.length) return;
    const mult = Math.round(pays[idx] * Math.pow(2, wilds) * 1000) / 1000;
    total += mult;
    wins.push({ line: i + 1, symbol: first, run, mult });
  });
  const healers = grid.flat().filter((s) => s === "healer").length;
  if (healers >= 3) total += healers === 3 ? 2 : healers === 4 ? 6 : 50;
  return { win: Math.round(total * 1000) / 1000, wins };
}
