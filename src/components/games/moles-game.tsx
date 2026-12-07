"use client";

import { useRef, useState } from "react";
import { ArrowUpRight, Bomb, Coins } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, ResultBanner, useArcadeWallet } from "@/components/arcade-ui";
import { fmtMult, originalsError, useIdem, useOriginalsConfig, type Settle } from "@/components/games/originals-kit";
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
 * Moles. Seven holes, 1–6 of them hold a mole. Open a safe hole and the
 * multiplier climbs the published table; clear every safe hole and the round
 * pays automatically. Opening a mole ends it. Cashing out after at least one
 * safe hole pays; cashing out with none refunds the stake.
 */

const HOLES = 7;

/**
 * Mirror of tcg_moles_multiplier, kept as the literal table rather than computed:
 * two cells sit on an exact half-cent (0.98 / P = 8.575 and 1.715) and JS rounds
 * those up where Postgres rounds to even, so a formula would disagree with the
 * server by one cent on the board. Seven holes, no replacement; the table is
 * 0.98 / P(clear k) so every cash-out strategy returns the same 98%.
 */
const MOLES_TABLE: Record<number, number[]> = {
  1: [1.14, 1.37, 1.72, 2.29, 3.43, 6.86],
  2: [1.37, 2.06, 3.43, 6.86, 20.58],
  3: [1.72, 3.43, 8.57, 34.3],
  4: [2.29, 6.86, 34.3],
  5: [3.43, 20.58],
  6: [6.86],
};

export function molesMultiplier(moles: number, hits: number): number {
  if (hits <= 0) return 1;
  const row = MOLES_TABLE[moles];
  if (!row) return 0;
  return row[Math.min(hits, row.length) - 1];
}

type Payload = Settle & {
  round_id?: string;
  moles?: number;
  hits?: number[];
  hits_count?: number;
  next_multiplier?: number;
  potential?: number;
  mole_holes?: number[];
  hit_hole?: number;
};

export function MolesGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile } = useAuth();
  const { push } = useToast();
  const { config, loading: configLoading, usingDefaults } = useOriginalsConfig();
  const { demo } = usePlayMode();
  const demoWallet = useDemoWallet();
  const { wallet, setWallet } = useArcadeWallet(profile?.id ?? null);
  const { rows: history, reload: reloadHistory } = useRoundHistory("moles", profile?.id ?? null);
  const idem = useIdem();
  const [demoRounds, setDemoRounds] = useState<RoundRow[]>([]);

  const [pointsText, setPointsText] = useState("100");
  const [molesChoice, setMolesChoice] = useState(3);
  const [busy, setBusy] = useState(false);
  const [roundId, setRoundId] = useState<string | null>(null);
  const [moles, setMoles] = useState(3);
  const [hits, setHits] = useState<number[]>([]);
  const [moleHoles, setMoleHoles] = useState<number[] | null>(null);
  const [mult, setMult] = useState(1);
  const [nextMult, setNextMult] = useState(1);
  const [banner, setBanner] = useState<{ won: boolean; text: string; sub?: string } | null>(null);
  // demo only: the hidden mole layout, never sent to the server
  const demoPool = useRef<number[] | null>(null);

  const points = Math.max(0, Math.floor(Number(pointsText) || 0));
  const maxStake = Number(config.moles.max_stake || 10000);
  const balance = demo ? demoWallet.balance : wallet;
  const live = roundId !== null;
  const safeTotal = HOLES - moles;

  const canStart =
    config.moles.enabled && !configLoading && !busy && !live && points >= config.min_points && points <= maxStake &&
    (demo ? points <= demoWallet.balance : Boolean(profile) && (wallet === null || points <= wallet));

  const reset = () => {
    setRoundId(null);
    setHits([]);
    setMoleHoles(null);
    setMult(1);
    setNextMult(1);
  };

  const finish = (won: boolean, payout: number, stake: number, pool: number[] | null, finalHits: number[], multiplier: number) => {
    setMoleHoles(pool);
    setMult(multiplier);
    if (won) sfx.win(); else sfx.land(false);
    setBanner({
      won,
      text: won ? (th ? "เก็บกำไร" : "Cashed out") : th ? "เจอตุ่น!" : "Hit a mole",
      sub: `×${fmtMult(multiplier)} · ${payout > 0 ? "+" : ""}${fmt(payout)}`,
    });
    if (demo) {
      if (payout > 0) demoWallet.gain(payout);
      setDemoRounds((r) =>
        [{ created_at: new Date().toISOString(), won, stake_value: stake, payout_value: payout, detail: { moles, hits: finalHits } } as RoundRow, ...r].slice(0, 8),
      );
    }
    setBusy(false);
    setRoundId(null);
  };

  const start = async () => {
    if (!canStart) return;
    setBusy(true);
    setBanner(null);
    setHits([]);
    setMoleHoles(null);
    setMult(1);
    sfx.bet();

    if (demo) {
      demoWallet.spend(points);
      const pool = Array.from({ length: HOLES }, (_, i) => i).sort(() => Math.random() - 0.5).slice(0, molesChoice);
      setRoundId(`demo-${Date.now()}`);
      setMoles(molesChoice);
      setMoleHoles(null);
      setNextMult(molesMultiplier(molesChoice, 1));
      setBusy(false);
      // remember the pool privately for the demo picks
      demoPool.current = pool;
      return;
    }

    const { data, error } = await supabase.rpc("tcg_moles_start", {
      p_points: points,
      p_moles: molesChoice,
      p_idem: idem.take(),
      p_legal_confirmed: true,
    });
    if (error) {
      setBusy(false);
      push(originalsError(error.message, th), "error");
      sfx.error();
      return;
    }
    idem.clear();
    const p = data as Payload;
    setRoundId(p.round_id!);
    setMoles(Number(p.moles));
    setNextMult(Number(p.next_multiplier));
    setBusy(false);
  };

  const pick = async (hole: number) => {
    if (!live || busy || hits.includes(hole)) return;
    setBusy(true);

    if (demo) {
      const safe = !(demoPool.current ?? []).includes(hole);
      const nextHits = safe ? [...hits, hole] : hits;
      const m = molesMultiplier(moles, nextHits.length);
      if (!safe) {
        window.setTimeout(() => finish(false, 0, points, [...(demoPool.current ?? [])].sort((a, b) => a - b), hits, m), 400);
        return;
      }
      setHits(nextHits);
      setMult(m);
      if (nextHits.length >= safeTotal) {
        window.setTimeout(() => finish(true, Math.floor(points * m), points, [...(demoPool.current ?? [])].sort((a, b) => a - b), nextHits, m), 400);
      } else {
        setNextMult(molesMultiplier(moles, nextHits.length + 1));
        setBusy(false);
      }
      return;
    }

    const { data, error } = await supabase.rpc("tcg_moles_pick", { p_round_id: roundId, p_hole: hole });
    if (error) {
      setBusy(false);
      push(originalsError(error.message, th), "error");
      return;
    }
    const p = data as Payload;
    const k = Number(p.hits_count ?? 0);
    setHits((p.hits ?? []) as number[]);
    setMult(Number(p.multiplier ?? 1));
    if (p.status === "busted") {
      window.setTimeout(() => finish(false, 0, points, (p.mole_holes ?? []) as number[], (p.hits ?? []) as number[], Number(p.multiplier ?? 1)), 350);
      return;
    }
    if (p.status === "cashed") {
      if (typeof p.balance === "number") setWallet(p.balance);
      window.setTimeout(() => finish(true, Number(p.payout_points ?? 0), points, (p.mole_holes ?? []) as number[], (p.hits ?? []) as number[], Number(p.multiplier ?? 1)), 350);
      void reloadHistory();
      return;
    }
    setNextMult(Number(p.next_multiplier ?? 1));
    setBusy(false);
  };

  const cashout = async () => {
    if (!live || busy || hits.length === 0) return;
    setBusy(true);

    if (demo) {
      const m = molesMultiplier(moles, hits.length);
      const payout = Math.floor(points * m);
      finish(true, payout, points, [...(demoPool.current ?? [])].sort((a, b) => a - b), hits, m);
      return;
    }

    const { data, error } = await supabase.rpc("tcg_moles_cashout", { p_round_id: roundId });
    if (error) {
      setBusy(false);
      push(originalsError(error.message, th), "error");
      return;
    }
    const p = data as Payload;
    if (typeof p.balance === "number") setWallet(p.balance);
    finish(true, Number(p.payout_points ?? 0), points, (p.mole_holes ?? null) as number[] | null, (p.hits ?? hits) as number[], Number(p.multiplier ?? 1));
    void reloadHistory();
  };

  return (
    <ArcadeLayout
      title={th ? "ตุ่นโมล" : "Moles"}
      sub={th ? `เจาะ 7 หลุม · มีตุ่น 1–6 ตัว · เก็บหลุมปลอดภัยให้ครบ` : "Seven holes, one to six moles · clear the safe ones"}
      stage={
        <div className="relative flex min-h-[22rem] flex-col items-center justify-center gap-5 px-4 py-8">
          <ResultBanner mobileLast won={banner ? banner.won : null} text={banner?.text ?? ""} sub={banner?.sub} />
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {Array.from({ length: HOLES }, (_, i) => {
              const opened = hits.includes(i);
              const isMole = moleHoles?.includes(i);
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => void pick(i)}
                  disabled={!live || busy || opened}
                  className={cn(
                    "relative flex h-20 w-20 flex-col items-center justify-center rounded-2xl border-2 transition-all",
                    !live && "border-white/[0.07] bg-white/[0.03]",
                    live && !opened && "border-gold/30 bg-white/[0.05] hover:-translate-y-0.5 hover:border-gold/60",
                    opened && !isMole && "border-emerald-400/50 bg-emerald-400/10",
                    isMole && "border-rose-500/60 bg-rose-500/15",
                  )}
                >
                  {isMole ? (
                    <Bomb className="h-6 w-6 text-rose-400" />
                  ) : opened ? (
                    <Coins className="h-6 w-6 text-emerald-300" />
                  ) : (
                    <div className="h-7 w-7 rounded-full border-2 border-dashed border-white/20" />
                  )}
                  <span className={cn("mt-1 text-[10px] font-bold uppercase tracking-wider", opened ? "text-white/60" : "text-white/25")}>
                    {isMole ? (th ? "ตุ่น" : "mole") : opened ? (th ? "รอด" : "safe") : i + 1}
                  </span>
                </button>
              );
            })}
          </div>
          {live ? (
            <div className="flex items-center gap-3 rounded-full border border-white/10 bg-black/35 px-4 py-1.5 text-xs">
              <span className="text-white/45">{th ? "ตัวคูณ" : "Multiplier"}</span>
              <span className="font-mono text-base font-bold text-gold">×{fmtMult(mult)}</span>
              <ArrowUpRight className="h-3.5 w-3.5 text-emerald-400" />
              <span className="font-mono text-white/50">×{fmtMult(nextMult)}</span>
            </div>
          ) : (
            <p className="text-xs text-white/35">
              {th ? "เลือกจำนวนตุ่นแล้วกดเริ่ม" : "Pick a mole count and start"}
            </p>
          )}
        </div>
      }
      panel={
        <>
          <Card className="flex flex-col gap-3 p-4">
            <BalanceLine balance={balance} demo={demo} th={th} />
            <StakeAmountInput value={pointsText} onChange={setPointsText} th={th} max={maxStake} disabled={busy || live} />
            <div>
              <div className="mb-1.5 flex items-center justify-between text-[12px] font-semibold uppercase tracking-[0.14em] text-white/40">
                <span>{th ? "จำนวนตุ่น" : "Moles"}</span>
                <span className="text-white/55">{safeTotal} {th ? "หลุมปลอดภัย" : "safe holes"}</span>
              </div>
              <div className="grid grid-cols-6 gap-1 rounded-xl border border-white/[0.07] bg-black/25 p-1">
                {[1, 2, 3, 4, 5, 6].map((m) => (
                  <button
                    key={m}
                    type="button"
                    disabled={busy || live}
                    onClick={() => setMolesChoice(m)}
                    className={cn("rounded-lg px-1 py-1.5 text-xs font-bold transition", molesChoice === m ? "bg-white/10 text-white" : "text-white/45 hover:bg-white/[0.06]")}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-white/[0.05] bg-black/20 px-3 py-2">
                <div className="text-[10px] uppercase tracking-wider text-white/35">{th ? "ตอนนี้" : "Now"}</div>
                <div className="font-mono text-sm font-bold text-white/80">×{fmtMult(mult)}</div>
              </div>
              <div className="rounded-xl border border-white/[0.05] bg-black/20 px-3 py-2">
                <div className="text-[10px] uppercase tracking-wider text-white/35">{th ? "ถัดไป" : "Next"}</div>
                <div className="font-mono text-sm font-bold text-emerald-300">×{fmtMult(live ? nextMult : molesMultiplier(molesChoice, 1))}</div>
              </div>
            </div>
            {!demo && !profile ? (
              <p className="rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2.5 text-center text-sm text-white/55">
                {th ? "เข้าสู่ระบบเพื่อเล่นจริง หรือใช้โหมดทดลอง" : "Sign in to play for real, or switch to demo"}
              </p>
            ) : live ? (
              <Button onClick={() => void cashout()} disabled={busy || hits.length === 0} className="w-full">
                {hits.length === 0
                  ? th ? "เปิดหลุมแรกก่อน" : "Open a hole first"
                  : busy ? "…" : `${th ? "เก็บ" : "Cash out"} ×${fmtMult(mult)}`}
              </Button>
            ) : (
              <Button onClick={() => void start()} disabled={!canStart} className="w-full">
                {busy ? (th ? "กำลังเริ่ม…" : "Starting…") : th ? "เริ่ม" : "Start"}
              </Button>
            )}
            <ConfigWarning show={usingDefaults} th={th} />
          </Card>
          <ArcadeHistory rows={demo ? demoRounds : history} th={th} detail={(row) => `${fmt(row.stake_value)} → ${fmt(row.payout_value)}`} />
        </>
      }
    />
  );
}
