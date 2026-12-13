"use client";

import { useCallback, useRef, useState } from "react";
import { Dices } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobilePlayBar, ResultBanner, useArcadeWallet } from "@/components/arcade-ui";
import { Board } from "@/components/games/snakes-board";
import { fmtMult, originalsError, useIdem, useOriginalsConfig, type Settle } from "@/components/games/originals-kit";
import { useAuth, useToast } from "@/components/providers";
import { StakeAmountInput } from "@/components/stake-amount-input";
import { ConfigWarning } from "@/components/stake-builder";
import { Button, Card } from "@/components/ui";
import { useDemoWallet, usePlayMode } from "@/lib/demo";
import { useI18n } from "@/lib/i18n";
import { sfx, tableSfx } from "@/lib/sound";
import { supabase } from "@/lib/supabase";
import { tumblingFace, useAnimation, useMotionScale, useSleep } from "@/lib/table-fx";
import { Die3D } from "@/lib/table-art";
import { useRoundHistory, type RoundRow } from "@/lib/use-game-config";
import { cn, fmt } from "@/lib/utils";
import { useWinCelebration } from "@/lib/win-animations";
import { particlePresets, useFullscreenParticles } from "@/lib/particles";
import { rtpEngine } from "@/lib/rtp-stats";

/**
 * Snakes & Ladders. Two dice walk a token round an eleven-tile circuit; each
 * safe landing multiplies the running stake by that tile's printed factor.
 * Land on a snake and the round dies. Five rolls maximum, and the fifth
 * auto-cashes.
 *
 * The whole round is animated through a single async run: shake → roll → hop
 * tile by tile → bite or bank. Results are fetched first and animated toward,
 * so the dice can never land on a face the settlement disagrees with.
 */

type Diff = "easy" | "medium" | "hard" | "expert" | "master";

const TILES = 11;

/**
 * The same fixed layouts the server deals (tcg_snakes_start). They were picked
 * by exhaustive search over every C(11, n) arrangement so each rung's exact
 * RTP sits on the published number; the demo wallet draws from this table too
 * so practice and play feel identical. Tiles are 0-based.
 */
const SNAKE_COUNT: Record<Diff, number> = { easy: 1, medium: 3, hard: 5, expert: 7, master: 9 };

const SNAKE_LAYOUT: Record<Diff, number[]> = {
  easy: [3],
  medium: [1, 4, 10],
  hard: [0, 3, 7, 8, 10],
  expert: [1, 2, 3, 4, 6, 7, 8],
  master: [0, 1, 2, 4, 5, 7, 8, 9, 10],
};

/**
 * Mirror of tcg_snakes_multiplier, kept as the literal tables. The board wraps,
 * so a formula based on (1 - n/11)^5 is wrong; these tables were fitted instead
 * so that, holding the fixed layout above, the mean of the five-multiplier
 * product lands on 98%: easy 97.62, medium 97.99, hard 97.99, expert 97.92,
 * master 99.12 (no nine-of-eleven layout reaches 98 exactly — master is the
 * high-variance rung by design).
 *
 * That figure is only correct when all five rolls play out, which is why the
 * round can no longer be banked early: stopping after a lucky roll kept the
 * upside and skipped the remaining bust risk, and optimal play returned
 * 109%-179% depending on the rung.
 */
const TILE_TABLE: Record<Diff, number[]> = {
  easy: [0.8036, 0.8527, 0.9037, 0.9577, 1.0148, 1.0758, 1.1409, 1.2089, 1.282, 1.358, 1.4401],
  medium: [1.011, 1.072, 1.136, 1.205, 1.277, 1.353, 1.435, 1.521, 1.612, 1.709, 1.811],
  hard: [1.364, 1.446, 1.533, 1.624, 1.722, 1.825, 1.935, 2.051, 2.174, 2.304, 2.443],
  expert: [2.092, 2.218, 2.351, 2.492, 2.642, 2.8, 2.969, 3.147, 3.336, 3.536, 3.748],
  master: [5.175, 5.357, 5.544, 5.738, 5.939, 6.147, 6.363, 6.585, 6.815, 7.054, 7.3],
};

function tileMultiplier(diff: Diff, tile: number): number {
  const row = TILE_TABLE[diff];
  return row[Math.min(Math.max(1, tile), 11) - 1];
}

const DIFF_LABEL: Record<Diff, [string, string]> = {
  easy: ["มือใหม่", "Novice"],
  medium: ["นักเดินทาง", "Traveller"],
  hard: ["นักผจญภัย", "Adventurer"],
  expert: ["ผู้เชี่ยวชาญ", "Expert"],
  master: ["จอมยุทธ์", "Grandmaster"],
};

type Payload = Settle & {
  round_id?: string;
  dice?: number[];
  position?: number;
  rolls?: number[];
  snake_tiles?: number[];
  snakes?: number;
  potential?: number;
  rolls_left?: number;
  stake_value?: number;
};

/** A single die: 3D-thin so it can tumble, settling on the rolled face. */
/** One die in the tray: a real 3D cube that tumbles and settles on its face. */
function Die({
  face,
  size = 52,
  rolling,
  landing,
  spin = 0,
}: {
  face: number;
  size?: number;
  rolling: boolean;
  landing: boolean;
  spin?: number;
}) {
  return (
    <div
      className={cn(
        "transition-transform",
        landing && "animate-[die-land_420ms_cubic-bezier(0.2,0.9,0.3,1.4)_both]",
      )}
    >
      <Die3D face={face} size={size} rolling={rolling} spin={spin} />
    </div>
  );
}

export function SnakesGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile } = useAuth();
  const { push } = useToast();
  const { config, loading: configLoading, usingDefaults } = useOriginalsConfig();
  const { demo } = usePlayMode();
  const demoWallet = useDemoWallet();
  const { wallet, setWallet } = useArcadeWallet(profile?.id ?? null);
  const { rows: history, reload: reloadHistory } = useRoundHistory("snakes", profile?.id ?? null);
  const idem = useIdem();
  const [demoRounds, setDemoRounds] = useState<RoundRow[]>([]);

  const [pointsText, setPointsText] = useState("100");
  const [diff, setDiff] = useState<Diff>("medium");
  const [busy, setBusy] = useState(false);
  const [roundId, setRoundId] = useState<string | null>(null);
  const [position, setPosition] = useState(0);
  const [rolls, setRolls] = useState<number[]>([]);
  const [dice, setDice] = useState<number[]>([1, 1]);
  /** bumps once per throw so the 3D cube remounts and re-tumbles */
  const [rollSpin, setRollSpin] = useState(0);
  const [rolling, setRolling] = useState(false);
  const [landing, setLanding] = useState(false);
  const [snakeTiles, setSnakeTiles] = useState<number[] | null>(null);
  const [mult, setMult] = useState(1);
  const [banner, setBanner] = useState<{ won: boolean; text: string; sub?: string } | null>(null);
  const [snakeCount, setSnakeCount] = useState(SNAKE_COUNT.medium);
  const [dangerTile, setDangerTile] = useState<number | null>(null);
  const [, setHopPath] = useState<number[]>([]);
  const [floaty, setFloaty] = useState<string | null>(null);
  // demo only: the hidden snake layout, never sent to the server
  const demoSnakes = useRef<number[] | null>(null);

  const motion = useMotionScale();
  const { run: runAnimation } = useAnimation(700);
  const sleep = useSleep();

  const points = Math.max(0, Math.floor(Number(pointsText) || 0));
  const maxStake = Number(config.snakes.max_stake || 10000);
  const balance = demo ? demoWallet.balance : wallet;
  const live = roundId !== null;
  const rollsLeft = 5 - rolls.length;
  const tile = ((position - 1 + TILES) % TILES) + 1;

  const canStart =
    config.snakes.enabled && !configLoading && !busy && !live && points >= config.min_points && points <= maxStake &&
    (demo ? points <= demoWallet.balance : Boolean(profile) && (wallet === null || points <= wallet));

  /** Hop the token from `from` to `to` one tile at a time, with a sound per step. */
  const hop = useCallback(
    async (from: number, to: number) => {
      if (to <= from) {
        setHopPath([((to - 1 + TILES) % TILES) + 1]);
        setPosition(to);
        return;
      }
      const steps: number[] = [];
      for (let p = from + 1; p <= to; p++) steps.push(((p - 1) % TILES) + 1);
      setHopPath(steps);
      for (let i = 0; i < steps.length; i++) {
        setPosition(from + i + 1);
        tableSfx.step(i + 1);
        await sleep(150 * motion);
      }
      setPosition(to);
    },
    [motion, sleep],
  );

  const finish = useCallback(
    (won: boolean, payout: number, multiplier: number, stake: number, snakes: number[] | null, balanceAfter?: number) => {
      setSnakeTiles(snakes);
      setMult(multiplier);
      if (won) {
        tableSfx.payout();
        sfx.win(multiplier >= 10);
      } else {
        sfx.lose();
      }
      setFloaty(payout > 0 ? `+${fmt(payout)}` : th ? "ไม่ได้" : "no win");
      window.setTimeout(() => setFloaty(null), 1100);
      setBanner({
        won,
        text: won ? (th ? "รอดตัว เก็บกำไร" : "Safe — banked") : th ? "งูกัด!" : "Snake bite",
        sub: `×${fmtMult(multiplier)} · ${payout > 0 ? "+" : ""}${fmt(payout)}`,
      });
      setBusy(false);
      setRoundId(null);
      setRolling(false);
      setLanding(false);
      if (demo) {
        if (payout > 0) demoWallet.gain(payout);
        setDemoRounds((r) =>
          [{ created_at: new Date().toISOString(), won, stake_value: stake, payout_value: payout, detail: { rolls: rolls.length, difficulty: diff } } as RoundRow, ...r].slice(0, 8),
        );
      } else {
        if (typeof balanceAfter === "number") setWallet(balanceAfter);
        void reloadHistory();
      }
    },
    [demo, demoWallet, diff, reloadHistory, rolls.length, setWallet, th],
  );

  const start = async () => {
    if (!canStart) return;
    setBusy(true);
    setBanner(null);
    setPosition(0);
    setRolls([]);
    setDice([1, 1]);
    setSnakeTiles(null);
    setMult(1);
    setDangerTile(null);
    setHopPath([]);
    tableSfx.chips();

    if (demo) {
      demoWallet.spend(points);
      const snakes = [...SNAKE_LAYOUT[diff]];
      demoSnakes.current = snakes;
      setSnakeCount(SNAKE_COUNT[diff]);
      setSnakeTiles(snakes);
      tableSfx.boardReveal();
      setRoundId(`demo-${Date.now()}`);
      setBusy(false);
      return;
    }

    const { data, error } = await supabase.rpc("tcg_snakes_start", {
      p_points: points,
      p_difficulty: diff,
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
    setSnakeCount(Number(p.snakes ?? SNAKE_COUNT[diff]));
    // the board paints its serpents from the first roll, so the player can see
    // what they are dodging — the hidden layout made the board look empty
    setSnakeTiles((p.snake_tiles ?? null) as number[] | null);
    tableSfx.boardReveal();
    setBusy(false);
  };

  /** Animate a two-dice throw that lands on `d1`/`d2`. */
  const throwDice = useCallback(
    async (d1: number, d2: number) => {
      tableSfx.diceShake();
      setRollSpin((n) => n + 2);
      setRolling(true);
      setLanding(false);
      const startedAt = performance.now();
      await runAnimation(
        (t) => {
          const elapsed = (performance.now() - startedAt) * 1;
          if (t < 0.82) {
            setDice([tumblingFace(elapsed, 1), tumblingFace(elapsed, 2)]);
          } else {
            setDice([d1, d2]);
          }
        },
        760 * motion,
      );
      setRolling(false);
      setDice([d1, d2]);
      setLanding(true);
      tableSfx.diceLand(0);
      window.setTimeout(() => tableSfx.diceLand(1), 90);
      await sleep(260 * motion);
      setLanding(false);
    },
    [motion, runAnimation, sleep],
  );

  const roll = async () => {
    if (!live || busy || rollsLeft <= 0) return;
    setBusy(true);
    setDangerTile(null);

    if (demo) {
      const d1 = Math.floor(Math.random() * 6) + 1;
      const d2 = Math.floor(Math.random() * 6) + 1;
      let step = (d1 + d2) % TILES;
      if (step === 0) step = TILES;
      await throwDice(d1, d2);
      const next = position + step;
      const land = ((next - 1) % TILES) + 1;
      const nextRolls = [...rolls, d1 * 10 + d2];
      const snakes = demoSnakes.current ?? [];
      const struck = snakes.includes(land - 1);
      await hop(position, next);
      setRolls(nextRolls);
      if (struck) {
        setDangerTile(land);
        tableSfx.snakeBite();
        await sleep(320 * motion);
        finish(false, 0, mult, points, snakes);
        return;
      }
      const m = Math.round(mult * tileMultiplier(diff, land) * 10000) / 10000;
      tableSfx.tileUp(m);
      setMult(m);
      setFloaty(`×${fmtMult(m)}`);
      window.setTimeout(() => setFloaty(null), 900);
      if (nextRolls.length >= 5) {
        await sleep(420 * motion);
        finish(true, Math.floor(points * m), m, points, snakes);
      } else {
        setBusy(false);
      }
      return;
    }

    const { data, error } = await supabase.rpc("tcg_snakes_roll", { p_round_id: roundId });
    if (error) {
      setBusy(false);
      push(originalsError(error.message, th), "error");
      return;
    }
    const p = data as Payload;
    if (p.snake_tiles) setSnakeTiles(p.snake_tiles as number[]);
    const shown = (p.dice ?? []) as number[];
    await throwDice(Number(shown[0] ?? 1), Number(shown[1] ?? 1));
    const nextPos = Number(p.position ?? position);
    await hop(position, nextPos);
    setRolls((p.rolls ?? []) as number[]);
    setMult(Number(p.multiplier ?? mult));
    if (p.status === "busted") {
      setDangerTile(((nextPos - 1) % TILES) + 1);
      tableSfx.snakeBite();
      await sleep(320 * motion);
      finish(false, 0, Number(p.multiplier ?? mult), points, (p.snake_tiles ?? null) as number[] | null);
      return;
    }
    setFloaty(`×${fmtMult(Number(p.multiplier ?? mult))}`);
    window.setTimeout(() => setFloaty(null), 900);
    if (p.status === "cashed") {
      await sleep(420 * motion);
      finish(true, Number(p.payout_points ?? 0), Number(p.multiplier ?? mult), points, (p.snake_tiles ?? null) as number[] | null, p.balance);
      return;
    }
    setBusy(false);
  };

  // The round is over the moment the banner shows: reveal the board so the
  // player can see which tiles were snakes and learn the board.
  // snakes are visible for the whole round now, not just at the reveal
  const reveal = Boolean(snakeTiles) || Boolean(banner);

  return (
    <ArcadeLayout
      compactLayout
      title={th ? "งูบันไดกระดาน" : "Snakes & Ladders"}
      sub={th ? "ทอยสองลูกเต๋าเดินวน 11 ช่อง · หลบงู · ห้าตาจบรอบอัตโนมัติ" : "Two dice, eleven tiles, five rolls — dodge the snakes and let all five play out"}
      fillStage
      stage={
        <div className="relative flex w-full flex-col gap-3 px-3 py-4 sm:px-5 sm:py-5">
          <ResultBanner compact mobileLast won={banner ? banner.won : null} text={banner?.text ?? ""} sub={banner?.sub} />

          {/* the board */}
          <div className="relative mx-auto w-full max-w-[30rem]">
            <div
              className="relative rounded-[1.15rem] p-[7px]"
              style={{
                background: "linear-gradient(148deg,#7c4a1e 0%,#a06a35 16%,#5e3616 48%,#8a5a2c 74%,#44280f 100%)",
                boxShadow: "inset 0 1px 0 rgba(255,224,170,0.4), inset 0 -3px 8px rgba(0,0,0,0.65), 0 26px 60px -26px rgba(0,0,0,0.95)",
              }}
            >
              <div
                className="pointer-events-none absolute inset-0 rounded-[1.15rem] opacity-25"
                style={{ background: "repeating-linear-gradient(94deg, rgba(0,0,0,0.18) 0 1px, transparent 1px 6px)" }}
              />
              <Board
                snakeTiles={snakeTiles}
                revealed={reveal}
                position={position}
                tileFactor={(t) => tileMultiplier(diff, t)}
                highlightTile={position > 0 ? tile : null}
                dangerTile={dangerTile}
                className="rounded-[0.8rem]"
                medallion={
                  <div className="flex flex-col items-center gap-0.5">
                    <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-emerald-200/45">
                      {th ? "ตัวคูณ" : "Multiplier"}
                    </span>
                    <span
                      className={cn(
                        "font-mono text-2xl font-black tabular-nums transition-colors sm:text-3xl",
                        mult > 1 ? "text-gold" : "text-white/45",
                      )}
                    >
                      ×{fmtMult(mult)}
                    </span>
                    <span className="mt-0.5 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/30">
                      {live ? (
                        <>
                          {th ? "เหลือ" : "Left"} <span className="font-mono text-emerald-300/80">{rollsLeft}</span>
                        </>
                      ) : (
                        <>{th ? "พร้อมทอย" : "Ready"}</>
                      )}
                    </span>
                  </div>
                }
              />
              {/* floating multiplier / payout */}
              {floaty ? (
                <div className="pointer-events-none absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-center">
                  <span className="animate-[floaty-rise_1050ms_ease-out_both] rounded-full bg-black/70 px-3 py-1 font-mono text-lg font-black text-gold shadow-lg ring-1 ring-gold/40">
                    {floaty}
                  </span>
                </div>
              ) : null}
            </div>
          </div>

          {/* dice tray */}
          <div className="mx-auto flex w-full max-w-[30rem] items-center justify-between gap-3 rounded-2xl border border-white/[0.07] bg-black/35 px-3 py-2.5">
            <div className="flex items-center gap-2.5">
              <Die face={dice[0] ?? 1} rolling={rolling} landing={landing} spin={rollSpin} />
              <Die face={dice[1] ?? 1} rolling={rolling} landing={landing} spin={rollSpin + 1} />
            </div>
            <div className="flex flex-col items-end gap-1">
              <div className="flex items-center gap-1.5 rounded-full border border-white/10 bg-black/40 px-2.5 py-1 text-[11px] text-white/55">
                <Dices className="h-3 w-3" />
                {th ? "เหลือ" : "Left"} <span className="font-mono font-bold text-white/85">{live ? rollsLeft : 5}</span>
              </div>
              <div className="font-mono text-[11px] tabular-nums text-white/40">
                {live ? `${((position - 1 + TILES) % TILES) + 1}/${TILES}` : `–/${TILES}`}
              </div>
            </div>
          </div>

        </div>
      }
      below={
        <ArcadeHistory compact rows={demo ? demoRounds : history} th={th} detail={(row) => `${fmt(row.stake_value)} → ${fmt(row.payout_value)}`} />
      }
      panel={
        <>
          <Card className="flex flex-col gap-3 p-4">
            <BalanceLine balance={balance} demo={demo} th={th} />
            <StakeAmountInput value={pointsText} onChange={setPointsText} th={th} max={maxStake} disabled={busy || live} />
            <div>
              <div className="mb-1.5 flex items-center justify-between text-[12px] font-semibold uppercase tracking-[0.14em] text-white/40">
                <span>{th ? "ระดับ" : "Difficulty"}</span>
                <span className="text-white/55">{live ? snakeCount : SNAKE_COUNT[diff]} {th ? "งู" : "snakes"}</span>
              </div>
              <div className="grid grid-cols-5 gap-1 rounded-xl border border-white/[0.07] bg-black/25 p-1">
                {(Object.keys(DIFF_LABEL) as Diff[]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    disabled={busy || live}
                    onClick={() => {
                      sfx.click();
                      setDiff(d);
                    }}
                    className={cn(
                      "rounded-lg px-1 py-1.5 text-[11px] font-bold transition",
                      diff === d ? "bg-emerald-500 text-emerald-950 shadow-[0_4px_16px_-6px_#10b981]" : "text-white/50 hover:bg-white/[0.06] hover:text-white",
                      (busy || live) && "cursor-not-allowed opacity-50",
                    )}
                  >
                    {DIFF_LABEL[d][th ? 0 : 1]}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid gap-2">
              <div className="rounded-xl border border-white/[0.05] bg-black/20 px-3 py-2">
                <div className="text-[10px] uppercase tracking-wider text-white/35">{th ? "ตัวคูณ" : "Multiplier"}</div>
                <div className="font-mono text-sm font-bold text-gold">×{fmtMult(mult)}</div>
              </div>
              <div className="rounded-xl border border-white/[0.05] bg-black/20 px-3 py-2">
                <div className="text-[10px] uppercase tracking-wider text-white/35">{th ? "ช่อง" : "Tile"}</div>
                <div className="font-mono text-sm font-bold text-white/80">{live ? tile : "–"}/{TILES}</div>
              </div>
            </div>
            {!demo && !profile ? (
              <p className="rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2.5 text-center text-sm text-white/55">
                {th ? "เข้าสู่ระบบเพื่อเล่นจริง หรือใช้โหมดทดลอง" : "Sign in to play for real, or switch to demo"}
              </p>
            ) : live ? (
              <div className="grid gap-2">
                <Button onClick={() => void roll()} disabled={busy || rollsLeft <= 0} className="w-full">
                  <Dices className="mr-1.5 h-4 w-4" />
                  {th ? `ทอย (เหลือ ${rollsLeft} ตา)` : `Roll (${rollsLeft} left)`}
                </Button>
              </div>
            ) : (
              <Button onClick={() => void start()} disabled={!canStart} className="w-full">
                {busy ? (th ? "กำลังเริ่ม…" : "Starting…") : th ? "เริ่มทอย" : "Roll to start"}
              </Button>
            )}
            <ConfigWarning show={usingDefaults} th={th} />
          </Card>
        </>
      }
      mobileBar={
        <MobilePlayBar
          result={banner}
          label={live ? (th ? "ทอยที่เหลือ · ตัวคูณ" : "Rolls left · multiplier") : th ? "เดิมพัน" : "Stake"}
          value={live ? `${rollsLeft}/5 · ×${mult.toFixed(2)}` : `${fmt(points)} ${th ? "พอยต์" : "pts"}`}
          actionLabel={live ? rollsLeft > 0 ? (th ? `ทอย · เหลือ ${rollsLeft}` : `Roll · ${rollsLeft} left`) : (th ? "กำลังจบรอบ…" : "Settling…") : th ? "เริ่มทอย" : "Roll to start"}
          onAction={() => void (live ? roll() : start())}
          disabled={busy || (live ? rollsLeft <= 0 : !canStart)}
          loading={busy}
        />
      }
    />
  );
}
