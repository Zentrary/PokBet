"use client";

import { useRef, useState } from "react";
import { Gauge } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobilePlayBar, ResultBanner, useArcadeWallet } from "@/components/arcade-ui";
import {
  fmtMult,
  originalsError,
  useIdem,
  useOriginalsConfig,
  type Settle,
} from "@/components/games/originals-kit";
import { useAuth, useToast } from "@/components/providers";
import { StakeAmountInput } from "@/components/stake-amount-input";
import { ConfigWarning } from "@/components/stake-builder";
import { Button, Card } from "@/components/ui";
import { useDemoWallet, usePlayMode } from "@/lib/demo";
import { useI18n } from "@/lib/i18n";
import { sfx, tableSfx } from "@/lib/sound";
import { supabase } from "@/lib/supabase";
import { useRoundHistory, type RoundRow } from "@/lib/use-game-config";
import { cn, fmt } from "@/lib/utils";
import { useMotionScale, useSleep } from "@/lib/table-fx";
import { usePublicRtp } from "@/lib/use-public-rtp";

/**
 * Drill. Pick one of three coloured rigs and a target multiplier; all three rigs
 * sink at once and only the one you backed is your bet. A rig stops at
 * min(cap, (1 − edge)/u), so P(stop ≥ target) = (1 − edge)/target, and the round
 * pays the TARGET — RTP is exactly 98% at every setting.
 *
 * Paying the value a rig actually reached (an earlier build) makes RTP diverge:
 * E[stop ; stop ≥ t] has the shape S(t) = 0.98 + ∫ p(s) ds, which grows without
 * bound as the target falls and paid up to 4,150%. A 2% "dead rig" branch that
 * returned 1.0 was equally broken the other way — it removed 2% of win
 * probability, taking RTP to 0.98 − 0.02·target. Both are gone.
 */

const RIGS = [
  { id: 1, name: ["สว่านแดง", "Red drill"], ring: "#ff5d6c", glow: "#ff9aa3" },
  { id: 2, name: ["สว่านเขียว", "Green drill"], ring: "#3ddc97", glow: "#8ff0c6" },
  { id: 3, name: ["สว่านทอง", "Gold drill"], ring: "#f5c24b", glow: "#ffe6a3" },
] as const;

const DRILL_TRAVEL_MS = 760;
const DRILL_STOP_STAGGER_MS = 125;
const DRILL_SETTLE_MS = 110;

/**
 * The axis is logarithmic in the multiplier and always spans one decade past the
 * target, so the target line sits at a comfortable two-thirds depth whatever it
 * is — ×2 and ×2000 are equally readable. Without this, every high target pins
 * to the bottom of the shaft and the chart tells you nothing.
 */
function depthPct(mult: number, target: number) {
  if (mult <= 1) return 0;
  const top = Math.max(3, target * 10);
  return Math.min(100, (Math.log(mult) / Math.log(top)) * 100);
}

/**
 * One drill rig in the race: a shaft bored into layered rock, with the bit at
 * its final depth, a marker where the player's target sits, and a flag showing
 * whether this rig got there. Everything that matters is on the same vertical
 * axis, so "did it reach the line?" is readable at a glance.
 */
function DrillRig({
  rig,
  depth,
  active,
  target,
  drawn,
  short,
  won,
  busy,
  selectedRig,
  motionScale,
  onPick,
  th,
}: {
  rig: (typeof RIGS)[number];
  depth: number;
  active: boolean;
  target: number;
  drawn: number;
  short: boolean;
  won: boolean;
  busy: boolean;
  selectedRig: number;
  motionScale: number;
  onPick: () => void;
  th: boolean;
}) {
  const targetPct = depthPct(target, target);
  const stopDelay = rig.id === selectedRig ? DRILL_STOP_STAGGER_MS * 2 : rig.id < selectedRig ? 0 : DRILL_STOP_STAGGER_MS;
  return (
    <div className={cn("flex flex-1 flex-col gap-2 transition-opacity", active ? "opacity-100" : "opacity-55 hover:opacity-80")}>
      <button
        type="button"
        onClick={onPick}
        disabled={busy}
        className={cn(
          "relative h-[16rem] sm:h-[20rem] w-full overflow-hidden rounded-2xl border transition-shadow",
          active ? "border-white/25 shadow-[0_0_0_1px_rgba(255,255,255,0.06),0_10px_30px_-12px_rgba(0,0,0,0.9)]" : "border-white/[0.07]",
        )}
        style={{ background: "linear-gradient(180deg,#12151d 0%,#0a0c11 100%)" }}
      >
        {/* rock strata, getting older and redder with depth */}
        <div
          className="absolute inset-0"
          style={{
            backgroundImage:
              "repeating-linear-gradient(180deg, rgba(120,90,60,0.20) 0 7px, rgba(255,255,255,0.035) 7px 9px, transparent 9px 23px)",
          }}
        />
        <div className="absolute inset-0" style={{ background: "linear-gradient(180deg, transparent 45%, rgba(140,60,30,0.22) 100%)" }} />

        {/* depth ticks every 10% */}
        {[10, 20, 30, 40, 50, 60, 70, 80, 90].map((t) => (
          <div key={t} className="absolute left-0 h-px w-2 bg-white/15" style={{ top: `${t}%` }} />
        ))}

        {/* the target line — the single most important reference */}
        <div className="absolute inset-x-0" style={{ top: `${targetPct}%` }}>
          <div className="h-px w-full" style={{ background: `repeating-linear-gradient(90deg, ${rig.ring}88 0 4px, transparent 4px 8px)` }} />
          <div
            className="absolute -top-2 right-1 rounded px-1 py-px font-mono text-[10px] font-black leading-tight"
            style={{ background: `${rig.ring}22`, color: rig.ring }}
          >
            ×{fmtMult(target)}
          </div>
        </div>

        {/* the bore hole the bit has carved */}
        <div
          className="absolute left-1/2 top-0 w-[10px] -translate-x-1/2 rounded-b-sm"
          style={{ height: `${Math.max(2, depth)}%`, background: "rgba(0,0,0,0.55)", boxShadow: `inset 0 0 6px rgba(0,0,0,0.9)` }}
        />

        {/* the bit + drill head */}
        <div
          className="absolute left-1/2 -translate-x-1/2 transition-[top] ease-out"
          style={{
            top: `calc(${depth}% - 1.9rem)`,
            transitionDuration: `${DRILL_TRAVEL_MS * motionScale}ms`,
            transitionDelay: `${stopDelay * motionScale}ms`,
          }}
        >
          <div
            className={cn("mx-auto h-5 w-[7px] rounded-sm", busy && "animate-[drill-bore_420ms_linear_infinite]")}
            style={{
              background: `linear-gradient(180deg,${rig.glow},${rig.ring})`,
              boxShadow: `0 0 10px ${rig.ring}77`,
              animationDuration: `${420 * motionScale}ms`,
            }}
          />
          <div
            className="mx-auto h-0 w-0 border-x-[7px] border-t-[13px] border-x-transparent"
            style={{ borderTopColor: short ? "#7b8391" : rig.ring }}
          />
          {busy ? (
            <div className="absolute -bottom-1 left-1/2 h-3 w-6 -translate-x-1/2 rounded-full bg-white/25 blur-[5px] animate-[dust-puff_500ms_ease-out_infinite]" />
          ) : null}
        </div>

        {/* the verdict stamp */}
        {drawn > 0 && !busy ? (
          <div className="absolute inset-x-0 bottom-1.5 flex justify-center">
            <span
              className={cn(
                "rounded-full px-2 py-0.5 font-mono text-[11px] font-black tabular-nums",
                won ? "bg-emerald-400/15 text-emerald-300 ring-1 ring-emerald-400/40" : "bg-white/[0.06] text-white/45",
              )}
            >
              ×{fmtMult(drawn)} {won ? "✓" : short ? (th ? "ไม่ถึง" : "short") : ""}
            </span>
          </div>
        ) : null}

        {active ? (
          <span className="absolute left-1.5 top-1.5 rounded bg-black/60 px-1 py-px text-[10px] font-black uppercase tracking-wider" style={{ color: rig.ring }}>
            {th ? "เดิมพัน" : "bet"}
          </span>
        ) : null}
      </button>

      <div className="flex items-center justify-center gap-1.5 text-[11px] font-semibold" style={{ color: active ? rig.ring : "rgba(255,255,255,0.4)" }}>
        <span className="h-2 w-2 rounded-full" style={{ background: rig.ring }} />
        {th ? rig.name[0] : rig.name[1]}
      </div>
    </div>
  );
}

export function DrillGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const rtpMap = usePublicRtp();
  const { profile } = useAuth();
  const { push } = useToast();
  const { config, loading: configLoading, usingDefaults } = useOriginalsConfig();
  const { demo } = usePlayMode();
  const demoWallet = useDemoWallet();
  const { wallet, setWallet } = useArcadeWallet(profile?.id ?? null);
  const { rows: history, reload: reloadHistory } = useRoundHistory("drill", profile?.id ?? null);
  const idem = useIdem();
  const [demoRounds, setDemoRounds] = useState<RoundRow[]>([]);


  const [pointsText, setPointsText] = useState("100");
  const [targetText, setTargetText] = useState("2");
  const [rig, setRig] = useState<1 | 2 | 3>(1);
  const [busy, setBusy] = useState(false);
  const [mults, setMults] = useState<number[] | null>(null);
  const [banner, setBanner] = useState<{ won: boolean; text: string; sub?: string } | null>(null);
  const lock = useRef(false);
  const motionScale = useMotionScale();
  const sleep = useSleep();

  const points = Math.max(0, Math.floor(Number(pointsText) || 0));
  const target = Math.max(0, Math.floor((Number(targetText) || 0) * 100) / 100);
  const maxStake = Number(config.drill.max_stake || 10000);
  const balance = demo ? demoWallet.balance : wallet;
  const edge = Number(config.drill.edge || 2);
  const winChance = target > 1 ? (100 - edge) / target : 100;

  const canPlay =
    config.drill.enabled &&
    !configLoading &&
    !busy &&
    target >= 1.01 &&
    points >= config.min_points &&
    points <= maxStake &&
    (demo ? points <= demoWallet.balance : Boolean(profile) && (wallet === null || points <= wallet));

  const resolveRound = async ({
    drawn,
    won,
    payout,
    multiplier,
    stake,
    balanceAfter,
  }: {
    drawn: number[];
    won: boolean;
    payout: number;
    multiplier: number;
    stake: number;
    balanceAfter?: number;
  }) => {
    const animationMs = Math.round(
      (DRILL_TRAVEL_MS + DRILL_STOP_STAGGER_MS * 2 + DRILL_SETTLE_MS) * motionScale,
    );
    // The result is already fixed by the demo/server. Start all three bits at
    // once, let the chosen rig stop last, then show the result and unlock play.
    setMults(drawn);
    tableSfx.drillSpin(animationMs);
    await sleep(animationMs);

    if (won) {
      tableSfx.drillBreak();
      sfx.win(multiplier >= 10);
      setBanner({
        won: true,
        text: th ? "เจาะถึงเป้า" : "Hit the target",
        sub: `×${fmtMult(multiplier)} · +${fmt(payout)}`,
      });
    } else {
      tableSfx.drillBit(6);
      sfx.land(false);
      setBanner({ won: false, text: th ? "ไม่ถึงเป้า" : "Missed", sub: `-${fmt(stake)} ${th ? "พอยต์" : "pts"}` });
    }

    if (demo) {
      if (payout > 0) demoWallet.gain(payout);
      setDemoRounds((rounds) =>
        [
          { created_at: new Date().toISOString(), won, stake_value: stake, payout_value: payout, detail: { multipliers: drawn, drill: rig, target } } as RoundRow,
          ...rounds,
        ].slice(0, 8),
      );
    } else {
      if (typeof balanceAfter === "number") setWallet(balanceAfter);
      void reloadHistory();
    }
    setBusy(false);
    lock.current = false;
  };

  const play = async () => {
    if (!canPlay || lock.current) return;
    lock.current = true;
    setBusy(true);
    setBanner(null);
    setMults(null);
    sfx.bet();

    if (demo) {
      // Mirror the server draw exactly; the odds are fixed before the animation.
      const drawn: number[] = [];
      for (let i = 0; i < 3; i++) {
        const u = Math.max(Math.random(), 1e-8);
        drawn.push(Math.floor(Math.min(config.drill.max_multiplier, (1 - edge / 100) / u) * 100) / 100);
      }
      const mine = drawn[rig - 1];
      const won = mine >= target;
      const multiplier = Math.min(target, config.drill.max_multiplier);
      const payout = won ? Math.floor(points * multiplier) : 0;
      demoWallet.spend(points);
      await resolveRound({ drawn, won, payout, multiplier, stake: points });
      return;
    }

    const key = idem.take();
    const { data, error } = await supabase.rpc("tcg_drill_play", {
      p_points: points,
      p_target: target,
      p_drill: rig,
      p_idem: key,
      p_legal_confirmed: true,
    });
    if (error) {
      setBusy(false);
      lock.current = false;
      push(originalsError(error.message, th), "error");
      sfx.error();
      return;
    }
    idem.clear();
    const payload = data as Settle & { multipliers: number[]; multiplier: number; won: boolean };
    await resolveRound({
      drawn: payload.multipliers.map(Number),
      won: payload.won,
      payout: Number(payload.payout_points),
      multiplier: Number(payload.multiplier),
      stake: points,
      balanceAfter: payload.balance,
    });
  };

  return (
    <ArcadeLayout
      compactLayout
      title={th ? "แท่นเจาะ" : "Drill Rig"}
      sub={th ? `ตั้งเป้าความลึก · สามสว่านเจาะพร้อมกัน · จ่ายเฉพาะดอกที่ถึงเส้นเป้า` : "Set the depth · three rigs bore at once · only your bit pays if it crosses the line"}
      stage={
        <div className="relative flex w-full flex-col justify-center gap-3 px-3 py-5 sm:px-5">
          <ResultBanner compact mobileLast won={banner ? banner.won : null} text={banner?.text ?? ""} sub={banner?.sub} />

          {/* the read-out strip: what you're asking for, and who is racing */}
          <div className="flex items-stretch gap-2">
            <div className="flex flex-1 items-center justify-between rounded-xl border border-gold/25 bg-gold/[0.07] px-3 py-2">
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-gold/70">{th ? "เป้าที่ตั้งไว้" : "Your target"}</div>
                <div className="font-mono text-xl font-black leading-tight text-gold">×{fmtMult(target)}</div>
              </div>
              <div className="text-right">
                <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/35">{th ? "โอกาสชนะ" : "Win chance"}</div>
                <div className="font-mono text-sm font-bold text-white/70">{winChance.toFixed(1)}%</div>
              </div>
            </div>
            <div className="flex flex-col justify-center rounded-xl border border-white/[0.07] bg-black/25 px-2.5 py-2 text-center">
              <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/35">{th ? "จ่ายถ้าชนะ" : "Pays"}</div>
              <div className="font-mono text-sm font-black text-emerald-300">{fmt(Math.floor(points * Math.min(target, config.drill.max_multiplier)))}</div>
            </div>
          </div>

          {/* three rigs on the same depth axis */}
          <div className="flex gap-2">
            {RIGS.map((r, i) => (
              <DrillRig
                key={r.id}
                rig={r}
                depth={mults ? depthPct(mults[i], target) : 0}
                active={rig === r.id}
                target={target}
                drawn={mults ? mults[i] : 0}
                short={Boolean(mults && mults[i] < target)}
                won={Boolean(mults && mults[i] >= target)}
                busy={busy}
                selectedRig={rig}
                motionScale={motionScale}
                onPick={() => !busy && setRig(r.id)}
                th={th}
              />
            ))}
          </div>

          <p className="text-center text-[11px] leading-relaxed text-white/35">
            {th
              ? "ทั้งสามสว่านเจาะพร้อมกันในความลึกเดียวกัน — จ่ายเฉพาะดอกที่คุณเลือก และต้องถึงเส้นเป้า"
              : "All three bits sink together through the same rock — only your rig pays, and only if it crosses your line"}
          </p>
        </div>
      }
      below={
        <ArcadeHistory
          compact
          rows={demo ? demoRounds : history}
          th={th}
          detail={(row) => {
            const d = row.detail as { multipliers?: number[]; drill?: number; target?: number } | null;
            const m = d?.multipliers?.[(d.drill ?? 1) - 1];
            return `${fmt(row.stake_value)} → ${fmt(row.payout_value)}${m ? ` · ×${fmtMult(Number(m))}` : ""}`;
          }}
        />
      }
      panel={
        <>
          <Card className="flex flex-col gap-3 p-4">
            <BalanceLine balance={balance} demo={demo} th={th} />
            <StakeAmountInput
              value={pointsText}
              onChange={setPointsText}
              th={th}
              max={maxStake}
              disabled={busy}
              rtpPercent={rtpMap.drill}
            />
            <div>
              <div className="mb-1.5 flex items-center justify-between text-[12px] font-semibold uppercase tracking-[0.14em] text-white/40">
                <span>{th ? "เป้าตัวคูณ" : "Target"}</span>
                <span className="text-white/55">{th ? "โอกาสชนะ" : "Win chance"} {winChance.toFixed(2)}%</span>
              </div>
              <div className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-black/25 p-1">
                <button type="button" disabled={busy} onClick={() => setTargetText((t) => String(Math.max(1.01, Math.floor(Number(t) / 2 * 100) / 100)))} className="rounded-lg px-2.5 py-1.5 text-xs font-bold text-white/50 hover:bg-white/10 hover:text-white disabled:opacity-40">
                  ÷2
                </button>
                <input
                  inputMode="decimal"
                  value={targetText}
                  onChange={(e) => setTargetText(e.target.value.replace(/[^0-9.]/g, ""))}
                  disabled={busy}
                  className="min-w-0 flex-1 bg-transparent text-center font-mono text-lg font-bold tabular-nums text-white outline-none"
                />
                <button type="button" disabled={busy} onClick={() => setTargetText((t) => String(Math.min(1_000_000, Math.floor(Number(t) * 2 * 100) / 100)))} className="rounded-lg px-2.5 py-1.5 text-xs font-bold text-white/50 hover:bg-white/10 hover:text-white disabled:opacity-40">
                  ×2
                </button>
              </div>
            </div>
            <div>
              <div className="mb-1.5 text-[12px] font-semibold uppercase tracking-[0.14em] text-white/40">{th ? "เลือกสว่าน" : "Your drill"}</div>
              <div className="grid grid-cols-3 gap-1 rounded-xl border border-white/[0.07] bg-black/25 p-1">
                {RIGS.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    disabled={busy}
                    onClick={() => setRig(r.id)}
                    className={cn("flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold transition", rig === r.id ? "bg-white/10 text-white" : "text-white/50 hover:bg-white/[0.06]")}
                  >
                    <span className="h-2 w-2 rounded-full" style={{ background: r.ring }} />
                    {r.name[0].replace("สว่าน", "")}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-white/[0.05] bg-black/20 px-3 py-2 text-xs text-white/45">
              <span className="flex items-center gap-1.5"><Gauge className="h-3.5 w-3.5" />{th ? "จ่ายตามเป้าที่ตั้งไว้" : "Pays your target"}</span>
              <span className="font-mono text-gold">≥×{targetText || "0"}</span>
            </div>
            {!demo && !profile ? (
              <p className="rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2.5 text-center text-sm text-white/55">
                {th ? "เข้าสู่ระบบเพื่อเล่นจริง หรือใช้โหมดทดลอง" : "Sign in to play for real, or switch to demo"}
              </p>
            ) : (
              <Button onClick={play} disabled={!canPlay} className="w-full">
                {busy ? (th ? "กำลังเจาะ…" : "Drilling…") : th ? "เจาะเลย" : "Drill"}
              </Button>
            )}
            <ConfigWarning show={usingDefaults} th={th} />
          </Card>
        </>
      }
      mobileBar={
        <MobilePlayBar
          result={banner}
          label={th ? "เดิมพัน · เป้าหมาย" : "Stake · target"}
          value={`${fmt(points)} ${th ? "พอยต์" : "pts"} · ×${target.toFixed(2)}`}
          actionLabel={busy ? (th ? "กำลังเจาะ…" : "Drilling…") : th ? "เจาะเลย" : "Drill"}
          onAction={() => void play()}
          disabled={!canPlay}
          loading={busy}
        />
      }
    />
  );
}
