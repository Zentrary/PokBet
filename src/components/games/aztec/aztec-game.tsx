"use client";
import Link from "next/link";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  Coins,
  History,
  Info,
  LogOut,
  Maximize2,
  Menu,
  Minus,
  Music2,
  Plus,
  RotateCw,
  UserRound,
  Volume2,
  VolumeX,
  X,
  Zap,
  ChartNoAxesCombined,
} from "lucide-react";
import "@fontsource/noto-sans-thai/thai-400.css";
import "@fontsource/noto-sans-thai/thai-600.css";
import { useI18n } from "@/lib/i18n";
import { useBodyScrollLock } from "@/components/ui";
import {
  COINS,
  CAP,
  INITIAL,
  MAX_EVALUATIONS,
  NAMES,
  PAYING,
  SAVE_KEY,
  TABLE,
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
type Modal = "menu" | "bet" | "rules" | "paytable" | "history" | "bonus" | null;
const media = "/games/aztec/media/";
const money = (n: number) =>
  n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const PAINT: Record<SymbolId, string> = {
  gold: "#91692f",
  mask: "#934743",
  bird: "#983f74",
  serpent: "#60427a",
  jade: "#4d6639",
  flower: "#41687a",
  A: "#76503d",
  K: "#6b455f",
  Q: "#584863",
  J: "#42566b",
  "10": "#575d42",
  wild: "#b78a27",
  scatter: "#a46d2b",
};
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
      className={`aztec-dom-tile ${t.gold ? "gold-frame" : ""} ${winning.includes(t.id) ? "winning" : ""}`}
      style={{
        flex: t.height,
        backgroundColor: PAINT[t.symbol],
        backgroundImage: `url(${media}block${Math.min(t.height, 4)}.webp)`,
      }}
    >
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
    [entered, setEntered] = useState(false),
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
    [sound, setSound] = useState(false),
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
  useBodyScrollLock(modal !== null);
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
  useEffect(() => {
    if (modal !== "bet") return;
    dialog.current
      ?.querySelectorAll<HTMLElement>(".aztec-bet-wheels > div")
      .forEach((wheel) => {
        const selected = wheel.querySelector<HTMLElement>(".selected");
        if (selected)
          wheel.scrollTop =
            selected.offsetTop -
            (wheel.clientHeight - selected.offsetHeight) / 2;
      });
  }, [modal, draft]);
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
    if (locked.current) return;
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
  const fullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await root.current?.requestFullscreen();
    } catch {
      /* optional in embedded previews */
    }
  };
  const refill = () => {
    if (locked.current) return;
    const next = {
      ...saveRef.current,
      credits: Math.max(INITIAL, saveRef.current.credits),
    };
    persist(next);
    setCredits(next.credits);
  };
  const changeBet = (direction: number) => {
    if (locked.current) return;
    const list = COINS.flatMap((coin) =>
      Array.from({ length: 10 }, (_, n) => ({ coin, level: n + 1 })),
    ).sort((a, b) => amount(a) - amount(b));
    const unique = list.filter(
      (b, i) => i === 0 || amount(b) !== amount(list[i - 1]),
    );
    const index = unique.findIndex((b) => amount(b) === wager);
    setBet(unique[Math.max(0, Math.min(unique.length - 1, index + direction))]);
  };
  const play = async (preview = false) => {
    if (
      locked.current ||
      !hydrated ||
      renderer === "loading" ||
      (!preview && saveRef.current.credits < wager)
    )
      return;
    locked.current = true;
    setBusy(true);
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
    const outcome = generateSession(undefined, preview),
      cost = preview ? 0 : wager,
      payout = Math.floor((wager * outcome.pay + 1e-9) * 100) / 100;
    const finalBoard = outcome.spins.at(-1)!.steps.at(-1)!.board;
    const record: RecordEntry = {
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      bet: wager,
      cost,
      payout,
      bonus: outcome.freeSpins,
      preview,
    };
    const next: Save = {
      version: 1,
      credits:
        Math.round((saveRef.current.credits - cost + payout) * 100) / 100,
      records: [record, ...saveRef.current.records].slice(0, 30),
    };
    // Local DEMO settlement precedes playback, including all awarded free spins.
    persist(next);
    setCredits(Math.round((next.credits - payout) * 100) / 100);
    let paid = 0;
    try {
      await audio.current?.unlock();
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
          await delay(1900 * speed, signal);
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
        else await delay(1250 * speed, signal);
        if (signal.aborted) return;
        setBoard(spin.steps[0].board);
        for (let stepIndex = 0; stepIndex < spin.steps.length; stepIndex++) {
          const step = spin.steps[stepIndex];
          setMultiplier(step.multiplier);
          if (!step.wins.length) break;
          const award = Math.max(
            0,
            Math.min(payout - paid, Math.round(wager * step.pay * 100) / 100),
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
              reduced ? 70 : fast ? 250 : 650,
              signal,
            );
          else await delay(650 * speed, signal);
          if (signal.aborted) return;
          const upcoming = spin.steps[stepIndex + 1];
          if (upcoming) {
            setPhase("tumbling");
            if (engine.current)
              await engine.current.tumble(
                upcoming.board,
                step.removed,
                step.transformed,
                reduced ? 90 : fast ? 300 : 650,
                signal,
              );
            else await delay(650 * speed, signal);
            if (signal.aborted) return;
            setBoard(upcoming.board);
            setWinning([]);
          }
        }
        if (outcome.spins.length > 1) await delay(300 * speed, signal);
      }
      if (signal.aborted) return;
      setPhase("settled");
      setCredits(next.credits);
      setRoundWin(payout);
      setIncrement(0);
      if (payout >= wager * 10) {
        setBigWin(true);
        audio.current?.bonus();
      }
      setAnnouncement(
        t(
          `จบรอบทดลอง ใช้ ${money(cost)} ได้รับ ${money(payout)} คงเหลือ ${money(next.credits)} เครดิต`,
          `Demo complete. Cost ${money(cost)}, payout ${money(payout)}, balance ${money(next.credits)}.`,
        ),
      );
    } catch (error) {
      console.warn("Independent demo playback interrupted", error);
      if (!signal.aborted) {
        engine.current?.destroy();
        engine.current = null;
        setRenderer("fallback");
        setBoard(finalBoard);
        setCredits(next.credits);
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
                "สูงสุด 32,400 วิธี · ระบบทดลองเขียนใหม่",
                "UP TO 32,400 WAYS · INDEPENDENT DEMO",
              );
  const labels = {
    menu: t("กระเป๋าทดลอง", "Demo wallet"),
    bet: t("ตัวเลือกเดิมพันทดลอง", "Demo bet options"),
    rules: t("กติกาของต้นแบบ", "Prototype rules"),
    paytable: t("ตารางจ่ายรางวัลทดลอง", "Demo paytable"),
    history: t("ประวัติรอบทดลอง", "Demo history"),
    bonus: t("ทดลองฟรีสปิน", "Free spin preview"),
  };
  const tabs = [
    { id: "sound", icon: sound ? Volume2 : VolumeX, label: t("เสียง", "Sound") },
    {
      id: "paytable",
      icon: ChartNoAxesCombined,
      label: t("ตารางจ่าย", "Paytable"),
    },
    { id: "rules", icon: Info, label: t("กฎ", "Rules") },
    { id: "history", icon: History, label: t("ประวัติ", "History") },
    { id: "exit", icon: LogOut, label: t("ออก", "Exit") },
  ];
  return (
    <div
      ref={root}
      className={`aztec-root ${bonus ? "aztec-bonus" : ""}`}
      data-aztec-phase={phase}
    >
      <div className="aztec-environment" aria-hidden="true" />
      <div className="aztec-exterior-tools">
        <Link href="/games" aria-label={t("กลับหน้าเกม", "Back to games")}>
          <ArrowLeft size={18} />
        </Link>
        <span>
          {t(
            "ต้นแบบอิสระ · เครดิตทดลองเท่านั้น",
            "INDEPENDENT PROTOTYPE · DEMO CREDITS ONLY",
          )}
        </span>
        <button
          onClick={fullscreen}
          type="button"
          aria-label={t("เต็มหน้าจอ", "Fullscreen")}
        >
          <Maximize2 size={17} />
        </button>
      </div>
      <section
        className="aztec-machine"
        aria-label="Treasures of Aztec — independent demo"
      >
        <h1 className="sr-only">
          Treasures of Aztec —{" "}
          {t("ต้นแบบทดลองอิสระ", "Independent demo prototype")}
        </h1>
        <div className="aztec-local-badge">
          {t(
            "ทดลองเท่านั้น · ไม่ใช่เกมทางการของ PG",
            "DEMO ONLY · NOT AN OFFICIAL PG GAME",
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
              <strong>{outcomeBonusCount(bonus)}</strong>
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
              <strong>{money(roundWin)}</strong>
              <small>
                {t("เครดิตทดลอง · แตะเพื่อปิด", "DEMO CREDITS · TAP TO CLOSE")}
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
            disabled={busy || renderer === "loading"}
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
            onClick={() => setModal("menu")}
            aria-label={t("เปิดกระเป๋าทดลอง", "Open demo wallet")}
          >
            <UserRound />
            <span data-aztec-credits>{money(credits)}</span>
          </button>
          <span className="aztec-demo-mark">DEMO</span>
          <button
            type="button"
            onClick={openBet}
            disabled={busy}
            aria-label={t("ตั้งค่าเดิมพันทดลอง", "Set demo bet")}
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
            disabled={busy || wager <= 0.6}
            aria-label={t("ลดเดิมพัน", "Decrease bet")}
          >
            <Minus />
          </button>
          <button
            type="button"
            className={`aztec-spin ${busy ? "busy" : ""}`}
            disabled={
              busy || !hydrated || renderer === "loading" || credits < wager
            }
            onClick={() => void play()}
            aria-label={t("หมุนวงล้อทดลอง", "Spin demo reels")}
          >
            <RotateCw />
            <span>{busy ? "…" : t("หมุน", "SPIN")}</span>
          </button>
          <button
            type="button"
            onClick={() => changeBet(1)}
            disabled={busy || wager >= 180}
            aria-label={t("เพิ่มเดิมพัน", "Increase bet")}
          >
            <Plus />
          </button>
          <button
            type="button"
            onClick={() => setModal("menu")}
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
            {t("เครดิตทดลอง · ไม่มีมูลค่าเงินจริง", "DEMO CREDITS · NO CASH VALUE")}
          </span>
          <button
            type="button"
            onClick={fullscreen}
            aria-label={t("ขยายหน้าจอ", "Expand game")}
          >
            <Maximize2 />
          </button>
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
                    {t(
                      "ยังไม่มีชุดภาพสำหรับทดสอบในเครื่องนี้",
                      "LOCAL REVIEW MEDIA UNAVAILABLE",
                    )}
                  </strong>
                  <p>
                    {t(
                      "ชุดภาพบุคคลที่สามไม่ได้ถูกเผยแพร่ไปกับโค้ด ต้องเตรียมไฟล์ที่มีสิทธิ์ใช้งานก่อน ดูเอกสาร aztec-prototype.md",
                      "Third-party media is intentionally not distributed with this code. Prepare an authorized local asset set; see aztec-prototype.md.",
                    )}
                  </p>
                  <Link href="/games">{t("กลับหน้าเกม", "Back to games")}</Link>
                </div>
              ) : assets === "ready" ? (
                <button
                  type="button"
                  className="aztec-start"
                  onClick={() => {
                    setEntered(true);
                    void audio.current?.unlock();
                  }}
                >
                  {t("เริ่มทดลองเล่น", "ENTER DEMO")} <ChevronLeft />
                </button>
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
      <dialog
        ref={dialog}
        className={`aztec-dialog ${modal === "bet" ? "bet-sheet" : ""}`}
        onCancel={() => setModal(null)}
        onClick={(e) => {
          if (e.target === e.currentTarget) setModal(null);
        }}
        aria-labelledby="aztec-dialog-title"
      >
        <div className="aztec-dialog-content">
          <header>
            <button
              type="button"
              onClick={() =>
                modal === "menu" || modal === "bet" || modal === "bonus"
                  ? setModal(null)
                  : setModal("menu")
              }
              aria-label={t("ย้อนกลับ", "Back")}
            >
              <ChevronLeft />
            </button>
            <h2 id="aztec-dialog-title">{labels[modal ?? "menu"]}</h2>
            <button
              type="button"
              onClick={() => setModal(null)}
              aria-label={t("ปิดหน้าต่าง", "Close dialog")}
            >
              <X />
            </button>
          </header>
          <div className="aztec-dialog-body">
            {modal === "menu" && (
              <div className="aztec-wallet">
                <div className="aztec-avatar">
                  <UserRound />
                </div>
                <span>{t("กระเป๋าเครดิตทดลอง", "DEMO CREDIT WALLET")}</span>
                <strong>{money(credits)}</strong>
                <small>
                  {t(
                    "ไม่มีมูลค่าเงินจริง · ไม่ใช่ยอดบัญชีของคุณ",
                    "NO CASH VALUE · NOT YOUR ACCOUNT BALANCE",
                  )}
                </small>
                <button type="button" onClick={refill} disabled={busy}>
                  <RotateCw size={15} />
                  {t("เติมเครดิตฟรี", "FREE DEMO REFILL")}
                </button>
                <button type="button" onClick={toggleMusic}>
                  <Music2 size={15} />
                  {music ? t("ปิดเพลง", "MUSIC OFF") : t("เปิดเพลง", "MUSIC ON")}
                </button>
              </div>
            )}
            {modal === "bet" && (
              <>
                <div className="aztec-bet-headings">
                  <span>{t("ขนาดเดิมพัน", "Coin size")}</span>
                  <span>{t("ระดับเดิมพัน", "Level")}</span>
                  <span>{t("เดิมพันหลัก", "Base")}</span>
                  <span>{t("จำนวนเดิมพัน", "Total")}</span>
                </div>
                <div className="aztec-bet-wheels">
                  <div>
                    {COINS.map((coin) => (
                      <button
                        type="button"
                        className={draft.coin === coin ? "selected" : ""}
                        key={coin}
                        onClick={() => setDraft((b) => ({ ...b, coin }))}
                      >
                        {coin.toFixed(2)}
                      </button>
                    ))}
                  </div>
                  <span>×</span>
                  <div className="aztec-level-wheel">
                    {Array.from({ length: 10 }, (_, i) => (
                      <button
                        type="button"
                        className={draft.level === i + 1 ? "selected" : ""}
                        key={i}
                        onClick={() =>
                          setDraft((b) => ({ ...b, level: i + 1 }))
                        }
                      >
                        {i + 1}
                      </button>
                    ))}
                  </div>
                  <span>×</span>
                  <b>20</b>
                  <span>=</span>
                  <strong data-aztec-draft>{money(amount(draft))}</strong>
                </div>
                <div className="aztec-bet-actions">
                  <button
                    type="button"
                    onClick={() => setDraft({ coin: 0.9, level: 10 })}
                  >
                    {t("เดิมพันสูงสุด", "MAX BET")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBet(draft);
                      setModal(null);
                    }}
                  >
                    <Check size={16} />
                    {t("ยืนยัน", "CONFIRM")}
                  </button>
                </div>
                <p className="aztec-dialog-note">
                  {t(
                    "เฉพาะเครดิตทดลอง · ไม่มีการหักยอดบัญชีจริง",
                    "DEMO CREDITS ONLY · REAL BALANCE UNTOUCHED",
                  )}
                </p>
              </>
            )}
            {modal === "rules" && (
              <>
                <h3>
                  {t(
                    "Treasures of Aztec — ต้นแบบอิสระ",
                    "Treasures of Aztec — Independent prototype",
                  )}
                </h3>
                <ul>
                  <li>
                    {t(
                      "นี่คือระบบทดลองที่เขียนใหม่ ใช้ภาพที่ผู้ใช้จัดเตรียม ไม่ใช่ซอฟต์แวร์ ผลลัพธ์ หรือเกมทางการของ PG SOFT",
                      "This is independently written demo code using user-supplied artwork, not PG SOFT software, outcomes or an official game.",
                    )}
                  </li>
                  <li>
                    {t(
                      "วงล้อหลัก 6 คอลัมน์ สูงคอลัมน์ละ 5 หน่วย สัญลักษณ์อาจกินพื้นที่ 1–3 หน่วย แต่แต่ละชิ้นนับเป็น 1 สัญลักษณ์ มีอีก 4 ช่องด้านบนสำหรับวงล้อ 2–5",
                      "6 main reels, each 5 units high. Tiles occupy 1–3 units but count as one symbol. Reels 2–5 each include one top-row tile.",
                    )}
                  </li>
                  <li>
                    {t(
                      "จับคู่ชนิดเดียวกันอย่างน้อย 3 วงล้อติดกันจากซ้าย นับวิธีจากจำนวนชิ้นที่ตรงกันในแต่ละวงล้อ รวมแถวบน จ่ายเฉพาะชุดที่ยาวที่สุดของแต่ละชนิด",
                      "Match on 3+ consecutive reels from the left. Ways multiply matching tile counts including the top row. Only the longest run for each regular symbol pays.",
                    )}
                  </li>
                  <li>
                    {t(
                      "สัญลักษณ์ชนะร่วงและเติมใหม่ กรอบทองที่ชนะเปลี่ยนเป็น WILD โดยคงขนาดเดิมก่อน WILD แทนชนิดทั่วไป ไม่แทน SCATTER และมีเฉพาะวงล้อ 2–5",
                      "Wins tumble and refill. Winning gold-framed tiles become same-size WILDs first. WILD replaces regular symbols, not SCATTER, and appears only on reels 2–5.",
                    )}
                  </li>
                  <li>
                    {t(
                      `สูงสุด ${MAX_EVALUATIONS} กระดานที่ประเมินต่อสปิน ตัวคูณ ×1 / ×2 / ×3 / ×5 รีเซ็ตเมื่อเริ่มสปินใหม่ กระดานสุดท้ายจ่ายแต่ไม่ร่วงต่อ`,
                      `Up to ${MAX_EVALUATIONS} evaluations per spin; multipliers ×1 / ×2 / ×3 / ×5 reset each spin. The last evaluation pays without another tumble.`,
                    )}
                  </li>
                  <li>
                    {t(
                      "SCATTER 4 ชิ้นพร้อมกันบนกระดานสปินหลักให้ 10 ฟรีสปิน เพิ่ม 2 ต่อชิ้นที่เกิน 4 สูงสุด 20 ฟรีสปิน ตัวคูณ ×2 / ×4 / ×6 / ×10 และไม่มีรีทริกเกอร์",
                      "4 simultaneous base-spin SCATTERS award 10 free spins, +2 per extra Scatter up to 20. Free spins use ×2 / ×4 / ×6 / ×10 and do not retrigger.",
                    )}
                  </li>
                  <li>
                    {t(
                      `รวมหนึ่งรอบและโบนัสไม่เกิน ${CAP.toLocaleString()}× เดิมพัน ปัดลง 2 ตำแหน่งตอนจบรอบ ไม่มี RTP/RNG ที่ผ่านการรับรอง และไม่อ้างว่าโอกาสเหมือนเกมต้นฉบับ`,
                      `A round including bonus is capped at ${CAP.toLocaleString()}× bet, rounded down to 2 decimals at settlement. No certified RTP/RNG or claim of original-game odds.`,
                    )}
                  </li>
                  <li>
                    {t(
                      "ผลทั้งรอบถูกสุ่มและบันทึกเครดิตทดลองก่อนแอนิเมชัน รีโหลดแล้วดูเครดิตและประวัติได้ ไม่เล่นแอนิเมชันที่ค้างซ้ำ บันทึกในเบราว์เซอร์นี้ 30 รอบ",
                      "The entire outcome and demo settlement are saved before animation. Reload recovers balance/history without replaying interrupted animation. Latest 30 rounds in this browser only.",
                    )}
                  </li>
                </ul>
              </>
            )}
            {modal === "paytable" && (
              <>
                <p>
                  {t(
                    "ตารางของระบบทดลองนี้ ไม่ใช่ตารางทางการของ PG ตัวเลขคูณเดิมพันรวมต่อวิธี แล้วคูณตัวคูณการร่วง รางวัลหลายชนิดรวมกัน",
                    "This prototype’s table, not PG’s official table. Values multiply total bet per way, then cascade multiplier. Simultaneous regular-symbol wins are added.",
                  )}
                </p>
                <div className="aztec-paytable">
                  <div>
                    <span>{t("สัญลักษณ์", "Symbol")}</span>
                    <b>3</b>
                    <b>4</b>
                    <b>5</b>
                    <b>6</b>
                  </div>
                  {PAYING.map((s) => (
                    <div key={s}>
                      <span>
                        <Art name={s} />
                        <small>{NAMES[s][th ? 0 : 1]}</small>
                      </span>
                      {TABLE[s].map((p, i) => (
                        <b key={i}>×{p}</b>
                      ))}
                    </div>
                  ))}
                </div>
                <p className="aztec-dialog-note">
                  {t(
                    "SCATTER ให้ฟรีสปินเท่านั้น · WILD ไม่มีรางวัลแยก",
                    "SCATTER awards free spins only · WILD has no separate payout",
                  )}
                </p>
              </>
            )}
            {modal === "history" && (
              <>
                <p>
                  {t(
                    "30 รอบล่าสุด · เครดิตทดลองในเบราว์เซอร์นี้เท่านั้น",
                    "Latest 30 rounds · browser-local demo credits only",
                  )}
                </p>
                <div className="aztec-history">
                  {save.records.length === 0 ? (
                    <p>{t("ยังไม่มีรอบทดลอง", "No demo rounds yet")}</p>
                  ) : (
                    save.records.map((r) => (
                      <div key={r.id}>
                        <span>
                          {new Date(r.at).toLocaleTimeString(
                            th ? "th-TH" : "en-GB",
                            { hour: "2-digit", minute: "2-digit" },
                          )}
                          <small>
                            {r.preview
                              ? t("ชมโบนัสฟรี", "BONUS PREVIEW")
                              : `${t("ใช้", "Cost")} ${money(r.cost)}`}
                            {r.bonus > 0 ? ` · ${r.bonus} FS` : ""}
                          </small>
                        </span>
                        <strong>
                          {money(r.payout)}
                          <small>{t("เครดิตที่ได้รับ", "DEMO PAYOUT")}</small>
                        </strong>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}
            {modal === "bonus" && (
              <div className="aztec-bonus-preview">
                <Art name="scatter" />
                <h3>10 FREE SPINS</h3>
                <p>
                  {t(
                    "ชมโบนัสฟรี ไม่หักเครดิตทดลอง ผลถูกบันทึกแยกในประวัติ ไม่ได้สะท้อนโอกาสเกิดโบนัสในการหมุนปกติ รางวัลเป็นเพียงเครดิตทดลอง",
                    "Free bonus preview with no demo-credit cost, labelled separately in history. It does not represent normal bonus frequency. All prizes remain demo credits.",
                  )}
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void play(true)}
                >
                  {t("เริ่มชมโบนัส", "START BONUS PREVIEW")}
                </button>
              </div>
            )}
          </div>
          {modal !== "bet" && (
            <nav
              className="aztec-dialog-tabs"
              aria-label={t("เมนูการตั้งค่าเกม", "Game settings")}
            >
              {tabs.map((tab) =>
                tab.id === "exit" ? (
                  <Link href="/games" key={tab.id}>
                    <tab.icon />
                    <span>{tab.label}</span>
                  </Link>
                ) : (
                  <button
                    type="button"
                    key={tab.id}
                    className={modal === tab.id ? "selected" : ""}
                    onClick={() =>
                      tab.id === "sound"
                        ? void toggleSound()
                        : setModal(tab.id as Modal)
                    }
                  >
                    <tab.icon />
                    <span>{tab.label}</span>
                  </button>
                ),
              )}
            </nav>
          )}
        </div>
      </dialog>
    </div>
  );
}
function outcomeBonusCount(bonus: { index: number; total: number } | null) {
  return bonus?.total ?? 10;
}
