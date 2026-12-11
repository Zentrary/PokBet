"use client";

import { useEffect, useRef, useState } from "react";
import { Coins, Hand } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobilePlayBar, ResultBanner, arcadeError, useArcadeWallet } from "@/components/arcade-ui";
import { CoinSplash, LampCone, RoomGlow, TableStatus } from "@/components/games/casino/stage";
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
  applyShuffle,
  buildShuffle,
  mulberry32,
  shellMultiplier,
  shellPayout,
  type ShellSwap,
} from "@/lib/shell";
import { cn, fmt, uid } from "@/lib/utils";
import { useWinCelebration } from "@/lib/win-animations";
import { particlePresets, useFullscreenParticles } from "@/lib/particles";
import { rtpEngine } from "@/lib/rtp-stats";

/**
 * ถ้วยสลับ (Shell shuffle) — three brass cups, one pearl, twelve honest swaps.
 *
 * The player picks a cup *before* the dealer moves: that pick goes to
 * `tcg_shell_play`, which returns where the ball starts and the exact swap trail it
 * used. The cups on screen then perform those swaps, one at a time, so the shuffle
 * the player watches is the shuffle that decided the round — no client-side
 * sleight of hand in either direction.
 */

type Phase = "idle" | "place" | "shuffle" | "reveal";

type ShellPayload = {
  ball: number;
  swaps: ShellSwap[];
  won: boolean;
  payout_points: number;
  balance?: number;
};

const SWAP_MS = 300;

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
  const [pick, setPick] = useState(1);
  const [phase, setPhase] = useState<Phase>("idle");
  const [order, setOrder] = useState<number[]>([0, 1, 2]);
  const [moving, setMoving] = useState<{ cups: number[]; front: number }>({ cups: [], front: -1 });
  const [ball, setBall] = useState<number | null>(null);
  const [ballVisible, setBallVisible] = useState(false);
  const [lifted, setLifted] = useState<number | null>(null);
  const [banner, setBanner] = useState<{ won: boolean; text: string; sub?: string } | null>(null);
  const [splash, setSplash] = useState(0);

  const timers = useRef<number[]>([]);
  const busy = useRef(false);
  const operationKey = useRef<string | null>(null);

  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), []);

  const points = Math.max(0, Math.floor(Number(pointsText) || 0));
  const balance = demo ? demoWallet.balance : wallet;
  const playing = phase !== "idle";
  const canPlay =
    config.shell_enabled &&
    !configLoading &&
    !playing &&
    points >= minBet &&
    points <= maxBet &&
    (demo ? points <= demoWallet.balance : Boolean(profile) && (wallet === null || points <= wallet));

  const finish = (won: boolean, payout: number, stakeValue: number, finalCup: number, slot: number, balanceAfter: number | undefined, demoRound: boolean) => {
    // `finalCup` is the cup sitting in the winning slot after the last swap.
    setLifted(finalCup);
    setBallVisible(true);
    setPhase("reveal");
    tableSfx.cupReveal();
    if (won) {
      sfx.win();
      setSplash((n) => n + 1);
      setBanner({
        won: true,
        text: th ? "ถ้วยนี้!" : "Found it!",
        sub: `+${fmt(payout - stakeValue)} ${th ? "พอยต์" : "points"}`,
      });
    } else {
      sfx.lose();
      setBanner({
        won: false,
        text: th ? "ลูกอยู่ถ้วยอื่น" : "Wrong cup",
        sub: `−${fmt(stakeValue)} ${th ? "พอยต์" : "points"}`,
      });
    }
    busy.current = false;
    // Hold the reveal long enough to read, then put the table back for the next round.
    timers.current.push(
      window.setTimeout(
        () => {
          setLifted(null);
          setBallVisible(false);
          setBall(null);
          setPhase("idle");
        },
        window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 600 : 1700,
      ),
    );

    if (demoRound) {
      if (payout > 0) demoWallet.gain(payout);
      setDemoRounds((rows) =>
        [
          {
            created_at: new Date().toISOString(),
            won,
            stake_value: stakeValue,
            payout_value: payout,
            detail: { ball: slot, pick },
          } as RoundRow,
          ...rows,
        ].slice(0, 8),
      );
    } else {
      if (typeof balanceAfter === "number") setWallet(balanceAfter);
      void reloadHistory();
    }
  };

  const runRound = (ballSlot: number, swaps: ShellSwap[], won: boolean, payout: number, stakeValue: number, balanceAfter: number | undefined, demoRound: boolean) => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // `ballSlot` is the winning SLOT (1..3), which is what the RPC returns. Replay the
    // server's swaps to learn two things: which cup the pearl starts under (the inverse
    // permutation) and which cup finishes in the winning slot for the reveal.
    const finalOrder = applyShuffle([0, 1, 2], swaps);
    // The pearl rides one cup the whole way: it starts under that cup and can only
    // end up in the winning slot, so both the placement and the reveal use it.
    const winningCup = finalOrder[ballSlot - 1];
    setOrder([0, 1, 2]);
    setMoving({ cups: [], front: -1 });
    setLifted(null);
    setBall(winningCup + 1);
    setBallVisible(false);
    setBanner(null);
    setPhase("place");

    // 1. the dealer shows the pearl, then covers it
    const placeMs = reduced ? 220 : 820;
    timers.current.push(
      window.setTimeout(() => {
        setLifted(winningCup);
        setBallVisible(true);
        tableSfx.cupReveal();
      }, 120),
    );
    timers.current.push(
      window.setTimeout(() => {
        setLifted(null);
        setBallVisible(false);
        setPhase("shuffle");
      }, placeMs),
    );

    // 2. one timer per honest swap, in the server's order
    const step = reduced ? 70 : SWAP_MS;
    swaps.forEach((swap, i) => {
      timers.current.push(
        window.setTimeout(() => {
          setMoving({ cups: [swap.a, swap.b], front: i % 2 === 0 ? swap.a : swap.b });
          if (!reduced || i === swaps.length - 1) tableSfx.cupSlide(i);
          setOrder((prev) => {
            const next = [...prev];
            const t = next[swap.a];
            next[swap.a] = next[swap.b];
            next[swap.b] = t;
            return next;
          });
        }, placeMs + i * step),
      );
    });
    const shuffleEnd = placeMs + swaps.length * step + 120;
    timers.current.push(
      window.setTimeout(() => {
        setMoving({ cups: [], front: -1 });
        finish(won, payout, stakeValue, winningCup, ballSlot, balanceAfter, demoRound);
      }, shuffleEnd),
    );
  };

  const play = async () => {
    if (!canPlay || busy.current) return;
    busy.current = true;
    const stakeValue = points;
    setBanner(null);

    if (demo) {
      demoWallet.spend(stakeValue);
      const rand = mulberry32(Date.now() & 0x7fffffff);
      const winningSlot = 1 + Math.floor(rand() * SHELL_CUPS);
      const swaps = buildShuffle(rand);
      // the player committed to a slot before the shuffle: the pearl ends in the
      // winning slot, so the call is simply "did you pick that slot?"
      const won = winningSlot === pick;
      runRound(winningSlot, swaps, won, won ? shellPayout(stakeValue, payoutPercent) : 0, stakeValue, undefined, true);
      return;
    }

    const idem = operationKey.current ?? uid();
    operationKey.current = idem;
    const { data, error } = await supabase.rpc("tcg_shell_play", {
      p_pick: pick,
      p_points: stakeValue,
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
    const payload = data as ShellPayload;
    const winningSlot = Number(payload.ball ?? 1);
    const swaps = (payload.swaps ?? []) as ShellSwap[];
    runRound(winningSlot, swaps, Boolean(payload.won), Number(payload.payout_points ?? 0), stakeValue, payload.balance, false);
  };

  const cupTop = (slot: number) => slot * 100;

  return (
    <ArcadeLayout
      title={th ? "ถ้วยสลับ" : "Shell Shuffle"}
      sub={th ? `หาลูกมุกใต้ถ้วยทองเหลือง · จ่าย ×${mult.toFixed(2)}` : `Track the pearl · pays ×${mult.toFixed(2)}`}
      stage={
        <RoomGlow className="casino-fx relative flex min-h-[34rem] flex-col items-center justify-center overflow-hidden px-3 py-8" warm="#ffd9a0" cool="#6a3a8f" vignette={0.8}>
          <LampCone x="50%" width={54} intensity={1} />
          {/* bokeh + stage curtain */}
          <div aria-hidden className="pointer-events-none absolute inset-0">
            {[12, 26, 70, 84, 46].map((x, i) => (
              <span
                key={x}
                className="absolute rounded-full"
                style={{
                  left: `${x}%`,
                  top: `${18 + (i % 3) * 16}%`,
                  width: 14 + (i % 3) * 10,
                  height: 14 + (i % 3) * 10,
                  background: "radial-gradient(circle, rgba(255,214,150,0.5), transparent 70%)",
                  filter: "blur(3px)",
                  opacity: 0.5,
                }}
              />
            ))}
            <div
              className="absolute inset-0"
              style={{ background: "repeating-linear-gradient(90deg, rgba(0,0,0,0.28) 0 26px, transparent 26px 62px)", opacity: 0.5 }}
            />
          </div>

          <ResultBanner mobileLast won={banner ? banner.won : null} text={banner?.text ?? ""} sub={banner?.sub} />

          {/* the table */}
          <div className="relative mt-2 w-full max-w-[38rem]">
            <div
              className="relative mx-auto h-[19rem] w-full sm:h-[21rem]"
              style={{ perspective: "900px" }}
            >
              {/* table top */}
              <div
                aria-hidden
                className="absolute inset-x-0 bottom-0 h-[9.5rem] rounded-[50%]"
                style={{
                  transform: "rotateX(58deg)",
                  transformOrigin: "50% 100%",
                  background: "radial-gradient(ellipse at 50% 30%, #4a1f47 0%, #2c1230 48%, #150818 82%, #0a040c 100%)",
                  boxShadow: "inset 0 2px 0 rgba(255,206,150,0.22), inset 0 -26px 50px rgba(0,0,0,0.75), 0 26px 46px -24px #000",
                }}
              />
              <div
                aria-hidden
                className="absolute inset-x-[9%] bottom-[2.1rem] h-[6.4rem] rounded-[50%] border border-[#e0b268]/25"
                style={{ transform: "rotateX(58deg)" }}
              />
              {/* table front rim */}
              <div
                aria-hidden
                className="absolute inset-x-[4%] bottom-[-0.4rem] h-[2.6rem] rounded-[50%]"
                style={{
                  background: "linear-gradient(180deg, #6b4322 0%, #40250f 56%, #221208 100%)",
                  boxShadow: "inset 0 1px 0 rgba(255,214,150,0.4), 0 16px 26px -16px #000",
                }}
              />

              {/* cups */}
              <div className="absolute inset-x-[3%] bottom-[3.2rem] h-[13rem]">
                {[0, 1, 2].map((cup) => {
                  const slot = order.indexOf(cup);
                  const isMoving = moving.cups.includes(cup);
                  const isFront = moving.front === cup;
                  const isLifted = lifted === cup;
                  const holdsBall = ball === cup + 1;
                  const glow = phase === "idle" && pick === cup + 1;
                  return (
                    <button
                      key={cup}
                      type="button"
                      disabled={playing}
                      onClick={() => {
                        if (playing) return;
                        setPick(cup + 1);
                        sfx.select();
                      }}
                      aria-label={`${th ? "ถ้วย" : "Cup"} ${cup + 1}`}
                      aria-pressed={pick === cup + 1}
                      className="absolute bottom-0 h-[12.5rem] w-1/3 transition-transform duration-300 ease-[cubic-bezier(0.33,1,0.4,1)] disabled:cursor-default"
                      style={{
                        transform: `translate3d(${cupTop(slot)}%, ${isLifted || isMoving ? "-22px" : "0px"}, 0) scale(${isMoving ? 1.04 : 1})`,
                        zIndex: isFront ? 30 : isMoving ? 20 : 10,
                        transitionDuration: isMoving ? `${SWAP_MS - 40}ms` : undefined,
                      }}
                    >
                      {/* the pearl sits on the felt, behind the cup */}
                      <span
                        className="absolute bottom-1 left-1/2 -translate-x-1/2"
                        style={{
                          opacity: holdsBall && (ballVisible || isLifted) ? 1 : 0,
                          animation: holdsBall && ballVisible ? "shell-reveal 460ms cubic-bezier(0.22,1.2,0.36,1) both" : undefined,
                          transition: "opacity 140ms",
                        }}
                      >
                        <span
                          className="block h-7 w-7 rounded-full sm:h-8 sm:w-8"
                          style={{
                            background: "radial-gradient(circle at 32% 26%, #ffffff 0%, #f2e9cf 34%, #cfc3a1 64%, #8f8468 100%)",
                            boxShadow: "0 0 22px 2px rgba(255,240,200,0.55), inset 0 -4px 8px rgba(0,0,0,0.25)",
                          }}
                        />
                      </span>

                      <CupArt lifted={isLifted} glow={glow && !playing} />

                      {glow && !playing && (
                        <span className="absolute inset-x-4 top-1 flex justify-center">
                          <span className="rounded-full border border-[#ffd166]/60 bg-[#1a0f1c]/85 px-2 py-[2px] text-[10px] font-bold uppercase tracking-[0.14em] text-[#ffd166]">
                            {th ? "เลือก" : "Pick"}
                          </span>
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {banner?.won && <CoinSplash seed={splash} count={16} />}

          <TableStatus
            state={playing ? "active" : banner ? banner.won ? "won" : "lost" : "ready"}
            label={playing ? (phase === "shuffle" ? (th ? "สลับถ้วย" : "Shuffling") : (th ? "กำลังเล่น" : "In play")) : banner ? (banner.won ? (th ? "ชนะ" : "Won") : (th ? "จบรอบ" : "Settled")) : (th ? "เลือกถ้วย" : "Pick a cup")}
            icon={<Hand className="h-3.5 w-3.5 text-gold" />}
            className="mt-auto"
          >
            <span className="flex min-w-0 flex-wrap items-center gap-x-2">
              <span>
                {phase === "place"
                  ? th ? "ดีลเลอร์วางลูกมุก…" : "The dealer shows the pearl…"
                  : phase === "shuffle"
                    ? th ? "สลับถ้วย…" : "Shuffling…"
                    : phase === "reveal"
                      ? th ? "เปิดถ้วย" : "Revealing…"
                      : th ? "เลือกลูกมุกก่อนสลับ" : "Track the pearl through the shuffle"}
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
            <BalanceLine balance={balance} demo={demo} th={th} />
            <StakeAmountInput value={pointsText} onChange={setPointsText} th={th} max={maxBet} disabled={playing} min={minBet} />
            <div>
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-white/40">
                {th ? "ถ้วยที่เลือก" : "Your cup"}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {[1, 2, 3].map((n) => (
                  <button
                    key={n}
                    type="button"
                    disabled={playing}
                    onClick={() => {
                      setPick(n);
                      sfx.click();
                    }}
                    aria-pressed={pick === n}
                    className={cn(
                      "rounded-lg border py-2 text-sm font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b0d14] disabled:opacity-50",
                      pick === n
                        ? "border-[#ffd166] bg-[#ffd166]/15 text-[#ffe6a6] shadow-[0_0_18px_-6px_rgba(255,209,102,0.9)]"
                        : "border-white/10 bg-white/[0.04] text-white/60 hover:bg-white/10",
                    )}
                  >
                    {th ? "ถ้วย" : "Cup"} {n}
                  </button>
                ))}
              </div>
            </div>
            {!demo && !profile ? (
              <p className="rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2.5 text-center text-sm text-white/55">
                {th ? "เข้าสู่ระบบเพื่อเล่นจริง หรือใช้โหมดทดลอง" : "Sign in to play for real points, or switch to demo"}
              </p>
            ) : (
              <Button onClick={play} disabled={!canPlay} className="w-full">
                {playing
                  ? phase === "shuffle"
                    ? th ? "กำลังสลับ…" : "Shuffling…"
                    : th ? "ดีล…" : "Dealing…"
                  : th ? `เล่น · จ่าย ×${mult.toFixed(2)}` : `Play · pays ×${mult.toFixed(2)}`}
              </Button>
            )}
            <p className="text-center text-[11px] leading-4 text-white/35">
              {th
                ? `เดิมพัน ${fmt(minBet)}–${fmt(maxBet)} พอยต์ · ลูกมุกอยู่ใต้ถ้วยเดียวจากสาม`
                : `Stake ${fmt(minBet)}–${fmt(maxBet)} · one pearl, three cups`}
            </p>
          </Card>
          <ArcadeHistory
            rows={demo ? demoRounds : realHistory}
            th={th}
            detail={(row) => {
              const d = row.detail as { ball?: number; pick?: number } | null;
              return `${fmt(row.stake_value)} → ${fmt(row.payout_value)}${d?.ball ? ` · ${th ? "ถ้วย" : "cup"} ${d.ball}` : ""}`;
            }}
          />
        </>
      }
      mobileBar={
        <MobilePlayBar
          label={th ? "ถ้วย" : "Cup"}
          value={`${th ? "ถ้วย" : "Cup"} ${pick} · ${fmt(points)}`}
          actionLabel={th ? "สลับ" : "Play"}
          onAction={play}
          disabled={!canPlay}
          loading={playing}
          result={banner ? { won: banner.won, text: banner.text, sub: banner.sub } : null}
        />
      }
      fillStage
    />
  );
}

/**
 * The cup prop: a hammered brass tumbler with a rolled rim, a specular slab down
 * the left shoulder and a felt shadow. `glow` lights the rim on the picked cup;
 * `lifted` pulls it up off the felt for the reveal.
 */
function CupArt({ lifted, glow }: { lifted: boolean; glow: boolean }) {
  return (
    <svg
      viewBox="0 0 120 170"
      className="absolute bottom-0 left-1/2 h-[12rem] w-[88%] -translate-x-1/2 transition-transform duration-500"
      style={{
        transform: lifted ? "translate(-50%, -34px) rotate(-11deg)" : "translate(-50%, 0)",
        filter: glow ? "drop-shadow(0 0 16px rgba(255,209,102,0.55))" : undefined,
      }}
      aria-hidden
    >
      <defs>
        <linearGradient id="cupBrass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fff3cd" />
          <stop offset="18%" stopColor="#f0c875" />
          <stop offset="44%" stopColor="#b4862f" />
          <stop offset="62%" stopColor="#e6bb63" />
          <stop offset="84%" stopColor="#9a6a1d" />
          <stop offset="100%" stopColor="#6a450f" />
        </linearGradient>
        <linearGradient id="cupShade" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#000000" stopOpacity="0.42" />
          <stop offset="26%" stopColor="#000000" stopOpacity="0" />
          <stop offset="72%" stopColor="#000000" stopOpacity="0" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.5" />
        </linearGradient>
      </defs>
      {/* contact shadow */}
      <ellipse cx="60" cy="156" rx="40" ry="9" fill="rgba(0,0,0,0.55)" />
      <ellipse cx="60" cy="153" rx="27" ry="5" fill="rgba(0,0,0,0.35)" />
      {/* body */}
      <path d="M20 30h80l-9 100c-1 12-15 20-31 20s-30-8-31-20z" fill="url(#cupBrass)" />
      <path d="M20 30h80l-9 100c-1 12-15 20-31 20s-30-8-31-20z" fill="url(#cupShade)" />
      {/* rolled rim */}
      <ellipse cx="60" cy="30" rx="40" ry="9" fill="url(#cupBrass)" />
      <ellipse cx="60" cy="30" rx="40" ry="9" fill="none" stroke="#5c3b0c" strokeOpacity="0.55" strokeWidth="1.6" />
      <ellipse cx="60" cy="31" rx="33" ry="5.6" fill="#2c1b08" opacity="0.72" />
      <ellipse cx="60" cy="30" rx="33" ry="5.6" fill="none" stroke="#ffe9ac" strokeOpacity="0.35" strokeWidth="1" />
      {/* specular slab */}
      <path d="M30 40c2 22 3 48 5 70 1 8 3 14 6 18-8-8-13-20-14-34z" fill="#fff6d8" opacity="0.5" />
      <path d="M88 44c-2 20-3 42-5 62" stroke="#fff3cd" strokeOpacity="0.32" strokeWidth="5" strokeLinecap="round" fill="none" />
      {/* base ring */}
      <ellipse cx="60" cy="148" rx="30" ry="7" fill="#6a450f" opacity="0.8" />
      <ellipse cx="60" cy="147" rx="26" ry="5" fill="#c99a45" opacity="0.65" />
      {/* a hint of sparkle on the rim */}
      <circle cx="34" cy="26" r="2.2" fill="#fffdf0" opacity="0.9" />
      <circle cx="84" cy="28" r="1.6" fill="#fffdf0" opacity="0.7" />
    </svg>
  );
}
