"use client";

import { useRef, useState } from "react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobilePlayBar, scrollToGameStage, ResultBanner, Seg, useArcadeWallet } from "@/components/arcade-ui";
import { originalsError, useIdem, useOriginalsConfig, type Settle } from "@/components/games/originals-kit";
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

/**
 * Bars. A 5×6 grid of 30 bars, one to five picks. The bar's height (face 1–6)
 * decides what it is worth given the difficulty and how many bars you are
 * opening; the round pays the sum of the picked bars' multipliers.
 *
 * Faces stay hidden until the picks are in — `tcg_bars_pick` returns only the
 * bar you just opened, and the underlying `bar_faces` column is revoked.
 */

type Diff = "easy" | "medium" | "hard" | "expert";

/**
 * Mirror of tcg_bars_multiplier: the server's twenty tables, face 1 (the tallest
 * bar) last on each row. Faces are drawn 34/28/21/10/6/1 of 100; a board of c bars
 * sums c faces and each is worth 1/c of the one-bar ladder, so every combination
 * lands at 97.9%-98.5% RTP.
 */
const FACE_W = [34, 28, 21, 10, 6, 1];

const BAR_TABLE: Record<Diff, number[][]> = {
  easy: [
    [0.4, 0.6, 1.2, 1.51, 3.01, 9.04],
    [0.2, 0.3, 0.6, 0.75, 1.51, 4.52],
    [0.13, 0.2, 0.4, 0.5, 1.0, 3.01],
    [0.1, 0.15, 0.3, 0.38, 0.75, 2.26],
    [0.08, 0.12, 0.24, 0.3, 0.6, 1.81],
  ],
  medium: [
    [0.33, 0.53, 1.17, 1.52, 3.37, 11.91],
    [0.17, 0.26, 0.59, 0.76, 1.68, 5.95],
    [0.11, 0.18, 0.39, 0.51, 1.12, 3.97],
    [0.08, 0.13, 0.29, 0.38, 0.84, 2.98],
    [0.07, 0.11, 0.23, 0.3, 0.67, 2.38],
  ],
  hard: [
    [0.27, 0.46, 1.12, 1.5, 3.69, 15.4],
    [0.13, 0.23, 0.56, 0.75, 1.85, 7.7],
    [0.09, 0.15, 0.37, 0.5, 1.23, 5.13],
    [0.07, 0.11, 0.28, 0.37, 0.92, 3.85],
    [0.05, 0.09, 0.22, 0.3, 0.74, 3.08],
  ],
  expert: [
    [0.21, 0.38, 1.05, 1.45, 3.97, 19.53],
    [0.11, 0.19, 0.53, 0.73, 1.98, 9.76],
    [0.07, 0.13, 0.35, 0.48, 1.32, 6.51],
    [0.05, 0.1, 0.26, 0.36, 0.99, 4.88],
    [0.04, 0.08, 0.21, 0.29, 0.79, 3.91],
  ],
};

function barMultiplier(diff: Diff, cells: number, face: number): number {
  const row = BAR_TABLE[diff][Math.min(Math.max(1, cells), 5) - 1];
  return row[Math.min(Math.max(1, face), 6) - 1];
}

type Payload = Settle & {
  round_id?: string;
  cells?: number;
  picks?: number[];
  cell?: number;
  face?: number;
  faces?: number[];
  picks_left?: number;
  potential?: number;
};

export function BarsGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile } = useAuth();
  const { push } = useToast();
  const { config, loading: configLoading, usingDefaults } = useOriginalsConfig();
  const { demo } = usePlayMode();
  const demoWallet = useDemoWallet();
  const { wallet, setWallet } = useArcadeWallet(profile?.id ?? null);
  const { rows: history, reload: reloadHistory } = useRoundHistory("bars", profile?.id ?? null);
  const idem = useIdem();
  const [demoRounds, setDemoRounds] = useState<RoundRow[]>([]);


  const [pointsText, setPointsText] = useState("100");
  const [diff, setDiff] = useState<Diff>("easy");
  const [cellsChoice, setCellsChoice] = useState(1);
  const [busy, setBusy] = useState(false);
  const [roundId, setRoundId] = useState<string | null>(null);
  const [picks, setPicks] = useState<number[]>([]);
  const [faces, setFaces] = useState<Record<number, number>>({});
  const [sum, setSum] = useState(0);
  const [banner, setBanner] = useState<{ won: boolean; text: string; sub?: string } | null>(null);
  // demo only: the hidden 30-face layout, never sent to the server
  const demoFacesRef = useRef<number[] | null>(null);

  const points = Math.max(0, Math.floor(Number(pointsText) || 0));
  const maxStake = Number(config.bars.max_stake || 10000);
  const balance = demo ? demoWallet.balance : wallet;
  const live = roundId !== null;
  const picksLeft = cellsChoice - picks.length;

  const canStart =
    config.bars.enabled && !configLoading && !busy && !live && points >= config.min_points && points <= maxStake &&
    (demo ? points <= demoWallet.balance : Boolean(profile) && (wallet === null || points <= wallet));

  const reset = () => {
    setRoundId(null);
    setPicks([]);
    setFaces({});
    setSum(0);
  };

  const finish = (won: boolean, payout: number, total: number, stake: number, balanceAfter?: number) => {
    window.setTimeout(() => {
      tableSfx.barsLock(cellsChoice);
      if (won) {
        sfx.win(total >= 3);
        tableSfx.payout();
      } else sfx.land(false);
      setBanner({ won, text: won ? (th ? "กำไร!" : "In profit") : th ? "ไม่ถึงทุน" : "Below stake", sub: `${payout > 0 ? "+" : ""}${fmt(payout)} ${th ? "พอยต์" : "pts"}` });
      setBusy(false);
      setRoundId(null);
      if (demo) {
        if (payout > 0) demoWallet.gain(payout);
        setDemoRounds((r) => [{ created_at: new Date().toISOString(), won, stake_value: stake, payout_value: payout, detail: { cells: cellsChoice, difficulty: diff } } as RoundRow, ...r].slice(0, 8));
      } else {
        if (typeof balanceAfter === "number") setWallet(balanceAfter);
        void reloadHistory();
      }
    }, 420);
  };

  const start = async () => {
    if (!canStart) return;
    setBusy(true);
    setBanner(null);
    setPicks([]);
    setFaces({});
    setSum(0);
    sfx.bet();

    if (demo) {
      demoWallet.spend(points);
      // 30 faces weighted 34/28/21/10/6/1
      const total = FACE_W.reduce((a, b) => a + b, 0);
      const drawn: number[] = [];
      for (let i = 0; i < 30; i++) {
        let roll = Math.random() * total;
        let f = 1;
        for (let k = 0; k < FACE_W.length; k++) {
          if (roll < FACE_W[k]) { f = k + 1; break; }
          roll -= FACE_W[k];
        }
        drawn.push(f);
      }
      demoFacesRef.current = drawn;
      setRoundId(`demo-${Date.now()}`);
      setBusy(false);
      return;
    }

    const { data, error } = await supabase.rpc("tcg_bars_start", {
      p_points: points,
      p_difficulty: diff,
      p_cells: cellsChoice,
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
    setBusy(false);
  };

  const pick = async (cell: number) => {
    if (!live || busy || picks.includes(cell)) return;
    setBusy(true);

    if (demo) {
      const drawn = demoFacesRef.current ?? [];
      const face = drawn[cell] ?? 1;
      const nextPicks = [...picks, cell];
      const nextFaces = { ...faces, [cell]: face };
      const nextSum = nextPicks.reduce((s, c) => s + barMultiplier(diff, cellsChoice, nextFaces[c] ?? drawn[c] ?? 1), 0);
      tableSfx.barRise(barMultiplier(diff, cellsChoice, face));
      setPicks(nextPicks);
      setFaces(nextFaces);
      setSum(nextSum);
      if (nextPicks.length >= cellsChoice) {
        finish(nextSum > 1, Math.floor(points * nextSum), nextSum, points);
      } else {
        setBusy(false);
      }
      return;
    }

    const { data, error } = await supabase.rpc("tcg_bars_pick", { p_round_id: roundId, p_cell: cell });
    if (error) {
      setBusy(false);
      push(originalsError(error.message, th), "error");
      return;
    }
    const p = data as Payload;
    tableSfx.barRise(Number(p.face ?? 1) / 6);
    setPicks((p.picks ?? []) as number[]);
    if (p.face) setFaces((f) => ({ ...f, [cell]: Number(p.face) }));
    const total = Number(p.multiplier ?? 0);
    setSum(total);
    if (p.status === "cashed") {
      // the final pick settles the round and reveals every face
      const all = (p.faces ?? []) as number[];
      if (all.length) setFaces(Object.fromEntries(all.map((f, i) => [i, Number(f)])));
      finish(total > 1, Number(p.payout_points ?? 0), total, points, p.balance);
      return;
    }
    setBusy(false);
  };


  return (
    <ArcadeLayout
      compactLayout
      title={th ? "แท่งไม้วัด" : "Bar Gauge"}
      sub={th ? "เลือกหนึ่งถึงห้าแท่งจากกริด 5×6 ความสูงของแท่งคือตัวคูณ" : "Pick one to five bars from a 5×6 grid. Their heights set the multiplier."}
      stage={
        <div className="relative flex w-full flex-col items-center justify-center gap-3 px-3 py-5 sm:px-5">
          <ResultBanner compact mobileLast won={banner ? banner.won : null} text={banner?.text ?? ""} sub={banner?.sub} />

          {/* the gauge wall: 30 slots, each revealing a bar of variable height */}
          <div className="relative w-full max-w-[34rem] rounded-2xl border border-white/[0.07] bg-black/35 p-2.5">
            {/* the 1.0× reference line, so a short bar reads as a loss at a glance */}
            <div className="pointer-events-none absolute inset-x-2.5 bottom-[3.4rem] z-10 border-t border-dashed border-gold/25" />
            <div className="pointer-events-none absolute bottom-[3.15rem] right-3 z-10 rounded bg-black/70 px-1 font-mono text-[10px] font-bold text-gold/50">1.0×</div>

            <div className="relative grid grid-cols-6 gap-1">
              {Array.from({ length: 30 }, (_, i) => {
                const opened = picks.includes(i);
                const face = faces[i];
                const mult = opened ? barMultiplier(diff, cellsChoice, face ?? 1) : 0;
                const height = opened ? Math.max(8, Math.min(100, mult * 22)) : 6 + ((i * 13) % 9);
                const good = opened && mult >= 1;
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => void pick(i)}
                    disabled={!live || busy || opened}
                    aria-label={`Bar ${i + 1}`}
                    className={cn(
                      "relative flex h-[3.5rem] sm:h-[4.5rem] items-end justify-center overflow-hidden rounded-md border-x border-b border-t transition-colors",
                      opened
                        ? good
                          ? "border-gold/40 bg-gold/[0.06]"
                          : "border-rose-500/30 bg-rose-500/[0.05]"
                        : live
                          ? "border-white/10 bg-white/[0.035] hover:bg-gold/10"
                          : "border-white/[0.05] bg-white/[0.02]",
                    )}
                  >
                    {/* the slot's base */}
                    <div className="absolute inset-x-0 bottom-0 h-[3px] bg-white/[0.06]" />

                    {/* the bar */}
                    <div
                      className={cn(
                        "absolute inset-x-[3px] bottom-[3px] rounded-t-[3px] transition-[height] duration-500",
                        opened
                          ? good
                            ? "bg-gradient-to-t from-amber-600 via-gold to-amber-200 shadow-[0_0_10px_rgba(245,194,75,0.35)]"
                            : "bg-gradient-to-t from-rose-900 to-rose-500"
                          : "bg-white/[0.07]",
                      )}
                      style={{
                        height: `${height}%`,
                        animation: opened ? "bar-rise 520ms cubic-bezier(0.34,1.3,0.64,1) both" : undefined,
                        transformOrigin: "bottom",
                      }}
                    />
                    {/* gloss on the lit bars */}
                    {opened && good ? <div className="pointer-events-none absolute inset-x-[3px] bottom-[3px] w-[30%] rounded-t-[3px] bg-white/20" style={{ height: `${height}%` }} /> : null}

                    {opened ? (
                      <span className={cn("relative z-10 mb-1 font-mono text-[10px] font-black", good ? "text-amber-950" : "text-rose-200")}>
                        {mult.toFixed(2)}
                      </span>
                    ) : (
                      <span className="relative z-10 mb-1.5 font-mono text-[10px] text-white/30">{i + 1}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {live || picks.length > 0 ? (
            <div className="flex items-center gap-3 rounded-full border border-white/10 bg-black/40 px-4 py-1.5 text-xs">
              <span className="text-white/45">{th ? "รวม" : "Sum"}</span>
              <span className={cn("font-mono text-base font-bold", sum >= 1 ? "text-gold" : "text-rose-300")}>×{sum.toFixed(2)}</span>
              <span className="text-white/30">·</span>
              <span className="font-mono text-white/50">{picks.length}/{cellsChoice}</span>
              {picks.length > 0 && picks.length < cellsChoice ? (
                <span className="text-[10px] text-emerald-300/80">{th ? "เก็บได้ทุกเมื่อ" : "cash out anytime"}</span>
              ) : null}
            </div>
          ) : (
            <p className="text-xs text-white/35">{th ? "เลือกจำนวนแท่งแล้วกดเริ่ม" : "Choose how many bars, then start"}</p>
          )}
        </div>
      }
      below={
        <ArcadeHistory
          compact
          rows={demo ? demoRounds : history}
          th={th}
          detail={(row) => {
            const d = row.detail as { cells?: number } | null;
            return `${fmt(row.stake_value)} → ${fmt(row.payout_value)}${d?.cells ? ` · ${d.cells} ${th ? "แท่ง" : "bars"}` : ""}`;
          }}
        />
      }
      panel={
        <>
          <Card className="flex flex-col gap-3 p-4">
            <BalanceLine balance={balance} demo={demo} th={th} />
            <StakeAmountInput value={pointsText} onChange={setPointsText} th={th} max={maxStake} disabled={busy || live} />
            <div>
              <div className="mb-1.5 text-[12px] font-semibold uppercase tracking-[0.14em] text-white/40">{th ? "ระดับ" : "Difficulty"}</div>
              <Seg
                value={diff}
                onChange={(v) => setDiff(v as Diff)}
                disabled={busy || live}
                options={[
                  { value: "easy", label: th ? "ง่าย" : "Easy" },
                  { value: "medium", label: th ? "กลาง" : "Medium" },
                  { value: "hard", label: th ? "ยาก" : "Hard" },
                  { value: "expert", label: th ? "โหด" : "Expert" },
                ]}
              />
            </div>
            <div>
              <div className="mb-1.5 flex items-center justify-between text-[12px] font-semibold uppercase tracking-[0.14em] text-white/40">
                <span>{th ? "จำนวนแท่ง" : "Bars"}</span>
                <span className="text-white/55">{live ? picksLeft : cellsChoice} {th ? "เหลือ" : "left"}</span>
              </div>
              <div className="grid grid-cols-5 gap-1 rounded-xl border border-white/[0.07] bg-black/25 p-1">
                {[1, 2, 3, 4, 5].map((c) => (
                  <button
                    key={c}
                    type="button"
                    disabled={busy || live}
                    onClick={() => setCellsChoice(c)}
                    className={cn("rounded-lg py-1.5 text-xs font-bold transition", cellsChoice === c ? "bg-white/10 text-white" : "text-white/45 hover:bg-white/[0.06]")}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
            {!demo && !profile ? (
              <p className="rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2.5 text-center text-sm text-white/55">
                {th ? "เข้าสู่ระบบเพื่อเล่นจริง หรือใช้โหมดทดลอง" : "Sign in to play for real, or switch to demo"}
              </p>
            ) : live ? (
              <p className="rounded-xl border border-gold/20 bg-gold/[0.06] px-3 py-2.5 text-center text-sm text-gold/80">
                {th ? "เปิดแท่งให้ครบ " : "Open "}{picksLeft}{th ? " แท่ง" : " more"} — {th ? "จ่ายอัตโนมัติ" : "pays automatically"}
              </p>
            ) : (
              <Button onClick={() => void start()} disabled={!canStart} className="w-full">
                {busy ? (th ? "กำลังเริ่ม…" : "Starting…") : th ? "เริ่ม" : "Start"}
              </Button>
            )}
            <ConfigWarning show={usingDefaults} th={th} />
          </Card>
        </>
      }
      mobileBar={
        <MobilePlayBar
          result={banner}
          label={live ? (th ? "เลือกแท่ง" : "Pick a bar") : th ? "เดิมพัน" : "Stake"}
          value={live ? `${picks.length}/${cellsChoice} · ×${sum.toFixed(2)}` : `${fmt(points)} ${th ? "พอยต์" : "pts"}`}
          actionLabel={live ? (th ? "ไปเลือกบนกระดาน" : "Choose on board") : th ? "เริ่ม" : "Start"}
          onAction={() => {
            if (live) scrollToGameStage();
            else void start();
          }}
          disabled={busy || (!live && !canStart)}
          loading={busy}
        />
      }
    />
  );
}

