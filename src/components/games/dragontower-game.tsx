"use client";

import { useRef, useState } from "react";
import { Crown } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobileBarButton, MobilePlayBar, scrollToGameStage, ResultBanner, Seg, useArcadeWallet } from "@/components/arcade-ui";
import { fmtMult, originalsError, useIdem, useOriginalsConfig, type Settle } from "@/components/games/originals-kit";
import { useAuth, useToast } from "@/components/providers";
import { StakeAmountInput } from "@/components/stake-amount-input";
import { ConfigWarning } from "@/components/stake-builder";
import { Button, Card } from "@/components/ui";
import { useDemoWallet, usePlayMode } from "@/lib/demo";
import { useI18n } from "@/lib/i18n";
import { sfx, tableSfx } from "@/lib/sound";
import { useMotionScale, useShake, useSleep } from "@/lib/table-fx";
import { supabase } from "@/lib/supabase";
import { useRoundHistory, type RoundRow } from "@/lib/use-game-config";
import { cn, fmt } from "@/lib/utils";
import { useWinCelebration } from "@/lib/win-animations";
import { particlePresets, useFullscreenParticles } from "@/lib/particles";
import { rtpEngine } from "@/lib/rtp-stats";
import { usePublicRtp } from "@/lib/use-public-rtp";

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


/** A speckled dragon egg, drawn rather than an emoji so it keeps the theme. */
function EggGlyph({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size * 1.2} viewBox="0 0 20 24" aria-hidden>
      <defs>
        <radialGradient id="egg-fill" cx="0.38" cy="0.3" r="0.8">
          <stop offset="0%" stopColor="#fff8e1" />
          <stop offset="55%" stopColor="#f0d9a8" />
          <stop offset="100%" stopColor="#c9a86a" />
        </radialGradient>
      </defs>
      <ellipse cx="10" cy="13" rx="7.4" ry="9.4" fill="url(#egg-fill)" stroke="#a98a52" strokeWidth="0.7" />
      <circle cx="7" cy="10" r="1.1" fill="#a98a52" opacity="0.55" />
      <circle cx="12.4" cy="14.6" r="0.9" fill="#a98a52" opacity="0.5" />
      <circle cx="9.2" cy="17.4" r="0.7" fill="#a98a52" opacity="0.45" />
      <ellipse cx="7.6" cy="8.4" rx="2" ry="1.4" fill="#ffffff" opacity="0.55" />
    </svg>
  );
}

/** A little dragon skull, drawn so it holds its shape at 12px. */
function SkullGlyph({ size = 14, faded = false }: { size?: number; faded?: boolean }) {
  const o = faded ? 0.34 : 1;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <g opacity={o}>
        <path
          d="M12 2.6 C6.9 2.6 4.2 5.9 4.2 10 c0 2.4 1 4.1 2.5 5.3 v3 c0 1 .7 1.8 1.7 1.8 h7.2 c1 0 1.7 -.8 1.7 -1.8 v-3 c1.5 -1.2 2.5 -2.9 2.5 -5.3 C19.8 5.9 17.1 2.6 12 2.6 z"
          fill="#efe6d4"
          stroke="#7d6a4d"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
        <ellipse cx="8.7" cy="10.3" rx="2.1" ry="2.5" fill="#2b2118" />
        <ellipse cx="15.3" cy="10.3" rx="2.1" ry="2.5" fill="#2b2118" />
        <path d="M12 12.6 l-1.4 2.1 h2.8 z" fill="#2b2118" />
        <path d="M9 17.4 v2.2 M12 17.4 v2.5 M15 17.4 v2.2" stroke="#7d6a4d" strokeWidth="0.9" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function DragonTowerGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const rtpMap = usePublicRtp();
  const { profile } = useAuth();
  const { push } = useToast();
  const { config, loading: configLoading, usingDefaults } = useOriginalsConfig();
  const { demo } = usePlayMode();
  const demoWallet = useDemoWallet();
  const { wallet, setWallet } = useArcadeWallet(profile?.id ?? null);
  const { rows: history, reload: reloadHistory } = useRoundHistory("dragontower", profile?.id ?? null);
  const idem = useIdem();
  const [demoRounds, setDemoRounds] = useState<RoundRow[]>([]);

  // Enhancement: Win Celebration
  const { state: winState, celebrate: celebrateWin } = useWinCelebration();

  // Enhancement: Fullscreen Particles
  const { trigger: triggerParticles } = useFullscreenParticles();

  const [pointsText, setPointsText] = useState("100");
  const [diff, setDiff] = useState<Diff>("easy");
  const [busy, setBusy] = useState(false);
  const [roundId, setRoundId] = useState<string | null>(null);
  const [picks, setPicks] = useState<number[]>([]);
  const [skullMap, setSkullMap] = useState<number[] | null>(null);
  const [hitTile, setHitTile] = useState<number | null>(null);
  const [banner, setBanner] = useState<{ won: boolean; text: string; sub?: string } | null>(null);
  const [struck, setStruck] = useState<{ row: number; tile: number; kind: "egg" | "skull" } | null>(null);
  const [floaty, setFloaty] = useState<string | null>(null);
  const motion = useMotionScale();
  const sleep = useSleep();
  const { offset: shakeOffset, shake } = useShake();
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
        setStruck({ row, tile, kind: "skull" });
        tableSfx.crack();
        await shake(11);
        setHitTile(tile);
        setPicks(nextPicks);
        setSkullMap(map);
        await sleep(220 * motion);
        done(false, 0, map, row, points);
        return;
      }
      setStruck({ row, tile, kind: "egg" });
      tableSfx.stone();
      tableSfx.heal();
      setFloaty(`×${fmtMult(table[Math.min(8, nextPicks.length)])}`);
      window.setTimeout(() => setFloaty(null), 950);
      await sleep(180 * motion);
      setStruck(null);
      setPicks(nextPicks);
      if (nextPicks.length >= 9) {
        setSkullMap(map);
        tableSfx.roar();
        await sleep(300 * motion);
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
      setStruck({ row, tile, kind: "skull" });
      tableSfx.crack();
      await shake(11);
      setHitTile(tile);
      setPicks((p.picks ?? []) as number[]);
      await sleep(220 * motion);
      done(false, 0, (p.egg_positions ?? null) as number[] | null, row, points);
      return;
    }
    setStruck({ row, tile, kind: "egg" });
    tableSfx.stone();
    tableSfx.heal();
    const shownMult = Number(p.next_multiplier ?? 0) || table[Math.min(8, picks.length)];
    setFloaty(`×${fmtMult(shownMult)}`);
    window.setTimeout(() => setFloaty(null), 950);
    await sleep(180 * motion);
    setStruck(null);
    if (p.status === "cashed") {
      setPicks((p.picks ?? []) as number[]);
      tableSfx.roar();
      await sleep(300 * motion);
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
      compactLayout
      title={th ? "รังมังกร" : "Dragon's Nest"}
      sub={th ? "เก้าตะกร้าไข่ · เก็บทีละฟอง · หลบกะโหลก · ตัวคูณไต่ขึ้นทุกชั้น" : "Nine baskets · one egg per row · dodge the skulls · the multiplier climbs"}
      stage={
        <div className="relative flex w-full flex-col items-center justify-center gap-3 px-3 py-5 sm:px-5">
          <ResultBanner compact mobileLast won={banner ? banner.won : null} text={banner?.text ?? ""} sub={banner?.sub} />

          {/* The nest: a tapered tower of woven baskets. Each basket is a row;
              eggs or skulls are hidden under lids inside it. */}
          <div
            className="relative w-full max-w-[32rem]"
            style={{ transform: `translate(${shakeOffset.x}px, ${shakeOffset.y}px)` }}
          >
            <div className="flex flex-col gap-[3px]">
              {Array.from({ length: 9 }, (_, i) => {
                const r = i; // 0 = bottom basket
                const isCurrent = live && r === row;
                const cleared = r < row;
                const shown = r < rowsShown;
                const width = 100 - r * 3.4; // the nest narrows toward the top
                return (
                  <div
                    key={i}
                    className="mx-auto flex items-center gap-1.5 transition-all"
                    style={{ width: `${width}%` }}
                  >
                    {/* the pay this basket unlocks */}
                    <div
                      className={cn(
                        "w-[3rem] sm:w-[3.6rem] shrink-0 text-right font-mono text-[10px] font-bold tabular-nums transition-colors",
                        isCurrent ? "text-gold" : cleared ? "text-emerald-400/75" : "text-white/25",
                      )}
                    >
                      ×{fmtMult(table[r])}
                    </div>

                    {/* the woven basket with its lids */}
                    <div
                      className={cn(
                        "relative flex flex-1 items-center gap-1 rounded-[0.65rem] p-[3px] transition-all",
                        isCurrent && "ring-1 ring-gold/45",
                        !isCurrent && !cleared && "opacity-70",
                        !shown && !isCurrent && "opacity-60",
                      )}
                      style={{
                        background:
                          i % 2 === 0
                            ? "repeating-linear-gradient(102deg,#6b4a25 0 3px,#8a6132 3px 6px)"
                            : "repeating-linear-gradient(102deg,#5d3f1f 0 3px,#7b562c 3px 6px)",
                        boxShadow: "inset 0 1px 0 rgba(255,224,170,0.22), inset 0 -2px 4px rgba(0,0,0,0.55)",
                      }}
                    >
                      {Array.from({ length: board.cols }, (_, t) => {
                        const isPick = cleared && picks[r] === t;
                        const isHit = hitTile !== null && r === row && t === hitTile;
                        const skull: number | null = revealedRows && shown ? revealedRows[r][t] : null;
                        const justStruck = struck?.row === r && struck?.tile === t;
                        return (
                          <button
                            key={t}
                            type="button"
                            onClick={() => void pick(t)}
                            disabled={!isCurrent || busy}
                            aria-label={`Row ${r + 1} tile ${t + 1}`}
                            className={cn(
                              "relative flex h-10 min-w-0 flex-1 items-center justify-center rounded-[0.4rem] border border-white/10 transition-all sm:h-11",
                              isHit
                                ? "bg-rose-950/90 ring-1 ring-rose-400/70"
                                : isPick
                                  ? "bg-emerald-950/80 ring-1 ring-emerald-400/50"
                                  : isCurrent
                                    ? "bg-black/45 hover:bg-black/25 hover:ring-1 hover:ring-gold/60"
                                    : "bg-black/55",
                            )}
                          >
                            {isHit ? (
                              <span className={cn("leading-none", justStruck && "animate-[token-land_320ms_ease-out_both]")}>
                                <SkullGlyph size={15} />
                              </span>
                            ) : isPick ? (
                              <EggGlyph />
                            ) : skull === 1 && shown ? (
                              <SkullGlyph size={11} faded />
                            ) : isCurrent ? (
                              <span className="h-1.5 w-1.5 rounded-full bg-gold/45" />
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* the crown of the nest */}
            <div className="mt-1 flex justify-center">
              <div className="flex items-center gap-1.5 rounded-full border border-gold/25 bg-black/45 px-3 py-1">
                <Crown className="h-3.5 w-3.5 text-gold" />
                <span className="font-mono text-[10px] font-bold tabular-nums text-white/60">
                  {board.safe}/{board.cols} {th ? "ไข่ต่อชั้น" : "eggs per row"}
                </span>
              </div>
            </div>

            {floaty ? (
              <div className="pointer-events-none absolute inset-x-0 top-1/2 flex justify-center">
                <span className="animate-[floaty-rise_1000ms_ease-out_both] rounded-full bg-black/75 px-3 py-1 font-mono text-lg font-black text-gold ring-1 ring-gold/40">
                  {floaty}
                </span>
              </div>
            ) : null}
          </div>
        </div>
      }
      below={
        <ArcadeHistory
          compact
          rows={demo ? demoRounds : history}
          th={th}
          detail={(row2) => {
            const d = row2.detail as { row?: number; difficulty?: string } | null;
            return `${fmt(row2.stake_value)} → ${fmt(row2.payout_value)}${d?.row ? ` · ${d.row}/9` : ""}`;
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
              disabled={busy || live}
              rtpPercent={rtpMap.dragontower}
            />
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
        </>
      }
      mobileBar={
        <MobilePlayBar
          result={banner}
          label={live ? (th ? "ถอนได้ตอนนี้" : "Cash-out value") : th ? "เดิมพัน" : "Stake"}
          value={live ? `${fmt(Math.floor(points * (row > 0 ? table[row - 1] : 1)))} ${th ? "พอยต์" : "pts"} · ×${fmtMult(row > 0 ? table[row - 1] : 1)}` : `${fmt(points)} ${th ? "พอยต์" : "pts"}`}
          actionLabel={live ? row === 0 ? (th ? "เลือกช่องแรก" : "Choose first tile") : th ? "เก็บ" : "Cash out" : th ? "เริ่มไต่" : "Start climb"}
          onAction={() => {
            if (!live) void start();
            else if (row === 0) scrollToGameStage();
            else void cashout();
          }}
          disabled={busy || (!live && !canStart)}
          loading={busy}
          secondary={live ? (
            <MobileBarButton label={th ? "ไปยังกระดานมังกร" : "Go to dragon tower board"} onClick={scrollToGameStage}>
              {th ? "กระดาน" : "Board"}
            </MobileBarButton>
          ) : null}
        />
      }
    />
  );
}
