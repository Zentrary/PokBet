"use client";

import { useRef, useState } from "react";
import { Crown, Egg, Skull } from "lucide-react";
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
 * Dragon Tower. Nine rows, each hiding `cols - safe` skulls among `cols` tiles.
 * Step on an egg and the multiplier climbs the published 9x5 table; step on a
 * skull and the round dies. You may cash out after any cleared row.
 *
 * Paytable note: the table is a martingale on survival — t[r] = q * t[r+1] with
 * q = safe/cols — so every cash-out strategy returns the same 98%. That is the
 * house edge, not a bug, and it is why the top rows pay in the hundreds.
 */

type Diff = "easy" | "medium" | "hard" | "expert" | "master";

const BOARD: Record<Diff, { cols: number; safe: number }> = {
  easy: { cols: 4, safe: 3 },
  medium: { cols: 3, safe: 2 },
  hard: { cols: 2, safe: 1 },
  expert: { cols: 3, safe: 1 },
  master: { cols: 4, safe: 1 },
};

const TABLE: Record<Diff, number[]> = {
  easy: [1.31, 1.74, 2.32, 3.1, 4.13, 5.51, 7.34, 9.79, 13.05],
  medium: [1.47, 2.21, 3.31, 4.96, 7.44, 11.16, 16.74, 25.12, 37.67],
  hard: [1.96, 3.92, 7.84, 15.68, 31.36, 62.72, 125.44, 250.88, 501.76],
  expert: [2.94, 8.82, 26.46, 79.38, 238.14, 714.42, 2143.26, 6429.78, 19289.34],
  master: [3.92, 15.68, 62.72, 250.88, 1003.52, 4014.08, 16056.32, 64225.28, 256901.12],
};

type Payload = Settle & {
  round_id?: string;
  row?: number;
  columns?: number;
  safe?: number;
  picks?: number[];
  next_multiplier?: number;
  potential?: number;
  hit_tile?: number;
  egg_positions?: number[];
  cleared_skulls?: number[];
};

export function DragonTowerGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile } = useAuth();
  const { push } = useToast();
  const { config, loading: configLoading, usingDefaults } = useOriginalsConfig();
  const { demo } = usePlayMode();
  const demoWallet = useDemoWallet();
  const { wallet, setWallet } = useArcadeWallet(profile?.id ?? null);
  const { rows: history, reload: reloadHistory } = useRoundHistory("dragontower", profile?.id ?? null);
  const idem = useIdem();
  const [demoRounds, setDemoRounds] = useState<RoundRow[]>([]);

  const [pointsText, setPointsText] = useState("100");
  const [diff, setDiff] = useState<Diff>("easy");
  const [busy, setBusy] = useState(false);
  const [roundId, setRoundId] = useState<string | null>(null);
  const [picks, setPicks] = useState<number[]>([]);
  const [skullMap, setSkullMap] = useState<number[] | null>(null);
  const [hitTile, setHitTile] = useState<number | null>(null);
  const [banner, setBanner] = useState<{ won: boolean; text: string; sub?: string } | null>(null);
  const [rowsShown, setRowsShown] = useState(0);
  // demo only: the hidden skull board, never sent to the server
  const demoMap = useRef<number[] | null>(null);

  const points = Math.max(0, Math.floor(Number(pointsText) || 0));
  const maxStake = Number(config.dragontower.max_stake || 10000);
  const balance = demo ? demoWallet.balance : wallet;
  const live = roundId !== null;
  const board = BOARD[diff];
  const table = TABLE[diff];
  const row = picks.length;

  const canStart =
    config.dragontower.enabled && !configLoading && !busy && !live && points >= config.min_points && points <= maxStake &&
    (demo ? points <= demoWallet.balance : Boolean(profile) && (wallet === null || points <= wallet));

  const reset = () => {
    setRoundId(null);
    setPicks([]);
    setSkullMap(null);
    setHitTile(null);
    setRowsShown(0);
  };

  const done = (won: boolean, payout: number, map: number[] | null, cleared: number, stake: number, balanceAfter?: number) => {
    setSkullMap(map);
    setRowsShown(Math.max(1, cleared + (won ? 0 : 1)));
    window.setTimeout(() => {
      if (won) sfx.win(); else sfx.land(false);
      const i = Math.max(0, cleared - 1);
      setBanner({
        won,
        text: won ? (th ? "ถึงยอดหอ" : "At the summit") : th ? "เจอกะโหลก" : "Skull",
        sub: `×${fmtMult(table[Math.max(0, i)] ?? 1)} · ${payout > 0 ? "+" : ""}${fmt(payout)}`,
      });
      setBusy(false);
      setRoundId(null);
      if (demo) {
        if (payout > 0) demoWallet.gain(payout);
        setDemoRounds((r) =>
          [{ created_at: new Date().toISOString(), won, stake_value: stake, payout_value: payout, detail: { difficulty: diff, row: cleared } } as RoundRow, ...r].slice(0, 8),
        );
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
    setSkullMap(null);
    setHitTile(null);
    setRowsShown(0);
    sfx.bet();

    if (demo) {
      demoWallet.spend(points);
      const map: number[] = [];
      for (let r = 0; r < 9; r++) {
        const skulls = Array.from({ length: board.cols }, (_, i) => i).sort(() => Math.random() - 0.5).slice(0, board.cols - board.safe);
        for (let t = 0; t < board.cols; t++) map.push(skulls.includes(t) ? 1 : 0);
      }
      demoMap.current = map;
      setRoundId(`demo-${Date.now()}`);
      setRowsShown(1);
      setBusy(false);
      return;
    }

    const { data, error } = await supabase.rpc("tcg_dragontower_start", {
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
    setRowsShown(1);
    setBusy(false);
  };

  const pick = async (tile: number) => {
    if (!live || busy) return;
    setBusy(true);

    if (demo) {
      const map = demoMap.current ?? [];
      const skull = map[row * board.cols + tile] === 1;
      const nextPicks = skull ? picks : [...picks, tile];
      if (skull) {
        setHitTile(tile);
        setPicks(nextPicks);
        setSkullMap(map);
        done(false, 0, map, row, points);
        return;
      }
      setPicks(nextPicks);
      if (nextPicks.length >= 9) {
        setSkullMap(map);
        done(true, Math.floor(points * table[8]), map, 9, points);
      } else {
        setRowsShown(nextPicks.length + 1);
        setBusy(false);
      }
      return;
    }

    const { data, error } = await supabase.rpc("tcg_dragontower_pick", { p_round_id: roundId, p_tile: tile });
    if (error) {
      setBusy(false);
      push(originalsError(error.message, th), "error");
      return;
    }
    const p = data as Payload;
    if (p.status === "busted") {
      setHitTile(tile);
      setPicks((p.picks ?? []) as number[]);
      done(false, 0, (p.egg_positions ?? null) as number[] | null, row, points);
      return;
    }
    if (p.status === "cashed") {
      setPicks((p.picks ?? []) as number[]);
      done(true, Number(p.payout_points ?? 0), (p.egg_positions ?? null) as number[] | null, 9, points, p.balance);
      return;
    }
    setPicks((p.picks ?? []) as number[]);
    setRowsShown((p.row ?? picks.length + 1) + 1);
    setBusy(false);
  };

  const cashout = async () => {
    if (!live || busy || row === 0) return;
    setBusy(true);

    if (demo) {
      done(true, Math.floor(points * table[row - 1]), demoMap.current, row, points);
      return;
    }

    const { data, error } = await supabase.rpc("tcg_dragontower_cashout", { p_round_id: roundId });
    if (error) {
      setBusy(false);
      push(originalsError(error.message, th), "error");
      return;
    }
    const p = data as Payload;
    done(true, Number(p.payout_points ?? 0), (p.egg_positions ?? null) as number[] | null, row, points, p.balance);
  };

  // the live board draws bottom row (row 1) at the bottom of the tower
  const revealedRows = skullMap
    ? Array.from({ length: 9 }, (_, i) => skullMap.slice(i * board.cols, i * board.cols + board.cols))
    : null;

  return (
    <ArcadeLayout
      title={th ? "หอคอยมังกร" : "Dragon Tower"}
      sub={th ? "ไต่บันได 9 ชั้น · หลบกะโหลก · เก็บไข่มังกร" : "Climb nine rows · dodge the skulls · collect the eggs"}
      stage={
        <div className="relative flex min-h-[26rem] flex-col items-center justify-center gap-4 px-4 py-6">
          <ResultBanner mobileLast won={banner ? banner.won : null} text={banner?.text ?? ""} sub={banner?.sub} />
          <div className="flex w-full max-w-md flex-col-reverse gap-1">
            {Array.from({ length: 9 }, (_, i) => {
              const r = i; // 0 = bottom
              const isCurrent = live && r === row;
              const cleared = r < row;
              const shown = r < rowsShown;
              return (
                <div
                  key={i}
                  className={cn(
                    "flex items-center gap-2 rounded-lg transition",
                    isCurrent && "ring-1 ring-gold/40 bg-gold/[0.06]",
                    !isCurrent && cleared && "opacity-70",
                    !shown && !isCurrent && "opacity-35",
                  )}
                >
                  <div className="w-9 shrink-0 text-right font-mono text-[10px] tabular-nums text-white/30">
                    ×{fmtMult(table[r])}
                  </div>
                  <div className="flex flex-1 gap-1">
                    {Array.from({ length: board.cols }, (_, t) => {
                      const isPick = cleared && picks[r] === t;
                      const isHit = hitTile !== null && r === row && t === hitTile;
                      const skull: number | null = revealedRows && shown ? revealedRows[r][t] : null;
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => void pick(t)}
                          disabled={!isCurrent || busy}
                          className={cn(
                            "flex h-8 flex-1 items-center justify-center rounded-md border text-[10px] transition",
                            isHit ? "border-rose-500/70 bg-rose-500/25" : "",
                            isPick ? "border-emerald-400/60 bg-emerald-400/20" : "",
                            !isPick && !isHit && (isCurrent ? "border-white/15 bg-white/[0.06] hover:border-gold/50 hover:bg-gold/10" : "border-white/[0.06] bg-white/[0.02]"),
                          )}
                        >
                          {isHit ? (
                            <Skull className="h-3.5 w-3.5 text-rose-400" />
                          ) : isPick ? (
                            <Egg className="h-3.5 w-3.5 text-emerald-300" />
                          ) : skull === 1 && shown ? (
                            <Skull className="h-3.5 w-3.5 text-white/25" />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex items-center gap-2 text-[11px] text-white/40">
            <Crown className="h-3.5 w-3.5 text-gold" />
            {live ? `${board.safe}/${board.cols} ${th ? "ไข่ในแถว" : "eggs per row"}` : `${board.safe}/${board.cols} ${th ? "ไข่ในแถว" : "eggs per row"}`}
          </div>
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
                  { value: "master", label: th ? "มาสเตอร์" : "Master" },
                ]}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-white/[0.05] bg-black/20 px-3 py-2">
                <div className="text-[10px] uppercase tracking-wider text-white/35">{th ? "ชั้น" : "Row"}</div>
                <div className="font-mono text-sm font-bold text-white/80">{row}/9</div>
              </div>
              <div className="rounded-xl border border-white/[0.05] bg-black/20 px-3 py-2">
                <div className="text-[10px] uppercase tracking-wider text-white/35">{th ? "ตัวคูณ" : "Multiplier"}</div>
                <div className="font-mono text-sm font-bold text-gold">×{fmtMult(row > 0 ? table[row - 1] : 1)}</div>
              </div>
            </div>
            {!demo && !profile ? (
              <p className="rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2.5 text-center text-sm text-white/55">
                {th ? "เข้าสู่ระบบเพื่อเล่นจริง หรือใช้โหมดทดลอง" : "Sign in to play for real, or switch to demo"}
              </p>
            ) : live ? (
              <Button onClick={() => void cashout()} disabled={busy || row === 0} className="w-full">
                {row === 0 ? (th ? "เลือกช่องแรกก่อน" : "Pick the first tile") : `${th ? "เก็บ" : "Cash out"} ×${fmtMult(table[row - 1])}`}
              </Button>
            ) : (
              <Button onClick={() => void start()} disabled={!canStart} className="w-full">
                {busy ? (th ? "กำลังเริ่ม…" : "Starting…") : th ? "เริ่มไต่" : "Start climb"}
              </Button>
            )}
            <ConfigWarning show={usingDefaults} th={th} />
          </Card>
          <ArcadeHistory
            rows={demo ? demoRounds : history}
            th={th}
            detail={(row2) => {
              const d = row2.detail as { row?: number; difficulty?: string } | null;
              return `${fmt(row2.stake_value)} → ${fmt(row2.payout_value)}${d?.row ? ` · ${d.row}/9` : ""}`;
            }}
          />
        </>
      }
    />
  );
}
