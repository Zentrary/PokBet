"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ArrowLeft, Bolt, Info as InfoIcon, RotateCcw, ShoppingBag, Sparkles, Square, Volume2 } from "lucide-react";
import { useArcadeWallet } from "@/components/arcade-ui";
import { originalsError, useIdem } from "@/components/games/originals-kit";
import { useAuth, useToast } from "@/components/providers";
import { Card } from "@/components/ui";
import { useI18n } from "@/lib/i18n";
import { useDemoWallet, usePlayMode } from "@/lib/demo";
import { supabase } from "@/lib/supabase";
import { cn, fmt } from "@/lib/utils";
import {
  BET_STEPS,
  FRAME,
  SYM,
  WILD_STAGE,
  blockArt,
  idleBoard,
  stepWays,
  wildArt,
  winCounts,
  winSet,
  type Board,
  type Info,
  type Play,
  type SpinReply,
  type Step,
} from "./aztec/aztec-engine";
import { enterGame, playBigWin, playClick, playMusic, playSfx, stopMusic } from "./aztec/aztec-audio";
import "./aztec/aztec-slot.css";

/**
 * Treasures of Aztec — PG Soft's 6-reel ways machine, rebuilt on our own server maths.
 *
 * The layout follows the real cabinet: the temple background fills the screen, the 6 reels sit on
 * carved stone blocks in the middle, the logo and the ways counter ride on top, and one gold HUD
 * holds balance / bet / spin. Every tile (symbols, lit variants, block backs, wild frames, logo,
 * background, splash) comes from the operator's own PG Soft asset pack.
 *
 * Numbers never come from this file:
 *
 *   tcg_aztec_play(bet)        draws the board, evaluates the ways, cascades, returns every step;
 *   tcg_aztec_spin_v2(...)     the same plus wallet, free-spin counter and the ledger row;
 *   tcg_aztec_buy_v2(...)      buys the 10 free spins for 80×;
 *   tcg_aztec_info_v2()        paytable + published state, so the page cannot promise dead odds.
 *
 * Reels 1 and 6 are five symbols tall, reels 2–5 carry the extra top row (2,025–32,400 ways), and a
 * symbol may span two rows, which is why a reel holds 3–6 symbols.
 */

/**
 * Each symbol sits on its own coloured stone slab in the real game — the operator's atlas ships the
 * same slab carved in grey, pink, red, orange, blue, green and purple (`h_block_back_a/a4/a5/a6`,
 * `…_b…`, `…_c…`, `…_d…`). We only captured the grey family, so the slab is tinted here with the hue
 * of the symbol that stands on it: the filter turns the grey stone into that colour the same way the
 * painted variants do (sepia first, then rotate, or the grey has no hue to rotate).
 * `none` is 10 — its own letter art is silver, and so is its slab.
 */
const SLAB_TINT: Record<string, string> = {
  t10: "saturate(0.3) brightness(1.04)",
  a: "sepia(0.7) saturate(1.9) hue-rotate(340deg)",
  j: "sepia(0.7) saturate(1.9) hue-rotate(165deg)",
  q: "sepia(0.7) saturate(1.9) hue-rotate(235deg)",
  k: "sepia(0.7) saturate(1.9) hue-rotate(275deg)",
  "mask-red": "sepia(0.7) saturate(2) hue-rotate(320deg)",
  "mask-violet": "sepia(0.7) saturate(2) hue-rotate(260deg)",
  "mask-purple": "sepia(0.7) saturate(2) hue-rotate(220deg)",
  "mask-brown": "sepia(0.7) saturate(1.8) hue-rotate(350deg)",
  flower: "sepia(0.7) saturate(1.8) hue-rotate(160deg)",
  grass: "sepia(0.7) saturate(1.9) hue-rotate(80deg)",
  wild: "sepia(0.7) saturate(2.1) hue-rotate(5deg)",
  scatter: "sepia(0.7) saturate(2) hue-rotate(350deg)",
};

const TURBO_MS = 220;
const NORMAL_MS = 600;
const SPLASH_MS = 1400;

/** The three screen-taking bands; the fourth (medium) stays a pill. Labels are the table's own. */
type WinTier = 0 | 1 | 2 | 3;

const BANDS: Record<1 | 2 | 3, { label: string; labelTh: string; ms: number; count: number }> = {
  1: { label: "BIG WIN", labelTh: "ชนะใหญ่", ms: 3200, count: 1100 },
  2: { label: "MEGA WIN", labelTh: "ชนะมหึมา", ms: 3800, count: 1400 },
  3: { label: "SUPER WIN", labelTh: "ชนะสุดยอด", ms: 4400, count: 1700 },
};

function Celebration({
  amount,
  mult,
  tier,
  th,
  onDone,
}: {
  amount: number;
  mult: number;
  tier: 1 | 2 | 3;
  th: boolean;
  onDone: () => void;
}) {
  const band = BANDS[tier];
  const [shown, setShown] = useState(0);

  // the total ticks up rather than appearing, the way the original's counter does
  useEffect(() => {
    const started = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - started) / band.count);
      setShown(amount * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
      else setShown(amount);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [amount, band.count]);

  useEffect(() => {
    const id = window.setTimeout(onDone, band.ms);
    return () => window.clearTimeout(id);
  }, [band.ms, onDone]);

  return (
    <button type="button" className={cn("azt-cel", `azt-cel-${tier}`)} onClick={onDone}>
      <span className="azt-cel-rays" aria-hidden />
      <span className="azt-cel-kicker">{th ? band.labelTh : band.label}</span>
      <strong className="azt-cel-amt">{fmt(shown)}</strong>
      <span className="azt-cel-x">{mult >= 100 ? `×${Math.floor(mult)}` : `×${mult.toFixed(1)}`}</span>
      <span className="azt-cel-tap">{th ? "แตะเพื่อไปต่อ" : "tap to continue"}</span>
    </button>
  );
}

export function AztecGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile, isAdmin } = useAuth();
  const { push } = useToast();
  const { demo } = usePlayMode();
  const idem = useIdem();
  const demoWallet = useDemoWallet();
  const { wallet, setWallet } = useArcadeWallet(profile?.id ?? null);

  const [info, setInfo] = useState<Info | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [bet, setBet] = useState(100);
  const [board, setBoard] = useState<Board>(() => idleBoard());
  const [step, setStep] = useState<Step | null>(null);
  const [spinWin, setSpinWin] = useState(0);
  const [busy, setBusy] = useState(false);
  const [turbo, setTurbo] = useState(false);
  const [auto, setAuto] = useState(0);
  const [freeLeft, setFreeLeft] = useState(0);
  const [buyOpen, setBuyOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  /** the four-band win celebration from the original (medium/big/mega/super), three of which take the screen */
  const [celebrate, setCelebrate] = useState<{ amount: number; mult: number; tier: 1 | 2 | 3 } | null>(null);
  /** the free-spin announcement: shown when the feature lands, when it retriggers, and after a buy */
  const [fsIntro, setFsIntro] = useState<{ spins: number; total: number } | null>(null);
  const [splash, setSplash] = useState(true);
  const [rolling, setRolling] = useState(false);
  const timers = useRef<number[]>([]);
  const stopped = useRef(false);
  /** multiplier the next free spin starts from — grows with every cascade and does not reset */
  const fsMult = useRef(0);
  /** the same value mirrored into state so the × badge can show it before the first step lands */
  const [fsMultUi, setFsMultUi] = useState(0);

  const betMax = Number(info?.max_bet ?? 2500);
  const betMin = Number(info?.min_bet ?? 10);
  const balance = demo ? demoWallet.balance : wallet;
  const published = info ? info.enabled : true;
  const inFree = freeLeft > 0;

  useEffect(() => {
    const id = window.setTimeout(() => setSplash(false), SPLASH_MS);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    let live = true;
    void supabase.rpc("tcg_aztec_info_v2").then(({ data, error }) => {
      if (!live) return;
      if (error || !data) {
        setLoadFailed(true);
        return;
      }
      setInfo(data as Info);
    });
    void supabase.rpc("tcg_aztec_my_state").then(({ data }) => {
      if (!live) return;
      const state = data as { free_spins_left?: number } | null;
      if (state && typeof state.free_spins_left === "number") setFreeLeft(state.free_spins_left);
    });
    return () => {
      live = false;
    };
  }, [profile?.id]);

  useEffect(
    () => () => {
      stopped.current = true;
      timers.current.forEach((id) => window.clearTimeout(id));
    },
    [],
  );

  const wait = useCallback(
    (ms: number) =>
      new Promise<void>((resolve) => {
        const id = window.setTimeout(resolve, turbo ? Math.min(TURBO_MS, ms) : ms);
        timers.current.push(id);
      }),
    [turbo],
  );

  const flashWin = useCallback((amount: number) => {
    setFlash(amount > 0 ? `+${fmt(amount)}` : null);
    if (amount > 0) window.setTimeout(() => setFlash(null), 1400);
  }, []);

  /** Paint a round step by step: board → winning symbols → next board after the cascade. */
  const paint = useCallback(
    async (play: Play) => {
      setSpinWin(0);
      for (const current of play.steps) {
        if (stopped.current) return;
        setBoard(current.board);
        setStep(current);
        // the reels land left to right (each column is delayed 70 ms) — match that with the thuds
        for (let i = 0; i < 6; i++) playSfx("stop", (turbo ? 25 : 70) * i);
        if (current.win > 0) {
          flashWin(current.win);
          playSfx("coin");
        }
        await wait(current.wins.length > 0 ? NORMAL_MS : 300);
        if (current.win > 0) setSpinWin((prev) => prev + current.win);
        if (play.steps.length > 1) playSfx("drop");
      }
    },
    [wait, flashWin, turbo],
  );

  const spin = useCallback(async () => {
    if (busy || !info) return;
    if (!inFree && !profile) {
      push(th ? "เข้าสู่ระบบก่อนเล่น" : "Please sign in to play", "error");
      return;
    }
    if (!inFree && !demo && balance !== null && balance < bet) {
      push(th ? "แต้มไม่พอ" : "Not enough points", "error");
      return;
    }
    stopped.current = false;
    setBusy(true);
    setStep(null);
    setFlash(null);
    setRolling(true);
    playClick("spin");
    // spin whoosh: the temple drum + stone slide that the reels ride on
    playSfx("spin");

    const key = idem.take();
    let play: Play | null = null;
    let nextFree = freeLeft;
    let nextBalance: number | null = null;

    if (demo) {
      // free spins carry their multiplier across the session, so the demo round hands in the value
      // the last spin ended on and takes the new one back (the paid round does this in the database)
      const { data, error } = await supabase.rpc("tcg_aztec_play", {
        p_bet: bet,
        p_mult_start: inFree ? fsMult.current : 0,
      });
      if (error || !data) {
        push(originalsError(error?.message ?? "network", th), "error");
        setBusy(false);
        setRolling(false);
        return;
      }
      play = data as Play;
      const staked = inFree ? 0 : bet;
      demoWallet.spend(staked);
      demoWallet.gain(play.total);
      nextFree = Math.max(0, freeLeft - (inFree ? 1 : 0)) + play.free_spins_won;
      fsMult.current = nextFree > 0 ? (play.mult_end ?? 0) : 0;
      setFsMultUi(fsMult.current);
    } else {
      const { data, error } = await supabase.rpc("tcg_aztec_spin_v2", { p_bet: bet, p_idem: key });
      if (error || !data) {
        push(originalsError(error?.message ?? "network", th), "error");
        setBusy(false);
        setRolling(false);
        return;
      }
      const reply = data as SpinReply;
      play = reply;
      nextFree = Number(reply.free_spins_left ?? nextFree);
      if (typeof reply.fs_mult === "number") {
        fsMult.current = reply.fs_mult;
        setFsMultUi(reply.fs_mult);
      }
      if (typeof reply.balance === "number") nextBalance = reply.balance;
      idem.clear();
    }

    await paint(play);
    setRolling(false);
    setStep(play.steps[play.steps.length - 1] ?? null);
    setSpinWin(play.total);
    setFreeLeft(nextFree);
    if (nextBalance !== null) setWallet(nextBalance);
    if (play.total > 0) {
      // The original celebrates in four bands — `QiBaseBigWinController` reads
      // mediumWinThreshold / bigWinThreshold / megaWinThreshold / superMegaWinThreshold from its
      // config and holds the screen for bigWinDuration / megaWinDuration / superMegaWinDuration.
      // The medium band is the win pill; the other three take over the cabinet with the big-win
      // score, which is why the music and the overlay fire together.
      const won = play.total / bet;
      const tier: WinTier = won >= 100 ? 3 : won >= 50 ? 2 : won >= 20 ? 1 : 0;
      if (tier !== 0) {
        setCelebrate({ amount: play.total, mult: won, tier });
        playBigWin(tier === 3 ? 9000 : tier === 2 ? 7600 : 6000);
      } else {
        playClick("coin");
      }
    }
    if (play.free_spins_won > 0) {
      playSfx("feature");
      setFsIntro({ spins: play.free_spins_won, total: nextFree });
      push(th ? `ได้ฟรีสปิน ${play.free_spins_won} รอบ!` : `${play.free_spins_won} free spins!`, "success");
    }
    setBusy(false);
  }, [balance, bet, busy, demo, demoWallet, freeLeft, idem, inFree, info, paint, profile, push, setWallet, th]);

  // The announcement closes itself so it never strands an auto-spin run.
  useEffect(() => {
    if (!fsIntro) return;
    const id = window.setTimeout(() => setFsIntro(null), 2600);
    return () => window.clearTimeout(id);
  }, [fsIntro]);

  // Auto spin: one spin per tick, stops on its own when the count runs out or the player stops it.
  useEffect(() => {
    if (auto <= 0 || busy) return;
    const id = window.setTimeout(() => {
      setAuto((n) => Math.max(0, n - 1));
      void spin();
    }, 380);
    return () => window.clearTimeout(id);
  }, [auto, busy, spin]);

  const buy = useCallback(async () => {
    if (!profile || demo || !info) {
      push(th ? "ซื้อฟีเจอร์ได้เฉพาะโหมดเล่นจริง" : "Feature buy is for real play only", "error");
      return;
    }
    const key = idem.take();
    setBusy(true);
    const { data, error } = await supabase.rpc("tcg_aztec_buy_v2", { p_bet: bet, p_idem: key });
    setBusy(false);
    if (error || !data) {
      push(originalsError(error?.message ?? "network", th), "error");
      return;
    }
    const reply = data as { free_spins_left: number; balance: number; cost: number };
    idem.clear();
    setFreeLeft(reply.free_spins_left);
    setWallet(reply.balance);
    setBuyOpen(false);
    playSfx("feature");
    setFsIntro({ spins: reply.free_spins_left, total: reply.free_spins_left });
    push(th ? `ซื้อฟีเจอร์แล้ว −${fmt(reply.cost)} แต้ม` : `Feature bought −${fmt(reply.cost)}`, "success");
  }, [bet, demo, idem, info, profile, push, setWallet, th]);

  // The table swaps its bed for the free-spin music while the feature is running.
  useEffect(() => {
    if (splash) return;
    if (freeLeft > 0) playMusic("free");
    else playMusic("main");
  }, [freeLeft, splash]);

  useEffect(() => () => stopMusic(), []);

  const wins = useMemo(() => winSet(step), [step]);
  const matched = useMemo(() => winCounts(step), [step]);
  const ways = stepWays(step);
  const mult = step?.mult ?? (inFree ? 2 + fsMultUi : 1);
  const dismissCelebrate = useCallback(() => setCelebrate(null), []);
  const dismissFsIntro = useCallback(() => setFsIntro(null), []);
  const biggest = step?.wins[0]?.sym;
  const canSpin =
    Boolean(info) && !busy && (inFree || (bet >= betMin && bet <= betMax)) && (published || Boolean(isAdmin));

  return (
    <div className="azt-stage">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="azt-bg azt-bg-portrait" src="/games/aztec/bg-portrait.webp" alt="" aria-hidden />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="azt-bg azt-bg-land" src="/games/aztec/bg-landscape.webp" alt="" aria-hidden />
      <div className="azt-veil" aria-hidden />

      <div className="azt-cabinet">
        <div className="azt-topbar">
          <Link href="/games" className="azt-back">
            <ArrowLeft className="h-4 w-4" />
          </Link>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="azt-logo"
            src={th ? "/games/aztec/logo-th.webp" : "/games/aztec/logo-en.webp"}
            alt="Treasures of Aztec"
          />
          <span className={cn("azt-rtp", !published && "azt-rtp-off")}>
            {published ? `RTP ${info?.rtp ?? 96.71}%` : th ? "ปิดปรับปรุง" : "Offline"}
          </span>
        </div>

        {loadFailed ? (
          <Card className="azt-error">
            <p className="font-bold">{th ? "โหลดเกมไม่สำเร็จ" : "Could not load the game"}</p>
            <button type="button" className="azt-retry" onClick={() => window.location.reload()}>
              <RotateCcw className="h-3.5 w-3.5" /> {th ? "ลองใหม่" : "Retry"}
            </button>
          </Card>
        ) : (
          <>
            <div className="azt-ways">
              <span className="azt-ways-num">{ways > 0 ? fmt(ways) : fmt(info?.ways_max ?? 32400)}</span>
              <span className="azt-ways-label">{ways > 0 ? (th ? "วิธีที่ชนะ" : "winning ways") : th ? "วิธี" : "ways"}</span>
            </div>

            <div className="azt-play">
              <div className={cn("azt-plate", rolling && "azt-plate-rolling")}>
                <div className="azt-board" role="img" aria-label={th ? "กระดานสล็อต 6 รีล" : "six-reel slot board"}>
                  {board.reels.map((reel, r) => (
                    <div key={r} className="azt-reel">
                      {reel.cells.map((cell, i) => {
                        const meta = SYM[cell.c] ?? SYM.a;
                        const isWin = wins.has(`${r + 1}.${i}`);
                        const n = matched.get(`${r + 1}.${i}`) ?? 0;
                        const stage = cell.f ? WILD_STAGE[cell.f] : null;
                        const wild = cell.c === "wild";
                        const src = stage ?? (wild ? wildArt(cell.s) : isWin ? meta.lit : meta.img);
                        return (
                          <div
                            key={`${r}-${i}`}
                            className={cn("azt-cell", isWin && "azt-cell-win", rolling && "azt-cell-roll")}
                            style={
                              {
                                "--s": cell.s,
                                animationDelay: `${r * 70}ms`,
                              } as CSSProperties
                            }
                          >
                            <span
                              className="azt-cell-bg"
                              aria-hidden
                              style={
                                {
                                  backgroundImage: `url(${blockArt(cell.s, n)})`,
                                  // the painted win slabs carry their own colour; tint only the stone
                                  "--tint": n >= 4 ? "none" : SLAB_TINT[cell.c] ?? "none",
                                } as CSSProperties
                              }
                            />
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={src}
                              alt={th ? meta.th : meta.en}
                              draggable={false}
                              className={cn(
                                wild && "azt-sym-wild",
                                wild && cell.s > 1 && "azt-sym-wild-tall",
                                cell.c === "scatter" && "azt-sym-scatter",
                              )}
                            />
                            {cell.f && (
                              <>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img className="azt-frame" src={FRAME[cell.f]} alt="" aria-hidden />
                              </>
                            )}
                            {wild && isWin && (
                              /* The wild's Spine `win` clip: three staggered shines, a starburst and a
                                 zoom flash. The timings are the skeleton's own (docs/…, C3); the shine
                                 texture is missing from the capture, so the light is a gradient. */
                              <span className="azt-fx" aria-hidden>
                                <span className="azt-fx-shine" style={{ animationDelay: "0ms" }} />
                                <span className="azt-fx-shine" style={{ animationDelay: "67ms" }} />
                                <span className="azt-fx-shine" style={{ animationDelay: "167ms" }} />
                                <span className="azt-fx-burst" />
                                <span className="azt-fx-zoom" />
                              </span>
                            )}
                            {cell.c === "scatter" && (
                              /* The scatter's own shine — 15 `fx_scatter_shine` frames in the atlas —
                                 reads as a slow idle glint, not a one-off, so it loops. */
                              <span className="azt-fx" aria-hidden>
                                <span className="azt-fx-shine azt-fx-loop" />
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                  {flash && <span className="azt-flash">{flash}</span>}
                </div>
              </div>

              <div className="azt-ribbon">
                <span className={cn("azt-mult", mult > 1 && "azt-mult-hot")}>×{mult}</span>
                <span className={cn("azt-win", spinWin > 0 && "azt-win-on")}>
                  {spinWin > 0
                    ? `${th ? "ชนะ" : "WIN"} ${fmt(spinWin)}`
                    : th
                      ? `รับสูงสุด ${fmt(info?.ways_max ?? 32400)} วิธี`
                      : `WIN UP TO ${fmt(info?.ways_max ?? 32400)} WAYS!`}
                </span>
                {inFree ? (
                  <span className="azt-fs">
                    <Sparkles className="h-3.5 w-3.5" /> {freeLeft}
                  </span>
                ) : (
                  <span className="azt-fs azt-fs-off">{biggest ? (th ? SYM[biggest]?.th : SYM[biggest]?.en) ?? "" : ""}</span>
                )}
              </div>

              <div className="azt-hud">
                <span className="azt-hud-cell">
                  <span className="azt-hud-label">{th ? "แต้มคงเหลือ" : "Balance"}</span>
                  <span className="azt-hud-num">{balance === null ? "—" : fmt(balance)}</span>
                </span>
                <span className="azt-hud-cell">
                  <span className="azt-hud-label">{th ? "เดิมพัน" : "Bet"}</span>
                  <span className="azt-hud-num">{fmt(bet)}</span>
                </span>
                <span className="azt-hud-cell">
                  <span className="azt-hud-label">{th ? "ซื้อฟีเจอร์" : "Buy"}</span>
                  <span className="azt-hud-num">{fmt(bet * (info?.buy_cost_multiple ?? 20))}</span>
                </span>
              </div>
            </div>

            <div className="azt-controls">
              <button
                type="button"
                className={cn("azt-round", auto > 0 && "azt-on")}
                onClick={() => {
                  playClick("tap");
                  setAuto(auto > 0 ? 0 : 10);
                }}
                aria-label={th ? "เล่นอัตโนมัติ" : "Auto spin"}
              >
                {auto > 0 ? <Square className="h-4 w-4" /> : <RotateCcw className="h-4 w-4" />}
                {auto > 0 && <span className="azt-auto-count">{auto}</span>}
              </button>

              <button
                type="button"
                className="azt-round"
                disabled={inFree || busy}
                onClick={() => {
                  playClick("tap");
                  setBet((prev) => BET_STEPS[Math.max(0, BET_STEPS.indexOf(prev) - 1)] ?? prev);
                }}
                aria-label={th ? "ลดเดิมพัน" : "Lower bet"}
              >
                −
              </button>

              <button
                type="button"
                className={cn("azt-spin", !canSpin && "azt-spin-off")}
                disabled={!canSpin}
                onClick={() => void spin()}
                aria-label={th ? "หมุน" : "Spin"}
              >
                <span className="azt-spin-ring" />
                {busy ? <span className="azt-spin-busy" /> : <span className="azt-spin-core" />}
              </button>

              <button
                type="button"
                className="azt-round"
                disabled={inFree || busy}
                onClick={() => {
                  playClick("tap");
                  setBet((prev) => BET_STEPS[Math.min(BET_STEPS.length - 1, BET_STEPS.indexOf(prev) + 1)] ?? prev);
                }}
                aria-label={th ? "เพิ่มเดิมพัน" : "Raise bet"}
              >
                +
              </button>

              <button
                type="button"
                className={cn("azt-round", turbo && "azt-on")}
                onClick={() => setTurbo((prev) => !prev)}
                aria-label={th ? "โหมดเร็ว" : "Turbo"}
              >
                <Bolt className="h-4 w-4" />
              </button>

              <button
                type="button"
                className={cn("azt-round", payOpen && "azt-on")}
                onClick={() => {
                  playClick("open");
                  setPayOpen((prev) => !prev);
                }}
                aria-label={th ? "ตารางจ่าย" : "Paytable"}
              >
                <InfoIcon className="h-4 w-4" />
              </button>
            </div>

            <div className="azt-footer">
              <button
                type="button"
                className="azt-buy"
                disabled={busy || demo}
                onClick={() => {
                  playClick("tap");
                  setBuyOpen(true);
                }}
              >
                <ShoppingBag className="h-3.5 w-3.5" />
                {th ? "ซื้อฟรีสปิน" : "Buy free spins"} · {fmt(bet * (info?.buy_cost_multiple ?? 20))}
              </button>
              <span className="azt-hint">
                {inFree
                  ? th ? "ฟรีสปินไม่หักแต้ม · ตัวคูณ +2 ต่อการชนะ" : "Free spins are free · +2 multiplier per win"
                  : th ? "ชนะเรียงซ้ายไปขวา · ตัวคูณ +1 ต่อการชนะ" : "Wins pay left to right · +1 multiplier per win"}
              </span>
            </div>

            {buyOpen && (
              <div className="azt-buy-sheet">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img className="azt-buy-art" src="/games/aztec/banner.webp" alt="" aria-hidden />
                <p className="azt-buy-title">{th ? "ซื้อฟรีสปิน 10 รอบ" : "Buy 10 free spins"}</p>
                <p className="azt-buy-copy">
                  {th
                    ? `ราคา ${fmt(bet * (info?.buy_cost_multiple ?? 20))} แต้ม · ตัวคูณเริ่มที่ x2 · RTP 96.71%`
                    : `${fmt(bet * (info?.buy_cost_multiple ?? 20))} points · starts at x2 · RTP 96.71%`}
                </p>
                <div className="azt-buy-row">
                  <button type="button" className="azt-buy-cancel" onClick={() => setBuyOpen(false)}>
                    {th ? "ยกเลิก" : "Cancel"}
                  </button>
                  <button type="button" className="azt-buy-ok" onClick={() => void buy()}>
                    {th ? "ยืนยัน" : "Confirm"}
                  </button>
                </div>
              </div>
            )}

            {payOpen && info && (
              <div className="azt-pay-sheet" role="dialog" aria-label={th ? "ตารางจ่าย" : "Paytable"}>
                <div className="azt-pay-head">
                  <span className="azt-pay-title">{th ? "ตารางจ่าย · เหรียญ" : "Paytable · coins"}</span>
                  <button
                    type="button"
                    className="azt-pay-close"
                    onClick={() => setPayOpen(false)}
                    aria-label={th ? "ปิด" : "Close"}
                  >
                    ×
                  </button>
                </div>
                <ul className="azt-pay-list">
                  {[...info.paytable]
                    .filter((row) => !row.scatter)
                    .sort((x, y) => (y.pays[3] ?? 0) - (x.pays[3] ?? 0))
                    .map((row) => {
                      const meta = SYM[row.code] ?? SYM.a;
                      return (
                        <li key={row.code} className="azt-pay-row">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={meta.img} alt={th ? meta.th : meta.en} />
                          <span className="azt-pay-name">{th ? meta.th : meta.en}</span>
                          <span className="azt-pay-nums">{row.pays.map((v) => fmt(v)).join(" · ")}</span>
                        </li>
                      );
                    })}
                </ul>
                <p className="azt-pay-foot">
                  {th
                    ? "3 · 4 · 5 · 6 เรียงซ้ายไปขวา · wild แทนได้ทุกสัญลักษณ์"
                    : "3 · 4 · 5 · 6 left to right · wild substitutes for every symbol"}
                </p>
              </div>
            )}
          </>
        )}
      </div>

      {celebrate && (
        <Celebration amount={celebrate.amount} mult={celebrate.mult} tier={celebrate.tier} th={th} onDone={dismissCelebrate} />
      )}

      {fsIntro && !splash && (
        <button type="button" className="azt-fsintro" onClick={dismissFsIntro}>
          <span className="azt-fsintro-glow" aria-hidden />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="azt-fsintro-sym" src="/games/aztec/s-scatter.webp" alt="" aria-hidden />
          <span className="azt-fsintro-kicker">{th ? "ฟรีสปิน" : "FREE SPINS"}</span>
          <strong className="azt-fsintro-num">{fsIntro.spins}</strong>
          <span className="azt-fsintro-note">
            {th ? "ตัวคูณ +2 ทุกครั้งที่ชนะ และไม่รีเซ็ตจนจบรอบ" : "+2 multiplier per win, kept for the whole feature"}
          </span>
          <span className="azt-fsintro-tap">
            {fsIntro.total > fsIntro.spins
              ? th ? `เหลือทั้งหมด ${fsIntro.total} รอบ · แตะเพื่อเริ่ม` : `${fsIntro.total} spins in total · tap to start`
              : th ? "แตะเพื่อเริ่ม" : "tap to start"}
          </span>
        </button>
      )}

      {splash && (
        <button
          type="button"
          className="azt-splash"
          onClick={() => {
            enterGame();
            playClick("confirm");
            setSplash(false);
          }}
          aria-label={th ? "แตะเพื่อเริ่ม" : "Tap to start"}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="azt-splash-art" src="/games/aztec/splash.webp" alt="" aria-hidden />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="azt-splash-logo" src={th ? "/games/aztec/logo-th.webp" : "/games/aztec/logo-en.webp"} alt="Treasures of Aztec" />
          <span className="azt-splash-cta">
            <Volume2 className="h-4 w-4" /> {th ? "แตะเพื่อเริ่ม" : "Tap to start"}
          </span>
        </button>
      )}
    </div>
  );
}

export default AztecGame;
