"use client";
import Link from "next/link";
import { afterSlotPaint } from "../slot-paint";
import { useRouter } from "next/navigation";
import { AztecPanels, type AztecPanel } from "./aztec-panels";
import { betChoices } from "@/lib/aztec-ui";
import { SlotLocaleSwitch } from "@/components/slot/slot-shell";
import { SlotEntryGate } from "@/components/games/slot-entry-gate";
import { useAztecWallet } from "@/lib/use-aztec-wallet";
import { WALLET_BETS, walletOutcome } from "@/lib/aztec-wallet";
import { useSoundEnabled } from "@/lib/use-sound-enabled";
import { isSoundEnabled, setSoundEnabled } from "@/lib/sound";
import { useGameFullscreen } from "@/lib/use-game-fullscreen";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Coins,
  Info,
  Maximize2,
  Minimize2,
  Menu,
  Minus,
  Plus,
  RotateCw,
  UserRound,
  Volume2,
  VolumeX,
  Zap,
} from "lucide-react";
import "@fontsource/noto-sans-thai/thai-400.css";
import "@fontsource/noto-sans-thai/thai-600.css";
import { useI18n } from "@/lib/i18n";
import { useBodyScrollLock } from "@/components/ui";
import {
  INITIAL,
  NAMES,
  SAVE_KEY,
  all,
  amount,
  attract,
  generateSession,
  parseSave,
  ways,
  type Bet,
  type Board,
  type RecordEntry,
  type Save,
  type SymbolId,
} from "@/lib/aztec";
import { SolaraAudio } from "../solara/audio";
import type { AztecRenderer } from "./renderer";
import "./aztec.css";
type Modal = AztecPanel;
const media = "/games/aztec/media/";
const money = (n: number) =>
  n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const PAINT: Record<SymbolId, string> = {
  gold: "#e9a323",
  mask: "#db503b",
  bird: "#d449a0",
  serpent: "#7852bc",
  jade: "#65a447",
  flower: "#509bc5",
  A: "#d98b48",
  K: "#b469ab",
  Q: "#9b8ad0",
  J: "#6b9fcc",
  "10": "#91ae54",
  wild: "#ffd24f",
  scatter: "#e0a02e",
};

function WinCount({ value }: { value: number }) {
  const node = useRef<HTMLElement>(null);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / 1800);
      if (node.current)
        node.current.textContent = money(value * (1 - (1 - p) ** 3));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <strong ref={node}>{money(value)}</strong>;
}
function Art({
  name,
  className = "",
  priority = false,
}: {
  name: string;
  className?: string;
  priority?: boolean;
}) {
  return (
    <Image
      unoptimized
      src={`${media}${name}.webp`}
      width={320}
      height={320}
      alt=""
      draggable={false}
      className={className}
      loading={priority ? "eager" : "lazy"}
    />
  );
}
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
function Fallback({
  board,
  winning,
  spinning,
}: {
  board: Board;
  winning: number[];
  spinning: boolean;
}) {
  const tile = (t: Board["columns"][number][number]) => (
    <div
      key={t.id}
      className={`aztec-dom-tile ${t.height > 1 ? "silver-frame" : ""} ${t.gold ? "gold-frame" : ""} ${winning.includes(t.id) ? "winning" : ""}`}
      style={{
        flex: t.height,
        backgroundColor: PAINT[t.symbol],
      }}
    >
      <i
        className="aztec-dom-texture"
        style={{
          backgroundImage: `url(${media}block${Math.min(t.height, 4)}.webp)`,
        }}
      />
      <Art name={t.symbol} />
    </div>
  );
  return (
    <div
      className={`aztec-fallback ${spinning ? "spinning" : ""}`}
      aria-hidden="true"
    >
      <div className="aztec-dom-top">
        {board.top.map((t, r) => (
          <div key={r}>{t && tile(t)}</div>
        ))}
      </div>
      <div className="aztec-dom-main">
        {board.columns.map((col, r) => (
          <div key={r}>{col.map(tile)}</div>
        ))}
      </div>
    </div>
  );
}
export function AztecGame() {
  const router = useRouter();
  const [autoRemaining, setAutoRemaining] = useState(0);
  const autoRef = useRef(0);
  const stopAuto = () => {
    autoRef.current = 0;
    setAutoRemaining(0);
  };
  const { lang } = useI18n(),
    th = lang === "th",
    t = (a: string, b: string) => (th ? a : b);
  const root = useRef<HTMLDivElement>(null),
    host = useRef<HTMLDivElement>(null),
    dialog = useRef<HTMLDialogElement>(null),
    engine = useRef<AztecRenderer | null>(null),
    audio = useRef<SolaraAudio | null>(null),
    abort = useRef<AbortController | null>(null),
    locked = useRef(false),
    saveRef = useRef<Save>(parseSave(null));
  const [assets, setAssets] = useState<"loading" | "ready" | "missing">(
      "loading",
    ),
    [progress, setProgress] = useState(0),
    [renderer, setRenderer] = useState<"loading" | "webgl" | "fallback">(
      "loading",
    );
  const [board, setBoard] = useState<Board>(() => attract()),
    [save, setSave] = useState<Save>(() => parseSave(null)),
    [credits, setCredits] = useState(INITIAL),
    [storageError, setStorageError] = useState(false),
    [hydrated, setHydrated] = useState(false);
  const [bet, setBet] = useState<Bet>({ coin: 0.3, level: 2 }),
    [draft, setDraft] = useState<Bet>({ coin: 0.3, level: 2 }),
    [modal, setModal] = useState<Modal>(null),
    [busy, setBusy] = useState(false),
    [phase, setPhase] = useState("idle"),
    [fast, setFast] = useState(false),
    [music, setMusic] = useState(false);
  const [winning, setWinning] = useState<number[]>([]),
    [multiplier, setMultiplier] = useState(1),
    [roundWin, setRoundWin] = useState(0),
    [increment, setIncrement] = useState(0),
    [bonus, setBonus] = useState<{ index: number; total: number } | null>(null),
    [bonusIntro, setBonusIntro] = useState(false),
    [bigWin, setBigWin] = useState(false),
    [announcement, setAnnouncement] = useState("");
  const wager = amount(bet);
  const wallet = useAztecWallet();
  const entered = wallet.selected;
  const displayCredits = wallet.real ? wallet.balance : credits;
  const records = wallet.real
    ? wallet.history.map((r) => ({
        id: r.id,
        at: r.at,
        bet: r.bet,
        cost: r.bet,
        payout: r.payout,
        bonus: r.outcome.freeSpins,
        preview: false,
      }))
    : save.records;
  const paidReady =
    !!wallet.config?.enabled &&
    wallet.selected &&
    WALLET_BETS.includes(wager) &&
    wager <= wallet.config.max_stake;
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
    let cancelled = false;
    const controller = new AbortController();
    let done = 0;
    void fetch(`${media}manifest.json`, { signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw new Error("No local media");
        return r.json();
      })
      .then(async () => {
        const files = [
          "background",
          "portrait",
          "logo",
          "character",
          "header",
          "chassis",
          "controls",
          "left-corner",
          "right-corner",
          "gold",
          "mask",
          "bird",
          "serpent",
          "jade",
          "flower",
          "A",
          "K",
          "Q",
          "J",
          "10",
          "wild",
          "scatter",
          "block1",
          "block2",
          "block3",
          "frame",
        ];
        await Promise.all(
          files.map(
            (name) =>
              new Promise<void>((resolve, reject) => {
                const image = new window.Image();
                image.onload = () => {
                  if (!cancelled)
                    setProgress(Math.round((++done / files.length) * 100));
                  resolve();
                };
                image.onerror = () => reject(new Error(`Missing ${name}`));
                image.src = `${media}${name}.webp`;
              }),
          ),
        );
        if (!cancelled) setAssets("ready");
      })
      .catch(() => {
        if (!cancelled) setAssets("missing");
      });
    let stored: Save;
    try {
      stored = parseSave(localStorage.getItem(SAVE_KEY));
    } catch {
      stored = parseSave(null);
    }
    saveRef.current = stored;
    void Promise.resolve().then(() => {
      if (!cancelled) {
        setSave(stored);
        setCredits(stored.credits);
        setHydrated(true);
      }
    });
    audio.current = new SolaraAudio();
    audio.current.setEnabled(isSoundEnabled());
    return () => {
      cancelled = true;
      controller.abort();
      abort.current?.abort();
      audio.current?.destroy();
      audio.current = null;
    };
  }, []);
  useEffect(() => {
    if (!entered || assets !== "ready") return;
    let cancelled = false,
      expired = false;
    const timeout = setTimeout(() => {
      expired = true;
      if (!cancelled) setRenderer("fallback");
    }, 15000);
    void import("./renderer")
      .then(async ({ AztecRenderer: Renderer }) => {
        if (cancelled || !host.current) return;
        const instance = await Renderer.create(host.current, () => {});
        if (cancelled || expired) {
          instance.destroy();
          return;
        }
        engine.current = instance;
        instance.setBoard(attract());
        clearTimeout(timeout);
        setRenderer("webgl");
      })
      .catch(() => {
        clearTimeout(timeout);
        if (!cancelled) setRenderer("fallback");
      });
    return () => {
      cancelled = true;
      clearTimeout(timeout);
      engine.current?.destroy();
      engine.current = null;
    };
  }, [entered, assets]);
  useEffect(() => {
    if (!dialog.current) return;
    if (modal && !dialog.current.open) dialog.current.showModal();
    if (!modal && dialog.current.open) dialog.current.close();
  }, [modal]);
  useEffect(() => {
    const sync = () => {
      if (document.hidden) audio.current?.stopMusic();
      else if (sound && music) audio.current?.startMusic();
    };
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, [sound, music]);
  const persist = (next: Save) => {
    saveRef.current = next;
    setSave(next);
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(next));
    } catch {
      setStorageError(true);
    }
  };
  const openBet = () => {
    if (locked.current || !!wallet.pending || autoRef.current > 0) return;
    setDraft(bet);
    setModal("bet");
  };
  const toggleSound = async () => {
    await audio.current?.unlock();
    const on = !sound;
    setSound(on);
    audio.current?.setEnabled(on);
    if (on && music) audio.current?.startMusic();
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

  const refill = () => {
    if (locked.current || wallet.real || autoRef.current) return;
    const next = {
      ...saveRef.current,
      credits: Math.max(INITIAL, saveRef.current.credits),
    };
    persist(next);
    setCredits(next.credits);
  };
  const changeBet = (direction: number) => {
    if (locked.current || !!wallet.pending || autoRef.current > 0) return;
    const list = betChoices(wallet.real, wallet.config?.max_stake ?? 0);
    const unique = list.filter(
      (b, i) => i === 0 || amount(b) !== amount(list[i - 1]),
    );
    const index = unique.findIndex((b) => amount(b) === wager);
    const next =
      unique[Math.max(0, Math.min(unique.length - 1, index + direction))];
    if (next) setBet(next);
  };
  const play = async (preview = false) => {
    if (
      locked.current ||
      !hydrated ||
      renderer === "loading" ||
      (!preview && !wallet.pending && displayCredits < wager) ||
      (wallet.real && (preview || (!wallet.pending && !paidReady)))
    )
      return;
    locked.current = true;
    // Unlock within the spin gesture; optional audio must never block a settled wallet result.
    if (sound || music) void audio.current?.unlock();
    setBusy(true);
    setPhase("spinning");
    setModal(null);
    setBigWin(false);
    setRoundWin(0);
    setIncrement(0);
    setBonus(null);
    setWinning([]);
    const controller = new AbortController();
    abort.current?.abort();
    abort.current = controller;
    const signal = controller.signal;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches,
      speed = reduced ? 0.08 : fast ? 0.4 : 1;
    let outcome: ReturnType<typeof generateSession>,
      cost: number,
      payout: number;
    let next: Save;
    try {
      // Start cosmetic reels before waiting for auth/network or doing synchronous demo work.
      // Only the existing server response may supply the eventual paid result.
      if (!preview && !reduced) engine.current?.beginSpin(signal);
      const firstPaint = reduced ? Promise.resolve() : afterSlotPaint(signal);
      if (wallet.real) {
        const [round] = await Promise.all([wallet.play(wager), firstPaint]);
        if (signal.aborted) {
          engine.current?.cancelSpin();
          locked.current = false;
          return;
        }
        outcome = round.outcome;
        cost = round.bet;
        payout = round.payout;
        next = { version: 1, credits: round.balance, records: [] };
      } else {
        await firstPaint;
        if (signal.aborted) {
          engine.current?.cancelSpin();
          locked.current = false;
          return;
        }
        outcome = wallet.config
          ? walletOutcome(wallet.config, undefined, preview)
          : generateSession(undefined, preview);
        cost = preview ? 0 : wager;
        payout = Math.floor((wager * outcome.pay + 1e-9) * 100) / 100;
        const record: RecordEntry = {
          id: crypto.randomUUID(),
          at: new Date().toISOString(),
          bet: wager,
          cost,
          payout,
          bonus: outcome.freeSpins,
          preview,
        };
        next = {
          version: 1,
          credits:
            Math.round((saveRef.current.credits - cost + payout) * 100) / 100,
          records: [record, ...saveRef.current.records].slice(0, 30),
        };
        persist(next);
        setCredits(Math.round((next.credits - payout) * 100) / 100);
      }
    } catch (error) {
      engine.current?.cancelSpin();
      setPhase("idle");
      stopAuto();
      wallet.setError(
        error instanceof Error ? error.message : "RESULT_UNKNOWN_RETRY",
      );
      locked.current = false;
      setBusy(false);
      return;
    }
    const playedWager = wallet.real ? cost : wager;
    const finalBoard = outcome.spins.at(-1)!.steps.at(-1)!.board;
    let paid = 0;
    try {
      for (let spinIndex = 0; spinIndex < outcome.spins.length; spinIndex++) {
        if (signal.aborted) return;
        const isBonus = preview || spinIndex > 0;
        setBonus(
          isBonus
            ? {
                index: preview ? spinIndex + 1 : spinIndex,
                total: outcome.freeSpins,
              }
            : null,
        );
        if (isBonus && (preview ? spinIndex === 0 : spinIndex === 1)) {
          setBonusIntro(true);
          audio.current?.bonus();
          await delay(1300 * speed, signal);
          if (signal.aborted) return;
          setBonusIntro(false);
        }

        setMultiplier(isBonus ? 2 : 1);
        setWinning([]);
        setIncrement(0);
        setPhase("spinning");
        audio.current?.spin();
        const spin = outcome.spins[spinIndex];
        if (engine.current)
          await engine.current.spin(
            spin.steps[0].board,
            fast,
            reduced,
            signal,
            (r) => audio.current?.stop(r),
          );
        else await delay(1050 * speed, signal);
        if (signal.aborted) return;
        setBoard(spin.steps[0].board);
        for (let stepIndex = 0; stepIndex < spin.steps.length; stepIndex++) {
          const step = spin.steps[stepIndex];
          setMultiplier(step.multiplier);
          if (!step.wins.length) break;
          const award = Math.max(
            0,
            Math.min(
              payout - paid,
              Math.round(playedWager * step.pay * 100) / 100,
            ),
          );
          paid = Math.min(payout, Math.round((paid + award) * 100) / 100);
          const ids = [...new Set(step.wins.flatMap((w) => w.ids))];
          setPhase("winning");
          setWinning(ids);
          setRoundWin(paid);
          setIncrement(award);
          audio.current?.win(stepIndex);
          if (engine.current)
            await engine.current.win(
              ids,
              reduced ? 70 : fast ? 210 : 440,
              signal,
            );
          else await delay(440 * speed, signal);
          if (signal.aborted) return;
          const upcoming = spin.steps[stepIndex + 1];
          if (upcoming) {
            setPhase("tumbling");
            if (engine.current)
              await engine.current.tumble(
                upcoming.board,
                step.removed,
                step.transformed,
                reduced ? 90 : fast ? 240 : 440,
                signal,
              );
            else await delay(440 * speed, signal);
            if (signal.aborted) return;
            setBoard(upcoming.board);
            setWinning([]);
          }
        }
        if (outcome.spins.length > 1) await delay(160 * speed, signal);
      }
      if (signal.aborted) return;
      setPhase("settled");
      if (!wallet.real) setCredits(next.credits);
      setRoundWin(payout);
      setIncrement(0);
      if (payout >= playedWager * 10) {
        setBigWin(true);
        audio.current?.bonus();
      }
      setAnnouncement(
        t(
          `จบรอบ${wallet.real ? "กระเป๋าเว็บ" : "ทดลอง"} ใช้ ${money(cost)} ได้รับ ${money(payout)} คงเหลือ ${money(next.credits)} เครดิต`,
          `${wallet.real ? "Wallet round" : "Demo"} complete. Cost ${money(cost)}, payout ${money(payout)}, balance ${money(next.credits)}.`,
        ),
      );
    } catch (error) {
      console.warn("Independent demo playback interrupted", error);
      if (!signal.aborted) {
        engine.current?.destroy();
        engine.current = null;
        setRenderer("fallback");
        setBoard(finalBoard);
        if (!wallet.real) setCredits(next.credits);
        setRoundWin(payout);
        setPhase("settled");
        setIncrement(0);
        setAnnouncement(
          t(
            "แสดงผลทดลองที่บันทึกแล้วในโหมดกราฟิกสำรอง",
            "Showing the saved demo result in compatibility mode.",
          ),
        );
      }
    } finally {
      locked.current = false;
      if (!signal.aborted) {
        setBusy(false);
        setBonusIntro(false);
        if (wallet.real) void wallet.reconcile();
      }
    }
  };
  const status =
    phase === "winning"
      ? `+${money(increment)}`
      : phase === "tumbling"
        ? t(
            "สัญลักษณ์ร่วง · ตัวกรอบทองเปลี่ยนเป็น WILD",
            "TUMBLE · GOLD FRAMES BECOME WILD",
          )
        : phase === "spinning"
          ? t("กำลังหมุน…", "SPINNING…")
          : phase === "settled"
            ? roundWin > 0
              ? `${t("รางวัลรวม", "TOTAL WIN")} ${money(roundWin)}`
              : t("ไม่พบชุดรางวัลในรอบนี้", "NO WIN THIS ROUND")
            : t(
                "สูงสุด 32,400 วิธี · ระบบอิสระเขียนใหม่",
                "UP TO 32,400 WAYS · INDEPENDENT GAME",
              );
  // Always execute the newest render's play closure; settlement still uses its existing lock.
  const playRef = useRef(play);
  useEffect(() => {
    playRef.current = play;
  });
  useEffect(() => {
    if (!autoRemaining || busy) return;
    const timer = setTimeout(() => {
      if (
        wallet.real ||
        !!wallet.pending ||
        displayCredits < wager ||
        document.hidden ||
        modal
      ) {
        autoRef.current = 0;
        setAutoRemaining(0);
        return;
      }
      if (!autoRef.current || locked.current) return;
      autoRef.current -= 1;
      setAutoRemaining(autoRef.current);
      void playRef.current();
    }, 600);
    return () => clearTimeout(timer);
  }, [
    autoRemaining,
    busy,
    wallet.real,
    wallet.pending,
    displayCredits,
    wager,
    modal,
  ]);
  useEffect(() => {
    const hidden = () => {
      if (document.hidden) {
        autoRef.current = 0;
        setAutoRemaining(0);
      }
    };
    document.addEventListener("visibilitychange", hidden);
    return () => document.removeEventListener("visibilitychange", hidden);
  }, []);
  const openPanel = (panel: AztecPanel) => {
    stopAuto();
    setModal(panel);
  };
  return (
    <div
      ref={root}
      className={`aztec-root ${expanded ? "game-expanded" : ""} ${bonus ? "aztec-bonus" : ""}`}
      data-aztec-phase={phase}
    >
      {assets === "ready" && (
        <SlotEntryGate wallet={wallet} title={t("สมบัติแห่งแอซเทก", "Treasures of Aztec")} />
      )}
      <div className="aztec-environment" aria-hidden="true" />
      <div className="aztec-exterior-tools">
        <button
          type="button"
          onClick={() => openPanel("exit")}
          aria-label={t("กลับหน้าเกม", "Back to games")}
        >
          <ArrowLeft size={18} />
        </button>
        <span>
          {t(
            "ระบบอิสระ · ทดลอง / กระเป๋าเว็บ",
            "INDEPENDENT GAME · DEMO / SITE WALLET",
          )}
        </span>
        <button
          onClick={fullscreen}
          type="button"
          aria-label={
            expanded
              ? t("ออกจากเต็มหน้าจอ", "Exit fullscreen")
              : t("เต็มหน้าจอ", "Fullscreen")
          }
          aria-pressed={expanded}
        >
          {expanded ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
        </button>
        {/* Same locale switch, same corner, as the other three slots. */}
        <SlotLocaleSwitch compact />
      </div>
      <section
        className="aztec-machine"
        aria-label={t("สมบัติแห่งแอซเทก — ระบบอิสระ", "Treasures of Aztec — independent game")}
      >
        <h1 className="sr-only">
          {t("สมบัติแห่งแอซเทก", "Treasures of Aztec")} —{" "}
          {t("ต้นแบบทดลองอิสระ", "Independent demo prototype")}
        </h1>
        <div className="aztec-local-badge">
          {t(
            wallet.real
              ? "กระเป๋าเว็บ · ไม่ใช่เกมทางการของ PG"
              : "ทดลองเท่านั้น · ไม่ใช่เกมทางการของ PG",
            wallet.real
              ? "SITE WALLET · NOT AN OFFICIAL PG GAME"
              : "DEMO ONLY · NOT AN OFFICIAL PG GAME",
          )}
        </div>
        <div className="aztec-header">
          <strong data-aztec-ways>
            {ways(board).toLocaleString()} {t("วิธี", "WAYS")}
          </strong>
        </div>
        <div
          className="aztec-board"
          data-aztec-renderer={renderer}
          aria-label={t(
            "6 วงล้อ พร้อมแถวด้านบน 4 ช่อง",
            "Six reels and four top-row cells",
          )}
        >
          <div ref={host} className="aztec-canvas" />
          {renderer !== "webgl" && (
            <Fallback
              board={board}
              winning={winning}
              spinning={phase === "spinning"}
            />
          )}
          <Art name="left-corner" className="aztec-stone left" />
          <Art name="right-corner" className="aztec-stone right" />
          {entered && renderer === "loading" && assets === "ready" && (
            <div className="aztec-engine-loader">
              <RotateCw size={30} />
              <span>{t("กำลังเตรียมวงล้อ", "PREPARING REELS")}</span>
            </div>
          )}
          {bonusIntro && (
            <div className="aztec-bonus-intro">
              <Art name="scatter" />
              <span>{t("รับฟรีสปิน", "FREE SPINS AWARDED")}</span>
              <strong>{bonus?.total ?? 10}</strong>
              <small>{t("ตัวคูณเริ่มต้น ×2", "MULTIPLIERS START AT ×2")}</small>
            </div>
          )}
          {bigWin && (
            <button
              className="aztec-big-win"
              onClick={() => setBigWin(false)}
              type="button"
            >
              <span>{t("ค้นพบขุมทรัพย์!", "TREASURE DISCOVERED!")}</span>
              <WinCount value={roundWin} />
              <small>
                {t(
                  wallet.real ? "พอยต์ · แตะเพื่อปิด" : "เครดิตทดลอง · แตะเพื่อปิด",
                  wallet.real
                    ? "POINTS · TAP TO CLOSE"
                    : "DEMO CREDITS · TAP TO CLOSE",
                )}
              </small>
            </button>
          )}
        </div>
        <div className="aztec-status" data-aztec-status>
          {status}
        </div>
        <div className="aztec-multiplier-panel">
          <div className="aztec-multiplier" data-aztec-multiplier>
            ×{multiplier}
          </div>
          <button
            className="aztec-bonus-link"
            aria-label={t("ชมโบนัสฟรี", "Free bonus preview")}
            disabled={
              busy || autoRemaining > 0 || renderer === "loading" || wallet.real
            }
            type="button"
            onClick={() => setModal("bonus")}
          >
            {bonus
              ? `${t("ฟรีสปิน", "FREE SPIN")} ${bonus.index}/${bonus.total}`
              : t("ชมโบนัสฟรี", "BONUS PREVIEW")}
          </button>
        </div>
        <div className="aztec-hud">
          <button
            type="button"
            onClick={() => openPanel("wallet")}
            aria-label={
              wallet.real
                ? t("เปิดกระเป๋าเว็บ", "Open site wallet")
                : t("เปิดกระเป๋าทดลอง", "Open demo wallet")
            }
          >
            <UserRound />
            <span data-aztec-credits>{money(displayCredits)}</span>
          </button>
          <button
            type="button"
            className="aztec-demo-mark"
            onClick={() => openPanel("wallet")}
            aria-label={t("ข้อมูลบัญชีที่เลือก", "Selected account details")}
          >
            {wallet.real ? "WALLET" : "DEMO"}
          </button>
          <button
            type="button"
            onClick={openBet}
            disabled={busy || !!wallet.pending || autoRemaining > 0}
            aria-label={
              wallet.real
                ? t("ตั้งค่าเดิมพันกระเป๋าเว็บ", "Set wallet bet")
                : t("ตั้งค่าเดิมพันทดลอง", "Set demo bet")
            }
          >
            <span data-aztec-bet>{money(wager)}</span>
            <Coins />
          </button>
        </div>
        <div className="aztec-controls">
          <button
            type="button"
            className={fast ? "active" : ""}
            aria-label={t("หมุนเร็ว", "Turbo")}
            aria-pressed={fast}
            onClick={() => setFast((v) => !v)}
            disabled={busy}
          >
            <Zap />
          </button>
          <button
            type="button"
            onClick={() => changeBet(-1)}
            disabled={
              busy ||
              autoRemaining > 0 ||
              !!wallet.pending ||
              wager <=
                amount(
                  betChoices(wallet.real, wallet.config?.max_stake ?? 0)[0] ??
                    bet,
                )
            }
            aria-label={t("ลดเดิมพัน", "Decrease bet")}
          >
            <Minus />
          </button>
          <button
            type="button"
            className={`aztec-spin ${busy ? "busy" : ""}`}
            disabled={
              (busy && !autoRemaining) ||
              !hydrated ||
              renderer === "loading" ||
              (!wallet.pending &&
                (displayCredits < wager || (wallet.real && !paidReady)))
            }
            onClick={() => {
              if (autoRemaining > 0) stopAuto();
              else void play();
            }}
            aria-label={
              autoRemaining > 0
                ? t("หยุดหมุนอัตโนมัติ", "Stop automatic spins")
                : wallet.real
                  ? t("หมุนด้วยกระเป๋าเว็บ", "Spin with site wallet")
                  : t("หมุนวงล้อทดลอง", "Spin demo reels")
            }
          >
            <RotateCw />
            <span>
              {autoRemaining > 0
                ? t(`หยุด · ${autoRemaining}`, `STOP · ${autoRemaining}`)
                : busy
                  ? "…"
                  : wallet.pending
                    ? t("กู้ผล", "RETRY")
                    : t("หมุน", "SPIN")}
            </span>
          </button>
          <button
            type="button"
            onClick={() => changeBet(1)}
            disabled={
              busy ||
              autoRemaining > 0 ||
              !!wallet.pending ||
              wager >=
                amount(
                  betChoices(wallet.real, wallet.config?.max_stake ?? 0).at(
                    -1,
                  ) ?? bet,
                )
            }
            aria-label={t("เพิ่มเดิมพัน", "Increase bet")}
          >
            <Plus />
          </button>
          <button
            type="button"
            onClick={() => openPanel("menu")}
            aria-label={t("เมนูเกม", "Game menu")}
          >
            <Menu />
          </button>
        </div>
        <div className="aztec-bottom">
          <button
            onClick={toggleSound}
            type="button"
            aria-label={t(
              sound ? "ปิดเสียง" : "เปิดเสียง",
              sound ? "Mute" : "Unmute",
            )}
          >
            {sound ? <Volume2 /> : <VolumeX />}
          </button>
          <span>
            {wallet.real
              ? t("กระเป๋าเว็บ · พอยต์จริง", "SITE WALLET · REAL POINTS")
              : t("เครดิตทดลอง · ไม่มีมูลค่าเงินจริง", "DEMO CREDITS · NO CASH VALUE")}
          </span>
        </div>
        {renderer === "fallback" && entered && (
          <div className="aztec-fallback-note">
            {t(
              "โหมดกราฟิกสำรอง · กติกาเดิม",
              "COMPATIBILITY GRAPHICS · SAME RULES",
            )}
          </div>
        )}
        {storageError && (
          <div className="aztec-storage-note" role="status">
            {t(
              "บันทึกในอุปกรณ์ไม่ได้ เครดิตอาจไม่ถูกเก็บเมื่อปิดหน้า",
              "Storage unavailable. Demo credits may not persist.",
            )}
          </div>
        )}
        {!entered && (
          <div className="aztec-splash">
            <Art name="logo" className="aztec-logo" priority />
            <div className="aztec-splash-copy">
              {t("สำรวจระบบเกมที่สร้างใหม่", "EXPLORE AN INDEPENDENT REBUILD")}
              <strong>
                {t(
                  "สัญลักษณ์หลายขนาด\nกรอบทองเปลี่ยนเป็น WILD\nและตัวคูณการร่วงต่อเนื่อง",
                  "VARIABLE-SIZE SYMBOLS\nGOLD FRAMES BECOME WILD\nRISING CASCADE MULTIPLIERS",
                )}
              </strong>
            </div>
            <Art name="character" className="aztec-character" priority />
            <div className="aztec-splash-bottom">
              {assets === "missing" ? (
                <div className="aztec-missing">
                  <Info />
                  <strong>
                    {t("โหลดภาพเกมไม่สำเร็จ", "GAME IMAGES COULD NOT BE LOADED")}
                  </strong>
                  <p>
                    {t(
                      "โปรดตรวจการเชื่อมต่อแล้วโหลดหน้านี้ใหม่ หากยังเล่นไม่ได้ สามารถกลับไปเลือกเกมอื่นได้",
                      "Check your connection and reload this page. If the problem persists, return to the games lobby.",
                    )}
                  </p>
                  <Link href="/games">{t("กลับหน้าเกม", "Back to games")}</Link>
                </div>
              ) : assets === "ready" ? (
                <p>{t("เลือกบัญชีเพื่อเข้าเกม", "Choose an account to enter")}</p>
              ) : (
                <>
                  <div
                    className="aztec-loading-bar"
                    role="progressbar"
                    aria-label={t("โหลดภาพเกม", "Loading game images")}
                    aria-valuenow={progress}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <i style={{ width: `${progress}%` }} />
                  </div>
                  <p>
                    {t("กำลังโหลดภาพ", "LOADING IMAGES")} [{progress}%]
                  </p>
                </>
              )}
              <div className="aztec-splash-notice">
                {t(
                  "ระบบทดลองเขียนใหม่ · ไม่ใช่เกมทางการของ PG SOFT\nภาพจากชุดไฟล์ที่ผู้ใช้จัดเตรียม · ไม่มีการรับรอง RNG/RTP",
                  "INDEPENDENT PROTOTYPE · NOT AN OFFICIAL PG SOFT GAME\nUSER-SUPPLIED ARTWORK · NO CERTIFIED RNG / RTP",
                )}
              </div>
            </div>
          </div>
        )}
      </section>
      {(wallet.error || wallet.pending) && (
        <div className="aztec-wallet-notice" role="alert">
          {wallet.error} ·{" "}
          {t(
            "หากผลยังไม่ชัดเจน กดหมุนเพื่อกู้ผลเดิม จะไม่หักซ้ำ",
            "If the result is unknown, press RETRY to recover the same round without another charge.",
          )}
        </div>
      )}
      <div
        className="sr-only"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {announcement}
      </div>
      <div className="sr-only" aria-label={t("สัญลักษณ์ในวงล้อ", "Reel symbols")}>
        {board.columns.map((_, r) => (
          <p key={r}>
            {t("วงล้อ", "Reel")} {r + 1}:{" "}
            {all(board, r)
              .map((v) => `${NAMES[v.symbol][th ? 0 : 1]} (${v.height})`)
              .join(", ")}
          </p>
        ))}
      </div>
      <AztecPanels
        modal={modal}
        setModal={setModal}
        dialogRef={dialog}
        draft={draft}
        setDraft={setDraft}
        bet={bet}
        balance={displayCredits}
        records={records}
        real={wallet.real}
        maxStake={wallet.config?.max_stake ?? 0}
        scale={wallet.config?.payout_percent ?? 100}
        revision={wallet.config?.revision}
        busy={busy}
        pending={!!wallet.pending}
        sound={sound}
        music={music}
        autoRemaining={autoRemaining}
        onSound={() => void toggleSound()}
        onMusic={() => void toggleMusic()}
        onRefill={refill}
        onBonus={() => void play(true)}
        onConfirmBet={() => {
          if (locked.current || !!wallet.pending || autoRef.current) return;
          if (
            !betChoices(wallet.real, wallet.config?.max_stake ?? 0).some(
              (b) => b.coin === draft.coin && b.level === draft.level,
            )
          )
            return;
          setBet(draft);
          setModal(null);
        }}
        onExit={() => {
          stopAuto();
          router.push("/games");
        }}
        onAuto={(count) => {
          if (wallet.real || locked.current || wallet.pending) return;
          autoRef.current = count;
          setAutoRemaining(count);
          setModal(null);
        }}
        onStopAuto={stopAuto}
      />
    </div>
  );
}
