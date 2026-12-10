"use client";
/**
 * Mahjong Siam (มาจองสยาม) — original 2,000-ways tumbling slot in the
 * Mahjong Ways style: 4-5-5-5-4 board, gold-frame → WILD, x1→x5 base ladder,
 * x2→x10 free spins, 10/12/14 free spins + retrigger. All art original.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { useSlotWallet, type SlotRound } from "@/lib/use-slot-wallet";
import { SlotEntryGate } from "@/components/games/slot-entry-gate";
import { afterSlotPaint } from "@/components/games/slot-paint";
import {
  COIN_SIZES,
  INITIAL_CREDITS,
  LINES_BET,
  MAX_LEVEL,
  MAX_SESSION_MULTIPLIER,
  PAYTABLE,
  RTP_CALIBRATION,
  ROWS_PER_REEL,
  SAVE_KEY,
  betTotal,
  demoRandom,
  parseSave,
  playSession,
  type MahjongGrid,
  type MahjongSession,
  type MahjongStep,
  type MahjongSymbol,
} from "@/lib/mahjong";
import {
  MAHJONG_VALID_BETS,
  parseMahjongConfig,
  type MahjongWalletConfig,
} from "@/lib/mahjong-wallet";
import {
  isSoundEnabled,
  setSoundEnabled,
  sfx,
  subscribeSoundEnabled,
  unlockAudio,
} from "@/lib/sound";
import { MahjongTile, SYMBOL_LABEL } from "./mahjong-tiles";
import "./mahjong.css";

type DemoRecord = {
  id: string;
  at: string;
  bet: number;
  cost: number;
  payout: number;
  bonus: boolean;
};

type Panel =
  | null
  | "quickbet"
  | "betconfig"
  | "player"
  | "paytable"
  | "rules"
  | "history";

const delay = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error("aborted"));
      return;
    }
    const t = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(new Error("aborted"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });

const QUICK_CHIPS = [10, 30, 50, 80, 1000];

const GRID_KEYS: MahjongSymbol[] = [
  "dots2",
  "dots3",
  "dots5",
  "dots8",
  "bamboo2",
  "bamboo3",
  "bamboo5",
  "bamboo8",
  "wan2",
  "wan5",
  "wan8",
  "redz",
  "greenf",
  "ingot",
  "jade",
  "wild",
];

const cellId = (reel: number, row: number) => {
  let id = 0;
  for (let r = 0; r < reel; r += 1) id += ROWS_PER_REEL[r];
  return id + row;
};

/** Grid with gold→WILD conversions applied for display. */
function gridWithWilds(step: MahjongStep): MahjongGrid {
  return step.grid.map((reel, ri) =>
    reel.map((cell, row) =>
      step.goldToWild.includes(cellId(ri, row)) ? ("wild" as MahjongSymbol) : cell,
    ),
  );
}

export function MahjongGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const wallet = useSlotWallet<MahjongWalletConfig, MahjongSession>(
    "mahjong",
    parseMahjongConfig,
  );
  const reduced = useMemo(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    [],
  );

  // ------------------------------------------------------------------ state
  const saveRef = useRef({
    credits: INITIAL_CREDITS,
    coinIndex: 0,
    level: 1,
    records: [] as DemoRecord[],
  });
  const [credits, setCredits] = useState(INITIAL_CREDITS);
  const [coinIndex, setCoinIndex] = useState(0);
  const [level, setLevel] = useState(1);
  const [grid, setGrid] = useState<MahjongGrid | null>(null);
  const [gold, setGold] = useState<boolean[][] | null>(null);
  const [winCells, setWinCells] = useState<number[]>([]);
  const [wildFlash, setWildFlash] = useState<number[]>([]);
  const [mult, setMult] = useState(1);
  const [freeLadder, setFreeLadder] = useState(false);
  const [sessionWin, setSessionWin] = useState(0);
  const [phase, setPhase] = useState<
    "splash" | "loading" | "idle" | "spinning" | "settled"
  >("splash");
  const [loadPct, setLoadPct] = useState(0);
  const [banner, setBanner] = useState<string | null>(null);
  const [freeLeft, setFreeLeft] = useState(0);
  const [freeTotal, setFreeTotal] = useState(0);
  const [bigWin, setBigWin] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [status, setStatus] = useState("");
  const [muted, setMuted] = useState(() => !isSoundEnabled());
  const [demoRecords, setDemoRecords] = useState<DemoRecord[]>([]);
  const [autoLeft, setAutoLeft] = useState(0);
  const [tempCoin, setTempCoin] = useState(0);
  const [tempLevel, setTempLevel] = useState(1);
  const locked = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const autoRef = useRef(0);
  const spinRef = useRef<() => Promise<void>>(() => Promise.resolve());

  const coin = COIN_SIZES[Math.min(Math.max(coinIndex, 0), COIN_SIZES.length - 1)];
  const bet = betTotal(coin, level);
  const balance = wallet.real ? wallet.balance : credits;

  useEffect(() => {
    const unsub = subscribeSoundEnabled(() => setMuted(!isSoundEnabled()));
    return unsub;
  }, []);

  // ---------------------------------------------------------- demo save
  useEffect(() => {
    let ok = true;
    try {
      const stored = parseSave(localStorage.getItem(SAVE_KEY));
      saveRef.current = {
        credits: stored.credits,
        coinIndex: stored.coinIndex,
        level: stored.level,
        records: [],
      };
      const raw = localStorage.getItem(`${SAVE_KEY}_records`);
      if (raw) {
        const records = JSON.parse(raw) as DemoRecord[];
        if (Array.isArray(records)) saveRef.current.records = records.slice(0, 20);
      }
    } catch {
      ok = false;
    }
    void Promise.resolve().then(() => {
      setCredits(saveRef.current.credits);
      setCoinIndex(saveRef.current.coinIndex);
      setLevel(saveRef.current.level);
      setDemoRecords(saveRef.current.records);
      if (!ok) setStatus(th ? "อ่านเครดิตทดลองไม่สำเร็จ" : "Demo save unreadable");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const persist = useCallback(
    (next: typeof saveRef.current) => {
      saveRef.current = next;
      setCredits(next.credits);
      setDemoRecords(next.records);
      try {
        localStorage.setItem(
          SAVE_KEY,
          JSON.stringify({ credits: next.credits, coinIndex: next.coinIndex, level: next.level }),
        );
        localStorage.setItem(`${SAVE_KEY}_records`, JSON.stringify(next.records));
      } catch {
        /* storage unavailable — demo continues in memory */
      }
    },
    [],
  );

  const stopAll = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    locked.current = false;
    autoRef.current = 0;
    setAutoLeft(0);
    setPhase((p) => (p === "splash" || p === "loading" ? p : "idle"));
    setBanner(null);
    setFreeLeft(0);
    setWinCells([]);
    setWildFlash([]);
  }, []);

  useEffect(() => stopAll, [stopAll]);

  // ---------------------------------------------------------------- splash
  const startGame = () => {
    unlockAudio();
    sfx.splash();
    setPhase("loading");
    setLoadPct(0);
    let pct = 0;
    const t = setInterval(() => {
      pct = Math.min(100, pct + 7 + Math.floor(Math.random() * 9));
      setLoadPct(pct);
      if (pct >= 100) {
        clearInterval(t);
        setTimeout(() => setPhase("idle"), 220);
      }
    }, 70);
  };

  // ------------------------------------------------------------------ bet
  const clampBet = (ci: number, lv: number) => {
    const c = Math.min(Math.max(ci, 0), COIN_SIZES.length - 1);
    let l = Math.min(Math.max(lv, 1), MAX_LEVEL);
    if (wallet.real && wallet.config) {
      while (betTotal(COIN_SIZES[c], l) > wallet.config.max_stake && l > 1) l -= 1;
    }
    return { c, l };
  };

  const setBetPair = (ci: number, lv: number) => {
    const { c, l } = clampBet(ci, lv);
    sfx.bet();
    setCoinIndex(c);
    setLevel(l);
    if (!wallet.real) {
      persist({ ...saveRef.current, coinIndex: c, level: l });
    }
  };

  const stepBet = (dir: 1 | -1) => {
    const idx = MAHJONG_VALID_BETS.indexOf(bet);
    const next = MAHJONG_VALID_BETS[
      Math.min(Math.max(idx + dir, 0), MAHJONG_VALID_BETS.length - 1)
    ];
    for (let c = 0; c < COIN_SIZES.length; c += 1) {
      for (let l = 1; l <= MAX_LEVEL; l += 1) {
        if (betTotal(COIN_SIZES[c], l) === next && (!wallet.real || !wallet.config || next <= wallet.config.max_stake)) {
          setBetPair(c, l);
          return;
        }
      }
    }
  };

  // ----------------------------------------------------------------- spin
  const spin = useCallback(async () => {
    if (locked.current || wallet.pending || phase === "splash" || phase === "loading") return;
    if (!wallet.real && credits < bet) {
      setStatus(
        th
          ? "เครดิตทดลองไม่พอ — เติมฟรีได้จากเมนู"
          : "Not enough demo credits — refill free from the menu",
      );
      return;
    }
    locked.current = true;
    const controller = new AbortController();
    abortRef.current = controller;
    const signal = controller.signal;
    setBigWin(false);
    setSessionWin(0);
    setBanner(null);
    setFreeLeft(0);
    setFreeTotal(0);
    setStatus(
      th
        ? `เดิมพัน ${bet.toLocaleString()} พอยต์ · กำลังสุ่มผล…`
        : `Betting ${bet.toLocaleString()} points · drawing…`,
    );
    let session: MahjongSession | null = null;
    let cost = bet;
    let payout = 0;
    let nextCredits = saveRef.current.credits;
    let records = saveRef.current.records;
    try {
      const firstPaint = reduced ? Promise.resolve() : afterSlotPaint(signal);
      if (wallet.real) {
        const round: SlotRound<MahjongSession, MahjongWalletConfig> =
          await Promise.all([wallet.play(bet), firstPaint]).then(([r]) => r);
        if (signal.aborted) return;
        session = round.outcome;
        cost = round.bet;
        payout = round.payout;
        nextCredits = round.balance;
      } else {
        await firstPaint;
        if (signal.aborted) return;
        session = playSession(demoRandom());
        cost = bet;
        payout = Math.floor(bet * session.pay * 100) / 100;
        const record: DemoRecord = {
          id: crypto.randomUUID(),
          at: new Date().toISOString(),
          bet,
          cost,
          payout,
          bonus: session.bonus,
        };
        records = [record, ...saveRef.current.records].slice(0, 20);
        nextCredits =
          Math.round((saveRef.current.credits - cost + payout) * 100) / 100;
        persist({
          ...saveRef.current,
          credits: Math.round((saveRef.current.credits - cost) * 100) / 100,
          records,
        });
      }
    } catch (error) {
      if (signal.aborted) return;
      setPhase("idle");
      wallet.setError(
        error instanceof Error ? error.message : "RESULT_UNKNOWN_RETRY",
      );
      locked.current = false;
      return;
    }
    if (!session) return;

    // Deterministic playback of the pre-generated session.
    const spins = session.spins;
    let running = 0;
    const showFinal = (note?: string) => {
      const last = spins[spins.length - 1];
      setGrid(last.finalGrid);
      setGold(last.finalGold);
      setWinCells([]);
      setWildFlash([]);
      setSessionWin(payout);
      setPhase("settled");
      setFreeLeft(0);
      setFreeLadder(false);
      setMult(1);
      if (!wallet.real)
        persist({ ...saveRef.current, credits: nextCredits, records });
      setStatus(
        note ??
          (th
            ? `จบรอบ ได้รับ ${Math.round(payout).toLocaleString()} พอยต์`
            : `Round over — won ${Math.round(payout).toLocaleString()} points`),
      );
      if (payout >= bet * 10) {
        setBigWin(true);
        sfx.win(true);
      }
      locked.current = false;
      wallet.reconcile();
    };
    try {
      for (let si = 0; si < spins.length; si += 1) {
        if (signal.aborted) return;
        const spinData = spins[si];
        setPhase("spinning");
        setWinCells([]);
        setWildFlash([]);
        setFreeLadder(spinData.freeSpin);
        if (spinData.freeSpin) {
          setFreeLeft(spins.length - si);
          setFreeTotal(spins.length - 1);
        } else if (spinData.freeSpinsAwarded > 0) {
          // banner shown after the base chain resolves
        }
        for (let st = 0; st < spinData.steps.length; st += 1) {
          if (signal.aborted) return;
          const step = spinData.steps[st];
          setGrid(step.grid);
          setGold(step.gold);
          setMult(step.mult);
          await delay(reduced ? 60 : st === 0 ? 420 : 260, signal);
          if (signal.aborted) return;
          const cells = step.winCells;
          const increment = Math.min(
            payout - running,
            Math.round(bet * step.stepPay * 100) / 100,
          );
          if (cells.length || step.scatterPay > 0) {
            setWinCells(cells);
            setWildFlash(step.goldToWild);
            if (step.goldToWild.length) {
              setGrid(gridWithWilds(step));
            }
            running = Math.round((running + increment) * 100) / 100;
            setSessionWin(running);
            if (!wallet.real)
              setCredits(
                Math.round((nextCredits - payout + running) * 100) / 100,
              );
            if (step.wins.length) {
              sfx.cascade(st);
              setStatus(
                th
                  ? `ชนะ ×${step.mult} รวม ${Math.round(running).toLocaleString()} พอยต์`
                  : `Win ×${step.mult} · ${Math.round(running).toLocaleString()} points`,
              );
            } else if (step.scatterPay > 0) {
              sfx.coin();
            }
            await delay(reduced ? 80 : 520, signal);
          } else {
            running = Math.round((running + increment) * 100) / 100;
            setSessionWin(running);
            await delay(reduced ? 40 : 160, signal);
          }
          if (signal.aborted) return;
        }
        if (spinData.freeSpinsAwarded > 0) {
          setBanner(
            th
              ? `เพิ่มการหมุนฟรี ${spinData.freeSpinsAwarded} ครั้ง!`
              : `+${spinData.freeSpinsAwarded} Free Spins!`,
          );
          sfx.win(false);
          setFreeTotal(spinData.freeSpinsAwarded);
          setFreeLeft(spinData.freeSpinsAwarded);
          await delay(reduced ? 200 : 1400, signal);
          setBanner(null);
        }
        if (spinData.freeSpin && spinData.scatterCount >= 3 && si < spins.length - 1) {
          setBanner(th ? "หมุนฟรีเพิ่ม +5 ครั้ง!" : "Retrigger +5 spins!");
          await delay(reduced ? 150 : 900, signal);
          setBanner(null);
        }
      }
      if (signal.aborted) return;
      showFinal();
    } catch {
      if (!signal.aborted) {
        showFinal();
      }
    }
    // auto play
    if (!signal.aborted && autoRef.current > 0) {
      autoRef.current -= 1;
      setAutoLeft(autoRef.current);
      if (autoRef.current > 0) {
        await delay(reduced ? 120 : 520, signal).catch(() => {});
        if (!signal.aborted && !locked.current) void spinRef.current();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bet, credits, reduced, th, wallet]);

  useEffect(() => {
    spinRef.current = spin;
  }, [spin]);

  // ---------------------------------------------------------------- render
  const ladder = freeLadder ? [2, 4, 6, 10] : [1, 2, 3, 5];
  const ladderIdx = Math.max(0, ladder.indexOf(mult));
  const payRows: Array<{ symbol: MahjongSymbol; label: string }> = GRID_KEYS.map(
    (symbol) => ({
      symbol,
      label: th ? SYMBOL_LABEL[symbol].th : SYMBOL_LABEL[symbol].en,
    }),
  );

  const openPanel = (p: Panel) => {
    sfx.click();
    if (p === "betconfig") {
      setTempCoin(coinIndex);
      setTempLevel(level);
    }
    setPanel(p);
  };

  return (
    <div className="mjs-root">
      <div className="mjs-stage">
        {/* ---------------------------------------------------- splash */}
        {phase === "splash" && (
          <div className="mjs-splash">
            <Image
              src="/games/mahjong/splash.webp"
              alt=""
              fill
              className="mjs-splash-art"
              priority
            />
            <div className="mjs-splash-veil" />
            <div className="mjs-splash-inner">
              <div className="mjs-logo">
                <span className="mjs-logo-top">MAHJONG</span>
                <span className="mjs-logo-mid">{th ? "เส้นทางสยาม" : "SIAM PATHS"}</span>
                <span className="mjs-logo-bottom">SIAM</span>
              </div>
              <p className="mjs-tagline">
                {th
                  ? "ตัวคูณทวีขึ้นทุกคอมโบ · Wild ทองคำมากขึ้นในฟรีสปิน · 2000 วิธี"
                  : "Multipliers grow every combo · golden Wilds in free spins · 2000 ways"}
              </p>
              {phase === "splash" ? (
                <button type="button" className="mjs-start" onClick={startGame}>
                  {th ? "เริ่มต้น" : "Start"}
                </button>
              ) : null}
              <div className="mjs-splash-foot">
                TCGNET ORIGINAL · 2026 © MAHJONG SIAM
                <br />
                {th
                  ? "เกมต้นฉบับฝีมือทีมพัฒนา ไม่มีการใช้ไฟล์ของผู้พัฒนารายอื่น"
                  : "Original game — no third-party game files used"}
              </div>
            </div>
          </div>
        )}
        {phase === "loading" && (
          <div className="mjs-splash">
            <Image
              src="/games/mahjong/splash.webp"
              alt=""
              fill
              className="mjs-splash-art"
              priority
            />
            <div className="mjs-splash-veil" />
            <div className="mjs-splash-inner">
              <div className="mjs-loadbar">
                <div className="mjs-loadbar-fill" style={{ width: `${loadPct}%` }} />
              </div>
              <p className="mjs-loadtext">
                {th ? `กำลังโหลดเกม ${loadPct}%` : `Loading game ${loadPct}%`}
              </p>
            </div>
          </div>
        )}

        {/* ------------------------------------------------------ board */}
        <div className="mjs-canvas">
          <div className="mjs-header">
            <Link href="/games" className="mjs-collapse" aria-label="back">
              ⌄
            </Link>
            <div className="mjs-ways">
              <span className="mjs-coin-ornament" /> 2000 {th ? "วิธี" : "WAYS"}{" "}
              <span className="mjs-coin-ornament" />
            </div>
            <div />
          </div>

          <div className="mjs-multbar">
            {ladder.map((m, i) => (
              <span
                key={m}
                className={`mjs-mult${i === ladderIdx && phase === "spinning" ? " mjs-mult-on" : ""}`}
              >
                x{m}
              </span>
            ))}
          </div>

          <div className="mjs-board">
            {[0, 1, 2, 3, 4].map((reel) => (
              <div className="mjs-col" key={reel}>
                {Array.from({ length: ROWS_PER_REEL[reel] }, (_, row) => {
                  const id = cellId(reel, row);
                  const sym = grid ? grid[reel][row] : ("" as const);
                  const isGold = gold ? gold[reel][row] : false;
                  const isWin = winCells.includes(id);
                  const isWild = wildFlash.includes(id);
                  return (
                    <div
                      key={row}
                      className={
                        "mjs-cell" +
                        (isGold ? " mjs-cell-gold" : "") +
                        (isWin ? " mjs-cell-win" : "") +
                        (isWild ? " mjs-cell-wild" : "")
                      }
                    >
                      <MahjongTile symbol={isWild ? "wild" : sym} />
                    </div>
                  );
                })}
              </div>
            ))}
            {banner && <div className="mjs-banner">{banner}</div>}
            {bigWin && (
              <div className="mjs-bigwin" onClick={() => setBigWin(false)}>
                {th ? "รางวัลใหญ่!" : "BIG WIN!"}
                <div className="mjs-bigwin-amount">{Math.round(sessionWin).toLocaleString()}</div>
              </div>
            )}
          </div>

          <div className="mjs-ribbon">
            {th
              ? "อัตราการคูณเงินรางวัลสูงสุด x10 เท่า"
              : "Win multipliers up to x10"}
          </div>

          {/* free spin status */}
          {freeTotal > 0 && freeLeft > 0 && (
            <div className="mjs-freestatus">
              {th
                ? `ฟรีสปิน ${freeLeft}/${freeTotal}`
                : `Free spins ${freeLeft}/${freeTotal}`}
            </div>
          )}
        </div>

        {/* ------------------------------------------------- player bar */}
        <div className="mjs-playerbar">
          <button
            type="button"
            className="mjs-avatar"
            onClick={() => openPanel("player")}
            aria-label="menu"
          >
            <svg viewBox="0 0 24 24" width="22" height="22" fill="#cfc7bb">
              <circle cx="12" cy="8" r="4" />
              <path d="M4 20c0-4 4-6 8-6s8 2 8 6" />
            </svg>
          </button>
          <button type="button" className="mjs-pill" onClick={() => setPanel("history")}>
            {balance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
          </button>
          <div className="mjs-badge">TCG</div>
          <button type="button" className="mjs-pill" onClick={() => openPanel("quickbet")}>
            {bet.toLocaleString(undefined, { minimumFractionDigits: 2 })}
          </button>
          <button
            type="button"
            className="mjs-gear"
            onClick={() => openPanel("betconfig")}
            aria-label="bet settings"
          >
            $
          </button>
        </div>

        {/* --------------------------------------------------- controls */}
        <div className="mjs-controls">
          <button
            type="button"
            className="mjs-ctrl"
            onClick={() => {
              const next = !muted;
              setMuted(next);
              setSoundEnabled(!next);
              if (!next) sfx.click();
            }}
            aria-label="sound"
          >
            {muted ? "🔇" : "🔊"}
          </button>
          <button type="button" className="mjs-ctrl" onClick={() => stepBet(-1)} aria-label="bet minus">
            −
          </button>
          <button
            type="button"
            className="mjs-spin"
            onClick={() => {
              unlockAudio();
              void spin();
            }}
            disabled={Boolean(wallet.pending) || phase === "splash" || phase === "loading"}
            aria-label="spin"
          >
            <span className="mjs-spin-arrow">⟳</span>
          </button>
          <button type="button" className="mjs-ctrl" onClick={() => stepBet(1)} aria-label="bet plus">
            +
          </button>
          <button
            type="button"
            className={"mjs-ctrl" + (autoLeft > 0 ? " mjs-ctrl-on" : "")}
            onClick={() => {
              sfx.click();
              if (autoRef.current > 0) {
                autoRef.current = 0;
                setAutoLeft(0);
              } else {
                autoRef.current = 10;
                setAutoLeft(10);
                void spin();
              }
            }}
            aria-label="auto"
          >
            {autoLeft > 0 ? autoLeft : "▷"}
          </button>
        </div>

        {status && <div className="mjs-status">{status}</div>}
      </div>

      {/* ------------------------------------------------------- panels */}
      {panel === "quickbet" && (
        <div className="mjs-sheet-veil" onClick={() => setPanel(null)}>
          <div className="mjs-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="mjs-sheet-head">
              <span>{th ? "จำนวนเงินเดิมพันทั้งหมด" : "Total bet amount"}</span>
              <button type="button" onClick={() => setPanel(null)} aria-label="close">
                ✕
              </button>
            </div>
            <div className="mjs-sheet-label">
              {th ? "เลือกจำนวนเงินเดิมพัน" : "Pick a total bet"}
            </div>
            <div className="mjs-chips">
              {QUICK_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  className={"mjs-chip" + (bet === chip ? " mjs-chip-on" : "")}
                  onClick={() => {
                    for (let c = 0; c < COIN_SIZES.length; c += 1)
                      for (let l = 1; l <= MAX_LEVEL; l += 1)
                        if (betTotal(COIN_SIZES[c], l) === chip) setBetPair(c, l);
                  }}
                >
                  {chip}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="mjs-btn-gold"
              onClick={() => {
                sfx.click();
                setPanel(null);
                void spin();
              }}
            >
              {th ? "เริ่ม" : "Start"}
            </button>
          </div>
        </div>
      )}

      {panel === "betconfig" && (
        <div className="mjs-sheet-veil" onClick={() => setPanel(null)}>
          <div className="mjs-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="mjs-sheet-head">
              <span>{th ? "ตั้งค่าเดิมพัน" : "Bet settings"}</span>
              <button type="button" onClick={() => setPanel(null)} aria-label="close">
                ✕
              </button>
            </div>
            <div className="mjs-tabs">
              <button
                type="button"
                className="mjs-tab"
                onClick={() => setTempCoin((c) => Math.min(c + 1, COIN_SIZES.length - 1))}
              >
                {th ? "มูลค่าเดิมพัน" : "Coin value"}
              </button>
              <button
                type="button"
                className="mjs-tab"
                onClick={() => setTempLevel((l) => Math.min(l + 1, MAX_LEVEL))}
              >
                {th ? "ระดับเดิมพัน" : "Bet level"}
              </button>
              <button
                type="button"
                className="mjs-tab"
                onClick={() => {
                  setTempCoin(COIN_SIZES.length - 1);
                  setTempLevel(MAX_LEVEL);
                }}
              >
                {th ? "เดิมพันสูงสุด" : "Max bet"}
              </button>
              <button type="button" className="mjs-tab mjs-tab-on">
                {th ? "จำนวนเดิมพัน" : "Bet amount"}
              </button>
            </div>
            <div className="mjs-wheel">
              <div className="mjs-wheel-col">
                {COIN_SIZES.map((c, i) => (
                  <button
                    key={c}
                    type="button"
                    className={"mjs-wheel-item" + (i === tempCoin ? " mjs-wheel-on" : "")}
                    onClick={() => setTempCoin(i)}
                  >
                    {c.toFixed(2)}
                  </button>
                ))}
              </div>
              <div className="mjs-wheel-x">×</div>
              <div className="mjs-wheel-col">
                {Array.from({ length: MAX_LEVEL }, (_, i) => i + 1).map((l) => (
                  <button
                    key={l}
                    type="button"
                    className={"mjs-wheel-item" + (l === tempLevel ? " mjs-wheel-on" : "")}
                    onClick={() => setTempLevel(l)}
                  >
                    {l}
                  </button>
                ))}
              </div>
              <div className="mjs-wheel-x">×</div>
              <div className="mjs-wheel-col">
                <div className="mjs-wheel-item mjs-wheel-on">{LINES_BET}</div>
              </div>
              <div className="mjs-wheel-x">=</div>
              <div className="mjs-wheel-col">
                <div className="mjs-wheel-item mjs-wheel-total mjs-wheel-on">
                  {betTotal(COIN_SIZES[tempCoin], tempLevel).toFixed(2)}
                </div>
              </div>
            </div>
            <div className="mjs-sheet-actions">
              <button
                type="button"
                className="mjs-btn-outline"
                onClick={() => {
                  sfx.click();
                  setTempCoin(COIN_SIZES.length - 1);
                  setTempLevel(MAX_LEVEL);
                  setBetPair(COIN_SIZES.length - 1, MAX_LEVEL);
                }}
              >
                {th ? "เดิมพันสูงสุด" : "Max bet"}
              </button>
              <button
                type="button"
                className="mjs-btn-gold"
                onClick={() => {
                  sfx.click();
                  setBetPair(tempCoin, tempLevel);
                  setPanel(null);
                }}
              >
                {th ? "ยืนยัน" : "Confirm"}
              </button>
            </div>
          </div>
        </div>
      )}

      {panel === "player" && (
        <div className="mjs-sheet-veil" onClick={() => setPanel(null)}>
          <div className="mjs-sheet mjs-sheet-player" onClick={(e) => e.stopPropagation()}>
            <div className="mjs-sheet-avatar">
              <svg viewBox="0 0 24 24" width="34" height="34" fill="#cfc7bb">
                <circle cx="12" cy="8" r="4" />
                <path d="M4 20c0-4 4-6 8-6s8 2 8 6" />
              </svg>
            </div>
            <div className="mjs-sheet-head">
              <span />
              <button type="button" onClick={() => setPanel(null)} aria-label="close">
                ✕
              </button>
            </div>
            <div className="mjs-wallet-label">{th ? "กระเป๋าเงินสด" : "Cash wallet"}</div>
            <div className="mjs-wallet-amount">
              {balance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </div>
            {!wallet.real && (
              <button
                type="button"
                className="mjs-btn-outline mjs-refill"
                onClick={() => {
                  sfx.coin();
                  persist({ ...saveRef.current, credits: INITIAL_CREDITS });
                }}
              >
                {th ? "เติมเครดิตทดลอง" : "Refill demo credits"}
              </button>
            )}
            <div className="mjs-menu-row">
              <button type="button" className="mjs-menu-btn" onClick={() => { setMuted(!muted); setSoundEnabled(muted); sfx.click(); }}>
                <span className="mjs-menu-ico">🔈</span>
                {th ? "เสียง" : "Sound"}
              </button>
              <button type="button" className="mjs-menu-btn" onClick={() => openPanel("paytable")}>
                <span className="mjs-menu-ico">〜</span>
                {th ? "ตารางการจ่ายรางวัล" : "Paytable"}
              </button>
              <button type="button" className="mjs-menu-btn" onClick={() => openPanel("rules")}>
                <span className="mjs-menu-ico">i</span>
                {th ? "กติกา" : "Rules"}
              </button>
              <button type="button" className="mjs-menu-btn" onClick={() => openPanel("history")}>
                <span className="mjs-menu-ico">WIN</span>
                {th ? "ประวัติ" : "History"}
              </button>
              <Link href="/games" className="mjs-menu-btn">
                <span className="mjs-menu-ico">⤶</span>
                {th ? "ออก" : "Exit"}
              </Link>
            </div>
          </div>
        </div>
      )}

      {panel === "paytable" && (
        <div className="mjs-sheet-veil" onClick={() => setPanel(null)}>
          <div className="mjs-sheet mjs-sheet-tall" onClick={(e) => e.stopPropagation()}>
            <div className="mjs-sheet-head">
              <span>{th ? "ตารางการจ่ายรางวัล" : "Paytable"}</span>
              <button type="button" onClick={() => setPanel(null)} aria-label="close">
                ✕
              </button>
            </div>
            <div className="mjs-paytable">
              {payRows.map(({ symbol, label }) => (
                <div className="mjs-pay-row" key={symbol}>
                  <div className="mjs-pay-tile">
                    <MahjongTile symbol={symbol} />
                  </div>
                  <div className="mjs-pay-name">{label}</div>
                  <div className="mjs-pay-vals">
                    {[0, 1, 2].map((k) => (
                      <span key={k}>
                        {k + 3}×&nbsp;
                        <b>
                          {symbol === "scatter"
                            ? `×${(PAYTABLE[symbol][k] * RTP_CALIBRATION).toFixed(2)}`
                            : (PAYTABLE[symbol][k] * RTP_CALIBRATION).toFixed(2)}
                        </b>
                      </span>
                    ))}
                  </div>
                </div>
              ))}
              <p className="mjs-pay-note">
                {th
                  ? "จ่ายต่อวิธี × จำนวนวิธี × เงินเดิมพันต่อวิธี (เดิมพัน ÷ 20) · Scatter จ่ายคูณเงินเดิมพันทั้งหมด"
                  : "Per way × ways × line bet (bet ÷ 20). Scatter pays × total bet."}
              </p>
            </div>
          </div>
        </div>
      )}

      {panel === "rules" && (
        <div className="mjs-sheet-veil" onClick={() => setPanel(null)}>
          <div className="mjs-sheet mjs-sheet-tall" onClick={(e) => e.stopPropagation()}>
            <div className="mjs-sheet-head">
              <span>{th ? "กติกา" : "Rules"}</span>
              <button type="button" onClick={() => setPanel(null)} aria-label="close">
                ✕
              </button>
            </div>
            <div className="mjs-rules">
              {[
                th
                  ? "สล็อต 5 วงล้อแบบ 4-5-5-5-4 แถว ชนะด้วยวิธี 2,000 แบบ สัญลักษณ์เดียวกัน 3 ช่องขึ้นไปจากซ้าย"
                  : "5 reels with 4-5-5-5-4 rows — 2,000 ways. Match 3+ symbols from the leftmost reel.",
                th
                  ? "ชุดที่ชนะหายไปแล้วมีสัญลักษณ์ใหม่ตกลงมา (Tumble) คอมโบต่อเนื่องคูณ x1 → x2 → x3 → x5"
                  : "Wins tumble away and new symbols drop. Chain multiplier x1 → x2 → x3 → x5.",
                th
                  ? "กรอบทองบนวงล้อ 2-4 ที่ชนะจะเปลี่ยนเป็น WILD ทันที"
                  : "Winning gold-framed tiles on reels 2–4 turn into WILD instantly.",
                th
                  ? "Scatter 3 ตัวขึ้นไป (胡) รับฟรีสปิน 10/12/14 ครั้ง ตัวคูณฟรีสปิน x2 → x10 และเรียกซ้ำ +5 ครั้ง"
                  : "3+ scatters (胡) award 10/12/14 free spins with x2 → x10 ladder; retrigger +5.",
                th
                  ? `รางวัลสูงสุด ${MAX_SESSION_MULTIPLIER.toLocaleString()} เท่าของเงินเดิมพัน · RTP ${Math.round(RTP_CALIBRATION * 1000) / 10}% (ค่าทางทฤษฎี 97%)`
                  : `Max win ${MAX_SESSION_MULTIPLIER.toLocaleString()}× bet · RTP ≈ 97% (theoretical).`,
                th
                  ? `เงินเดิมพัน = มูลค่า × ระดับ × ${LINES_BET} = ${bet.toFixed(2)}`
                  : `Bet = coin × level × ${LINES_BET} = ${bet.toFixed(2)}`,
              ].map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </div>
          </div>
        </div>
      )}

      {panel === "history" && (
        <div className="mjs-sheet-veil" onClick={() => setPanel(null)}>
          <div className="mjs-sheet mjs-sheet-tall" onClick={(e) => e.stopPropagation()}>
            <div className="mjs-sheet-head">
              <span>{th ? "ประวัติ" : "History"}</span>
              <button type="button" onClick={() => setPanel(null)} aria-label="close">
                ✕
              </button>
            </div>
            <div className="mjs-history">
              {wallet.real
                ? wallet.history.map((round) => (
                    <div className="mjs-hist-row" key={round.id}>
                      <span>{new Date(round.at).toLocaleTimeString()}</span>
                      <span>
                        {th ? "เดิมพัน" : "bet"} {round.bet.toLocaleString()}
                      </span>
                      <b className={round.payout > 0 ? "mjs-hist-win" : ""}>
                        {round.payout.toLocaleString()}
                      </b>
                    </div>
                  ))
                : demoRecords.map((r) => (
                    <div className="mjs-hist-row" key={r.id}>
                      <span>{new Date(r.at).toLocaleTimeString()}</span>
                      <span>
                        {th ? "เดิมพัน" : "bet"} {r.bet.toLocaleString()}
                        {r.bonus ? " · FREE" : ""}
                      </span>
                      <b className={r.payout > 0 ? "mjs-hist-win" : ""}>
                        {r.payout.toLocaleString()}
                      </b>
                    </div>
                  ))}
              {(wallet.real ? wallet.history.length : demoRecords.length) === 0 && (
                <p className="mjs-hist-empty">
                  {th ? "ยังไม่มีประวัติ" : "No rounds yet"}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      <SlotEntryGate
        wallet={wallet}
        title={th ? "มาจองสยาม" : "Mahjong Siam"}
      />
    </div>
  );
}
