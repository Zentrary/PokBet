"use client";
import { useEffect, useRef, useState } from "react";
import { SlotShell } from "@/components/slot/slot-shell";
import { useI18n } from "@/lib/i18n";
import { AnimatePresence, motion } from "framer-motion";
import { useAuth } from "@/components/providers";
import { useSlotStore } from "@/lib/slot/state-store";
import { parseOperator } from "@/lib/slot/operator-config";
import { FEATURES } from "@/lib/slot/features";
import { type Grid, type Config } from "@/lib/slot/types";
import { Reel } from "./Reel";
import { ControlPanel } from "./ControlPanel";
import { FeatureModal } from "./FeatureModal";
import { JackpotTicker } from "./JackpotTicker";
import "./slot.css";
const preview: Grid = [
  ["Snake", "A", "Sun"],
  ["K", "Mask", "J"],
  ["Eagle", "Mask", "Coin"],
  ["Q", "Mask", "10"],
  ["Jaguar", "K", "Snake"],
];
export default function SlotMachine() {
  const { lang } = useI18n();
  const th = lang === "th";
  const s = useSlotStore(),
    auth = useAuth(),
    root = useRef<HTMLDivElement>(null);
  const [realAvailable, setRealAvailable] = useState(false),
    [expanded, setExpanded] = useState(false),
    [ranking, setRanking] = useState<{ name: string; score: number }[]>([]);
  useEffect(() => {
    useSlotStore.getState().restorePending();
    const controller = new AbortController();
    void fetch("/api/games/aztec-gold", { signal: controller.signal })
      .then((r) => r.json())
      .then((data) => {
        setRealAvailable(data.realEnabled === true);
        if (data.operator)
          useSlotStore.getState().applyOperator(parseOperator(data.operator));
        setRanking(data.leaderboard ?? []);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (!s.reply || !s.busy || !s.reply.frames.length) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const frames = s.reply.frames;
    const show = (i: number) => {
      if (cancelled) return;
      useSlotStore.getState().showFrame(frames[i]);
      timer = setTimeout(
        () => {
          if (i + 1 < frames.length) show(i + 1);
          else useSlotStore.getState().finish();
        },
        matchMedia("(prefers-reduced-motion: reduce)").matches ? 30 : 500,
      );
    };
    show(0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [s.reply, s.busy]);
  useEffect(() => {
    const sync = () => setExpanded(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const refreshed = useRef("");
  useEffect(() => {
    const key = `${s.walletUserId}:${s.state.seq}`;
    if (!s.demo && !s.busy && s.state.seq > 0 && refreshed.current !== key) {
      refreshed.current = key;
      void auth.refresh();
    }
  }, [s.demo, s.busy, s.state.seq, s.walletUserId, auth]);
  const grid = s.frame?.grid ?? preview;
  const leaderboard = s.reply?.leaderboard ?? ranking;
  const locked =
    s.busy ||
    !!s.pending ||
    !!s.state.bonus ||
    s.state.freeSpins > 0 ||
    s.state.respins > 0;
  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await root.current?.requestFullscreen();
    } catch {
      setExpanded((v) => !v);
    }
  };
  return (
    <main
      data-slot-status={s.busy ? "busy" : "idle"}
      data-slot-seq={s.state.seq}
      ref={root}
      className={`ag-root ${expanded ? "ag-expanded" : ""}`}
    >
      <div className="ag-background" aria-hidden="true">
        <div className="ag-sun-disc" />
        <div className="ag-temple">
          <i />
          <i />
          <i />
          <i />
        </div>
      </div>
      <SlotShell
        title={th ? "แอซเท็ก โกลด์" : "Aztec Gold"}
        tagline={th ? "ปลุกดวงอาทิตย์ · 20 เพย์ไลน์" : "Unearth the wild · 20 paylines"}
        balance={null}
        real={!s.demo}
        onToggleFullscreen={() => void toggleFullscreen()}
        fullscreen={expanded}
        badges={
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
              s.demo ? "bg-amber-400/20 text-amber-200" : "bg-emerald-400/20 text-emerald-200"
            }`}
          >
            {s.demo ? (th ? "เดโม" : "DEMO") : th ? "กระเป๋าเว็บ" : "SITE WALLET"}
          </span>
        }
        actions={
          s.demo ? (
            <button
              type="button"
              disabled={s.busy}
              onClick={s.reset}
              className="rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1.5 text-[11px] font-bold text-white/75 transition hover:bg-white/[0.14] hover:text-white disabled:opacity-40"
            >
              {th ? "รีเซ็ตเดโม" : "Reset demo"}
            </button>
          ) : null
        }
      >
      <div className="ag-content">
        <div className="ag-title">
          <span className="ag-eyebrow">
            {th ? "เกมต้นฉบับ TCG · วิหารที่ถูกลืม" : "TCG ORIGINAL · EXPLORE THE FORGOTTEN TEMPLE"}
          </span>
          <h1>
            {th ? "แอซเท็ก" : "AZTEC"} <em>{th ? "โกลด์" : "GOLD"}</em>
          </h1>
          <p>{th ? "ขุดสมบัติ ปลุกดวงอาทิตย์" : "Unearth the wild. Awaken the sun."}</p>
        </div>
        <JackpotTicker />
        <div className="ag-layout">
          <section className="ag-machine" aria-label="Aztec Gold reels">
            <div className="ag-machine-top">
              <span>✦ 20 PAYLINES</span>
              <span>
                {s.state.freeSpins
                  ? `${s.state.freeSpins} FREE SPINS`
                  : "5 REELS · TEMPLE EDITION"}
              </span>
              <span>✦ {s.config.tuning?.maxWin ?? 25000}× CAP</span>
            </div>
            <div className="ag-stone-frame">
              <div className="ag-reels" aria-busy={s.busy}>
                {grid.map((symbols, i) => (
                  <Reel
                    key={i}
                    symbols={symbols}
                    index={i}
                    spinning={s.busy && !s.reply}
                    winning={[
                      ...new Set(
                        s.frame?.wins.flatMap((w) =>
                          w.cells.filter(([x]) => x === i).map(([, y]) => y),
                        ) ?? [],
                      ),
                    ]}
                  />
                ))}
              </div>
              <span className="ag-pointer ag-pointer-left" aria-hidden="true">
                ▸
              </span>
              <span className="ag-pointer ag-pointer-right" aria-hidden="true">
                ◂
              </span>
            </div>
            <div className="ag-result" role="status" aria-live="polite">
              <AnimatePresence mode="wait">
                <motion.div
                  key={s.busy ? "busy" : `${s.state.seq}`}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                >
                  {s.busy
                    ? s.reply
                      ? s.frame?.label
                      : "The temple is drawing your result…"
                    : s.reply?.capped
                      ? `MAX WIN · ${s.config.tuning?.maxWin ?? 25000}× CAP`
                      : s.reply && s.reply.payout > 0
                        ? `TEMPLE WIN · ${s.reply.payout.toFixed(2)}`
                        : s.state.bonus
                          ? `${s.state.bonus.type.toUpperCase()} BONUS ACTIVE`
                          : s.state.seq
                            ? "Round complete · choose your next move"
                            : "Preview symbols · press SPIN to begin"}
                </motion.div>
              </AnimatePresence>
            </div>
            <div className="ag-wallet-strip">
              <div>
                <small>{s.demo ? "DEMO BALANCE" : "WALLET POINTS"}</small>
                <strong>
                  {(!s.demo && s.state.seq === 0
                    ? auth.balance
                    : s.state.balance
                  ).toLocaleString("en-US", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </strong>
              </div>
              <div>
                <small>ROUND WIN</small>
                <strong>{s.state.roundWin.toFixed(2)}</strong>
              </div>
              <div>
                <small>LEVEL / VIP</small>
                <strong>
                  {s.state.level} <span>/ {s.state.vip}</span>
                </strong>
              </div>
            </div>
            {s.error && (
              <div className="ag-error" role="alert">
                {s.error}{" "}
                {s.demo &&
                  "If this request cannot be recovered, reset the demo wallet."}
              </div>
            )}
            <div className="ag-event-log" aria-label="Round features">
              {s.reply?.events.slice(-8).map((event, i) => (
                <span key={`${s.reply?.state.seq}-${i}`}>
                  #{event.feature} {event.text}
                </span>
              ))}
            </div>
          </section>
          <ControlPanel />
        </div>
        <div className="ag-bottom-bar">
          <span>SERVER-AUTHORITATIVE RESULTS</span>
          <span>
            STANDARD TARGET 96.50% · BONUS BUY TARGET 97.00% <b>UNVERIFIED</b>
          </span>
          <button
            disabled={locked || !auth.profile || !realAvailable}
            onClick={() => void s.setDemo(!s.demo)}
          >
            {!realAvailable
              ? "Real play locked · math review required"
              : s.demo
                ? "Switch to site wallet"
                : "Switch to demo"}
          </button>
        </div>
        <section className="ag-laboratory">
          <button
            className="ag-lab-toggle"
            aria-expanded={s.devOpen}
            onClick={() => useSlotStore.setState({ devOpen: !s.devOpen })}
          >
            <span>◇ DEMO LABORATORY</span>
            <span>70 systems · change the rules {s.devOpen ? "−" : "+"}</span>
          </button>
          {s.devOpen && (
            <div className="ag-lab-body">
              <p>
                Experimental mechanics are demo-only. Showcase a rare feature,
                then spin or buy its entry. All results still come from the
                server. Alternative payout modes replace the fixed 5×3 line
                game.
              </p>
              <div className="ag-lab-grid">
                <label>
                  Evaluation mode
                  <select
                    disabled={locked || !s.demo}
                    value={s.config.mode}
                    onChange={(e) =>
                      s.setConfig({ mode: e.target.value as Config["mode"] })
                    }
                  >
                    {[
                      "lines",
                      "cluster",
                      "megaways",
                      "anywhere",
                      "multiway",
                      "dual",
                    ].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
                <label>
                  RTP target variant
                  <select
                    disabled={locked || !s.demo}
                    value={s.config.variant}
                    onChange={(e) =>
                      s.setConfig({
                        variant: e.target.value as Config["variant"],
                      })
                    }
                  >
                    <option value="STANDARD">STANDARD · target 96.50%</option>
                    <option value="BONUS_BUY">BONUS_BUY · target 97.00%</option>
                  </select>
                </label>
                <label>
                  Volatility strip composition
                  <select
                    disabled={locked || !s.demo}
                    value={s.config.volatility}
                    onChange={(e) =>
                      s.setConfig({
                        volatility: e.target.value as Config["volatility"],
                      })
                    }
                  >
                    <option>low</option>
                    <option>medium</option>
                    <option>high</option>
                  </select>
                </label>
                <label>
                  Feature showcase
                  <select
                    aria-label="Feature showcase"
                    disabled={locked || !s.demo}
                    value={s.config.force ?? ""}
                    onChange={(e) =>
                      s.setConfig({
                        force: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                  >
                    <option value="">Natural random triggers</option>
                    {FEATURES.map((f) => (
                      <option value={f.id} key={f.id}>
                        {f.id}. {f.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="ag-slider">
                Hit propensity: <strong>{s.config.hitFrequency}%</strong>
                <input
                  type="range"
                  min="5"
                  max="45"
                  step="1"
                  aria-label="Hit frequency tuning"
                  value={s.config.hitFrequency}
                  disabled={locked || !s.demo}
                  onChange={(e) =>
                    s.setConfig({ hitFrequency: Number(e.target.value) })
                  }
                />
                <small>
                  Updates weighted strips on the next server request without
                  reloading. Not a measured hit-rate guarantee.
                </small>
              </label>
              <div className="ag-lab-actions">
                <button
                  className="ag-button"
                  disabled={locked || !s.demo}
                  onClick={() => void s.run("configure")}
                >
                  Apply laboratory configuration
                </button>
                <button
                  className="ag-button"
                  onClick={() => useSlotStore.setState({ featureOpen: true })}
                >
                  Enable individual systems ({s.config.enabled.length}/70)
                </button>
              </div>
            </div>
          )}
        </section>
        <div className="ag-meta-grid">
          <section>
            <h2>
              Temple tournament <span>DEMO · UTC DAILY</span>
            </h2>
            <p>
              {s.state.tournament.points} points · {s.state.tournament.rounds}{" "}
              rounds · best {s.state.tournament.best}
            </p>
            <ol>
              {leaderboard.length ? (
                leaderboard.map((entry, i) => (
                  <li key={entry.name}>
                    <span>
                      {i + 1}. {entry.name}
                    </span>
                    <strong>{entry.score}</strong>
                  </li>
                ))
              ) : (
                <li>
                  No entries yet. Enable Tournament / Leaderboard in the
                  laboratory to compete.
                </li>
              )}
            </ol>
          </section>
          <section>
            <h2>
              Expedition journal <span>LAST 20 ACTIONS</span>
            </h2>
            <div className="ag-history">
              {s.history.length ? (
                s.history.map((row) => (
                  <div key={row.seq}>
                    <span>#{row.seq}</span>
                    <span>Cost {row.cost.toFixed(2)}</span>
                    <strong>Paid {row.payout.toFixed(2)}</strong>
                  </div>
                ))
              ) : (
                <p>No completed rounds yet. Demo credits have no cash value.</p>
              )}
            </div>
          </section>
        </div>
      </div>
      <FeatureModal />
      </SlotShell>
    </main>
  );
}
