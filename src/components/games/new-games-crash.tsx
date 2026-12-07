"use client";

import { useEffect, useRef, useState } from "react";
import { Rocket, Sparkles, TrendingUp } from "lucide-react";
import {
  ArcadeHistory,
  ArcadeLayout,
  BalanceLine,
  MobilePlayBar,
  ResultBanner,
  arcadeError,
  useArcadeWallet,
  type ArcadeHistoryRow,
} from "@/components/arcade-ui";
import { useAuth } from "@/components/providers";
import { StakeAmountInput } from "@/components/stake-amount-input";
import { ConfigWarning } from "@/components/stake-builder";
import { Button, Card } from "@/components/ui";
import { useDemoWallet, usePlayMode } from "@/lib/demo";
import { useI18n } from "@/lib/i18n";
import { sfx } from "@/lib/sound";
import { supabase } from "@/lib/supabase";
import { useRoundHistory } from "@/lib/use-game-config";
import { cn, fmt, uid } from "@/lib/utils";
import {
  CRASH_STEP_MS,
  NEW_GAME_META,
  crashDeathStep,
  crashMaxStep,
  crashMultiplier,
  formatMultiplier,
  type CrashGameId,
} from "@/lib/new-games";

/**
 * The four crash ladders: JetX, Pump, Spaceman and Goal.
 *
 * Unlike Crash (which streams a clock), these settle a *committed* ladder: the server draws the
 * death step when the round starts and stores it, then answers each step with the truth. The
 * browser climbs one rung every `CRASH_STEP_MS` and stops the moment a step says busted, so a
 * tampered client cannot invent a survivor — cash-out is priced by the server against what it
 * has already recorded. Demo mode draws the same geometric ladder locally.
 */

type Config = {
  min_stake: number;
  max_stake: number;
  jetx_enabled: boolean;
  jetx_max_stake: number;
  jetx_edge_percent: number;
  jetx_max_multiplier: number;
  pump_enabled: boolean;
  pump_max_stake: number;
  pump_edge_percent: number;
  pump_max_multiplier: number;
  spaceman_enabled: boolean;
  spaceman_max_stake: number;
  spaceman_edge_percent: number;
  spaceman_max_multiplier: number;
  goal_enabled: boolean;
  goal_max_stake: number;
  goal_edge_percent: number;
  goal_max_multiplier: number;
};

const DEFAULT_CONFIG: Config = {
  min_stake: 1,
  max_stake: 100000,
  jetx_enabled: false,
  jetx_max_stake: 10000,
  jetx_edge_percent: 2.5,
  jetx_max_multiplier: 50,
  pump_enabled: false,
  pump_max_stake: 10000,
  pump_edge_percent: 1,
  pump_max_multiplier: 100,
  spaceman_enabled: false,
  spaceman_max_stake: 10000,
  spaceman_edge_percent: 3,
  spaceman_max_multiplier: 25,
  goal_enabled: false,
  goal_max_stake: 10000,
  goal_edge_percent: 2,
  goal_max_multiplier: 40,
};

type Phase = "idle" | "alive" | "settled";

type StartReply = {
  ok: boolean;
  round_id: string;
  stake_value: number;
  max_step: number;
  step: number;
  status: "alive" | "busted" | "cashed";
  multiplier: number | null;
  next_multiplier?: number;
  balance?: number;
  replayed?: boolean;
};

type StepReply = {
  ok: boolean;
  status: "alive" | "busted" | "cashed";
  step: number;
  multiplier: number;
  payout_value: number;
  next_multiplier?: number;
};

type CashReply = {
  ok: boolean;
  status: "cashed" | "busted";
  step: number;
  multiplier: number;
  stake_value: number;
  payout_points: number;
  balance?: number;
};

type LocalRound = { roundId: string; stake: number; deathStep: number; maxStep: number; edge: number; step: number; alive: boolean };

/** A crash round left open by a reload or a dead connection, kept so it can be finished. */
type Pending = { user: string; game: string; idem: string; roundId: string | null };

const PROGRESS: Record<CrashGameId, { from: string; to: string; trail: string }> = {
  jetx: { from: "rgba(34,211,238,0.28)", to: "rgba(34,211,238,0.02)", trail: "from-cyan-300/80 to-cyan-300/0" },
  pump: { from: "rgba(244,114,182,0.28)", to: "rgba(244,114,182,0.02)", trail: "from-pink-300/80 to-pink-300/0" },
  spaceman: { from: "rgba(124,92,255,0.30)", to: "rgba(124,92,255,0.02)", trail: "from-violet-300/80 to-violet-300/0" },
  goal: { from: "rgba(245,194,75,0.26)", to: "rgba(245,194,75,0.02)", trail: "from-amber-300/80 to-amber-300/0" },
};

const isDefinitive = (message: string) =>
  /POINTS_BELOW_MIN|STAKE_ABOVE_MAX|INSUFFICIENT_POINTS|GAME_DISABLED|AGE_RESTRICTED|ACCOUNT_INACTIVE|AUTH_REQUIRED|INVALID_|ROUND_NOT_FOUND|ROUND_NOT_ALIVE|NOTHING_TO_CASH|LEGAL_CONFIRMATION_REQUIRED|DAILY_LIMIT_REACHED/.test(
    message,
  );

const storageKey = (game: string, user: string) => `pokbet-family-pending:${game}:${user}`;

export function NewGamesCrash({ game }: { game: CrashGameId }) {
  const { lang } = useI18n();
  const th = lang === "th";
  const meta = NEW_GAME_META[game];
  const { profile } = useAuth();
  const { demo } = usePlayMode();
  const demoWallet = useDemoWallet();
  const { wallet, setWallet } = useArcadeWallet(profile?.id ?? null);
  const { rows: history, reload: reloadHistory } = useRoundHistory(game, profile?.id ?? null);

  const [cfg, setCfg] = useState<Config>(DEFAULT_CONFIG);
  const [cfgError, setCfgError] = useState(false);
  const [stakeText, setStakeText] = useState("100");
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [step, setStep] = useState(0);
  const [multiplier, setMultiplier] = useState(1);
  const [roundId, setRoundId] = useState<string | null>(null);
  const [maxStep, setMaxStep] = useState<number | null>(null);
  const [banner, setBanner] = useState<{ won: boolean; text: string; sub?: string } | null>(null);
  const [error, setError] = useState("");
  const [demoRows, setDemoRows] = useState<ArcadeHistoryRow[]>([]);
  const [pending, setPending] = useState<Pending | null>(null);
  const [loaded, setLoaded] = useState(false);

  const local = useRef<LocalRound | null>(null);
  const timer = useRef<number | null>(null);
  const lock = useRef(false);
  const alive = useRef(false);

  useEffect(() => {
    let active = true;
    void supabase.rpc("tcg_eight_games_config").then(({ data, error: rpcError }) => {
      if (!active) return;
      if (rpcError || !data) setCfgError(true);
      else setCfg({ ...DEFAULT_CONFIG, ...(data as Partial<Config>) });
    });
    return () => {
      active = false;
    };
  }, []);

  // A round this player left open (reload, dropped socket) is picked up on the next visit so it
  // can be cashed out or closed instead of vanishing with the stake.
  useEffect(() => {
    let active = true;
    const userId = profile?.id ?? null;
    // Read in a microtask so the reset is not a synchronous setState inside the effect.
    void Promise.resolve().then(() => {
      if (!active) return;
      let row: Pending | null = null;
      if (userId) {
        try {
          const raw = localStorage.getItem(storageKey(game, userId));
          if (raw) {
            const parsed = JSON.parse(raw) as Pending;
            if (parsed.user === userId && parsed.game === game && parsed.idem) row = parsed;
          }
        } catch {
          /* storage unavailable */
        }
      }
      setPending(row);
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, [game, profile?.id]);

  useEffect(
    () => () => {
      if (timer.current) window.clearInterval(timer.current);
    },
    [],
  );

  const enabled = cfg[`${game}_enabled` as const] ?? false;
  const maxStake = Math.min(cfg.max_stake, cfg[`${game}_max_stake` as const] ?? 10000);
  const edge = cfg[`${game}_edge_percent` as const] ?? 2;
  const ceiling = cfg[`${game}_max_multiplier` as const] ?? 50;
  const min = Math.max(1, cfg.min_stake);
  const stake = Math.max(0, Math.floor(Number(stakeText) || 0));
  const balance = demo ? demoWallet.balance : wallet;
  const running = phase === "alive";
  const payout = Math.floor(stake * multiplier);
  // Before the first round the ladder has no committed length, so the ceiling hint is derived
  // from the config instead of a placeholder of one rung (which read "1.03×").
  const ladderStep = maxStep ?? crashMaxStep(edge, ceiling);
  const ladderCeiling = crashMultiplier(ladderStep, edge);

  // The step interval and the cash-out handler both read values that change between renders, so
  // they go through refs instead of capturing a stale closure.
  const roundIdRef = useRef<string | null>(null);
  const stakeRef = useRef(stake);
  useEffect(() => {
    roundIdRef.current = roundId;
    stakeRef.current = stake;
  }, [roundId, stake]);

  const canStart =
    loaded &&
    !busy &&
    !running &&
    !pending &&
    stake >= min &&
    stake <= maxStake &&
    (demo ? stake <= demoWallet.balance : Boolean(profile) && (wallet === null || stake <= wallet)) &&
    (demo || enabled);

  /** Save or clear the open-round marker; it is the only record of a round in flight. */
  const store = (row: Pending | null) => {
    const userId = profile?.id;
    if (userId) {
      try {
        if (row) localStorage.setItem(storageKey(game, userId), JSON.stringify(row));
        else localStorage.removeItem(storageKey(game, userId));
      } catch {
        /* ignore */
      }
    }
    setPending(row);
  };

  const stopClock = () => {
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
  };

  const recordDemo = (stakeValue: number, won: number, label: string) => {
    setDemoRows((rows) =>
      [
        { id: uid(), stake: stakeValue, payout: won, net: won - stakeValue, label, createdAt: new Date().toISOString() },
        ...rows,
      ].slice(0, 8),
    );
  };

  const finishDemo = (stakeValue: number, won: number, atMultiplier: number) => {
    alive.current = false;
    local.current = null;
    stopClock();
    setPhase("settled");
    if (won > 0) demoWallet.gain(won);
    const good = won > 0;
    setBanner({
      won: good,
      text: good ? (th ? `ถอนที่ ${formatMultiplier(atMultiplier)}` : `Cashed out at ${formatMultiplier(atMultiplier)}`) : th ? "แตกก่อนถอน" : "Busted before cash-out",
      sub: good ? `+${fmt(won - stakeValue)} ${th ? "พอยต์" : "pts"}` : `-${fmt(stakeValue)} ${th ? "พอยต์" : "pts"}`,
    });
    recordDemo(stakeValue, won, `×${atMultiplier.toFixed(2)}`);
    if (good) sfx.cashout();
    else sfx.boom();
  };

  const finishReal = (stakeValue: number, reply: CashReply | StepReply) => {
    alive.current = false;
    stopClock();
    setPhase("settled");
    setMultiplier(Number(reply.multiplier ?? multiplier));
    const busted = reply.status === "busted";
    const won = Number(("payout_points" in reply ? reply.payout_points : reply.payout_value) ?? 0);
    if (typeof ("balance" in reply ? reply.balance : undefined) === "number") setWallet(Number((reply as CashReply).balance));
    setBanner({
      won: !busted,
      text: busted ? (th ? "แตกก่อนถอน" : "Busted before cash-out") : th ? `ถอนที่ ${formatMultiplier(Number(reply.multiplier))}` : `Cashed out at ${formatMultiplier(Number(reply.multiplier))}`,
      sub: busted ? `-${fmt(stakeValue)} ${th ? "พอยต์" : "pts"}` : `+${fmt(Math.max(0, won - stakeValue))} ${th ? "พอยต์" : "pts"}`,
    });
    if (busted) sfx.boom();
    else sfx.cashout();
    void reloadHistory();
  };

  const startLocalDemo = () => {
    const maxStepLocal = crashMaxStep(edge, ceiling);
    const deathStep = crashDeathStep(Math.random, edge, ceiling);
    demoWallet.spend(stake);
    local.current = { roundId: uid(), stake, deathStep, maxStep: maxStepLocal, edge, step: 0, alive: true };
    alive.current = true;
    setBanner(null);
    setError("");
    setPhase("alive");
    setStep(0);
    setMultiplier(1);
    setMaxStep(maxStepLocal);
    setRoundId(null);
    sfx.spinStart();
    timer.current = window.setInterval(() => {
      const round = local.current;
      if (!round) return;
      const next = round.step + 1;
      // The server reports the last rung the round *survived*, not the one that killed it, so
      // the bust banner reads the same multiplier in demo and real play.
      if (next >= round.deathStep) {
        round.alive = false;
        setMultiplier(crashMultiplier(round.step, round.edge));
        finishDemo(round.stake, 0, crashMultiplier(round.step, round.edge));
        return;
      }
      round.step = next;
      setStep(next);
      setMultiplier(crashMultiplier(next, round.edge));
      sfx.spinTick();
    }, CRASH_STEP_MS);
  };

  const start = async () => {
    if (!canStart || lock.current) return;
    lock.current = true;
    setBusy(true);
    setBanner(null);
    setError("");
    sfx.bet();

    if (demo) {
      setBusy(false);
      lock.current = false;
      startLocalDemo();
      return;
    }

    const resuming = pending as Pending | null;
    const idem = resuming ? resuming.idem : uid();
    store({ user: profile!.id, game, idem, roundId: resuming ? resuming.roundId : null });
    let { data, error: rpcError } = await supabase.rpc("tcg_crash_family_start", {
      p_game: game,
      p_points: stake,
      p_idem: idem,
      p_legal_confirmed: true,
    });
    if (rpcError && /LEGAL_CONFIRMATION_REQUIRED/.test(rpcError.message ?? "")) {
      ({ data, error: rpcError } = await supabase.rpc("tcg_crash_family_start", {
        p_game: game,
        p_points: stake,
        p_idem: idem,
        p_legal_confirmed: true,
      }));
    }
    if (rpcError || !data) {
      const message = rpcError?.message ?? "";
      if (isDefinitive(message)) {
        store(null);
        setError(th ? `เริ่มรอบไม่สำเร็จ (${arcadeError(rpcError, th)})` : `Round not started (${arcadeError(rpcError, th)})`);
      } else {
        setError(th ? "ยังยืนยันการเริ่มรอบไม่ได้ กรุณาลองอีกครั้ง" : "Round start not confirmed — try again.");
      }
      sfx.error();
      setBusy(false);
      lock.current = false;
      return;
    }
    const reply = data as StartReply;
    store({ user: profile!.id, game, idem, roundId: reply.round_id });
    if (typeof reply.balance === "number") setWallet(reply.balance);
    if (reply.status !== "alive") {
      // A replayed round already settled: show its truth instead of climbing.
      setRoundId(reply.round_id);
      setPhase("settled");
      setBanner({
        won: reply.status === "cashed",
        text: reply.status === "cashed" ? (th ? "รอบนี้ถอนแล้ว" : "This round is already cashed out") : th ? "รอบนี้แตกแล้ว" : "This round already busted",
      });
      store(null);
      setBusy(false);
      lock.current = false;
      void reloadHistory();
      return;
    }
    setRoundId(reply.round_id);
    setMaxStep(reply.max_step);
    setStep(reply.step);
    setMultiplier(Number(reply.multiplier ?? 1));
    setPhase("alive");
    alive.current = true;
    sfx.spinStart();
    startClock();
    setBusy(false);
    lock.current = false;
  };

  const startClock = () => {
    stopClock();
    timer.current = window.setInterval(() => {
      void stepOnce();
    }, CRASH_STEP_MS);
  };

  const stepOnce = async () => {
    const id = roundIdRef.current;
    if (!id || !alive.current) return;
    const { data, error: rpcError } = await supabase.rpc("tcg_crash_family_step", { p_round_id: id });
    if (!alive.current) return;
    if (rpcError || !data) {
      // Do not invent a result. Stop climbing and keep the round so it can be finished later.
      alive.current = false;
      stopClock();
      setPhase("settled");
      setError(th ? "ขาดการเชื่อมต่อ — รอบนี้ยังค้างอยู่ กดตรวจสอบรายการเพื่อทำต่อ" : "Connection lost — the round is still open. Use check pending to finish it.");
      sfx.error();
      return;
    }
    const reply = data as StepReply;
    setMultiplier(Number(reply.multiplier));
    setStep(reply.step);
    if (reply.status === "alive") {
      sfx.spinTick();
      return;
    }
    store(null);
    finishReal(stakeRef.current, reply);
  };

  const cashOut = async () => {
    if (!running || busy || lock.current) return;
    lock.current = true;
    setBusy(true);
    if (demo) {
      const round = local.current;
      if (round) finishDemo(round.stake, Math.floor(round.stake * crashMultiplier(round.step, round.edge)), crashMultiplier(round.step, round.edge));
      setBusy(false);
      lock.current = false;
      return;
    }
    const id = roundIdRef.current;
    if (!id) {
      setBusy(false);
      lock.current = false;
      return;
    }
    const { data, error: rpcError } = await supabase.rpc("tcg_crash_family_cashout", { p_round_id: id });
    if (rpcError || !data) {
      setError(th ? `ถอนไม่สำเร็จ (${arcadeError(rpcError, th)})` : `Cash-out failed (${arcadeError(rpcError, th)})`);
      sfx.error();
      // The round may already be over; ask the server for its truth on the next step.
      setBusy(false);
      lock.current = false;
      return;
    }
    store(null);
    finishReal(Number((data as CashReply).stake_value ?? stakeRef.current), data as CashReply);
    setBusy(false);
    lock.current = false;
  };

  /** Finish a round left open by a reload: cash it out if it survived, otherwise close it. */
  const resumePending = async () => {
    const open = pending as Pending | null;
    if (!open || busy) return;
    setBusy(true);
    setError("");
    if (open.roundId) {
      const { data } = await supabase.rpc("tcg_crash_family_cashout", { p_round_id: open.roundId });
      if (data) {
        store(null);
        finishReal(Number((data as CashReply).stake_value ?? 0), data as CashReply);
        setBusy(false);
        return;
      }
    }
    // No cash to take (never survived, or already settled): let a fresh start close it server-side.
    store(null);
    setBanner({ won: false, text: th ? "ปิดรอบค้างแล้ว" : "Pending round closed" });
    void reloadHistory();
    setBusy(false);
  };

  const title = th ? meta.title[0] : meta.title[1];
  const haze = PROGRESS[game];

  return (
    <ArcadeLayout
      title={title}
      sub={th ? meta.sub[0] : meta.sub[1]}
      playModeDisabled={running}
      stage={
        <div className="relative flex min-h-[26rem] flex-col items-center justify-center gap-5 overflow-hidden px-4 py-8">
          <div className="pointer-events-none absolute inset-0" style={{ background: `radial-gradient(ellipse 75% 60% at 50% 0%, ${haze.from}, transparent 62%)` }} />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-black/60 to-transparent" />
          <ResultBanner mobileLast won={banner ? banner.won : null} text={banner?.text ?? ""} sub={banner?.sub} />

          <div className="relative flex flex-col items-center gap-2">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.22em] text-white/40">
              <Sparkles className="h-3.5 w-3.5" />
              {th ? "ตัวคูณ" : "Multiplier"}
            </div>
            <div
              className={cn(
                "font-display text-6xl font-black tabular-nums transition-colors sm:text-7xl",
                running ? "text-white" : phase === "settled" && banner?.won ? "text-emerald-300" : "text-white/75",
              )}
              aria-live="off"
            >
              {formatMultiplier(multiplier)}
            </div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-white/45">
              <TrendingUp className="h-3.5 w-3.5" />
              {running
                ? th
                  ? `ขั้นที่ ${step} จาก ${ladderStep}`
                  : `Rung ${step} of ${ladderStep}`
                : phase === "settled"
                  ? th
                    ? "รอบจบแล้ว"
                    : "Round finished"
                  : th
                    ? `เพดาน ${formatMultiplier(ladderCeiling)}`
                    : `Ceiling ${formatMultiplier(ladderCeiling)}`}
            </div>
          </div>

          <div className="relative mt-2 h-2 w-full max-w-md overflow-hidden rounded-full bg-white/[0.06]">
            <div
              className={cn("h-full rounded-full bg-gradient-to-r transition-[width] duration-300", haze.trail)}
              style={{ width: `${Math.min(100, (step / Math.max(1, ladderStep)) * 100)}%` }}
            />
          </div>

          <div className="relative mt-1 flex items-center gap-2 text-sm text-white/55">
            <Rocket className={cn("h-4 w-4", running && "motion-safe:animate-pulse")} />
            {running ? (
              <span className="font-mono tabular-nums text-white/85">
                {th ? "ถอนได้" : "Cash out"} {fmt(payout)} {th ? "พอยต์" : "pts"}
              </span>
            ) : (
              <span>{th ? "กดเริ่มรอบแล้วไต่ตัวคูณ ถอนก่อนแตก" : "Start a round, climb the ladder, cash out before it breaks"}</span>
            )}
          </div>
        </div>
      }
      panel={
        <>
          <Card className="flex flex-col gap-3 p-4">
            <BalanceLine balance={busy && !running ? null : balance} demo={demo} th={th} />
            <StakeAmountInput
              value={stakeText}
              onChange={setStakeText}
              th={th}
              min={min}
              max={maxStake}
              disabled={busy || running || !!pending}
              label={th ? "จำนวนเดิมพัน" : "Stake amount"}
            />
            {running ? (
              <Button size="lg" variant="gold" className="w-full" onClick={() => void cashOut()} disabled={busy} loading={busy}>
                {th ? `ถอน ${fmt(payout)} พอยต์` : `Cash out ${fmt(payout)} pts`}
              </Button>
            ) : (
              <Button size="lg" className="w-full" onClick={() => void start()} disabled={!canStart} loading={busy}>
                {!loaded ? "…" : th ? "เริ่มรอบ" : "Start round"}
              </Button>
            )}
            {!demo && !profile && (
              <p className="rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2.5 text-center text-sm text-white/55">
                {th ? "เข้าสู่ระบบเพื่อเล่นด้วยพอยต์จริง หรือสลับเป็นโหมดทดลอง" : "Sign in to play for real points, or switch to demo mode"}
              </p>
            )}
            {!demo && !enabled && !pending && (
              <p className="text-xs text-amber-200">
                {cfgError ? th ? "โหลดการตั้งค่าไม่สำเร็จ เดิมพันจริงปิดอยู่" : "Configuration unavailable; real play is disabled." : th ? "เกมเงินจริงยังไม่เปิดให้บริการ" : "Real play is not yet available."}
              </p>
            )}
            {pending && (
              <div className="flex flex-col gap-2 rounded-xl border border-amber-300/25 bg-amber-300/[0.06] p-3">
                <p role="alert" className="text-xs leading-5 text-amber-100">
                  {th ? "มีรอบค้างจากครั้งก่อน — กดเพื่อปิดรอบ ไม่ปล่อยให้ค้าง" : "A round from your last visit is still open — close it so it does not hang."}
                </p>
                <Button size="sm" variant="gold" onClick={() => void resumePending()} disabled={busy} loading={busy}>
                  {th ? "ปิดรอบค้าง" : "Finish pending round"}
                </Button>
              </div>
            )}
            {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
            <ConfigWarning show={cfgError} th={th} />
          </Card>
          <ArcadeHistory rows={demo ? demoRows : history} th={th} />
        </>
      }
      mobileBar={
        <MobilePlayBar
          label={th ? "เดิมพัน" : "Stake"}
          value={`${fmt(stake)} pts`}
          actionLabel={running ? (th ? `ถอน ${formatMultiplier(multiplier)}` : `Cash out ${formatMultiplier(multiplier)}`) : th ? "เริ่มรอบ" : "Play"}
          onAction={() => void (running ? cashOut() : start())}
          disabled={running ? busy : !canStart}
          loading={busy}
        />
      }
    />
  );
}
