"use client";

import { useRef, useState } from "react";
import { BarChart3 } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, ResultBanner, Seg, useArcadeWallet } from "@/components/arcade-ui";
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
      if (won) sfx.win(); else sfx.land(false);
      setBanner({ won, text: won ? (th ? "กำไร!" : "In profit") : th ? "ไม่ถึงทุน" : "Below stake", sub: `×${total.toFixed(2)} · ${payout > 0 ? "+" : ""}${fmt(payout)}` });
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
      title={th ? "แท่งбар" : "Bars"}
      sub={th ? "กริด 5×6 · เลือก 1–5 แท่ง · รวมตัวคูณจากความสูง" : "A 5×6 grid · pick one to five bars · heights decide the pay"}
      stage={
        <div className="relative flex min-h-[24rem] flex-col items-center justify-center gap-4 px-4 py-8">
          <ResultBanner mobileLast won={banner ? banner.won : null} text={banner?.text ?? ""} sub={banner?.sub} />
          <div className="mx-auto grid w-full max-w-md grid-cols-5 gap-1.5">
            {Array.from({ length: 30 }, (_, i) => {
              const opened = picks.includes(i);
              const face = faces[i];
              const h = face ? 100 : 40 + ((i * 13) % 55);
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => void pick(i)}
                  disabled={!live || busy || opened}
                  className={cn(
                    "relative flex h-20 items-end justify-center overflow-hidden rounded-lg border transition-all",
                    opened ? "border-gold/50 bg-gold/10" : live ? "border-white/12 bg-white/[0.05] hover:border-gold/40 hover:bg-gold/10" : "border-white/[0.06] bg-white/[0.025]",
                  )}
                >
                  {/* the bar grows with its face; hidden faces show a neutral level */}
                  <div
                    className={cn("absolute bottom-0 w-full rounded-t transition-all duration-300", opened ? "bg-gradient-to-t from-gold/50 to-gold/20" : "bg-white/[0.06]")}
                    style={{ height: `${opened ? 22 + (face ?? 1) * 12 : h}%` }}
                  />
                  {opened ? (
                    <span className="relative z-10 pb-1 font-mono text-xs font-bold text-gold">×{barMultiplier(diff, cellsChoice, face ?? 1)}</span>
                  ) : (
                    <BarChart3 className="relative z-10 mb-1.5 h-3.5 w-3.5 text-white/20" />
                  )}
                </button>
              );
            })}
          </div>
          {live || picks.length > 0 ? (
            <div className="flex items-center gap-3 rounded-full border border-white/10 bg-black/35 px-4 py-1.5 text-xs">
              <span className="text-white/45">{th ? "รวม" : "Sum"}</span>
              <span className="font-mono text-base font-bold text-gold">×{sum.toFixed(2)}</span>
              <span className="text-white/30">·</span>
              <span className="text-white/45">{picks.length}/{cellsChoice}</span>
            </div>
          ) : (
            <p className="text-xs text-white/35">{th ? "เลือกจำนวนแท่งแล้วกดเริ่ม" : "Choose how many bars, then start"}</p>
          )}
        </div>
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
          <ArcadeHistory
            rows={demo ? demoRounds : history}
            th={th}
            detail={(row) => {
              const d = row.detail as { cells?: number } | null;
              return `${fmt(row.stake_value)} → ${fmt(row.payout_value)}${d?.cells ? ` · ${d.cells} ${th ? "แท่ง" : "bars"}` : ""}`;
            }}
          />
        </>
      }
    />
  );
}

