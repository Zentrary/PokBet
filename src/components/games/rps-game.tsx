"use client";

import { useState } from "react";
import { Hand, Scissors, ScrollText } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobileBarButton, MobilePlayBar, ResultBanner, useArcadeWallet } from "@/components/arcade-ui";
import { fmtMult, originalsError, useIdem, useOriginalsConfig, type Settle } from "@/components/games/originals-kit";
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
import { useWinCelebration } from "@/lib/win-animations";
import { particlePresets, useFullscreenParticles } from "@/lib/particles";
import { rtpEngine } from "@/lib/rtp-stats";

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

/** One side of the showdown: a felt card with a hand on it. */
function ShowdownCard({
  who,
  hand,
  winner,
  loser,
  th,
}: {
  who: string;
  hand?: Hand;
  dealt?: boolean;
  tone: "player" | "house";
  winner: boolean;
  loser: boolean;
  th: boolean;
}) {
  return (
    <div
      className={cn(
        "relative flex h-[8rem] w-[7.2rem] sm:h-[10rem] sm:w-[9rem] min-w-0 flex-col items-center justify-center gap-1 rounded-2xl border-2 transition-all",
        winner && "border-emerald-400/60 bg-emerald-400/[0.08] shadow-[0_0_28px_-8px_rgba(52,211,153,0.55)]",
        loser && "border-rose-500/40 bg-rose-500/[0.06] opacity-70",
        !winner && !loser && "border-white/12 bg-white/[0.04]",
      )}
    >
      <HandGlyph hand={hand} size={54} />
      <span className={cn("text-[10px] font-bold uppercase tracking-[0.14em]", winner ? "text-emerald-300" : loser ? "text-rose-300/70" : "text-white/40")}>
        {who}
      </span>
      {winner ? (
        <span className="absolute -top-2 right-2 rounded-full bg-emerald-400 px-1.5 text-[9px] font-black text-emerald-950">WIN</span>
      ) : null}
    </div>
  );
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
  /** false for the beat between the throw and the reveal, so the showdown can animate */
  const [revealed, setRevealed] = useState(true);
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
      // Event-only demo draw, never called during render.
      // eslint-disable-next-line react-hooks/purity
      const house = HANDS[Math.floor(Math.random() * 3)].id;
      const outcome: Entry["outcome"] = house === hand ? "tie" : BEATS[hand] === house ? "win" : "lose";
      const entry: Entry = { player: hand, house, outcome };
      // each gesture has its own sound, so a chain never feels looped
      if (hand === "rock") tableSfx.rock();
      else if (hand === "paper") tableSfx.paperPlay();
      else tableSfx.scissors();
      tableSfx.rpsHum();
      setRevealed(false);
      window.setTimeout(() => {
        setRevealed(true);
        setLast(entry);
        setEntries((e) => [...e, entry]);
        if (outcome === "lose") {
          tableSfx.thud();
          sfx.lose();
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
          tableSfx.chainWin(nextNo);
          sfx.win(nextNo >= 5);
        } else {
          tableSfx.tie();
        }
        if (nextNo >= maxRounds) {
          finish(true, Math.floor(points * next), next, points, entry);
          return;
        }
        setBusy(false);
      }, 620);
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
      compactLayout
      title={th ? "เป่ายิ้งฉุบต่อเนื่อง" : "RPS Chain"}
      sub={th ? `ชนะต่อเนื่องสะสม · ชนะละ ×${perWin.toFixed(2)} · สูงสุด ${maxRounds} ตา` : `Chain your wins · ×${perWin.toFixed(2)} each · up to ${maxRounds}`}
      stage={
        <div className="relative flex flex-col items-center justify-center gap-4 px-3 py-5 sm:px-5">
          <ResultBanner compact mobileLast won={banner ? banner.won : null} text={banner?.text ?? ""} sub={banner?.sub} />

          {/* the chain track: one slot per win you need */}
          <div className="flex flex-wrap items-center justify-center gap-1">
            {Array.from({ length: maxRounds }, (_, i) => {
              const e = entries[i];
              const state = e?.outcome === "win" ? "won" : e ? "lost" : i === entries.length ? "next" : "todo";
              return (
                <div
                  key={i}
                  className={cn(
                    "flex h-5 w-5 items-center justify-center rounded-full border text-[9px] font-black transition-all",
                    state === "won" && "border-emerald-400/50 bg-emerald-400/20 text-emerald-300",
                    state === "lost" && "border-rose-500/50 bg-rose-500/20 text-rose-300",
                    state === "next" && "border-gold/60 bg-gold/15 text-gold animate-[tap-pulse_1600ms_ease-out_infinite]",
                    state === "todo" && "border-white/10 bg-white/[0.03] text-white/25",
                  )}
                >
                  {state === "won" ? "✓" : state === "lost" ? "✕" : i + 1}
                </div>
              );
            })}
          </div>

          {/* the showdown: two hands, dealt then revealed */}
          <div className="flex w-full max-w-[22rem] items-center justify-center gap-2 sm:max-w-[26rem] lg:max-w-[30rem]">
            <ShowdownCard
              who={th ? "คุณ" : "You"}
              hand={revealed ? last?.player : undefined}
              dealt={!revealed && !last ? false : true}
              tone="player"
              winner={revealed && last?.outcome === "win"}
              loser={revealed && last?.outcome === "lose"}
              th={th}
            />

            <div className="flex w-14 shrink-0 flex-col items-center gap-1">
              <span className="font-mono text-[10px] font-black text-gold">×{fmtMult(mult)}</span>
              <span
                className={cn(
                  "rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider",
                  !last && "text-white/25",
                  last?.outcome === "win" && "bg-emerald-400/15 text-emerald-300",
                  last?.outcome === "tie" && "bg-white/10 text-white/50",
                  last?.outcome === "lose" && "bg-rose-500/15 text-rose-300",
                )}
              >
                {!last ? (th ? "เดิมพัน" : "stake") : last.outcome === "win" ? (th ? "ชนะ" : "win") : last.outcome === "tie" ? (th ? "เสมอ" : "tie") : th ? "แพ้" : "lose"}
              </span>
              <span className="text-[9px] text-white/25">{roundNo}/{maxRounds}</span>
            </div>

            <ShowdownCard
              who={th ? "เจ้ามือ" : "House"}
              hand={revealed ? last?.house : undefined}
              dealt={!revealed && !last ? false : true}
              tone="house"
              winner={revealed && last?.outcome === "lose"}
              loser={revealed && last?.outcome === "win"}
              th={th}
            />
          </div>

          {/* the hand buttons, so the choice is unmistakable */}
          <div className="grid w-full max-w-[20rem] grid-cols-3 gap-2 sm:max-w-[24rem] lg:max-w-[27rem]">
            {HANDS.map((h) => (
              <button
                key={h.id}
                type="button"
                disabled={!live || busy}
                onClick={() => void play(h.id)}
                className={cn(
                  "group flex flex-col items-center gap-1 rounded-xl border py-2 transition-all",
                  live
                    ? "border-white/12 bg-white/[0.05] hover:-translate-y-0.5 hover:border-gold/50 hover:bg-gold/10 active:translate-y-0"
                    : "border-white/[0.06] bg-white/[0.02] opacity-45",
                )}
              >
                <HandGlyph hand={h.id} size={40} />
                <span className="text-[10px] font-bold text-white/60 group-hover:text-gold">{th ? h.th : h.en}</span>
              </button>
            ))}
          </div>

          <p className="text-center text-[10px] leading-relaxed text-white/30">
            {th ? "ชนะต่อกันทุกตา ตัวคูณคูณเพิ่ม · เสมอไม่เพิ่มไม่ตัด · แพ้จบทันที" : "Each win multiplies the chain · a tie holds it · a single loss ends it"}
          </p>
        </div>
      }
      below={
        <ArcadeHistory
          compact
          rows={demo ? demoRounds : history}
          th={th}
          detail={(row) => {
            const d = row.detail as { rounds?: number } | null;
            return `${fmt(row.stake_value)} → ${fmt(row.payout_value)}${d?.rounds ? ` · ${d.rounds}W` : ""}`;
          }}
        />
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
                      <HandGlyph hand={h.id} size={30} />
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
        </>
      }
      mobileBar={
        <MobilePlayBar
          result={banner}
          label={live ? (th ? "เดิมพัน · ตัวคูณ" : "Stake · multiplier") : th ? "เดิมพัน" : "Stake"}
          value={live ? `${fmt(points)} ${th ? "พอยต์" : "pts"} · ×${fmtMult(mult)} · ${roundNo}` : `${fmt(points)} ${th ? "พอยต์" : "pts"}`}
          actionLabel={live ? roundNo < 1 ? (th ? "ชนะก่อนจึงเก็บได้" : "Win once to bank") : th ? "เก็บ" : "Cash out" : th ? "เริ่ม" : "Start"}
          onAction={() => void (live ? cashout() : start())}
          disabled={live ? busy || roundNo < 1 : !canStart}
          loading={busy}
          secondary={live ? (
            <div className="flex gap-1">
              {HANDS.map((hand) => (
                <MobileBarButton key={hand.id} label={th ? `เลือก${hand.th}` : `Play ${hand.en}`} onClick={() => void play(hand.id)} disabled={busy}>
                  {th ? hand.th : hand.en}
                </MobileBarButton>
              ))}
            </div>
          ) : null}
        />
      }
    />
  );
}

/**
 * Hand gestures drawn as SVG rather than set in emoji: emoji render in the
 * platform's own font and colour, which is the single biggest source of
 * "cheap" in a game board. These keep the site's palette and line weight.
 */
function HandGlyph({ hand, size = 58, tone = "#f2d3ab" }: { hand?: Hand; size?: number; tone?: string }) {
  const ink = "#8d6a45";
  const hi = "#fdeacb";
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      {hand === "rock" ? (
        /* a fist seen from the front: four knuckles over a rounded palm */
        <g>
          <path
            d="M14 47 q-2 -9 3 -14 q3 -3 5 0 q1 -6 6 -6 q4 0 5 4 q2 -5 7 -4 q5 1 5 6 q3 -3 6 -1 q4 2 3 7 q-1 5 -1 8 q0 8 -7 10 q-13 3 -22 0 q-8 -3 -10 -10 z"
            fill={tone}
            stroke={ink}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          {/* the knuckle line, so it reads as fingers not a slab */}
          <path d="M18 34 q4 -4 8 0 q4 -4 8 0 q4 -4 8 0 q4 -3 8 1" stroke={ink} strokeWidth="1.5" fill="none" opacity="0.55" strokeLinecap="round" />
          <path d="M18 40 q4 -3 8 0 q4 -3 8 0 q4 -3 8 0" stroke={ink} strokeWidth="1.2" fill="none" opacity="0.32" strokeLinecap="round" />
          {/* thumb tucked at the base */}
          <ellipse cx="40" cy="47" rx="7" ry="4.6" fill={hi} stroke={ink} strokeWidth="1.4" opacity="0.95" />
          {/* wrist */}
          <path d="M25 56 h15" stroke={ink} strokeWidth="2" strokeLinecap="round" opacity="0.55" />
        </g>
      ) : hand === "paper" ? (
        /* a flat open palm, fingers spread */
        <g>
          <path d="M22 34 q-3 -5 2 -7 q4 -2 6 3 l0 6" fill={tone} stroke={ink} strokeWidth="2" strokeLinejoin="round" />
          {[
            { x: 25.5, h: 22, tilt: -4 },
            { x: 32, h: 28, tilt: 0 },
            { x: 38.5, h: 25, tilt: 4 },
          ].map((f) => (
            <rect
              key={f.x}
              x={f.x}
              y={46 - f.h}
              width="5.2"
              height={f.h + 8}
              rx="2.6"
              fill={tone}
              stroke={ink}
              strokeWidth="1.8"
              transform={`rotate(${f.tilt} ${f.x + 3.2} ${46 - f.h})`}
            />
          ))}
          <rect x="22" y="40" width="24" height="16" rx="7" fill={tone} stroke={ink} strokeWidth="2" />
          <rect x="11" y="38" width="14" height="6.6" rx="3.3" fill={tone} stroke={ink} strokeWidth="1.8" transform="rotate(-28 18 41)" />
          <path d="M26 46 h16" stroke={ink} strokeWidth="1.2" opacity="0.35" strokeLinecap="round" />
        </g>
      ) : hand === "scissors" ? (
        /* two fingers up in a V, the rest folded into the palm */
        <g>
          <rect x="20" y="34" width="24" height="18" rx="8" fill={tone} stroke={ink} strokeWidth="2" />
          <line x1="23" y1="43" x2="41" y2="43" stroke={ink} strokeWidth="1.2" opacity="0.35" />
          <rect x="24" y="12" width="7.4" height="26" rx="3.7" fill={tone} stroke={ink} strokeWidth="1.9" transform="rotate(-11 27.7 25)" />
          <rect x="34" y="11" width="7.4" height="27" rx="3.7" fill={tone} stroke={ink} strokeWidth="1.9" transform="rotate(10 37.7 24.5)" />
          <rect x="16" y="36" width="13" height="6.4" rx="3.2" fill={hi} stroke={ink} strokeWidth="1.6" transform="rotate(-18 22 39)" />
          <path d="M24 52 h18" stroke={ink} strokeWidth="2" strokeLinecap="round" opacity="0.6" />
        </g>
      ) : (
        <g>
          <circle cx="32" cy="32" r="13" fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="2.4" strokeDasharray="4 5" />
          <text x="32" y="38" textAnchor="middle" fontSize="17" fontWeight="800" fill="rgba(255,255,255,0.28)">?</text>
        </g>
      )}
    </svg>
  );
}
