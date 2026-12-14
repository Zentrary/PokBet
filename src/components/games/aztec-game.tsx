"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Bolt, RotateCcw, ShoppingBag, Sparkles, Square } from "lucide-react";
import { useArcadeWallet } from "@/components/arcade-ui";
import { originalsError, useIdem } from "@/components/games/originals-kit";
import { useAuth, useToast } from "@/components/providers";
import { Card } from "@/components/ui";
import { useI18n } from "@/lib/i18n";
import { useDemoWallet, usePlayMode } from "@/lib/demo";
import { sfx } from "@/lib/sound";
import { supabase } from "@/lib/supabase";
import { cn, fmt } from "@/lib/utils";
import {
  BET_STEPS,
  SYM,
  idleBoard,
  stepWays,
  type Board,
  type Info,
  type Play,
  type SpinReply,
  type Step,
} from "./aztec/aztec-engine";
import "./aztec/aztec-slot.css";

/**
 * Treasures of Aztec — the 1:1 rebuild (2026-12-14).
 *
 * PG Soft's machine is a 6-reel ways slot with cascading wins and Wilds-on-the-Way, not the 5×3
 * ten-line board this page used to draw. Every number below comes from the server:
 *
 *   tcg_aztec_play(bet, free)  draws the board, evaluates the ways, cascades and returns the whole
 *                              round as a list of steps — the client is a projector, not a referee;
 *   tcg_aztec_spin_v2(...)     the same, plus the wallet, the free-spin counter and the ledger row;
 *   tcg_aztec_info_v2()        the paytable and the published state, so the page can never promise
 *                              odds settlement will not pay.
 *
 * Reels 1 and 6 are five symbols tall; reels 2–5 carry the extra top row, which is where the
 * 2,025–32,400 ways come from. A symbol may be two rows tall, so a reel holds 3–6 symbols.
 */

const TURBO_MS = 240;
const NORMAL_MS = 620;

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
  const [flash, setFlash] = useState<string | null>(null);
  const timers = useRef<number[]>([]);
  const stopped = useRef(false);

  const betMax = Number(info?.max_bet ?? 2500);
  const betMin = Number(info?.min_bet ?? 10);
  const balance = demo ? demoWallet.balance : wallet;
  const published = info ? info.enabled : true;
  const inFree = freeLeft > 0;
  const totalBet = inFree ? bet : bet;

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
        if (current.win > 0) {
          flashWin(current.win);
          sfx.wheelStop();
        }
        await wait(current.wins.length > 0 ? NORMAL_MS : 320);
        if (current.win > 0) setSpinWin((prev) => prev + current.win);
      }
    },
    [wait, flashWin],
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
    sfx.spinStart();

    const key = idem.take();
    let play: Play | null = null;
    let nextFree = freeLeft;
    let nextBalance: number | null = null;

    if (demo) {
      const { data, error } = await supabase.rpc("tcg_aztec_play", { p_bet: bet });
      if (error || !data) {
        push(originalsError(error?.message ?? "network", th), "error");
        setBusy(false);
        return;
      }
      play = data as Play;
      const staked = inFree ? 0 : bet;
      demoWallet.spend(staked);
      demoWallet.gain(play.total);
      nextFree = Math.max(0, freeLeft - (inFree ? 1 : 0)) + play.free_spins_won;
    } else {
      const { data, error } = await supabase.rpc("tcg_aztec_spin_v2", { p_bet: bet, p_idem: key });
      if (error || !data) {
        push(originalsError(error?.message ?? "network", th), "error");
        setBusy(false);
        return;
      }
      const reply = data as SpinReply;
      play = reply;
      nextFree = Number(reply.free_spins_left ?? nextFree);
      if (typeof reply.balance === "number") nextBalance = reply.balance;
      idem.clear();
    }

    await paint(play);
    setStep(play.steps[play.steps.length - 1] ?? null);
    setSpinWin(play.total);
    setFreeLeft(nextFree);
    if (nextBalance !== null) setWallet(nextBalance);
    if (play.total > 0) sfx.catch();
    if (play.free_spins_won > 0) {
      push(th ? `ได้ฟรีสปิน ${play.free_spins_won} รอบ!` : `${play.free_spins_won} free spins!`, "success");
    }
    setBusy(false);
  }, [balance, bet, busy, demo, demoWallet, freeLeft, idem, inFree, info, paint, profile, push, setWallet, th]);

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
    push(th ? `ซื้อฟีเจอร์แล้ว −${fmt(reply.cost)} แต้ม` : `Feature bought −${fmt(reply.cost)}`, "success");
  }, [bet, demo, idem, info, profile, push, setWallet, th]);

  const ways = stepWays(step);
  const winning = new Set(step?.wins.flatMap((hit) => hit.pos) ?? []);
  const mult = step?.mult ?? (inFree ? 2 : 1);
  const canSpin =
    Boolean(info) && !busy && (inFree || (bet >= betMin && bet <= betMax)) && (published || Boolean(isAdmin));

  return (
    <div className="azt-stage">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="azt-bg" src="/games/aztec/bg-portrait.webp" alt="" aria-hidden />
      <div className="azt-veil" aria-hidden />

      <div className="azt-cabinet">
        <div className="azt-topbar">
          <Link href="/games" className="azt-back">
            <ArrowLeft className="h-3.5 w-3.5" /> {th ? "กลับ" : "Back"}
          </Link>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="azt-logo" src={th ? "/games/aztec/logo-th.webp" : "/games/aztec/logo-en.webp"} alt="Treasures of Aztec" />
          <span className={cn("azt-rtp", !published && "azt-rtp-off")}>{published ? `RTP ${info?.rtp ?? 96.71}%` : th ? "ปิดปรับปรุง" : "Offline"}</span>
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
              <span className="azt-ways-label">{th ? "วิธี" : "ways"}</span>
            </div>

            <div className="azt-board" role="img" aria-label={th ? "กระดานสล็อต 6 รีล" : "six-reel slot board"}>
              {board.reels.map((reel, r) => (
                <div key={r} className={cn("azt-reel", (r === 0 || r === 5) && "azt-reel-edge")}>
                  {reel.cells.map((cell, i) => {
                    const meta = SYM[cell.c] ?? SYM.a;
                    const isWin = winning.has(`${r + 1}.${i}`);
                    return (
                      <div
                        key={`${r}-${i}`}
                        className={cn(
                          "azt-cell",
                          cell.s === 2 && "azt-cell-tall",
                          isWin && "azt-cell-win",
                          cell.f === "silver" && "azt-frame-silver",
                          cell.f === "gold" && "azt-frame-gold",
                        )}
                        style={{ flexGrow: cell.s }}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={meta.img} alt={th ? meta.th : meta.en} draggable={false} />
                      </div>
                    );
                  })}
                </div>
              ))}
              {flash && <span className="azt-flash">{flash}</span>}
            </div>

            <div className={cn("azt-cascade-bar", (spinWin > 0 || ways > 0) && "azt-cascade-bar-on")}>
              {spinWin > 0
                ? th
                  ? `ชนะ ${fmt(spinWin)} แต้ม`
                  : `Win ${fmt(spinWin)}`
                : th
                  ? `ชนะรางวัลสูงสุด ${fmt(info?.ways_max ?? 32400)} วิธี!`
                  : `Win up to ${fmt(info?.ways_max ?? 32400)} ways!`}
            </div>

            <div className="azt-mult-wrap">
              <span className={cn("azt-mult", mult > 1 && "azt-mult-hot")}>X{mult}</span>
              {inFree && (
                <span className="azt-fs">
                  <Sparkles className="h-3.5 w-3.5" /> {th ? `ฟรีสปินเหลือ ${freeLeft}` : `${freeLeft} free spins`}
                </span>
              )}
            </div>

            <div className="azt-betbar">
              <span className="azt-balance">
                <span className="azt-balance-label">{th ? "แต้มคงเหลือ" : "Balance"}</span>
                <span className="azt-balance-num">{balance === null ? "—" : fmt(balance)}</span>
              </span>
              <span className="azt-bet">
                <span className="azt-balance-label">{th ? "เดิมพัน" : "Bet"}</span>
                <span className="azt-balance-num">{fmt(totalBet)}</span>
              </span>
            </div>

            <div className="azt-controls">
              <button
                type="button"
                className={cn("azt-round azt-small", auto > 0 && "azt-on")}
                onClick={() => setAuto(auto > 0 ? 0 : 10)}
                aria-label={th ? "เล่นอัตโนมัติ" : "Auto spin"}
              >
                {auto > 0 ? <Square className="h-3.5 w-3.5" /> : <RotateCcw className="h-3.5 w-3.5" />}
                {auto > 0 && <span className="azt-auto-count">{auto}</span>}
              </button>

              <button
                type="button"
                className="azt-round azt-small"
                disabled={inFree || busy}
                onClick={() => setBet((prev) => BET_STEPS[Math.max(0, BET_STEPS.indexOf(prev) - 1)] ?? prev)}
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
                className="azt-round azt-small"
                disabled={inFree || busy}
                onClick={() => setBet((prev) => BET_STEPS[Math.min(BET_STEPS.length - 1, BET_STEPS.indexOf(prev) + 1)] ?? prev)}
                aria-label={th ? "เพิ่มเดิมพัน" : "Raise bet"}
              >
                +
              </button>

              <button
                type="button"
                className={cn("azt-round azt-small", turbo && "azt-on")}
                onClick={() => setTurbo((prev) => !prev)}
                aria-label={th ? "โหมดเร็ว" : "Turbo"}
              >
                <Bolt className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="azt-footer">
              <button type="button" className="azt-buy" disabled={busy || demo} onClick={() => setBuyOpen(true)}>
                <ShoppingBag className="h-3.5 w-3.5" />
                {th ? "ซื้อฟีเจอร์" : "Feature buy"} · {fmt(bet * (info?.buy_cost_multiple ?? 80))}
              </button>
              <span className="azt-hint">
                {inFree
                  ? th ? "ฟรีสปินไม่หักแต้ม · ตัวคูณ +2 ต่อการชนะ" : "Free spins are free · +2 multiplier per win"
                  : th ? "ชนะเรียงซ้ายไปขวา · ตัวคูณ +1 ต่อการชนะ" : "Wins pay left to right · +1 multiplier per win"}
              </span>
            </div>

            {buyOpen && (
              <div className="azt-buy-sheet">
                <p className="azt-buy-title">{th ? "ซื้อฟรีสปิน 10 รอบ" : "Buy 10 free spins"}</p>
                <p className="azt-buy-copy">
                  {th
                    ? `ราคา ${fmt(bet * (info?.buy_cost_multiple ?? 80))} แต้ม · ตัวคูณเริ่มที่ x2`
                    : `${fmt(bet * (info?.buy_cost_multiple ?? 80))} points · starts at x2`}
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
          </>
        )}
      </div>
    </div>
  );
}

export default AztecGame;
