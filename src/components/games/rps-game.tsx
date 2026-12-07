"use client";

import { useState } from "react";
import { Hand, Scissors, ScrollText, TrendingUp } from "lucide-react";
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
 * Rock Paper Scissors, chained. Every win multiplies the running stake by the
 * per-win factor (1.96 at the default 2% edge); a tie is a push and keeps the
 * chain alive; a loss ends it. You may cash out after any win, up to 20 rounds.
 * Cashing out before the first win refunds the stake.
 */

type Hand = "rock" | "paper" | "scissors";
type Entry = { player: Hand; house: Hand; outcome: "win" | "lose" | "tie" };

const HANDS: { id: Hand; th: string; en: string; icon: typeof Hand }[] = [
  { id: "rock", th: "ค้อน", en: "Rock", icon: Hand },
  { id: "paper", th: "กระดาษ", en: "Paper", icon: ScrollText },
  { id: "scissors", th: "กรรไกร", en: "Scissors", icon: Scissors },
];

const BEATS: Record<Hand, Hand> = { rock: "scissors", paper: "rock", scissors: "paper" };

type Payload = Settle & {
  round_id?: string;
  round_no?: number;
  history?: Entry[];
  last?: Entry;
  per_win?: number;
  max_rounds?: number;
  potential?: number;
  multiplier?: number;
};

function label(h: Hand, th: boolean) {
  return th ? HANDS.find((x) => x.id === h)?.th ?? h : HANDS.find((x) => x.id === h)?.en ?? h;
}

export function RpsGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile } = useAuth();
  const { push } = useToast();
  const { config, loading: configLoading, usingDefaults } = useOriginalsConfig();
  const { demo } = usePlayMode();
  const demoWallet = useDemoWallet();
  const { wallet, setWallet } = useArcadeWallet(profile?.id ?? null);
  const { rows: history, reload: reloadHistory } = useRoundHistory("rps", profile?.id ?? null);
  const idem = useIdem();
  const [demoRounds, setDemoRounds] = useState<RoundRow[]>([]);

  const [pointsText, setPointsText] = useState("100");
  const [busy, setBusy] = useState(false);
  const [roundId, setRoundId] = useState<string | null>(null);
  const [roundNo, setRoundNo] = useState(0);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [mult, setMult] = useState(1);
  const [last, setLast] = useState<Entry | null>(null);
  const [banner, setBanner] = useState<{ won: boolean; text: string; sub?: string } | null>(null);

  const points = Math.max(0, Math.floor(Number(pointsText) || 0));
  const maxStake = Number(config.rps.max_stake || 10000);
  const balance = demo ? demoWallet.balance : wallet;
  const live = roundId !== null;
  const perWin = Math.round(2 * (1 - Number(config.rps.edge || 2) / 100) * 100) / 100;
  const maxRounds = Number(config.rps.max_rounds || 20);

  const canStart =
    config.rps.enabled && !configLoading && !busy && !live && points >= config.min_points && points <= maxStake &&
    (demo ? points <= demoWallet.balance : Boolean(profile) && (wallet === null || points <= wallet));

  const finish = (won: boolean, payout: number, multiplier: number, stake: number, verdict?: Entry, balanceAfter?: number) => {
    window.setTimeout(() => {
      if (won) sfx.win(); else sfx.land(false);
      setBanner({
        won,
        text: won ? (th ? "เก็บกำไร" : "Cashed out") : th ? "แพ้!" : "Lost",
        sub: verdict ? `${label(verdict.player, th)} ${th ? "พบ" : "vs"} ${label(verdict.house, th)} · ×${fmtMult(multiplier)}` : `×${fmtMult(multiplier)}`,
      });
      setBusy(false);
      setRoundId(null);
      if (demo) {
        if (payout > 0) demoWallet.gain(payout);
        setDemoRounds((r) =>
          [{ created_at: new Date().toISOString(), won, stake_value: stake, payout_value: payout, detail: { rounds: roundNo, multiplier } } as RoundRow, ...r].slice(0, 8),
        );
      } else {
        if (typeof balanceAfter === "number") setWallet(balanceAfter);
        void reloadHistory();
      }
    }, 450);
  };

  const start = async () => {
    if (!canStart) return;
    setBusy(true);
    setBanner(null);
    setEntries([]);
    setLast(null);
    setRoundNo(0);
    setMult(1);
    sfx.bet();

    if (demo) {
      demoWallet.spend(points);
      setRoundId(`demo-${Date.now()}`);
      setBusy(false);
      return;
    }

    const { data, error } = await supabase.rpc("tcg_rps_start", {
      p_points: points,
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
    setMult(Number(p.multiplier ?? 1));
    setBusy(false);
  };

  const play = async (hand: Hand) => {
    if (!live || busy) return;
    setBusy(true);

    if (demo) {
      const house = HANDS[Math.floor(Math.random() * 3)].id;
      const outcome: Entry["outcome"] = house === hand ? "tie" : BEATS[hand] === house ? "win" : "lose";
      const entry: Entry = { player: hand, house, outcome };
      setLast(entry);
      setEntries((e) => [...e, entry]);
      window.setTimeout(() => {
        if (outcome === "lose") {
          finish(false, 0, mult, points, entry);
          return;
        }
        let next = mult;
        let nextNo = roundNo;
        if (outcome === "win") {
          next = Math.round(mult * perWin * 10000) / 10000;
          nextNo += 1;
          setMult(next);
          setRoundNo(nextNo);
          sfx.win();
        } else {
          sfx.click();
        }
        if (nextNo >= maxRounds) {
          finish(true, Math.floor(points * next), next, points, entry);
          return;
        }
        setBusy(false);
      }, 320);
      return;
    }

    const { data, error } = await supabase.rpc("tcg_rps_play", { p_round_id: roundId, p_hand: hand });
    if (error) {
      setBusy(false);
      push(originalsError(error.message, th), "error");
      return;
    }
    const p = data as Payload;
    const entry = p.last ?? null;
    if (entry) setLast(entry);
    if (p.history) setEntries(p.history as Entry[]);
    if (typeof p.round_no === "number") setRoundNo(p.round_no);
    setMult(Number(p.multiplier ?? mult));
    if (p.status === "busted") {
      finish(false, 0, Number(p.multiplier ?? 0), points, entry ?? undefined);
      return;
    }
    if (p.status === "cashed") {
      finish(true, Number(p.payout_points ?? 0), Number(p.multiplier ?? 0), points, entry ?? undefined, p.balance);
      return;
    }
    if (entry?.outcome === "win") sfx.win();
    else if (entry?.outcome === "tie") sfx.click();
    else sfx.land(false);
    setBusy(false);
  };

  const cashout = async () => {
    if (!live || busy || roundNo === 0) return;
    setBusy(true);

    if (demo) {
      finish(true, Math.floor(points * mult), mult, points);
      return;
    }

    const { data, error } = await supabase.rpc("tcg_rps_cashout", { p_round_id: roundId });
    if (error) {
      setBusy(false);
      push(originalsError(error.message, th), "error");
      return;
    }
    const p = data as Payload;
    finish(true, Number(p.payout_value ?? p.payout_points ?? 0), Number(p.multiplier ?? mult), points, undefined, p.balance);
  };

  return (
    <ArcadeLayout
      title={th ? "ค้อนกรรไกรกระดาษ" : "RPS"}
      sub={th ? `ชนะต่อเนื่องสะสม · ชนะละ ×${perWin.toFixed(2)} · สูงสุด ${maxRounds} ตา` : `Chain your wins · ×${perWin.toFixed(2)} each · up to ${maxRounds}`}
      stage={
        <div className="relative flex min-h-[24rem] flex-col items-center justify-center gap-5 px-4 py-8">
          <ResultBanner mobileLast won={banner ? banner.won : null} text={banner?.text ?? ""} sub={banner?.sub} />
          {/* the showdown */}
          <div className="flex items-center justify-center gap-6">
            <div className="flex flex-col items-center gap-2">
              <div className={cn("flex h-20 w-20 items-center justify-center rounded-2xl border-2", last ? "border-white/20 bg-white/[0.06]" : "border-dashed border-white/10 bg-white/[0.02]")}>
                <span className="text-2xl">{handEmoji(last?.player)}</span>
              </div>
              <span className="text-[11px] font-semibold text-white/50">{th ? "คุณ" : "You"}</span>
            </div>
            <div className="flex flex-col items-center">
              <span className="font-mono text-xs text-white/30">×{fmtMult(mult)}</span>
              <span className="text-[10px] uppercase tracking-wider text-white/25">{last?.outcome ? (last.outcome === "win" ? (th ? "ชนะ" : "win") : last.outcome === "tie" ? (th ? "เสมอ" : "tie") : (th ? "แพ้" : "lose")) : "vs"}</span>
            </div>
            <div className="flex flex-col items-center gap-2">
              <div className={cn("flex h-20 w-20 items-center justify-center rounded-2xl border-2", last ? "border-white/20 bg-white/[0.06]" : "border-dashed border-white/10 bg-white/[0.02]")}>
                <span className="text-2xl">{handEmoji(last?.house)}</span>
              </div>
              <span className="text-[11px] font-semibold text-white/50">{th ? "เจ้ามือ" : "House"}</span>
            </div>
          </div>

          {/* the chain */}
          <div className="flex min-h-[2rem] flex-wrap items-center justify-center gap-1.5">
            {entries.length === 0 ? (
              <span className="text-xs text-white/30">{th ? "ยังไม่มีตา" : "No rounds yet"}</span>
            ) : (
              entries.map((e, i) => (
                <span
                  key={i}
                  title={`${label(e.player, th)} vs ${label(e.house, th)}`}
                  className={cn(
                    "flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold",
                    e.outcome === "win" && "bg-emerald-400/20 text-emerald-300",
                    e.outcome === "tie" && "bg-white/10 text-white/45",
                    e.outcome === "lose" && "bg-rose-500/20 text-rose-300",
                  )}
                >
                  {i + 1}
                </span>
              ))
            )}
          </div>

          <div className="flex items-center gap-2 text-[11px] text-white/35">
            <TrendingUp className="h-3.5 w-3.5 text-gold" />
            {roundNo}/{maxRounds} {th ? "ชนะติด" : "wins"} · {th ? "ศักยภาพ" : "potential"} ×{fmtMult(mult)}
          </div>
        </div>
      }
      panel={
        <>
          <Card className="flex flex-col gap-3 p-4">
            <BalanceLine balance={balance} demo={demo} th={th} />
            <StakeAmountInput value={pointsText} onChange={setPointsText} th={th} max={maxStake} disabled={busy || live} />
            {!demo && !profile ? (
              <p className="rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2.5 text-center text-sm text-white/55">
                {th ? "เข้าสู่ระบบเพื่อเล่นจริง หรือใช้โหมดทดลอง" : "Sign in to play for real, or switch to demo"}
              </p>
            ) : live ? (
              <>
                <div className="grid grid-cols-3 gap-1.5">
                  {HANDS.map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      disabled={busy}
                      onClick={() => void play(h.id)}
                      className="flex flex-col items-center gap-1 rounded-xl border border-white/10 bg-white/[0.04] py-2.5 transition hover:border-gold/40 hover:bg-gold/10 disabled:opacity-40"
                    >
                      <span className="text-xl">{handEmoji(h.id)}</span>
                      <span className="text-[10px] font-semibold text-white/55">{th ? h.th : h.en}</span>
                    </button>
                  ))}
                </div>
                <Button variant="ghost" onClick={() => void cashout()} disabled={busy || roundNo === 0} className="w-full">
                  {roundNo === 0 ? (th ? "ชนะก่อนจึงเก็บได้" : "Win once to cash out") : `${th ? "เก็บ" : "Cash out"} ×${fmtMult(mult)}`}
                </Button>
              </>
            ) : (
              <Button onClick={() => void start()} disabled={!canStart} className="w-full">
                {busy ? (th ? "กำลังเริ่ม…" : "Starting…") : th ? "เริ่ม" : "Start"}
              </Button>
            )}
            <div className="rounded-xl border border-white/[0.05] bg-black/20 px-3 py-2 text-[11px] leading-relaxed text-white/35">
              {th
                ? `ชนะ = ×${perWin.toFixed(2)} ต่อตา · เสมอ = ผลัก · แพ้ = จบรอบ · เก็บได้ทุกเมื่อหลังชนะครั้งแรก`
                : `Win = ×${perWin.toFixed(2)} a round · tie pushes · loss ends it · cash out any time after a win`}
            </div>
            <ConfigWarning show={usingDefaults} th={th} />
          </Card>
          <ArcadeHistory
            rows={demo ? demoRounds : history}
            th={th}
            detail={(row) => {
              const d = row.detail as { rounds?: number } | null;
              return `${fmt(row.stake_value)} → ${fmt(row.payout_value)}${d?.rounds ? ` · ${d.rounds}W` : ""}`;
            }}
          />
        </>
      }
    />
  );
}

function handEmoji(h?: Hand) {
  if (h === "rock") return "✊";
  if (h === "paper") return "✋";
  if (h === "scissors") return "✌️";
  return "❔";
}
