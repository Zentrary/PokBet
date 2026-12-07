"use client";

import { useRef, useState } from "react";
import { ArrowLeftRight, Gauge } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, ResultBanner, arcadeError, useArcadeWallet } from "@/components/arcade-ui";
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
import { sfx } from "@/lib/sound";
import { supabase } from "@/lib/supabase";
import { useRoundHistory, type RoundRow } from "@/lib/use-game-config";
import { cn, fmt } from "@/lib/utils";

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

function DrillRig({ rig, depth, active, short, won }: { rig: (typeof RIGS)[number]; depth: number; active: boolean; short: boolean; won: boolean }) {
  return (
    <div className={cn("flex flex-1 flex-col items-center gap-2 transition", active ? "opacity-100" : "opacity-45")}>
      <div className="relative h-56 w-full overflow-hidden rounded-2xl border border-white/[0.07] bg-gradient-to-b from-white/[0.05] to-black/40">
        {/* strata */}
        <div className="absolute inset-0 opacity-40" style={{ backgroundImage: "repeating-linear-gradient(180deg, rgba(255,255,255,0.05) 0 2px, transparent 2px 12px)" }} />
        {/* the drill bit sinking in */}
        <div
          className="absolute left-1/2 top-2 -translate-x-1/2 transition-[top] duration-700 ease-out"
          style={{ top: `${8 + depth * 0.62}%` }}
        >
          <div className="flex flex-col items-center">
            <div className="h-16 w-3 rounded-sm" style={{ background: `linear-gradient(180deg, ${rig.glow}, ${rig.ring})` }} />
            <div className="h-5 w-0 border-x-[7px] border-t-[14px] border-x-transparent" style={{ borderTopColor: short ? "#6b7280" : rig.ring }} />
          </div>
        </div>
        {short ? (
          <div className="absolute inset-x-0 bottom-3 text-center text-[11px] font-bold uppercase tracking-wider text-white/35">
            short
          </div>
        ) : null}
      </div>
      <div className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: active ? rig.ring : undefined }}>
        <span className="h-2 w-2 rounded-full" style={{ background: rig.ring }} />
        {rig.name[0]}
        {won ? <span className="text-emerald-300">✓</span> : null}
      </div>
    </div>
  );
}

export function DrillGame() {
  const { lang } = useI18n();
  const th = lang === "th";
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

  const play = async () => {
    if (!canPlay || lock.current) return;
    lock.current = true;
    setBusy(true);
    setBanner(null);
    setMults(null);
    sfx.bet();

    if (demo) {
      // mirror the server draw exactly
      const drawn: number[] = [];
      for (let i = 0; i < 3; i++) {
        const u = Math.max(Math.random(), 1e-8);
        drawn.push(Math.floor(Math.min(config.drill.max_multiplier, (1 - edge / 100) / u) * 100) / 100);
      }
      const mine = drawn[rig - 1];
      const won = mine >= target;
      const payout = won ? Math.floor(points * Math.min(target, config.drill.max_multiplier)) : 0;
      demoWallet.spend(points);
      window.setTimeout(() => {
        setMults(drawn);
        if (won) {
          demoWallet.gain(payout);
          sfx.win();
          setBanner({ won: true, text: th ? "เจาะถึงเป้า" : "Hit the target", sub: `+${fmt(payout)} ${th ? "พอยต์" : "pts"}` });
        } else {
          sfx.land(false);
          setBanner({ won: false, text: th ? "ไม่ถึงเป้า" : "Missed", sub: `-${fmt(points)} ${th ? "พอยต์" : "pts"}` });
        }
        setDemoRounds((r) =>
          [
            { created_at: new Date().toISOString(), won, stake_value: points, payout_value: payout, detail: { multipliers: drawn, drill: rig, target } } as RoundRow,
            ...r,
          ].slice(0, 8),
        );
        setBusy(false);
        lock.current = false;
      }, 900);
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
    window.setTimeout(() => {
      setMults(payload.multipliers.map(Number));
      if (payload.won) {
        sfx.win();
        setBanner({ won: true, text: th ? "เจาะถึงเป้า" : "Hit the target", sub: `×${fmtMult(Number(payload.multiplier))} · +${fmt(Number(payload.payout_points))}` });
      } else {
        sfx.land(false);
        setBanner({ won: false, text: th ? "ไม่ถึงเป้า" : "Missed", sub: `-${fmt(points)} ${th ? "พอยต์" : "pts"}` });
      }
      if (typeof payload.balance === "number") setWallet(payload.balance);
      void reloadHistory();
      setBusy(false);
      lock.current = false;
    }, 900);
  };

  const depths = mults ? mults.map((m) => Math.min(100, (Math.log(m) / Math.log(50)) * 62)) : [0, 0, 0];

  return (
    <ArcadeLayout
      title={th ? "สว่านเจาะ" : "Drill"}
      sub={th ? `เลือก 1 จาก 3 สว่าน · ชนะเมื่อตัวคูณ ≥ เป้า` : "Pick one of three drills · win when it reaches your target"}
      stage={
        <div className="relative flex min-h-[22rem] flex-col justify-center gap-4 px-4 py-8">
          <ResultBanner mobileLast won={banner ? banner.won : null} text={banner?.text ?? ""} sub={banner?.sub} />
          <div className="flex gap-3">
            {RIGS.map((r, i) => (
              <button key={r.id} type="button" onClick={() => !busy && setRig(r.id)} className="flex flex-1">
                <DrillRig
                  rig={r}
                  depth={mults ? depths[i] : 0}
                  active={rig === r.id}
                  short={Boolean(mults && mults[i] < target)}
                  won={Boolean(mults && mults[i] >= target)}
                />
              </button>
            ))}
          </div>
          {mults ? (
            <div className="grid grid-cols-3 gap-3">
              {mults.map((m, i) => (
                <div key={i} className={cn("rounded-xl border px-2 py-1.5 text-center", i === rig - 1 ? "border-gold/40 bg-gold/10" : "border-white/[0.07] bg-black/25")}>
                  <div className="font-mono text-sm font-bold tabular-nums" style={{ color: i === rig - 1 ? "#f5c24b" : undefined }}>
                    ×{fmtMult(m)}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-center text-xs text-white/35">
              {th ? "สามสว่านจะเจาะพร้อมกัน แต่เดิมพันเฉพาะอันที่เลือก" : "All three drills run at once — only your pick is your bet"}
            </p>
          )}
        </div>
      }
      panel={
        <>
          <Card className="flex flex-col gap-3 p-4">
            <BalanceLine balance={balance} demo={demo} th={th} />
            <StakeAmountInput value={pointsText} onChange={setPointsText} th={th} max={maxStake} disabled={busy} />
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
              <span className="flex items-center gap-1.5"><Gauge className="h-3.5 w-3.5" />{th ? "จ่ายตามที่สว่านไปถึง" : "Pays what the drill reaches"}</span>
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
          <ArcadeHistory
            rows={demo ? demoRounds : history}
            th={th}
            detail={(row) => {
              const d = row.detail as { multipliers?: number[]; drill?: number; target?: number } | null;
              const m = d?.multipliers?.[(d.drill ?? 1) - 1];
              return `${fmt(row.stake_value)} → ${fmt(row.payout_value)}${m ? ` · ×${fmtMult(Number(m))}` : ""}`;
            }}
          />
        </>
      }
    />
  );
}
