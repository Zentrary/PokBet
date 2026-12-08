"use client";
import Link from "next/link";
import { useAztecWallet } from "@/lib/use-aztec-wallet";
import { WALLET_BETS } from "@/lib/aztec-wallet";
import { useGameFullscreen } from "@/lib/use-game-fullscreen";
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
  Minimize2,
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
  const wallet = useAztecWallet();
  const [legal, setLegal] = useState(false);
  const [consentedRevision, setConsentedRevision] = useState<number | null>(
    null,
  );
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
    legal &&
    consentedRevision === wallet.config.revision &&
    WALLET_BETS.includes(wager) &&
    wager <= wallet.config.max_stake;
  useBodyScrollLock(modal !== null);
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
    if (locked.current || wallet.pending) return;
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
    if (locked.current || wallet.real) return;
    const next = {
      ...saveRef.current,
      credits: Math.max(INITIAL, saveRef.current.credits),
    };
    persist(next);
    setCredits(next.credits);
  };
  const changeBet = (direction: number) => {
    if (locked.current || wallet.pending) return;
    const list = COINS.flatMap((coin) =>
      Array.from({ length: 10 }, (_, n) => ({ coin, level: n + 1 })),
    ).sort((a, b) => amount(a) - amount(b));
    const unique = list.filter(
      (b, i) =>
        (i === 0 || amount(b) !== amount(list[i - 1])) &&
        (!wallet.real || WALLET_BETS.includes(amount(b))),
    );
    const index = unique.findIndex((b) => amount(b) === wager);
    setBet(unique[Math.max(0, Math.min(unique.length - 1, index + direction))]);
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
    let outcome: ReturnType<typeof generateSession>,
      cost: number,
      payout: number;
    let next: Save;
    try {
      if (wallet.real) {
        const round = await wallet.play(
          wager,
          legal && consentedRevision === wallet.config?.revision,
        );
        outcome = round.outcome;
        cost = round.bet;
        payout = round.payout;
        next = { version: 1, credits: round.balance, records: [] };
      } else {
        outcome = generateSession(undefined, preview);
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
  const labels = {
    menu: wallet.real
      ? t("กระเป๋าเว็บ", "Site wallet")
      : t("กระเป๋าทดลอง", "Demo wallet"),
    bet: t("ตัวเลือกเดิมพันทดลอง", "Demo bet options"),
    rules: t("กติกาของต้นแบบ", "Prototype rules"),
    paytable: t("ตารางจ่ายรางวัลทดลอง", "Demo paytable"),
    history: t("ประวัติรอบทดลอง", "Demo history"),
    bonus: t("ทดลองฟรีสปิน", "Free spin preview"),
  };
  const tabs = [
    {
      id: "sound",
      icon: sound ? Volume2 : VolumeX,
      label: t("เสียง", "Sound"),
    },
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
      className={`aztec-root ${expanded ? "game-expanded" : ""} ${bonus ? "aztec-bonus" : ""}`}
      data-aztec-phase={phase}
    >
      <div className="aztec-environment" aria-hidden="true" />
      <div className="aztec-exterior-tools">
        <Link href="/games" aria-label={t("กลับหน้าเกม", "Back to games")}>
          <ArrowLeft size={18} />
        </Link>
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
      </div>
      <section
        className="aztec-machine"
        aria-label="Treasures of Aztec — independent game"
      >
        <h1 className="sr-only">
          Treasures of Aztec —{" "}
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
              <WinCount value={roundWin} />
              <small>
                {t(
                  wallet.real
                    ? "พอยต์ · แตะเพื่อปิด"
                    : "เครดิตทดลอง · แตะเพื่อปิด",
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
            disabled={busy || renderer === "loading" || wallet.real}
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
            onClick={() => setModal("menu")}
            aria-label={t("เลือกโหมดกระเป๋า", "Choose wallet mode")}
          >
            {wallet.real ? "WALLET" : "DEMO"}
          </button>
          <button
            type="button"
            onClick={openBet}
            disabled={busy}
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
            disabled={busy || wager <= 0.6}
            aria-label={t("ลดเดิมพัน", "Decrease bet")}
          >
            <Minus />
          </button>
          <button
            type="button"
            className={`aztec-spin ${busy ? "busy" : ""}`}
            disabled={
              busy ||
              !hydrated ||
              renderer === "loading" ||
              (!wallet.pending &&
                (displayCredits < wager || (wallet.real && !paidReady)))
            }
            onClick={() => void play()}
            aria-label={
              wallet.real
                ? t("หมุนด้วยกระเป๋าเว็บ", "Spin with site wallet")
                : t("หมุนวงล้อทดลอง", "Spin demo reels")
            }
          >
            <RotateCw />
            <span>
              {busy
                ? "…"
                : wallet.pending
                  ? t("กู้ผล", "RETRY")
                  : t("หมุน", "SPIN")}
            </span>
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
            {wallet.real
              ? t("กระเป๋าเว็บ · พอยต์จริง", "SITE WALLET · REAL POINTS")
              : t(
                  "เครดิตทดลอง · ไม่มีมูลค่าเงินจริง",
                  "DEMO CREDITS · NO CASH VALUE",
                )}
          </span>
          <button
            type="button"
            onClick={fullscreen}
            aria-label={
              expanded
                ? t("ย่อหน้าจอเกม", "Shrink game")
                : t("ขยายหน้าจอ", "Expand game")
            }
            aria-pressed={expanded}
          >
            {expanded ? <Minimize2 /> : <Maximize2 />}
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
                      "โหลดภาพเกมไม่สำเร็จ",
                      "GAME IMAGES COULD NOT BE LOADED",
                    )}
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
      <div
        className="sr-only"
        aria-label={t("สัญลักษณ์ในวงล้อ", "Reel symbols")}
      >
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
                <div className="aztec-wallet-mode">
                  <button
                    type="button"
                    disabled={busy || !!wallet.pending}
                    aria-pressed={!wallet.real}
                    onClick={() => {
                      wallet.setReal(false);
                      setCredits(saveRef.current.credits);
                      setLegal(false);
                    }}
                  >
                    DEMO
                  </button>
                  <button
                    type="button"
                    disabled={busy || !wallet.profile || !!wallet.pending}
                    aria-pressed={wallet.real}
                    onClick={() => {
                      wallet.setReal(true);
                      setLegal(false);
                      void wallet.reload();
                    }}
                  >
                    SITE WALLET
                  </button>
                </div>
                {!wallet.profile && (
                  <small>
                    {t(
                      "เข้าสู่ระบบเพื่อเลือกกระเป๋าเว็บ",
                      "Sign in to select site-wallet play",
                    )}
                  </small>
                )}
                {wallet.real && (
                  <>
                    <p className="aztec-wallet-notice">
                      {wallet.config
                        ? `v${wallet.config.revision} · ${wallet.config.enabled ? "ON" : "OFF"} · PAYTABLE ${wallet.config.payout_percent}% (NOT RTP) · SCATTER ${wallet.config.scatter_weight} · GOLD ${wallet.config.gold_chance} · MAX ${wallet.config.max_stake}`
                        : t(
                            "ยังไม่เปิดระบบกระเป๋าเว็บ / โหลดค่าไม่สำเร็จ",
                            "Site-wallet unavailable / configuration not loaded",
                          )}
                    </p>
                    <small>
                      {t(
                        "ใช้พอยต์เต็มจำนวน รางวัลปัดลงเป็นพอยต์เต็ม รอบโบนัสรวมในการเดิมพันเดียว",
                        "Whole-point stakes; payouts floor to whole points. Awarded bonuses are included in one stake.",
                      )}
                    </small>
                    <label className="aztec-wallet-consent">
                      <input
                        type="checkbox"
                        checked={
                          legal && consentedRevision === wallet.config?.revision
                        }
                        disabled={busy || !!wallet.pending}
                        onChange={(e) => {
                          setLegal(e.target.checked);
                          setConsentedRevision(wallet.config?.revision ?? null);
                        }}
                      />
                      {t(
                        "ฉันอายุ 18+ มีสิทธิ์เล่นตามกฎหมายพื้นที่ของฉัน และยืนยันใช้ยอดกระเป๋าจริง",
                        "I am 18+, legally eligible in my location, and confirm using my real site-wallet balance.",
                      )}
                    </label>
                  </>
                )}
                <div className="aztec-avatar">
                  <UserRound />
                </div>
                <span>
                  {wallet.real
                    ? t("กระเป๋าเว็บ (พอยต์)", "SITE WALLET (POINTS)")
                    : t("กระเป๋าเครดิตทดลอง", "DEMO CREDIT WALLET")}
                </span>
                <strong>{money(displayCredits)}</strong>
                <small>
                  {t(
                    wallet.real
                      ? "ตัดยอดและจ่ายรางวัลโดยเซิร์ฟเวอร์"
                      : "ไม่มีมูลค่าเงินจริง · ไม่ใช่ยอดบัญชีของคุณ",
                    wallet.real
                      ? "SERVER-SETTLED WALLET POINTS"
                      : "NO CASH VALUE · NOT YOUR ACCOUNT BALANCE",
                  )}
                </small>
                <button
                  type="button"
                  onClick={refill}
                  disabled={busy || wallet.real}
                >
                  <RotateCw size={15} />
                  {t("เติมเครดิตฟรี", "FREE DEMO REFILL")}
                </button>
                <button type="button" onClick={toggleMusic}>
                  <Music2 size={15} />
                  {music
                    ? t("ปิดเพลง", "MUSIC OFF")
                    : t("เปิดเพลง", "MUSIC ON")}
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
                    disabled={
                      wallet.real &&
                      (!WALLET_BETS.includes(amount(draft)) ||
                        amount(draft) > (wallet.config?.max_stake ?? 0))
                    }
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
                    wallet.real
                      ? "ใช้กระเป๋าเว็บจริง · เดิมพันต้องเป็นพอยต์เต็มจำนวน"
                      : "เฉพาะเครดิตทดลอง · ไม่มีการหักยอดบัญชีจริง",
                    wallet.real
                      ? "REAL SITE WALLET · WHOLE-POINT BETS ONLY"
                      : "DEMO CREDITS ONLY · REAL BALANCE UNTOUCHED",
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
                      "นี่คือระบบที่เขียนใหม่ ใช้ภาพที่ผู้ใช้จัดเตรียม ไม่ใช่ซอฟต์แวร์ ผลลัพธ์ หรือเกมทางการของ PG SOFT",
                      "This is independently written game code using user-supplied artwork, not PG SOFT software, outcomes or an official game.",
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
                      `A round including bonus is capped at ${CAP.toLocaleString()}× bet. Demo payouts round down to 2 decimals; wallet payouts round down to whole points. No certified RTP/RNG or claim of original-game odds.`,
                    )}
                  </li>
                  <li>
                    {t(
                      wallet.real
                        ? "เซิร์ฟเวอร์สุ่มผล ตัดยอด และจ่ายรางวัลก่อนแอนิเมชัน หากเน็ตขาดให้กู้ผลด้วยคีย์เดิม ประวัติเก็บบนเซิร์ฟเวอร์ รางวัลปัดลงเป็นพอยต์เต็มจำนวน"
                        : "ผลทั้งรอบถูกสุ่มและบันทึกเครดิตทดลองก่อนแอนิเมชัน รีโหลดแล้วดูเครดิตและประวัติได้ ไม่เล่นแอนิเมชันที่ค้างซ้ำ บันทึกในเบราว์เซอร์นี้ 30 รอบ",
                      wallet.real
                        ? "Server outcomes, debit and payout commit before animation. Retry an interrupted request with the same key. Wallet history is stored on the server; whole-point payouts round down."
                        : "The entire outcome and demo settlement are saved before animation. Reload recovers balance/history without replaying interrupted animation. Latest 30 rounds in this browser only.",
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
                        <b key={i}>
                          ×
                          {Number(
                            (
                              p *
                              (wallet.real
                                ? (wallet.config?.payout_percent ?? 100) / 100
                                : 1)
                            ).toFixed(6),
                          )}
                        </b>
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
                    wallet.real
                      ? "30 รอบกระเป๋าเว็บล่าสุด · บันทึกบนเซิร์ฟเวอร์"
                      : "30 รอบล่าสุด · เครดิตทดลองในเบราว์เซอร์นี้เท่านั้น",
                    wallet.real
                      ? "Latest 30 server-settled wallet rounds"
                      : "Latest 30 rounds · browser-local demo credits only",
                  )}
                </p>
                <div className="aztec-history">
                  {records.length === 0 ? (
                    <p>{t("ยังไม่มีรอบทดลอง", "No demo rounds yet")}</p>
                  ) : (
                    records.map((r) => (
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
                          <small>
                            {wallet.real
                              ? "POINTS"
                              : t("เครดิตที่ได้รับ", "DEMO PAYOUT")}
                          </small>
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
                  disabled={busy || wallet.real}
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
