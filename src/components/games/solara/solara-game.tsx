"use client";

import Link from "next/link";
import { afterSlotPaint } from "../slot-paint";
import { SlotEntryGate } from "@/components/games/slot-entry-gate";
import { useSlotWallet } from "@/lib/use-slot-wallet";
import { parseSolaraConfig, solaraWalletOutcome } from "@/lib/solara-wallet";
import type { SolaraSession } from "@/lib/solara";
import { useSoundEnabled } from "@/lib/use-sound-enabled";
import { isSoundEnabled, setSoundEnabled } from "@/lib/sound";
import { useGameFullscreen } from "@/lib/use-game-fullscreen";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  History,
  Info,
  Maximize2,
  Music2,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import "@fontsource/cinzel/latin-700.css";
import "@fontsource/cinzel/latin-900.css";
import "@fontsource/noto-sans-thai/thai-400.css";
import "@fontsource/noto-sans-thai/thai-600.css";
import { useI18n } from "@/lib/i18n";
import { SlotLocaleSwitch } from "@/components/slot/slot-shell";
import { useBodyScrollLock } from "@/components/ui";
import {
  ATTRACT_GRID,
  BETS,
  FREE_SPINS,
  INITIAL_CREDITS,
  MAX_CASCADES,
  MAX_SESSION_MULTIPLIER,
  PAYING,
  PAYTABLE,
  SAVE_KEY,
  SYMBOL_NAMES,
  cellId,
  demoRandom,
  generateSession,
  parseSave,
  type SolaraGrid,
  type SolaraSave,
  type SolaraSymbol,
} from "@/lib/solara";
import type { SolaraRenderer } from "./renderer";
import { SolaraAudio } from "./audio";
import "./solara.css";

type Modal = "rules" | "history" | "bonus" | null;
type Phase = "idle" | "spinning" | "winning" | "tumbling" | "bonus" | "settled";
const ASSET: Partial<Record<SolaraSymbol, string>> = {
  jaguar: "jaguar",
  quetzal: "quetzal",
  serpent: "serpent",
  wild: "sun",
  scatter: "scatter",
};
const money = (n: number) =>
  n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
function delay(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    if (signal.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", done, { once: true });
  });
}
function SymbolArt({ symbol }: { symbol: SolaraSymbol }) {
  const name = ASSET[symbol];
  // Original, locally hosted game art. Images are decorative; the table has labels.
  return name ? (
    <Image
      width={192}
      height={192}
      unoptimized
      src={`/games/solara/${name}.webp`}
      alt=""
      draggable={false}
    />
  ) : (
    <span className={`solara-rune rune-${symbol}`}>{symbol}</span>
  );
}

export function SolaraGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const t = (thai: string, english: string) => (th ? thai : english);
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const engine = useRef<SolaraRenderer | null>(null);
  const audio = useRef<SolaraAudio | null>(null);
  const playback = useRef<AbortController | null>(null);
  const locked = useRef(false);
  const saveRef = useRef<SolaraSave>(parseSave(null));
  const [save, setSave] = useState<SolaraSave>(() => parseSave(null));
  const [credits, setCredits] = useState(INITIAL_CREDITS);
  const [hydrated, setHydrated] = useState(false);
  const [betIndex, setBetIndex] = useState(2);
  const [grid, setGrid] = useState<SolaraGrid>(ATTRACT_GRID);
  const [phase, setPhase] = useState<Phase>("idle");
  const [busy, setBusy] = useState(false);
  const [renderer, setRenderer] = useState<"loading" | "webgl" | "fallback">(
    "loading",
  );
  const [progress, setProgress] = useState(0);
  const [fast, setFast] = useState(false);
  const [music, setMusic] = useState(false);
  const [modal, setModal] = useState<Modal>(null);
  const [wonCells, setWonCells] = useState<number[]>([]);
  const [multiplier, setMultiplier] = useState(1);
  const [win, setWin] = useState(0);
  const [stepWin, setStepWin] = useState(0);
  const [bonusIndex, setBonusIndex] = useState<number | null>(null);
  const [bonusTotal, setBonusTotal] = useState(0);
  const [bonusOverlay, setBonusOverlay] = useState(false);
  const [showBigWin, setShowBigWin] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const wallet = useSlotWallet<
    ReturnType<typeof parseSolaraConfig>,
    SolaraSession
  >("solara", parseSolaraConfig);
  const bet = wallet.pending?.bet ?? BETS[betIndex];
  const displayCredits = wallet.real ? wallet.balance : credits;
  const paidReady =
    !!wallet.config?.enabled &&
    wallet.eligible &&
    bet <= wallet.config.max_stake;
  const records = wallet.real
    ? wallet.history.map((r) => ({
        id: r.id,
        at: r.at,
        bet: r.bet,
        cost: r.bet,
        payout: r.payout,
        bonus: r.outcome.awardedFreeSpins > 0,
      }))
    : save.records;
  useBodyScrollLock(modal !== null);
  const sound = useSoundEnabled();
  const setSound = setSoundEnabled;
  useEffect(() => {
    audio.current?.setEnabled(sound);
    if (sound) void audio.current?.unlock();
    if (sound && music) audio.current?.startMusic();
  }, [sound, music]);
  const { expanded, toggle: fullscreen } = useGameFullscreen(root);

  useEffect(() => {
    let stored: SolaraSave;
    try {
      stored = parseSave(localStorage.getItem(SAVE_KEY));
    } catch {
      stored = parseSave(null);
    }
    saveRef.current = stored;
    void Promise.resolve().then(() => {
      setSave(stored);
      setCredits(stored.credits);
      setGrid(stored.lastGrid);
      setHydrated(true);
    });
    audio.current = new SolaraAudio();
    audio.current.setEnabled(isSoundEnabled());
    return () => {
      playback.current?.abort();
      audio.current?.destroy();
      audio.current = null;
    };
  }, []);

  useEffect(() => {
    let cancelled = false,
      expired = false;
    const timeout = window.setTimeout(() => {
      expired = true;
      if (!cancelled) setRenderer("fallback");
    }, 15000);
    void import("./renderer")
      .then(async ({ SolaraRenderer: Renderer }) => {
        if (cancelled || !host.current) return;
        const instance = await Renderer.create(host.current, (n) => {
          if (!cancelled && !expired) setProgress(Math.round(n * 100));
        });
        if (cancelled || expired) {
          instance.destroy();
          return;
        }
        engine.current = instance;
        instance.setGrid(saveRef.current.lastGrid);
        clearTimeout(timeout);
        setRenderer("webgl");
      })
      .catch((error) => {
        console.warn("Solara renderer unavailable:", error);
        clearTimeout(timeout);
        if (!cancelled) setRenderer("fallback");
      });
    return () => {
      cancelled = true;
      clearTimeout(timeout);
      engine.current?.destroy();
      engine.current = null;
    };
  }, []);

  useEffect(() => {
    if (!dialog.current) return;
    if (modal && !dialog.current.open) dialog.current.showModal();
    if (!modal && dialog.current.open) dialog.current.close();
  }, [modal]);

  useEffect(() => {
    const sync = () => {
      if (document.hidden) audio.current?.stopMusic();
      else if (music && sound) audio.current?.startMusic();
    };
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, [music, sound]);

  const persist = useCallback((next: SolaraSave) => {
    saveRef.current = next;
    setSave(next);
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(next));
    } catch {
      setStorageError(true);
    }
  }, []);

  const toggleSound = async () => {
    await audio.current?.unlock();
    const on = !sound;
    setSound(on);
    audio.current?.setEnabled(on);
    if (on && music) audio.current?.startMusic();
    if (on) audio.current?.click();
  };
  const toggleMusic = async () => {
    await audio.current?.unlock();
    const on = !music;
    setMusic(on);
    if (on) {
      setSound(true);
      audio.current?.setEnabled(true);
      audio.current?.startMusic();
    } else audio.current?.stopMusic();
  };

  const play = async (previewBonus = false) => {
    if (
      locked.current ||
      !wallet.selected ||
      (wallet.real && (previewBonus || (!wallet.pending && !paidReady))) ||
      !hydrated ||
      renderer === "loading" ||
      (!previewBonus && !wallet.pending && displayCredits < bet)
    )
      return;
    locked.current = true;
    // Unlock within the spin gesture; optional audio must never block a settled wallet result.
    if (sound || music) void audio.current?.unlock();
    setModal(null);
    setBusy(true);
    setPhase("spinning");
    setWin(0);
    setStepWin(0);
    setWonCells([]);
    setShowBigWin(false);
    setBonusIndex(null);
    setBonusTotal(0);
    const controller = new AbortController();
    playback.current?.abort();
    playback.current = controller;
    const { signal } = controller;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const speed = reduced ? 0.1 : fast ? 0.45 : 1;
    let outcome: SolaraSession, cost: number, payout: number, next: SolaraSave;
    try {
      // Start cosmetic reels before waiting for auth/network or doing synchronous demo work.
      // Only the existing server response may supply the eventual paid result.
      if (!previewBonus && !reduced) engine.current?.beginSpin(signal);
      const firstPaint = reduced ? Promise.resolve() : afterSlotPaint(signal);
      if (wallet.real) {
        const [round] = await Promise.all([wallet.play(bet), firstPaint]);
        if (signal.aborted) {
          engine.current?.cancelSpin();
          locked.current = false;
          return;
        }
        outcome = round.outcome;
        cost = round.bet;
        payout = round.payout;
        next = { ...saveRef.current, credits: round.balance };
      } else {
        await firstPaint;
        if (signal.aborted) {
          engine.current?.cancelSpin();
          locked.current = false;
          return;
        }
        outcome = wallet.config
          ? solaraWalletOutcome(wallet.config, demoRandom, previewBonus)
          : generateSession(demoRandom, previewBonus);
        cost = previewBonus ? 0 : bet;
        payout = Math.floor(bet * outcome.pay * 100) / 100;
        const record = {
          id: crypto.randomUUID(),
          at: new Date().toISOString(),
          bet,
          cost,
          payout,
          bonus: outcome.awardedFreeSpins > 0,
        };
        next = {
          ...saveRef.current,
          credits:
            Math.round((saveRef.current.credits - cost + payout) * 100) / 100,
          lastGrid: outcome.spins.at(-1)!.steps.at(-1)!.grid,
          records: [record, ...saveRef.current.records].slice(0, 20),
        };
        persist(next);
        setCredits(Math.round((next.credits - payout) * 100) / 100);
      }
    } catch (error) {
      engine.current?.cancelSpin();
      setPhase("idle");
      wallet.setError(
        error instanceof Error ? error.message : "RESULT_UNKNOWN_RETRY",
      );
      locked.current = false;
      setBusy(false);
      return;
    }
    const finalGrid = outcome.spins.at(-1)!.steps.at(-1)!.grid;
    let running = 0,
      bonusRunning = 0;
    try {
      for (let spinIndex = 0; spinIndex < outcome.spins.length; spinIndex++) {
        if (signal.aborted) return;
        const bonus = previewBonus || spinIndex > 0;
        if (bonus && (previewBonus ? spinIndex === 0 : spinIndex === 1)) {
          setPhase("bonus");
          setBonusOverlay(true);
          audio.current?.bonus();
          await delay(1300 * speed, signal);
          if (signal.aborted) return;
          setBonusOverlay(false);
        }
        setBonusIndex(
          bonus ? (previewBonus ? spinIndex + 1 : spinIndex) : null,
        );
        const spin = outcome.spins[spinIndex];
        setPhase("spinning");
        setWonCells([]);
        setStepWin(0);
        setMultiplier(bonus ? 2 : 1);
        audio.current?.spin();
        if (engine.current) {
          try {
            await engine.current.spin(
              spin.steps[0].grid,
              fast || reduced,
              signal,
              (r) => audio.current?.stop(r),
            );
          } catch {
            engine.current?.destroy();
            engine.current = null;
            setRenderer("fallback");
          }
        } else await delay(1050 * speed, signal);
        if (signal.aborted) return;
        setGrid(spin.steps[0].grid);
        for (let stepIndex = 0; stepIndex < spin.steps.length; stepIndex++) {
          if (signal.aborted) return;
          const step = spin.steps[stepIndex];
          setMultiplier(step.multiplier);
          if (!step.wins.length) break;
          const increment = Math.min(
            payout - running,
            Math.round(bet * step.pay * 100) / 100,
          );
          running = Math.min(
            payout,
            Math.round((running + increment) * 100) / 100,
          );
          setPhase("winning");
          setWonCells(step.cells);
          setStepWin(increment);
          setWin(running);
          if (bonus) {
            bonusRunning = Math.round((bonusRunning + increment) * 100) / 100;
            setBonusTotal(bonusRunning);
          }
          audio.current?.win(stepIndex);
          if (engine.current)
            await engine.current.celebrate(step.cells, fast || reduced, signal);
          else await delay(440 * speed, signal);
          if (signal.aborted) return;
          const upcoming = spin.steps[stepIndex + 1];
          if (upcoming) {
            setPhase("tumbling");
            if (engine.current)
              await engine.current.tumble(
                upcoming.grid,
                step.cells,
                fast || reduced,
                signal,
              );
            else await delay(440 * speed, signal);
            if (signal.aborted) return;
            setGrid(upcoming.grid);
            setWonCells([]);
          }
        }
        if (bonus) setBonusTotal(bonusRunning);
        if (outcome.spins.length > 1) await delay(180 * speed, signal);
      }
      if (signal.aborted) return;
      setWin(payout);
      if (!wallet.real) setCredits(next.credits);
      setPhase("settled");
      setStepWin(0);
      setAnnouncement(
        th
          ? `จบรอบ${wallet.real ? "กระเป๋าจริง" : "ทดลอง"} ใช้ ${money(cost)} เครดิต ได้รับ ${money(payout)} เครดิต ยอดคงเหลือ ${money(next.credits)}`
          : `${wallet.real ? "Wallet" : "Demo"} round complete. Cost ${money(cost)}, payout ${money(payout)}, balance ${money(next.credits)}.`,
      );
      if (payout >= bet * 10) {
        setShowBigWin(true);
        audio.current?.bonus();
      }
    } catch (error) {
      // A rendering/audio failure cannot undo an already-saved demo result.
      console.warn(
        "Solara playback interrupted; showing the saved result:",
        error,
      );
      if (!signal.aborted) {
        engine.current?.destroy();
        engine.current = null;
        setRenderer("fallback");
        setGrid(finalGrid);
        setWin(payout);
        if (!wallet.real) setCredits(next.credits);
        setPhase("settled");
        setStepWin(0);
        setWonCells([]);
        setAnnouncement(
          th
            ? "แสดงผลรอบทดลองที่บันทึกแล้วในโหมดกราฟิกสำรอง"
            : "Showing the saved demo result in compatibility graphics.",
        );
      }
    } finally {
      locked.current = false;
      if (!signal.aborted) {
        setBusy(false);
        setBonusOverlay(false);
        if (wallet.real) void wallet.reconcile();
      }
    }
  };

  const refill = () => {
    if (locked.current || wallet.real) return;
    const next = {
      ...saveRef.current,
      credits: Math.max(INITIAL_CREDITS, saveRef.current.credits),
    };
    persist(next);
    setCredits(next.credits);
    audio.current?.click();
  };
  const status =
    phase === "spinning"
      ? t("กำลังหมุนวงล้อ…", "THE RELICS ARE TURNING…")
      : phase === "tumbling"
        ? t("สัญลักษณ์ร่วง · ลุ้นต่อเนื่อง", "TUMBLING RELICS · ANOTHER CHANCE")
        : phase === "winning"
          ? t("สัญลักษณ์เชื่อมต่อกัน!", "THE RELICS ALIGN!")
          : phase === "settled"
            ? win > 0
              ? t("รางวัลรวมรอบล่าสุด", "LAST ROUND WIN")
              : t("รอบนี้ไม่พบชุดรางวัล", "NO WIN THIS ROUND")
            : t("ปลุกตำนานแห่งวิหารสุริยัน", "AWAKEN THE SUN TEMPLE");

  return (
    <div
      ref={root}
      className={`solara ${expanded ? "game-expanded" : ""} ${bonusIndex !== null ? "solara-bonus" : ""}`}
      data-solara-phase={phase}
    >
      {wallet.error && (
        <div
          className="absolute inset-x-3 bottom-3 z-40 rounded-lg border border-amber-400/40 bg-[#12252f] p-3 text-center text-xs text-amber-100"
          role="alert"
        >
          {wallet.error} ·{" "}
          {t(
            "หากผลยังไม่ชัดเจน กดหมุนเพื่อกู้ผลเดิม ไม่หักซ้ำ",
            "If the result is unknown, press spin to recover the same round without another charge.",
          )}
        </div>
      )}
      <SlotEntryGate wallet={wallet} title={t("วิหารสุริยัน", "Solara")} />
      <div className="solara-environment" aria-hidden="true" />
      <div className="solara-ambient" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
        <i />
        <i />
      </div>
      <div className="solara-topbar">
        <Link href="/games" className="solara-back">
          <ArrowLeft size={15} />
          <span>{t("เกมทั้งหมด", "All games")}</span>
        </Link>
        <span className="solara-demo-pill">
          <i />
          {wallet.real
            ? t("บัญชีจริง · กระเป๋าเว็บ", "SITE WALLET · REAL POINTS")
            : t("บัญชีทดลอง · ไม่ใช่เงินจริง", "DEMO · NO REAL MONEY")}
        </span>
        <div className="solara-top-actions">
          <button
            type="button"
            onClick={toggleSound}
            aria-label={t(
              sound ? "ปิดเสียง" : "เปิดเสียง",
              sound ? "Mute" : "Unmute",
            )}
            aria-pressed={sound}
          >
            {sound ? <Volume2 size={17} /> : <VolumeX size={17} />}
          </button>
          <button
            type="button"
            onClick={fullscreen}
            aria-label={
              expanded
                ? t("ออกจากเต็มหน้าจอ", "Exit fullscreen")
                : t("เต็มหน้าจอ", "Fullscreen")
            }
            aria-pressed={expanded}
          >
            <Maximize2 size={16} />
          </button>
          {/* Same locale switch, same corner, as the other three slots. */}
          <SlotLocaleSwitch compact />
        </div>
      </div>

      <div className="solara-layout">
        <aside className="solara-lore" aria-hidden="true">
          <div className="solara-eyebrow">A TCGBET ORIGINAL</div>
          <div className="solara-sun-glyph">✦</div>
          <div className="solara-lore-title">
            THE SUN
            <br />
            REMEMBERS.
          </div>
          <div className="solara-hairline" />
          <p>
            {t(
              "ใต้เงาวิหารโบราณ\nตำนานที่หลับใหล…\nกำลังรอให้คุณปลุกขึ้นอีกครั้ง",
              "Beneath the ancient canopy,\na forgotten legend\nwaits to be awakened.",
            )}
          </p>
          <div className="solara-lore-bottom">
            GOLDEN RELICS · ENDLESS MYSTERY
          </div>
        </aside>

        <section
          className="solara-cabinet"
          aria-label={t(
            "สล็อตทดลอง โซลารา วิหารสุริยัน",
            "Solara Sun Temple demo slot",
          )}
        >
          <header className="solara-brand">
            <div className="solara-brand-kicker">
              <span />
              TEMPLE OF THE SUN
              <span />
            </div>
            <h1>SOLARA</h1>
            <p>{t("วิหารสุริยัน", "THE LOST SANCTUARY")}</p>
          </header>
          <div className="solara-game-frame">
            <div className="solara-crown" aria-hidden="true">
              <span>◆</span>
              <i />
              <span>◆</span>
            </div>
            <div className="solara-ways">
              <span>
                {bonusIndex !== null ? t("ฟรีสปิน", "FREE SPINS") : "1,024"}
              </span>{" "}
              {bonusIndex !== null
                ? `${bonusIndex} / ${FREE_SPINS}`
                : t("วิธีชนะ", "WAYS TO WIN")}
            </div>
            <div className="solara-reel-surround">
              <i className="solara-corner tl" />
              <i className="solara-corner tr" />
              <i className="solara-corner bl" />
              <i className="solara-corner br" />
              <div
                className="solara-reel-stage"
                ref={stage}
                data-renderer={renderer}
                aria-label={t("วงล้อ 5 คอลัมน์ 4 แถว", "Five reels and four rows")}
              >
                <div ref={host} className="solara-pixi" />
                {renderer !== "webgl" && (
                  <div
                    className={`solara-fallback ${phase === "spinning" ? "is-spinning" : ""}`}
                    aria-hidden="true"
                  >
                    {grid.map((column, reel) => (
                      <div key={reel}>
                        {column.map((symbol, row) => (
                          <div
                            key={row}
                            className={
                              wonCells.includes(cellId(reel, row))
                                ? "is-winning"
                                : ""
                            }
                          >
                            <SymbolArt symbol={symbol} />
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
                {renderer === "loading" && (
                  <div className="solara-loader">
                    <div className="solara-loader-sun">✦</div>
                    <strong>SOLARA</strong>
                    <span>{t("กำลังเปิดประตูวิหาร", "OPENING THE SANCTUARY")}</span>
                    <div className="solara-progress">
                      <i style={{ width: `${Math.max(8, progress)}%` }} />
                    </div>
                    <small>{progress}%</small>
                  </div>
                )}
                {stepWin > 0 && phase === "winning" && (
                  <div
                    className="solara-floating-win"
                    aria-hidden="true"
                    key={`${bonusIndex}-${multiplier}-${win}`}
                  >
                    +{money(stepWin)}
                  </div>
                )}
                {bonusOverlay && (
                  <div className="solara-bonus-overlay">
                    <span>✦</span>
                    <small>{t("ประตูสุริยันเปิดแล้ว", "THE SANCTUARY OPENS")}</small>
                    <strong>{FREE_SPINS}</strong>
                    <b>FREE SPINS</b>
                    <p>
                      {t(
                        "ตัวคูณเริ่มต้น ×2 · ไม่มีรีทริกเกอร์",
                        "MULTIPLIERS START AT ×2 · NO RETRIGGERS",
                      )}
                    </p>
                  </div>
                )}
                {showBigWin && (
                  <button
                    type="button"
                    className="solara-big-win"
                    onClick={() => setShowBigWin(false)}
                    aria-label={t("ปิดหน้ารางวัล", "Dismiss win celebration")}
                  >
                    <span>✦</span>
                    <small>
                      {win >= bet * 50 ? "EPIC DISCOVERY" : "GOLDEN DISCOVERY"}
                    </small>
                    <strong>{money(win)}</strong>
                    <b>{t("เครดิตทดลอง", "DEMO CREDITS")}</b>
                    <em>{t("แตะเพื่อเล่นต่อ", "TAP TO CONTINUE")}</em>
                  </button>
                )}
              </div>
            </div>
            <div
              className="solara-multiplier-bar"
              aria-label={t("ลำดับตัวคูณ", "Cascade multipliers")}
            >
              {[1, 2, 3, 5].map((m, i) => (
                <div
                  key={m}
                  className={
                    multiplier === m * (bonusIndex !== null ? 2 : 1)
                      ? "active"
                      : ""
                  }
                >
                  <span>×{m * (bonusIndex !== null ? 2 : 1)}</span>
                  {i < 3 && <i>›</i>}
                </div>
              ))}
            </div>
            <div className="solara-message">
              <span>{status}</span>
              <strong data-solara-win>
                {win > 0 ? (
                  money(win)
                ) : (
                  <>
                    {t("สัญลักษณ์ร่วงต่อเนื่อง", "CASCADING RELICS")} <i>·</i>{" "}
                    {t("ตัวคูณสูงสุด", "UP TO")} ×{bonusIndex !== null ? 10 : 5}
                  </>
                )}
              </strong>
            </div>
          </div>

          <div className="solara-control-deck">
            <div className="solara-wallet-row">
              <div>
                <span>
                  {wallet.real
                    ? t("กระเป๋าเว็บ (พอยต์)", "SITE WALLET (POINTS)")
                    : t("เครดิตทดลอง", "DEMO BALANCE")}
                </span>
                <strong data-solara-credits>{money(displayCredits)}</strong>
              </div>
              <div className="solara-bet">
                <span>
                  {wallet.real
                    ? t("เดิมพัน (พอยต์)", "STAKE (POINTS)")
                    : t("เดิมพันทดลอง", "DEMO BET")}
                </span>
                <div>
                  <strong>{money(bet)}</strong>
                  <div className="solara-bet-arrows">
                    <button
                      type="button"
                      disabled={
                        busy ||
                        !!wallet.pending ||
                        betIndex === BETS.length - 1 ||
                        (wallet.real &&
                          BETS[betIndex + 1] > (wallet.config?.max_stake ?? 0))
                      }
                      onClick={() => {
                        setBetIndex((i) => Math.min(BETS.length - 1, i + 1));
                        audio.current?.click();
                      }}
                      aria-label={t("เพิ่มเดิมพัน", "Increase bet")}
                    >
                      <ChevronUp size={15} />
                    </button>
                    <button
                      type="button"
                      disabled={busy || !!wallet.pending || betIndex === 0}
                      onClick={() => {
                        setBetIndex((i) => Math.max(0, i - 1));
                        audio.current?.click();
                      }}
                      aria-label={t("ลดเดิมพัน", "Decrease bet")}
                    >
                      <ChevronDown size={15} />
                    </button>
                  </div>
                </div>
              </div>
            </div>
            <div className="solara-play-row">
              <button
                type="button"
                className={`solara-round-button ${fast ? "selected" : ""}`}
                disabled={busy}
                onClick={() => setFast((v) => !v)}
                aria-label={t("หมุนเร็ว", "Turbo speed")}
                aria-pressed={fast}
              >
                <Zap size={20} />
                <span>{t("หมุนเร็ว", "TURBO")}</span>
              </button>
              <button
                type="button"
                className="solara-bonus-button"
                disabled={busy || renderer === "loading" || wallet.real}
                onClick={() => setModal("bonus")}
              >
                <span>✦</span>
                <b>{t("ชมโบนัส", "BONUS")}</b>
                <small>{t("ทดลองฟรีสปิน", "FREE SPIN PREVIEW")}</small>
              </button>
              <button
                type="button"
                className={`solara-spin ${busy ? "is-busy" : ""}`}
                onClick={() => void play()}
                disabled={
                  !hydrated ||
                  busy ||
                  !wallet.selected ||
                  renderer === "loading" ||
                  (!wallet.pending &&
                    (displayCredits < bet || (wallet.real && !paidReady)))
                }
                aria-label={t("หมุนวงล้อ", "Spin reels")}
              >
                <RotateCcw size={43} strokeWidth={2.4} />
                <span>
                  {busy
                    ? bonusIndex !== null
                      ? `${bonusIndex}/${FREE_SPINS}`
                      : "…"
                    : t("หมุน", "SPIN")}
                </span>
              </button>
              <button
                type="button"
                className="solara-round-button"
                onClick={() => setModal("history")}
                disabled={busy}
                aria-label={
                  wallet.real
                    ? t("ประวัติกระเป๋าเว็บ", "Wallet history")
                    : t("ประวัติทดลอง", "Demo history")
                }
              >
                <History size={20} />
                <span>{t("ประวัติ", "HISTORY")}</span>
              </button>
              <button
                type="button"
                className="solara-round-button"
                onClick={() => setModal("rules")}
                disabled={busy}
                aria-label={t("กติกาและตารางจ่าย", "Rules and paytable")}
              >
                <Info size={20} />
                <span>{t("กติกา", "RULES")}</span>
              </button>
            </div>
            <div className="solara-deck-bottom">
              <button type="button" onClick={toggleMusic} aria-pressed={music}>
                <Music2 size={12} />
                {music ? t("เพลงเปิด", "MUSIC ON") : t("เพลงปิด", "MUSIC OFF")}
              </button>
              <span>
                {bonusIndex !== null
                  ? `${t("รางวัลสะสม", "BONUS TOTAL")} ${money(bonusTotal)}`
                  : t("ต้นฉบับโดย TCGBet", "AN ORIGINAL BY TCGBET")}
              </span>
              <button
                type="button"
                disabled={busy || wallet.real}
                onClick={refill}
              >
                <RotateCcw size={11} />
                {t("เติมเครดิต", "REFILL")}
              </button>
            </div>
          </div>
          <p className="solara-demo-note">
            {t(
              wallet.real
                ? "บัญชีจริง · เซิร์ฟเวอร์ตัดและจ่ายพอยต์เต็มจำนวน"
                : "บัญชีทดลอง · เครดิตไม่มีมูลค่า · ไม่หักยอดบัญชีจริง",
              wallet.real
                ? "SITE WALLET · SERVER-SETTLED WHOLE POINTS"
                : "DEMO · NO CASH VALUE · REAL BALANCE UNTOUCHED",
            )}
          </p>
          {!wallet.real && credits < bet && !busy && (
            <button
              className="solara-refill-notice"
              type="button"
              disabled={busy || wallet.real}
              onClick={refill}
            >
              {t(
                "เครดิตไม่พอ · เติมเครดิตฟรีเพื่อเล่นต่อ",
                "Not enough demo credits · refill for free",
              )}
            </button>
          )}
          {storageError && (
            <p className="solara-warning">
              {t(
                "บันทึกในอุปกรณ์ไม่ได้ ปิดหน้านี้แล้วเครดิตทดลองอาจไม่ถูกเก็บ",
                "Device storage is unavailable. Demo progress may not persist.",
              )}
            </p>
          )}
          {renderer === "fallback" && (
            <p className="solara-warning">
              {t(
                "ใช้โหมดกราฟิกสำรอง · ผลเกมและตารางจ่ายเหมือนเดิม",
                "Compatibility graphics · identical game rules and outcomes",
              )}
            </p>
          )}
        </section>

        <aside className="solara-features">
          <div className="solara-feature">
            <SymbolArt symbol="wild" />
            <div>
              <span>THE GOLDEN SUN</span>
              <h2>{t("พลังแห่งสุริยัน", "THE SUN AWAKENS")}</h2>
              <p>
                {t(
                  "WILD แทนสัญลักษณ์ทั่วไป\nบนวงล้อที่ 2–4",
                  "WILD substitutes for regular\nsymbols on reels 2–4.",
                )}
              </p>
            </div>
          </div>
          <div className="solara-feature">
            <SymbolArt symbol="scatter" />
            <div>
              <span>THE LOST SANCTUARY</span>
              <h2>{t("ประตูสู่ตำนาน", "UNLOCK THE TEMPLE")}</h2>
              <p>
                {t(
                  "SCATTER 3 ตัวขึ้นไป\nรับฟรีสปิน 8 ครั้ง",
                  "3+ SCATTERS award\n8 free spins.",
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="solara-side-rules"
            onClick={() => setModal("rules")}
          >
            {t("สำรวจวิธีเล่น", "EXPLORE THE RULES")} <span>↗</span>
          </button>
          <div className="solara-side-footer">
            <span>01 / THE SUN TEMPLE</span>
            <p>
              {t(
                "งานภาพต้นฉบับ · เอนจิน PixiJS",
                "ORIGINAL ARTWORK · POWERED BY PIXIJS",
              )}
            </p>
          </div>
        </aside>
      </div>
      <div
        className="sr-only"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {announcement}
      </div>
      <div
        className="sr-only"
        aria-label={t("สัญลักษณ์บนกระดาน", "Current reel symbols")}
      >
        {grid.map((column, r) => (
          <p key={r}>
            {t("วงล้อ", "Reel")} {r + 1}:{" "}
            {column.map((s) => SYMBOL_NAMES[s][th ? 0 : 1]).join(", ")}
          </p>
        ))}
      </div>

      <dialog
        className="solara-dialog"
        ref={dialog}
        onCancel={() => setModal(null)}
        onClick={(e) => {
          if (e.target === e.currentTarget) setModal(null);
        }}
        aria-labelledby="solara-dialog-title"
      >
        <div className="solara-dialog-inner">
          <button
            className="solara-dialog-close"
            type="button"
            onClick={() => setModal(null)}
            aria-label={t("ปิดหน้าต่าง", "Close dialog")}
          >
            <X size={20} />
          </button>
          <div className="solara-eyebrow">SOLARA · TEMPLE OF THE SUN</div>
          <h2 id="solara-dialog-title">
            {modal === "rules"
              ? t("กติกาและตารางจ่าย", "Rules & paytable")
              : modal === "history"
                ? t("ประวัติรอบทดลอง", "Demo round history")
                : t("สำรวจห้องแห่งสุริยัน", "Enter the sun chamber")}
          </h2>
          {modal === "rules" && (
            <>
              <p>
                {t(
                  "5 วงล้อ × 4 แถว · 1,024 วิธีชนะ จับคู่สัญลักษณ์เดียวกันอย่างน้อย 3 วงล้อติดกัน เริ่มจากซ้ายสุด รางวัลคิดต่อวิธีและรวมทุกชุดที่ชนะ",
                  "5 reels × 4 rows · 1,024 ways. Match the same symbol on 3 or more consecutive reels from the left. Every matching way pays; simultaneous wins are added.",
                )}
              </p>
              <div className="solara-paytable">
                <div className="solara-paytable-head">
                  <span>{t("สัญลักษณ์", "Symbol")}</span>
                  <span>3</span>
                  <span>4</span>
                  <span>5</span>
                </div>
                {PAYING.map((symbol) => (
                  <div key={symbol}>
                    <span>
                      <SymbolArt symbol={symbol} />
                      <b>{SYMBOL_NAMES[symbol][th ? 0 : 1]}</b>
                    </span>
                    {PAYTABLE[symbol].map((pay, i) => (
                      <span key={i}>
                        ×
                        {Number(
                          (
                            pay *
                            ((wallet.config?.payout_percent ?? 100) / 100)
                          ).toFixed(8),
                        )}
                      </span>
                    ))}
                  </div>
                ))}
              </div>
              <p className="solara-table-note">
                {t(
                  "ตัวเลขคูณเดิมพันต่อวิธี ก่อนคูณด้วยตัวคูณการร่วง",
                  "Values multiply the round bet per winning way, before cascade multipliers.",
                )}
              </p>
              <ul>
                <li>
                  {t(
                    "WILD อยู่เฉพาะวงล้อ 2–4 แทนสัญลักษณ์ทั่วไป ไม่แทน SCATTER",
                    "WILD appears on reels 2–4 and replaces regular symbols, not SCATTER.",
                  )}
                </li>
                <li>
                  {t(
                    `สัญลักษณ์ที่ชนะหายไปและมีสัญลักษณ์ใหม่ร่วงลงมา สูงสุด ${MAX_CASCADES} ชุดต่อสปิน ตัวคูณ ×1 / ×2 / ×3 / ×5`,
                    `Winning symbols disappear and refill, up to ${MAX_CASCADES} evaluations per spin. Multipliers: ×1 / ×2 / ×3 / ×5.`,
                  )}
                </li>
                <li>
                  {t(
                    `SCATTER อย่างน้อย 3 ตัวที่ปรากฏพร้อมกันในกระดานใดของสปินปกติ ให้ฟรีสปิน ${FREE_SPINS} ครั้ง เพียงครั้งเดียว`,
                    `3+ simultaneous SCATTERS on any base-spin cascade award ${FREE_SPINS} free spins once.`,
                  )}
                </li>
                <li>
                  {t(
                    "ฟรีสปินใช้ตัวคูณ ×2 / ×4 / ×6 / ×10 ไม่ให้ฟรีสปินซ้ำ",
                    "Free spins use ×2 / ×4 / ×6 / ×10. No retriggers.",
                  )}
                </li>
                <li>
                  {t(
                    `รางวัลรวมต่อรอบรวมโบนัสไม่เกิน ${MAX_SESSION_MULTIPLIER.toLocaleString()} เท่าของเดิมพัน ปัดลงเป็นเครดิต 2 ตำแหน่งเมื่อจบรอบ`,
                    `Total payout including bonus is capped at ${MAX_SESSION_MULTIPLIER.toLocaleString()}× bet, rounded down to 2 decimals at settlement.`,
                  )}
                </li>
              </ul>
              <div className="solara-disclaimer">
                {t(
                  "เกมนี้เป็นต้นแบบทดลอง ไม่ใช่เกมเงินจริง ไม่มีการรับรอง RNG หรือ RTP และไม่มีการหักหรือเพิ่มยอดเงินจริง",
                  "This is a demo prototype, not a real-money game. No certified RNG or RTP claim. Real balances are never debited or credited.",
                )}
              </div>
            </>
          )}
          {modal === "history" && (
            <>
              <p>
                {t(
                  wallet.real
                    ? "30 รอบล่าสุด · บัญชีจริง บันทึกบนเซิร์ฟเวอร์"
                    : "บันทึกเฉพาะ 20 รอบล่าสุดในเบราว์เซอร์นี้ เครดิตทดลองเท่านั้น",
                  wallet.real
                    ? "Latest 30 server-settled wallet rounds"
                    : "The latest 20 rounds in this browser only. Demo credits have no cash value.",
                )}
              </p>
              {records.length === 0 ? (
                <div className="solara-empty">
                  {t(
                    "ยังไม่มีรอบทดลอง เริ่มสำรวจวิหารได้เลย",
                    "No demo rounds yet. Your journey begins here.",
                  )}
                </div>
              ) : (
                <div className="solara-history">
                  {records.map((record) => (
                    <div key={record.id}>
                      <span>
                        {new Date(record.at).toLocaleTimeString(
                          th ? "th-TH" : "en-GB",
                          { hour: "2-digit", minute: "2-digit" },
                        )}
                        <small>
                          {record.cost === 0
                            ? t("ชมโบนัสฟรี", "BONUS PREVIEW")
                            : `${t("ใช้", "Cost")} ${money(record.cost)}`}
                          {record.bonus && record.cost > 0 ? " · FS" : ""}
                        </small>
                      </span>
                      <strong>
                        {money(record.payout)}
                        <small>{t("เครดิตที่ได้รับ", "CREDITS AWARDED")}</small>
                      </strong>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
          {modal === "bonus" && (
            <>
              <div className="solara-preview-art">
                <SymbolArt symbol="scatter" />
              </div>
              <p>
                {t(
                  "ทดลองชมฟรีสปิน 8 ครั้ง ตัวคูณเริ่มต้น ×2 โดยไม่หักเครดิตทดลอง ผลรอบนี้แยกบันทึกว่าเป็นการชมโบนัส และไม่แสดงถึงโอกาสเกิดโบนัสในการหมุนปกติ",
                  "Preview 8 free spins starting at ×2, at no demo-credit cost. This is recorded as a bonus preview, not a representation of the natural bonus frequency.",
                )}
              </p>
              <button
                className="solara-dialog-primary"
                type="button"
                disabled={busy || wallet.real}
                onClick={() => void play(true)}
              >
                {t("เริ่มชมฟรีสปิน", "START FREE SPIN PREVIEW")}
              </button>
              <small className="solara-table-note">
                {t(
                  "เครดิตทดลองเท่านั้น · ไม่มีมูลค่าเงินจริง",
                  "DEMO ONLY · NO CASH VALUE",
                )}
              </small>
            </>
          )}
        </div>
      </dialog>
    </div>
  );
}
