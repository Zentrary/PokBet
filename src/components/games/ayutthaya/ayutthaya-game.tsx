"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { useSlotWallet, type SlotRound } from "@/lib/use-slot-wallet";
import { SlotEntryGate } from "@/components/games/slot-entry-gate";
import { afterSlotPaint } from "@/components/games/slot-paint";
import {
  ATTRACT_GRID,
  BETS,
  FEATURE_MULTIPLIER,
  INITIAL_CREDITS,
  MAX_SESSION_MULTIPLIER,
  PAYLINES,
  PAYTABLE,
  SAVE_KEY,
  SYMBOLS,
  SYMBOL_NAMES,
  cellId,
  demoRandom,
  parseSave,
  playChain,
  type AyutthayaGrid,
  type AyutthayaSession,
  type AyutthayaSymbol,
} from "@/lib/ayutthaya";
import {
  parseAyutthayaConfig,
  type AyutthayaWalletConfig,
} from "@/lib/ayutthaya-wallet";
import "./ayutthaya.css";

type DemoRecord = {
  id: string;
  at: string;
  bet: number;
  cost: number;
  payout: number;
  golden: boolean;
};
type DemoSave = {
  credits: number;
  betIndex: number;
  records: DemoRecord[];
};

const SYMBOL_ART: Partial<Record<AyutthayaSymbol, string>> = {
  prang: "/games/ayutthaya/sym-prang.png",
  elephant: "/games/ayutthaya/sym-elephant.png",
  sword: "/games/ayutthaya/sym-sword.png",
  lotus: "/games/ayutthaya/sym-lotus.png",
  wild: "/games/ayutthaya/sym-wild.png",
};

const delay = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(new Error("ABORTED"));
      },
      { once: true },
    );
  });

function SymbolTile({
  symbol,
  hot,
}: {
  symbol: AyutthayaSymbol;
  hot: boolean;
}) {
  const [broken, setBroken] = useState(false);
  const art = SYMBOL_ART[symbol];
  const [thName, enName] = SYMBOL_NAMES[symbol];
  return (
    <div
      className={`aya-tile${hot ? " aya-tile-hot" : ""}`}
      title={`${thName} · ${enName}`}
    >
      {art && !broken ? (
        <Image
          src={art}
          alt={enName}
          width={128}
          height={128}
          draggable={false}
          onError={() => setBroken(true)}
        />
      ) : (
        <span className={`aya-rune aya-rune-${symbol}`}>
          {symbol === "wild" ? "WILD" : symbol}
        </span>
      )}
    </div>
  );
}

export function AyutthayaGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const wallet = useSlotWallet<AyutthayaWalletConfig, AyutthayaSession>(
    "ayutthaya",
    parseAyutthayaConfig,
  );
  const reduced = useMemo(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    [],
  );

  const saveRef = useRef<DemoSave>({
    credits: INITIAL_CREDITS,
    betIndex: 2,
    records: [],
  });
  const [credits, setCredits] = useState(INITIAL_CREDITS);
  const [betIndex, setBetIndex] = useState(2);
  const [grid, setGrid] = useState<AyutthayaGrid>(ATTRACT_GRID);
  const [winningCells, setWinningCells] = useState<number[]>([]);
  const [winningLines, setWinningLines] = useState<number[]>([]);
  const [sessionWin, setSessionWin] = useState(0);
  const [phase, setPhase] = useState<"idle" | "spinning" | "winning" | "feature" | "settled">("idle");
  const [featureBanner, setFeatureBanner] = useState(false);
  const [respin, setRespin] = useState<number | null>(null);
  const [bigWin, setBigWin] = useState(false);
  const [menu, setMenu] = useState<"rules" | "history" | null>(null);
  const [status, setStatus] = useState("");
  const [demoRecords, setDemoRecords] = useState<DemoRecord[]>([]);
  const [storageOk, setStorageOk] = useState(true);
  const locked = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  const bet: number = BETS[Math.min(Math.max(betIndex, 0), BETS.length - 1)];
  const balance = wallet.real ? wallet.balance : credits;

  useEffect(() => {
    let ok = true;
    try {
      const stored = parseSave(localStorage.getItem(SAVE_KEY));
      saveRef.current = {
        credits: stored.credits,
        betIndex: stored.betIndex,
        records: [],
      };
      const raw = localStorage.getItem(`${SAVE_KEY}_records`);
      if (raw) {
        const records = JSON.parse(raw) as DemoRecord[];
        if (Array.isArray(records)) {
          saveRef.current.records = records.slice(0, 20);
        }
      }
    } catch {
      ok = false;
    }
    // Deferred like solara-game: hydration must not set state synchronously.
    void Promise.resolve().then(() => {
      setCredits(saveRef.current.credits);
      setBetIndex(saveRef.current.betIndex);
      setDemoRecords(saveRef.current.records);
      setStorageOk(ok);
    });
  }, []);

  const persist = useCallback((next: DemoSave) => {
    saveRef.current = next;
    setCredits(next.credits);
    setDemoRecords(next.records);
    try {
      localStorage.setItem(
        SAVE_KEY,
        JSON.stringify({ credits: next.credits, betIndex: next.betIndex }),
      );
      localStorage.setItem(
        `${SAVE_KEY}_records`,
        JSON.stringify(next.records),
      );
    } catch {
      setStorageOk(false);
    }
  }, []);

  const stopAll = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    locked.current = false;
    setPhase("idle");
    setFeatureBanner(false);
    setRespin(null);
  }, []);

  useEffect(() => stopAll, [stopAll]);

  const spin = useCallback(async () => {
    if (locked.current || wallet.pending) return;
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
    setStatus(
      th
        ? `เดิมพัน ${bet.toLocaleString()} พอยต์ · กำลังสุ่มผล…`
        : `Betting ${bet.toLocaleString()} points · drawing…`,
    );
    let session: AyutthayaSession | null = null;
    let cost = bet;
    let payout = 0;
    let nextCredits = saveRef.current.credits;
    let records = saveRef.current.records;
    try {
      const firstPaint = reduced ? Promise.resolve() : afterSlotPaint(signal);
      if (wallet.real) {
        const round: SlotRound<AyutthayaSession, AyutthayaWalletConfig> =
          await Promise.all([wallet.play(bet), firstPaint]).then(
            ([r]) => r,
          );
        if (signal.aborted) return;
        session = round.outcome;
        cost = round.bet;
        payout = round.payout;
        nextCredits = round.balance;
      } else {
        await firstPaint;
        if (signal.aborted) return;
        session = playChain(demoRandom);
        cost = bet;
        payout = Math.floor(bet * session.pay * 100) / 100;
        const record: DemoRecord = {
          id: crypto.randomUUID(),
          at: new Date().toISOString(),
          bet,
          cost,
          payout,
          golden: session.spins.some((s) => s.golden),
        };
        records = [record, ...saveRef.current.records].slice(0, 20);
        nextCredits = Math.round(
          (saveRef.current.credits - cost + payout) * 100,
        ) / 100;
        persist({
          ...saveRef.current,
          credits: Math.round((nextCredits - payout) * 100) / 100,
          betIndex,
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
    // Deterministic playback of the pre-generated chain. Rendering never
    // changes the result; a rendering failure still settles the round.
    let running = 0;
    const showFinal = (note?: string) => {
      setGrid(session!.spins.at(-1)!.grid);
      setSessionWin(payout);
      setWinningCells([]);
      setWinningLines([]);
      setPhase("settled");
      setRespin(null);
      setFeatureBanner(false);
      if (!wallet.real)
        persist({ ...saveRef.current, credits: nextCredits, betIndex, records });
      setStatus(
        note ??
          (th
            ? `จบรอบ ได้รับ ${Math.round(payout).toLocaleString()} พอยต์ ยอดคงเหลือ ${Math.round(nextCredits).toLocaleString()}`
            : `Round over — won ${Math.round(payout).toLocaleString()} points, balance ${Math.round(nextCredits).toLocaleString()}`),
      );
      if (payout >= bet * 10) setBigWin(true);
      locked.current = false;
      wallet.reconcile();
    };
    try {
      for (let i = 0; i < session.spins.length; i += 1) {
        if (signal.aborted) return;
        const spinData = session.spins[i];
        setPhase("spinning");
        setWinningCells([]);
        setWinningLines([]);
        setGrid(spinData.grid);
        if (!wallet.real)
          setCredits(
            Math.round((nextCredits - payout + running) * 100) / 100,
          );
        await delay(reduced ? 120 : 760, signal);
        if (signal.aborted) return;
        const cells = spinData.wins.flatMap((w) => w.cells);
        const lines = spinData.wins.map((w) => w.line);
        const increment = Math.min(
          payout - running,
          Math.round(bet * spinData.pay * 100) / 100,
        );
        running = Math.round((running + increment) * 100) / 100;
        setWinningCells(cells);
        setWinningLines(lines);
        setSessionWin(running);
        setPhase("winning");
        if (spinData.wins.length) {
          setStatus(
            th
              ? `ชนะ ${spinData.wins.length} แถว รวม ${Math.round(running).toLocaleString()} พอยต์${spinData.golden ? ` · โกลเด้น ×${FEATURE_MULTIPLIER}` : ""}`
              : `${spinData.wins.length} line win${spinData.wins.length > 1 ? "s" : ""} · ${Math.round(running).toLocaleString()} points${spinData.golden ? ` · golden ×${FEATURE_MULTIPLIER}` : ""}`,
          );
          await delay(reduced ? 120 : 820, signal);
        } else {
          await delay(reduced ? 60 : 220, signal);
        }
        if (signal.aborted) return;
        if (spinData.golden) {
          setPhase("feature");
          setFeatureBanner(true);
          setStatus(
            th
              ? `กระดานทองคำ ${spinData.goldenSymbol ? SYMBOL_NAMES[spinData.goldenSymbol][0] : ""} · ชนะคูณ ${FEATURE_MULTIPLIER} และได้ Respin ฟรี`
              : `Golden board · win ×${FEATURE_MULTIPLIER} with a free respin`,
          );
          await delay(reduced ? 200 : 1150, signal);
          if (signal.aborted) return;
          setFeatureBanner(false);
        }
        if (i < session.spins.length - 1) {
          setRespin(i + 1);
          await delay(reduced ? 80 : 420, signal);
        }
      }
      if (signal.aborted) return;
      showFinal();
    } catch {
      // Rendering failure cannot undo a settled round — show the final grid.
      if (!signal.aborted) showFinal();
    }
  }, [bet, betIndex, persist, reduced, th, wallet, credits]);

  const refill = useCallback(() => {
    persist({
      ...saveRef.current,
      credits: INITIAL_CREDITS,
      betIndex: saveRef.current.betIndex,
    });
    setStatus(th ? "เติมเครดิตทดลองแล้ว" : "Demo credits refilled");
  }, [persist, th]);

  // Spacebar spins; keep it out of buttons/links and the open menus.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== "Space" || menu) return;
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "BUTTON", "A"].includes(target.tagName))
        return;
      event.preventDefault();
      void spin();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menu, spin]);

  const historyRows: DemoRecord[] = wallet.real
    ? wallet.history.map((round) => ({
        id: round.id,
        at: round.at,
        bet: round.bet,
        cost: round.bet,
        payout: round.payout,
        golden: round.outcome.spins.some((s) => s.golden),
      }))
    : demoRecords;

  const winCells = new Set(winningCells);
  const played = phase !== "idle";

  return (
    <div className="aya-shell">
      <header className="aya-top">
        <Link href="/games" className="aya-back">
          ‹ {th ? "เกมทั้งหมด" : "All games"}
        </Link>
        <div className={`aya-mode aya-mode-${wallet.real ? "wallet" : "demo"}`}>
          {wallet.real
            ? th
              ? "กระเป๋าเว็บ"
              : "Site wallet"
            : th
              ? "ทดลอง"
              : "Demo"}
        </div>
        <div className="aya-top-actions">
          <button
            type="button"
            onClick={() => setMenu(menu === "rules" ? null : "rules")}
            aria-label={th ? "กติกาและตารางจ่าย" : "Rules and paytable"}
          >
            ?
          </button>
          <button
            type="button"
            onClick={() => setMenu(menu === "history" ? null : "history")}
            aria-label={th ? "ประวัติการเล่น" : "History"}
          >
            ⏱
          </button>
          <button
            type="button"
            onClick={() => {
              if (document.fullscreenElement) void document.exitFullscreen();
              else void document.documentElement.requestFullscreen();
            }}
            aria-label={th ? "เต็มหน้าจอ" : "Fullscreen"}
          >
            ⛶
          </button>
        </div>
      </header>

      <p className="aya-title">
        <span className="aya-title-th">สมบัติอยุธยา</span>
        <span className="aya-title-en">Ayutthaya Gold</span>
      </p>

      <div className="aya-machine">
        {respin !== null && (
          <div className="aya-respin-chip">
            {th ? `รีสปินฟรี ${respin}` : `Free respin ${respin}`}
          </div>
        )}
        <div className={`aya-grid${phase === "spinning" ? " aya-grid-roll" : ""}`}>
          <svg
            className="aya-lines"
            viewBox="0 0 300 300"
            aria-hidden="true"
            preserveAspectRatio="none"
          >
            {PAYLINES.map((coords, index) => (
              <polyline
                key={index}
                points={coords
                  .map(([reel, row]) => `${reel * 100 + 50},${row * 100 + 50}`)
                  .join(" ")}
                className={winningLines.includes(index) ? "aya-line-hot" : "aya-line"}
              />
            ))}
          </svg>
          {grid.map((reel, reelIndex) => (
            <div className="aya-reel" key={reelIndex}>
              {reel.map((symbol, rowIndex) => (
                <div
                  className={`aya-cell${
                    winCells.has(cellId(reelIndex, rowIndex)) ? " aya-cell-win" : ""
                  }`}
                  key={`${reelIndex}-${rowIndex}-${symbol}`}
                >
                  <SymbolTile
                    symbol={symbol}
                    hot={winCells.has(cellId(reelIndex, rowIndex))}
                  />
                </div>
              ))}
            </div>
          ))}
          {featureBanner && (
            <div className="aya-feature" role="status">
              <strong>
                {th ? "กระดานทองคำ" : "Golden board"}
              </strong>
              <span>
                {th
                  ? `ชนะรวม ×${FEATURE_MULTIPLIER} · Respin ฟรี`
                  : `Total win ×${FEATURE_MULTIPLIER} · free respin`}
              </span>
            </div>
          )}
        </div>
        {bigWin && (
          <button
            type="button"
            className="aya-bigwin"
            onClick={() => setBigWin(false)}
          >
            <strong>{th ? "ชนะใหญ่!" : "Big win!"}</strong>
            <span>+{Math.round(sessionWin).toLocaleString()}</span>
          </button>
        )}
      </div>

      <div className="aya-winbar" role="status" aria-live="polite">
        <div className="aya-stat">
          <small>{th ? "เดิมพัน" : "Bet"}</small>
          <div className="aya-bet">
            <button
              type="button"
              onClick={() => setBetIndex((i) => Math.max(0, i - 1))}
              disabled={played || betIndex === 0}
              aria-label={th ? "ลดเดิมพัน" : "Lower bet"}
            >
              −
            </button>
            <strong>{bet.toLocaleString()}</strong>
            <button
              type="button"
              onClick={() =>
                setBetIndex((i) => Math.min(BETS.length - 1, i + 1))
              }
              disabled={played || betIndex === BETS.length - 1}
              aria-label={th ? "เพิ่มเดิมพัน" : "Raise bet"}
            >
              +
            </button>
          </div>
        </div>
        <div className="aya-stat aya-stat-win">
          <small>{th ? "รางวัลรอบนี้" : "Round win"}</small>
          <strong>{Math.round(sessionWin).toLocaleString()}</strong>
        </div>
        <div className="aya-stat">
          <small>
            {wallet.real
              ? th
                ? "พอยต์คงเหลือ"
                : "Points"
              : th
                ? "เครดิตทดลอง"
                : "Demo credits"}
          </small>
          <strong>{Math.round(balance).toLocaleString()}</strong>
        </div>
      </div>

      <div className="aya-controls">
        <button
          type="button"
          className="aya-spin"
          onClick={() => void spin()}
          disabled={played || !!wallet.pending || (!wallet.real && credits < bet)}
        >
          {played
            ? th
              ? "กำลังเล่น…"
              : "Spinning…"
            : th
              ? "หมุน"
              : "Spin"}
        </button>
        <p className="aya-status" role="status" aria-live="polite">
          {status}
        </p>
      </div>

      {!storageOk && (
        <p className="aya-note">
          {th
            ? "พื้นที่เก็บข้อมูลเบราว์เซอร์ใช้ไม่ได้ ความคืบหน้าโหมดทดลองอาจไม่บันทึก"
            : "Device storage is unavailable. Demo progress may not persist."}
        </p>
      )}

      {menu === "rules" && (
        <div
          className="aya-modal"
          role="dialog"
          aria-modal="true"
          aria-label={th ? "กติกา" : "Rules"}
        >
          <div className="aya-modal-card">
            <h2>{th ? "ตารางจ่าย · 5 แถวคงที่" : "Paytable · 5 fixed lines"}</h2>
            <p>
              {th
                ? "รางวัลต่อ 1 แถว เทียบกับเดิมพันรวม (เดิมพันแถว = เดิมพันรวม ÷ 5) · WILD แทนได้ทุกสัญลักษณ์"
                : "Win per line as a share of the total bet (line stake = bet ÷ 5) · WILD substitutes for every symbol"}
            </p>
            <table className="aya-pay">
              <tbody>
                {SYMBOLS.slice()
                  .reverse()
                  .map((symbol) => (
                    <tr key={symbol}>
                      <td>
                        <SymbolTile symbol={symbol} hot={false} />
                      </td>
                      <td>{SYMBOL_NAMES[symbol][th ? 0 : 1]}</td>
                      <td>
                        {PAYTABLE[symbol].toLocaleString(undefined, {
                          maximumFractionDigits: 2,
                        })}
                        ×
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
            <h3>
              {th
                ? `โกลเด้นรีสปิน ×${FEATURE_MULTIPLIER}`
                : `Golden respin ×${FEATURE_MULTIPLIER}`}
            </h3>
            <p>
              {th
                ? `กระดาน 3×3 ที่มีสัญลักษณ์เดียว (WILD ทดแทนได้) จะชนะรางวัลรวม ×${FEATURE_MULTIPLIER} และได้ Respin ฟรี 1 ครั้ง ต่อเนื่องกันได้สูงสุด 8 สปินต่อรอบ รางวัลรวมทั้งรอบไม่เกิน ${MAX_SESSION_MULTIPLIER.toLocaleString()} เท่าของเดิมพัน`
                : `A 3×3 board of one symbol kind (WILDs substituting) pays the total ×${FEATURE_MULTIPLIER} and grants one free respin. Up to 8 spins chain per round; the whole round is capped at ${MAX_SESSION_MULTIPLIER.toLocaleString()}× bet.`}
            </p>
            <h3>{th ? "ความโปร่งใส" : "Transparency"}</h3>
            <p>
              {th
                ? "ผลลัพธ์ทั้งหมดสร้างก่อนการแสดงผลจากตัวเลขสุ่ม (โหมดทดลอง: Web Crypto ฝั่งเบราว์เซอร์ · กระเป๋าจริง: CSPRNG ฝั่งเซิร์ฟเวอร์) ไม่ใช่ RNG/RTP ที่ผ่านการรับรอง RTP เชิงทฤษฎีของตารางฐานอยู่ที่ 97.0% ที่ payout_percent 100 และปรับลดตามเปอร์เซ็นต์ที่แอดมินตั้งเท่านั้น"
                : "Outcomes are drawn before playback (demo: browser Web Crypto · wallet: server CSPRNG). Not a certified RNG/RTP. The base paytable's theoretical RTP is 97.0% at payout_percent 100 and only scales down with the admin percentage."}
            </p>
            <button
              type="button"
              onClick={() => setMenu(null)}
              className="aya-close"
            >
              {th ? "ปิด" : "Close"}
            </button>
          </div>
        </div>
      )}

      {menu === "history" && (
        <div
          className="aya-modal"
          role="dialog"
          aria-modal="true"
          aria-label={th ? "ประวัติ" : "History"}
        >
          <div className="aya-modal-card">
            <h2>{th ? "ประวัติล่าสุด" : "Recent history"}</h2>
            {historyRows.length === 0 ? (
              <p>{th ? "ยังไม่มีรอบการเล่น" : "No rounds yet."}</p>
            ) : (
              <table className="aya-pay">
                <tbody>
                  {historyRows.slice(0, 20).map((row) => (
                    <tr key={row.id}>
                      <td>{new Date(row.at).toLocaleString()}</td>
                      <td>
                        {th ? "เดิมพัน" : "Bet"} {row.bet.toLocaleString()}
                      </td>
                      <td
                        className={row.payout > 0 ? "aya-win-cell" : undefined}
                      >
                        {row.payout > 0 ? "+" : ""}
                        {Math.round(row.payout).toLocaleString()}
                      </td>
                      <td>
                        {row.golden
                          ? th
                            ? "โกลเด้น"
                            : "Golden"
                          : ""}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <div className="aya-modal-actions">
              {!wallet.real && (
                <button type="button" onClick={refill}>
                  {th ? "เติมเครดิตทดลองฟรี" : "Refill demo credits"}
                </button>
              )}
              <button
                type="button"
                onClick={() => setMenu(null)}
                className="aya-close"
              >
                {th ? "ปิด" : "Close"}
              </button>
            </div>
          </div>
        </div>
      )}

      <SlotEntryGate
        wallet={wallet}
        title={th ? "สมบัติอยุธยา" : "Ayutthaya Gold"}
      />
    </div>
  );
}
