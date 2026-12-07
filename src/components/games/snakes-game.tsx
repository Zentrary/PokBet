"use client";

import { useRef, useState } from "react";
import { Dices, Waves } from "lucide-react";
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
 * Snakes. An eleven-tile board wraps; two dice walk you round it. Each safe
 * landing multiplies the running stake by that tile's factor. Land on a snake
 * and the round dies. Five rolls maximum, and the fifth auto-cashes.
 */

type Diff = "easy" | "medium" | "hard" | "expert" | "master";

const TILES = 11;

const SNAKE_COUNT: Record<Diff, number> = { easy: 1, medium: 3, hard: 5, expert: 7, master: 9 };

/**
 * Mirror of tcg_snakes_multiplier, kept as the literal tables: each one was
 * solved by exhaustion over every five-roll path and every C(11, n) snake board
 * so its mean product is exactly 0.98. The board wraps, so a formula based on
 * (1 - n/11)^5 would be wrong (it paid 87%-91% in an earlier build).
 */
const TILE_TABLE: Record<Diff, number[]> = {
  easy: [0.803, 0.852, 0.903, 0.957, 1.014, 1.075, 1.14, 1.208, 1.281, 1.357, 1.439],
  medium: [1.011, 1.072, 1.136, 1.205, 1.277, 1.353, 1.435, 1.521, 1.612, 1.709, 1.811],
  hard: [1.364, 1.446, 1.533, 1.624, 1.722, 1.825, 1.935, 2.051, 2.174, 2.304, 2.443],
  expert: [2.092, 2.218, 2.351, 2.492, 2.642, 2.8, 2.968, 3.146, 3.335, 3.535, 3.747],
  master: [5.187, 5.369, 5.557, 5.751, 5.953, 6.161, 6.377, 6.6, 6.831, 7.07, 7.317],
};

function tileMultiplier(diff: Diff, tile: number): number {
  const row = TILE_TABLE[diff];
  return row[Math.min(Math.max(1, tile), 11) - 1];
}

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
  const [dice, setDice] = useState<number[] | null>(null);
  const [snakeTiles, setSnakeTiles] = useState<number[] | null>(null);
  const [mult, setMult] = useState(1);
  const [banner, setBanner] = useState<{ won: boolean; text: string; sub?: string } | null>(null);
  const [snakeCount, setSnakeCount] = useState(SNAKE_COUNT.medium);
  // demo only: the hidden snake layout, never sent to the server
  const demoSnakes = useRef<number[] | null>(null);

  const points = Math.max(0, Math.floor(Number(pointsText) || 0));
  const maxStake = Number(config.snakes.max_stake || 10000);
  const balance = demo ? demoWallet.balance : wallet;
  const live = roundId !== null;
  const rollsLeft = 5 - rolls.length;
  const tile = ((position - 1 + TILES) % TILES) + 1;

  const canStart =
    config.snakes.enabled && !configLoading && !busy && !live && points >= config.min_points && points <= maxStake &&
    (demo ? points <= demoWallet.balance : Boolean(profile) && (wallet === null || points <= wallet));

  const finish = (won: boolean, payout: number, multiplier: number, stake: number, snakes: number[] | null, balanceAfter?: number) => {
    setSnakeTiles(snakes);
    setMult(multiplier);
    window.setTimeout(() => {
      if (won) sfx.win(); else sfx.land(false);
      setBanner({
        won,
        text: won ? (th ? "รอด!" : "Made it") : th ? "โดนงู!" : "Snake!",
        sub: `×${fmtMult(multiplier)} · ${payout > 0 ? "+" : ""}${fmt(payout)}`,
      });
      setBusy(false);
      setRoundId(null);
      if (demo) {
        if (payout > 0) demoWallet.gain(payout);
        setDemoRounds((r) =>
          [{ created_at: new Date().toISOString(), won, stake_value: stake, payout_value: payout, detail: { rolls: rolls.length, difficulty: diff } } as RoundRow, ...r].slice(0, 8),
        );
      } else {
        if (typeof balanceAfter === "number") setWallet(balanceAfter);
        void reloadHistory();
      }
    }, 500);
  };

  const start = async () => {
    if (!canStart) return;
    setBusy(true);
    setBanner(null);
    setPosition(0);
    setRolls([]);
    setDice(null);
    setSnakeTiles(null);
    setMult(1);
    sfx.bet();

    if (demo) {
      demoWallet.spend(points);
      const snakes = Array.from({ length: TILES }, (_, i) => i).sort(() => Math.random() - 0.5).slice(0, SNAKE_COUNT[diff]);
      demoSnakes.current = snakes;
      setSnakeCount(SNAKE_COUNT[diff]);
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
    setBusy(false);
  };

  const roll = async () => {
    if (!live || busy || rollsLeft <= 0) return;
    setBusy(true);

    if (demo) {
      const d1 = Math.floor(Math.random() * 6) + 1;
      const d2 = Math.floor(Math.random() * 6) + 1;
      let step = (d1 + d2) % TILES;
      if (step === 0) step = TILES;
      const next = position + step;
      const land = ((next - 1) % TILES) + 1;
      const nextRolls = [...rolls, d1 * 10 + d2];
      const snakes = demoSnakes.current ?? [];
      // snake_tiles are 0-based in the server's array
      const struck = snakes.includes(land - 1);
      setDice([d1, d2]);
      setPosition(next);
      setRolls(nextRolls);
      if (struck) {
        finish(false, 0, mult, points, snakes);
        return;
      }
      const m = Math.round(mult * tileMultiplier(diff, land) * 10000) / 10000;
      setMult(m);
      if (nextRolls.length >= 5) {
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
    setDice((p.dice ?? []) as number[]);
    setPosition(Number(p.position ?? position));
    setRolls((p.rolls ?? []) as number[]);
    setMult(Number(p.multiplier ?? mult));
    if (p.status === "busted") {
      finish(false, 0, Number(p.multiplier ?? mult), points, (p.snake_tiles ?? null) as number[] | null);
      return;
    }
    if (p.status === "cashed") {
      finish(true, Number(p.payout_points ?? 0), Number(p.multiplier ?? mult), points, (p.snake_tiles ?? null) as number[] | null, p.balance);
      return;
    }
    setBusy(false);
  };

  const cashout = async () => {
    if (!live || busy || rolls.length === 0) return;
    setBusy(true);

    if (demo) {
      finish(true, Math.floor(points * mult), mult, points, demoSnakes.current);
      return;
    }

    const { data, error } = await supabase.rpc("tcg_snakes_cashout", { p_round_id: roundId });
    if (error) {
      setBusy(false);
      push(originalsError(error.message, th), "error");
      return;
    }
    const p = data as Payload;
    finish(true, Number(p.payout_points ?? 0), Number(p.multiplier ?? mult), points, (p.snake_tiles ?? null) as number[] | null, p.balance);
  };

  return (
    <ArcadeLayout
      title={th ? "งูบันได" : "Snakes"}
      sub={th ? "ทอยลูกเต๋าเดิน 11 ช่อง · หลบงู · สูงสุด 5 ตา" : "Roll two dice round eleven tiles · dodge the snakes · five rolls max"}
      stage={
        <div className="relative flex min-h-[24rem] flex-col items-center justify-center gap-5 px-4 py-8">
          <ResultBanner mobileLast won={banner ? banner.won : null} text={banner?.text ?? ""} sub={banner?.sub} />
          {/* the board: one row of eleven tiles the token walks round */}
          <div className="grid w-full max-w-lg grid-cols-6 gap-1.5">
            {Array.from({ length: TILES }, (_, i) => {
              const t = i + 1;
              const here = live && t === tile && rolls.length > 0;
              const snake = snakeTiles?.includes(i);
              const multForTile = tileMultiplier(diff, t);
              return (
                <div
                  key={i}
                  className={cn(
                    "relative flex h-16 flex-col items-center justify-center gap-0.5 rounded-xl border text-[10px] transition",
                    here ? "border-gold bg-gold/15 ring-2 ring-gold/40" : "border-white/[0.07] bg-white/[0.03]",
                    snake && "border-rose-500/50 bg-rose-500/10",
                  )}
                >
                  {snake ? <Waves className="h-4 w-4 text-rose-400" /> : <span className="font-mono text-[11px] font-bold text-white/55">×{fmtMult(multForTile)}</span>}
                  <span className="text-white/25">{t}</span>
                  {here ? <span className="absolute -top-1.5 h-3 w-3 rounded-full bg-gold ring-2 ring-black/40" /> : null}
                </div>
              );
            })}
          </div>
          <div className="flex items-center gap-3">
            {dice ? (
              <div className="flex gap-1.5">
                {dice.map((d, i) => (
                  <div key={i} className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-white/[0.06] font-mono text-lg font-bold text-white/85">
                    {d}
                  </div>
                ))}
              </div>
            ) : null}
            <div className="rounded-full border border-white/10 bg-black/35 px-3 py-1 text-xs text-white/45">
              {th ? "เหลือ" : "Left"} <span className="font-mono font-bold text-white/75">{live ? rollsLeft : 5}</span> {th ? "ตา" : "rolls"}
            </div>
          </div>
          <p className="max-w-sm text-center text-[11px] leading-relaxed text-white/30">
            {th
              ? "ผลรวมลูกเต๋า mod 11 คือจำนวนช่องที่เดิน · ตกช่องงูจบรอบ"
              : "Dice sum mod 11 is how far you walk · landing on a snake ends the round"}
          </p>
        </div>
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
              <Seg
                value={diff}
                onChange={(v) => setDiff(v as Diff)}
                disabled={busy || live}
                options={[
                  { value: "easy", label: th ? "ง่าย" : "Easy" },
                  { value: "medium", label: th ? "กลาง" : "Medium" },
                  { value: "hard", label: th ? "ยาก" : "Hard" },
                  { value: "expert", label: th ? "โหด" : "Expert" },
                  { value: "master", label: th ? "มาสเตอร์" : "Master" },
                ]}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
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
              <div className="grid grid-cols-2 gap-2">
                <Button onClick={() => void roll()} disabled={busy || rollsLeft <= 0} className="w-full">
                  <Dices className="mr-1.5 h-4 w-4" />
                  {th ? "ทอย" : "Roll"}
                </Button>
                <Button variant="ghost" onClick={() => void cashout()} disabled={busy || rolls.length === 0} className="w-full">
                  {th ? "เก็บ" : "Cash out"} ×{fmtMult(mult)}
                </Button>
              </div>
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

