"use client";

import { useCallback, useRef, useState } from "react";
import { ArrowUpRight, Shovel } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, ResultBanner, useArcadeWallet } from "@/components/arcade-ui";
import { fmtMult, originalsError, useIdem, useOriginalsConfig, type Settle } from "@/components/games/originals-kit";
import { useAuth, useToast } from "@/components/providers";
import { StakeAmountInput } from "@/components/stake-amount-input";
import { ConfigWarning } from "@/components/stake-builder";
import { Button, Card } from "@/components/ui";
import { useDemoWallet, usePlayMode } from "@/lib/demo";
import { useI18n } from "@/lib/i18n";
import { sfx, tableSfx } from "@/lib/sound";
import { MoleHole } from "@/lib/table-art";
import { useMotionScale, useShake, useSleep } from "@/lib/table-fx";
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
  /** Which hole was struck last, and how — drives the pop/hit/miss animation. */
  const [struck, setStruck] = useState<{ hole: number; kind: "mole" | "miss" } | null>(null);
  /** Holes whose mole is currently showing (a short pop before the strike). */
  const [popped, setPopped] = useState<number[]>([]);
  const [floaty, setFloaty] = useState<string | null>(null);
  // demo only: the hidden mole layout, never sent to the server
  const demoPool = useRef<number[] | null>(null);

  const motion = useMotionScale();
  const sleep = useSleep();
  const { offset: shakeOffset, shake } = useShake();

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
    setStruck(null);
    setPopped([]);
    if (won) {
      tableSfx.payout();
      sfx.win(multiplier >= 8);
      setFloaty(`+${fmt(payout)}`);
    } else {
      sfx.lose();
      setFloaty(th ? "ทุบหลุมว่าง" : "empty hole");
      void shake(9);
    }
    window.setTimeout(() => setFloaty(null), 1150);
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
      const pool = [...(demoPool.current ?? [])].sort((a, b) => a - b);
      if (!safe) {
        setPopped([hole]);
        tableSfx.molePop();
        await sleep(180 * motion);
        setStruck({ hole, kind: "mole" });
        tableSfx.moleHit();
        await sleep(330 * motion);
        finish(false, 0, points, pool, hits, m);
        return;
      }
      setStruck({ hole, kind: "miss" });
      tableSfx.moleMiss();
      await sleep(300 * motion);
      setStruck(null);
      setHits(nextHits);
      setMult(m);
      setFloaty(`×${fmtMult(m)}`);
      window.setTimeout(() => setFloaty(null), 1000);
      tableSfx.shovel();
      if (nextHits.length >= safeTotal) {
        await sleep(380 * motion);
        finish(true, Math.floor(points * m), points, pool, nextHits, m);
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
    if (p.status === "busted") {
      setPopped([hole]);
      tableSfx.molePop();
      await sleep(170 * motion);
      setStruck({ hole, kind: "mole" });
      tableSfx.moleHit();
      await sleep(340 * motion);
      finish(false, 0, points, (p.mole_holes ?? []) as number[], (p.hits ?? []) as number[], Number(p.multiplier ?? 1));
      return;
    }
    setStruck({ hole, kind: "miss" });
    tableSfx.moleMiss();
    await sleep(300 * motion);
    setStruck(null);
    setHits((p.hits ?? []) as number[]);
    setMult(Number(p.multiplier ?? 1));
    tableSfx.shovel();
    if (p.status === "cashed") {
      if (typeof p.balance === "number") setWallet(p.balance);
      await sleep(380 * motion);
      finish(true, Number(p.payout_points ?? 0), points, (p.mole_holes ?? []) as number[], (p.hits ?? []) as number[], Number(p.multiplier ?? 1));
      void reloadHistory();
      return;
    }
    setFloaty(`×${fmtMult(Number(p.multiplier ?? 1))}`);
    window.setTimeout(() => setFloaty(null), 1000);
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
      title={th ? "ทุบตุ่น" : "Whack-a-Mole"}
      sub={th ? `เจ็ดหลุม · ตุ่นซ่อน 1–6 ตัว · ทุบโดนตุ่นตัวคูณขึ้น ทุบหลุมว่างจบ` : "Seven holes, one to six moles — hit one to climb, hit dirt and it ends"}
      stage={
        <div className="relative flex min-h-[26rem] w-full flex-col items-center justify-center gap-4 px-3 py-5 sm:px-5">
          <ResultBanner mobileLast won={banner ? banner.won : null} text={banner?.text ?? ""} sub={banner?.sub} />

          {/* the field: a slab of dug earth with seven holes in it */}
          <div
            className="relative w-full max-w-[27rem]"
            style={{ transform: `translate(${shakeOffset.x}px, ${shakeOffset.y}px)` }}
          >
            <div
              className="relative overflow-hidden rounded-[1.3rem] px-3 pb-4 pt-5"
              style={{
                background:
                  "radial-gradient(120% 90% at 50% 0%, #6b4a2a 0%, #503620 40%, #3a2814 72%, #251a0c 100%)",
                boxShadow: "inset 0 2px 0 rgba(255,214,160,0.18), inset 0 -8px 24px rgba(0,0,0,0.6), 0 24px 60px -26px rgba(0,0,0,0.9)",
              }}
            >
              {/* clods and pebbles on the surface */}
              {[...Array(26)].map((_, i) => {
                const x = (i * 37) % 97;
                const y = (i * 61) % 93;
                const r = 0.6 + ((i * 13) % 9) / 6;
                return (
                  <span
                    key={i}
                    className="pointer-events-none absolute rounded-full"
                    style={{
                      left: `${x}%`,
                      top: `${y}%`,
                      width: `${r * 5}px`,
                      height: `${r * 4}px`,
                      background: i % 3 === 0 ? "rgba(0,0,0,0.28)" : "rgba(190,150,100,0.16)",
                    }}
                  />
                );
              })}

              <div className="relative flex flex-wrap items-end justify-center gap-x-1 gap-y-1">
                {Array.from({ length: HOLES }, (_, i) => {
                  const opened = hits.includes(i);
                  const isMole = Boolean(moleHoles?.includes(i));
                  const isStruck = struck?.hole === i;
                  const showingMole = isStruck && struck?.kind === "mole";
                  const missed = isStruck && struck?.kind === "miss";
                  const state: "idle" | "mole" | "hit" | "miss" | "revealed" = showingMole
                    ? "hit"
                    : missed
                      ? "miss"
                      : isMole && moleHoles
                        ? "revealed"
                        : "idle";
                  const armed = live && !opened;
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => void pick(i)}
                      disabled={!live || busy || opened}
                      aria-label={`${th ? "หลุม" : "Hole"} ${i + 1}${opened ? (th ? " เปิดแล้ว" : " opened") : ""}`}
                      className={cn(
                        "group relative flex w-[13%] min-w-[3.4rem] max-w-[4.1rem] flex-col items-center justify-end rounded-xl pb-1 pt-1 transition-transform",
                        armed && "hover:-translate-y-0.5 active:translate-y-0.5",
                        opened && !isMole && "opacity-95",
                        !live && !opened && "opacity-90",
                      )}
                    >
                      {/* an amber halo marks the holes you may still hit */}
                      {armed ? (
                        <span className="pointer-events-none absolute inset-x-1 bottom-3 h-2.5 rounded-full bg-amber-300/20 blur-[3px] fx-tap-pulse" />
                      ) : null}
                      <span className={cn(showingMole && "animate-[mole-struck_320ms_ease-in_both]")}>
                        <MoleHole state={state} size={72} uid={`h${i}`} />
                      </span>
                      {/* a safe hit earns a tick, a revealed mole a cross */}
                      {opened && !isMole ? (
                        <span className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-400 text-[10px] font-black text-emerald-950 shadow">
                          ✓
                        </span>
                      ) : null}
                      {isMole && !showingMole ? (
                        <span className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-[10px] font-black text-white shadow">
                          ✕
                        </span>
                      ) : null}
                      <span className="mt-0.5 text-[9px] font-bold uppercase tracking-[0.16em] text-amber-200/30">{i + 1}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* floating multiplier / payout over the field */}
            {floaty ? (
              <div className="pointer-events-none absolute inset-x-0 top-1/3 flex justify-center">
                <span
                  className={cn(
                    "animate-[float-up_1050ms_ease-out_both] rounded-full px-3.5 py-1.5 font-mono text-xl font-black shadow-xl",
                    banner && !banner.won
                      ? "bg-rose-950/85 text-rose-200 ring-1 ring-rose-400/40"
                      : "bg-black/75 text-gold ring-1 ring-gold/40",
                  )}
                >
                  {floaty}
                </span>
              </div>
            ) : null}
          </div>

          {/* the live meter under the field */}
          <div className="flex w-full max-w-[27rem] items-center gap-2 rounded-xl border border-white/[0.07] bg-black/35 px-3 py-2">
            <Shovel className="h-4 w-4 shrink-0 text-amber-300/70" />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/35">
                  {th ? "เก็บแล้ว" : "Cleared"} <span className="font-mono text-white/60">{hits.length}/{safeTotal}</span>
                </span>
                <span className="font-mono text-sm font-bold text-gold">×{fmtMult(mult)}</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-gold transition-[width] duration-400"
                  style={{ width: `${safeTotal ? (hits.length / safeTotal) * 100 : 0}%` }}
                />
              </div>
            </div>
            {live && hits.length > 0 ? (
              <span className="flex shrink-0 items-center gap-0.5 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                <ArrowUpRight className="h-3 w-3" />×{fmtMult(nextMult)}
              </span>
            ) : null}
          </div>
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
