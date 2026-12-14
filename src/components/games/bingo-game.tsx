"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { SkipForward } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobileBarButton, MobilePlayBar, ResultBanner, arcadeError, useArcadeWallet } from "@/components/arcade-ui";
import { useAuth, useToast } from "@/components/providers";
import { StakeAmountInput } from "@/components/stake-amount-input";
import { Button, Card } from "@/components/ui";
import {
  BINGO_STAKE_UNIT,
  generateBingoCard,
  markedCells,
  settleBingo,
  shuffledBalls,
  winningLineCells,
  type BingoCardResult,
  type BingoPaytableRow,
} from "@/lib/bingo";
import { useDemoWallet, usePlayMode } from "@/lib/demo";
import { useI18n } from "@/lib/i18n";
import { sfx } from "@/lib/sound";
import { supabase } from "@/lib/supabase";
import { useCasinoConfig } from "@/lib/use-casino-config";
import { useRoundHistory, type RoundRow } from "@/lib/use-game-config";
import { cn, fmt, uid } from "@/lib/utils";
import { useWinCelebration } from "@/lib/win-animations";
import { particlePresets, useFullscreenParticles } from "@/lib/particles";
import { rtpEngine } from "@/lib/rtp-stats";

type Phase = "betting" | "drawing" | "done";

type BingoPayload = {
  stake_value?: number;
  stake_per_card?: number;
  card_count?: number;
  draws?: number[];
  cards?: BingoCardResult[];
  best_line?: number;
  payout_points?: number;
  balance?: number;
};

type BingoResultRow = BingoCardResult & {
  line_ball?: number;
  multiplier_num?: number;
  multiplier_den?: number;
};

/** The RPC returns snake_case audit fields; the board renders camelCase. */
function normalizeCard(raw: BingoResultRow): BingoResultRow {
  const lineBall = Number(raw.lineBall ?? raw.line_ball ?? 0);
  const fromRatio =
    raw.multiplier_num !== undefined && raw.multiplier_den
      ? Number(raw.multiplier_num) / Number(raw.multiplier_den)
      : 0;
  return {
    ...raw,
    lineBall,
    multiplier: Number(raw.multiplier ?? fromRatio),
  };
}

const COLUMN_LETTERS = ["B", "I", "N", "G", "O"];

export function BingoGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile } = useAuth();
  const { push } = useToast();
  const { config, loading: configLoading } = useCasinoConfig();
  const { demo } = usePlayMode();
  const demoWallet = useDemoWallet();
  const { wallet, setWallet } = useArcadeWallet(profile?.id ?? null);
  const { rows: realHistory, reload: reloadHistory } = useRoundHistory("bingo", profile?.id ?? null);
  const [demoRounds, setDemoRounds] = useState<RoundRow[]>([]);

  const [cardCountChoice, setCardCount] = useState(1);
  const [pointsText, setPointsText] = useState("20");
  const [phase, setPhase] = useState<Phase>("betting");
  const [busy, setBusy] = useState(false);
  const [payload, setPayload] = useState<BingoPayload | null>(null);
  const [revealCount, setRevealCount] = useState(0);
  const [banner, setBanner] = useState<{ won: boolean; text: string; sub?: string } | null>(null);
  const operationKey = useRef<string | null>(null);
  const completedRef = useRef(false);

  const maxCards = config.bingo_max_cards;
  const cardCount = Math.min(cardCountChoice, maxCards);
  const stakePerCard = Math.max(0, Math.floor(Number(pointsText) || 0));
  const totalStake = stakePerCard * cardCount;
  const balance = demo ? demoWallet.balance : wallet;
  const minStake = config.bingo_min_stake;
  const maxStake = config.bingo_max_stake;
  const ballLimit = config.bingo_ball_limit;
  // PostgreSQL requires the classic even stake only when the configured floor is aligned
  // to it (2, 4, 6…). A custom floor such as 1 or 3 allows every whole-point stake.
  const stakeUnit = minStake >= BINGO_STAKE_UNIT && minStake % BINGO_STAKE_UNIT === 0 ? BINGO_STAKE_UNIT : 1;
  const paytable = useMemo<readonly BingoPaytableRow[]>(() => [
    { maxBall: config.bingo_tier1_max_ball, multiplier: config.bingo_tier1_payout, key: "tier1" },
    { maxBall: config.bingo_tier2_max_ball, multiplier: config.bingo_tier2_payout, key: "tier2" },
    { maxBall: config.bingo_tier3_max_ball, multiplier: config.bingo_tier3_payout, key: "tier3" },
    { maxBall: config.bingo_tier4_max_ball, multiplier: config.bingo_tier4_payout, key: "tier4" },
    { maxBall: ballLimit, multiplier: config.bingo_tier5_payout, key: "tier5" },
  ], [
    config.bingo_tier1_max_ball, config.bingo_tier2_max_ball,
    config.bingo_tier3_max_ball, config.bingo_tier4_max_ball,
    config.bingo_tier1_payout, config.bingo_tier2_payout,
    config.bingo_tier3_payout, config.bingo_tier4_payout,
    config.bingo_tier5_payout, ballLimit,
  ]);
  const validStake =
    stakePerCard >= minStake &&
    stakePerCard <= maxStake &&
    stakePerCard % stakeUnit === 0 &&
    totalStake <= (demo ? demoWallet.balance : wallet === null ? Number.MAX_SAFE_INTEGER : wallet);
  const canPlay = config.bingo_enabled && !configLoading && !busy && phase === "betting" && validStake && (demo || Boolean(profile));

  const draws = useMemo(() => (payload?.draws ?? []).map(Number), [payload]);
  const cards = useMemo(() => ((payload?.cards ?? []) as BingoResultRow[]).map(normalizeCard), [payload]);
  const shownDraws = draws.slice(0, revealCount);
  const currentBall = revealCount > 0 ? draws[revealCount - 1] : null;

  const completeRound = (finalPayload: BingoPayload) => {
    if (completedRef.current) return;
    completedRef.current = true;
    const finalDraws = (finalPayload.draws ?? []).map(Number);
    const finalCards = ((finalPayload.cards ?? []) as BingoResultRow[]).map(normalizeCard);
    const payout = Number(finalPayload.payout_points ?? 0);
    const stake = Number(finalPayload.stake_value ?? totalStake);
    const net = payout - stake;
    const lines = finalCards.map((card) => Number(card.lineBall ?? 0)).filter((line) => line > 0);
    const best = lines.length ? Math.min(...lines) : 0;
    setPhase("done");
    setBanner({
      won: payout >= stake && payout > 0,
      text:
        payout > 0
          ? best > 0
            ? th
              ? `บิงโก! ลูกที่ ${best}`
              : `Bingo! Ball ${best}`
            : th
              ? "บิงโก!"
              : "Bingo!"
          : th
            ? `ไม่ครบเส้นใน ${ballLimit} ลูก`
            : `No line in ${ballLimit} balls`,
      sub: `${net >= 0 ? "+" : "−"}${fmt(Math.abs(net))} ${th ? "พอยต์" : "points"}`,
    });
    // The final ball tick (or the initial card in reduced motion) finishes first.
    if (payout > stake) sfx.win(payout >= stake * 5, 0.15);
    else if (payout === stake && payout > 0) sfx.push(0.15);
    else sfx.lose(0.15);

    if (demo) {
      if (payout > 0) demoWallet.gain(payout);
      setDemoRounds((rows) =>
        [
          {
            created_at: new Date().toISOString(),
            won: payout > stake,
            stake_value: stake,
            payout_value: payout,
            detail: { card_count: finalPayload.card_count, best_line: best, draws: finalDraws.length },
          } as RoundRow,
          ...rows,
        ].slice(0, 8),
      );
    } else {
      if (typeof finalPayload.balance === "number") setWallet(finalPayload.balance);
      void reloadHistory();
    }
  };

  const completeRef = useRef(completeRound);
  useEffect(() => {
    completeRef.current = completeRound;
  });

  useEffect(() => {
    if (phase !== "drawing" || !payload) return;
    const total = draws.length;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      const id = window.setTimeout(() => {
        setRevealCount(total);
        completeRef.current(payload);
      }, 0);
      return () => window.clearTimeout(id);
    }
    let current = 0;
    const id = window.setInterval(() => {
      current += 1;
      sfx.tick();
      setRevealCount(Math.min(current, total));
      if (current >= total) {
        window.clearInterval(id);
        completeRef.current(payload);
      }
    }, 110);
    return () => window.clearInterval(id);
  }, [phase, payload, draws.length]);

  const play = async (repeat = false) => {
    if ((!canPlay && !(repeat && phase === "done" && config.bingo_enabled && !configLoading && validStake && (demo || Boolean(profile)))) || operationKey.current) return;
    const idem = uid();
    operationKey.current = idem;
    setBusy(true);
    setBanner(null);
    setRevealCount(0);
    completedRef.current = false;

    if (demo) {
      demoWallet.spend(totalStake);
      const demoCards = Array.from({ length: cardCount }, () => generateBingoCard());
      const demoDraws = shuffledBalls().slice(0, ballLimit);
      const settled = settleBingo(demoCards, demoDraws, stakePerCard, paytable);
      const demoPayload: BingoPayload = {
        stake_value: settled.totalStake,
        stake_per_card: stakePerCard,
        card_count: cardCount,
        draws: demoDraws,
        cards: settled.cards,
        best_line: settled.cards.reduce((best, card) => (card.lineBall > 0 && (best === 0 || card.lineBall < best) ? card.lineBall : best), 0),
        payout_points: settled.payout,
      };
      setPayload(demoPayload);
      sfx.card();
      setPhase("drawing");
      setBusy(false);
      operationKey.current = null;
      return;
    }

    const { data, error } = await supabase.rpc("tcg_bingo_play", {
      p_cards: cardCount,
      p_stake_per_card: stakePerCard,
      p_idem: idem,
      p_legal_confirmed: true,
    });
    setBusy(false);
    if (error) {
      operationKey.current = null;
      push(arcadeError(error, th), "error");
      sfx.error();
      return;
    }
    const raw = data as BingoPayload;
    setPayload({
      ...raw,
      cards: ((raw.cards ?? []) as BingoResultRow[]).map(normalizeCard),
    });
    sfx.card();
    setPhase("drawing");
    operationKey.current = null;
  };

  const skip = () => {
    if (phase !== "drawing" || !payload) return;
    setRevealCount(draws.length);
    completeRef.current(payload);
  };

  const reset = () => {
    setPhase("betting");
    setPayload(null);
    setRevealCount(0);
    setBanner(null);
    setBusy(false);
    completedRef.current = false;
    operationKey.current = null;
  };

  const history = demo ? demoRounds : realHistory;

  return (
    <ArcadeLayout
      title={th ? "บิงโก 75" : "Bingo 75"}
      sub={th ? `ซื้อได้ 1–${maxCards} ใบ จั่ว ${ballLimit} ลูก ใครครบเส้นก่อนได้พอยต์มากกว่า`
        : `Buy 1–${maxCards} cards and race to a line in a ${ballLimit}-ball draw.`}
      stage={
        <div className="relative flex min-h-[min(32rem,calc(100dvh-16rem))] flex-col items-center justify-center gap-4 overflow-hidden px-3 py-8 sm:px-8">
          <ResultBanner mobileLast won={banner ? banner.won : null} text={banner?.text ?? ""} sub={banner?.sub} />

          {phase !== "betting" && payload ? (
            <>
              <div className="flex items-center gap-3">
                <div className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-amber-200/50 bg-gradient-to-b from-amber-100 to-amber-300 font-display text-2xl font-black text-[#3a2405] shadow-[0_12px_30px_-10px_#f59e0b]">
                  {currentBall ?? "–"}
                </div>
                <div className="text-left">
                  <div className="font-mono text-sm font-bold text-white">
                    {th ? "ลูกที่" : "Ball"} {Math.min(revealCount, ballLimit)} / {ballLimit}
                  </div>
                  <div className="mt-1 flex max-w-[14rem] flex-wrap gap-1">
                    {shownDraws.slice(-12).map((ball, index) => (
                      <span key={`${ball}-${index}`} className="flex h-6 min-w-6 items-center justify-center rounded-[6px] bg-white/10 px-1 font-mono text-[11.5px] font-bold text-white/85">
                        {ball}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className={cn("grid w-full max-w-3xl gap-3", cards.length > 1 ? "sm:grid-cols-2" : "max-w-sm")}>
                {cards.map((result, cardIndex) => {
                  const lineBall = Number(result.lineBall ?? 0);
                  const marked = markedCells(result.card, draws, revealCount);
                  const winning = phase === "done" ? winningLineCells(result.card, draws, lineBall) : new Set<number>();
                  // A completed line is the whole point of the round, so the card that holds it
                  // gets its own frame instead of relying on five tinted cells a player may miss.
                  // The frame also appears the moment the line completes mid-draw, not only on
                  // the settled result, so the player sees which card won without waiting.
                  const wonCard = winning.size > 0 || (lineBall > 0 && revealCount >= lineBall);
                  return (
                    <div
                      key={cardIndex}
                      className={cn(
                        "relative rounded-2xl border p-2.5 transition-shadow duration-300",
                        wonCard
                          ? "bingo-card-win border-gold/55 bg-[#1d1607]/90 shadow-[0_0_0_1px_rgba(245,194,75,0.35),0_18px_40px_-18px_rgba(245,194,75,0.4)]"
                          : "border-amber-200/20 bg-[#171106]/80 shadow-[0_14px_34px_-16px_#000]",
                      )}
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-amber-200/70">
                          {th ? `การ์ด ${cardIndex + 1}` : `Card ${cardIndex + 1}`}
                        </span>
                        <span className={cn("font-mono text-[11px] font-bold", wonCard ? "text-gold" : "text-white/60")}>
                          {phase === "done"
                            ? lineBall > 0
                              ? `${th ? "เส้น" : "Line"} ${lineBall} · ${result.multiplier}×`
                              : th ? "ไม่ครบเส้น" : "No line"
                            : lineBall > 0 && revealCount >= lineBall
                              ? th ? `ครบเส้นที่ ${lineBall}!` : `Line at ${lineBall}!`
                              : th ? "กำลังจั่ว…" : "Drawing…"}
                        </span>
                      </div>
                      <div className="grid grid-cols-5 gap-1">
                        {COLUMN_LETTERS.map((letter) => (
                          <div key={letter} className="flex h-5 items-center justify-center rounded-md bg-amber-300/15 font-display text-[11px] font-black text-amber-200">
                            {letter}
                          </div>
                        ))}
                        {result.card.map((value, cellIndex) => {
                          const isMarked = marked[cellIndex];
                          const isWinning = winning.has(cellIndex);
                          return (
                            <div
                              key={cellIndex}
                              className={cn(
                                "flex h-9 items-center justify-center rounded-md border font-mono text-[12px] font-bold transition-colors duration-300 sm:h-10 sm:text-xs",
                                isWinning
                                  ? "bingo-cell-win border-gold bg-gold/30 text-gold shadow-[0_0_14px_-4px_#f5c24b]"
                                  : isMarked
                                    ? "border-emerald-300/50 bg-emerald-500/25 text-emerald-100"
                                    : "border-white/[0.07] bg-black/30 text-white/70",
                              )}
                            >
                              {value === 0 ? (th ? "ฟรี" : "FREE") : value}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {phase === "drawing" && (
                <Button variant="ghost" size="sm" onClick={skip}>
                  <SkipForward className="h-3.5 w-3.5" /> {th ? "ข้ามแอนิเมชัน" : "Skip animation"}
                </Button>
              )}
            </>
          ) : (
            /* CHANGED (item 10): the idle state was a ticket icon plus a paragraph — the game
               "opened as text". It is now a real 75-ball board: blank card frame, B-I-N-G-O
               header and a 5×5 grid, so the table is on screen before the first bet. */
            <div className="flex w-full max-w-sm flex-col items-center gap-3">
              <div className="w-full rounded-2xl border border-amber-200/20 bg-[#171106]/80 p-2.5 shadow-[0_14px_34px_-16px_#000]">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-amber-200/70">
                    {th ? "การ์ดบิงโก" : "Bingo card"}
                  </span>
                  <span className="font-mono text-[11px] font-bold text-white/45">
                    {th ? `75 ลูก / ${ballLimit} ลูกต่อรอบ` : `75 balls / ${ballLimit} per round`}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {COLUMN_LETTERS.map((letter) => (
                    <div key={letter} className="flex h-5 items-center justify-center rounded-md bg-amber-300/15 font-display text-[11px] font-black text-amber-200">
                      {letter}
                    </div>
                  ))}
                  {Array.from({ length: 25 }, (_, cell) => (
                    <div
                      key={cell}
                      className={cn(
                        "flex h-9 items-center justify-center rounded-md border font-mono text-[12px] font-bold sm:h-10 sm:text-xs",
                        cell === 12
                          ? "border-gold/40 bg-gold/15 text-gold"
                          : "border-white/[0.06] bg-black/30 text-white/25",
                      )}
                    >
                      {cell === 12 ? (th ? "ฟรี" : "FREE") : "·"}
                    </div>
                  ))}
                </div>
              </div>
              <p className="max-w-md text-center text-sm text-white/50">
                {th
                  ? `เลือกจำนวนการ์ดและเดิมพันต่อใบ แล้วเริ่มจั่ว ${ballLimit} ลูก · ครบแถว คอลัมน์ หรือทแยงรับรางวัล`
                  : `Choose cards and stake per card, then draw ${ballLimit} balls · complete a row, column or diagonal to win.`}
              </p>
            </div>
          )}
        </div>
      }
      panel={
        <>
          <Card className="flex flex-col gap-3 p-4">
            <BalanceLine balance={balance} demo={demo} th={th} />

            {phase === "betting" && (
              <>
                <div>
                  <div className="mb-1.5 text-[12px] font-semibold uppercase tracking-[0.14em] text-white/40">
                    {th ? "จำนวนการ์ด" : "Cards"}
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {Array.from({ length: maxCards }, (_, i) => i + 1).map((count) => (
                      <button
                        key={count}
                        type="button"
                        onClick={() => {
                          sfx.click();
                          setCardCount(count);
                        }}
                        className={cn(
                          "rounded-lg border py-2 font-mono text-sm font-black transition",
                          cardCount === count
                            ? "border-amber-300 bg-amber-300/15 text-amber-200"
                            : "border-white/12 bg-black/25 text-white/60 hover:border-white/30 hover:text-white",
                        )}
                      >
                        {count}
                      </button>
                    ))}
                  </div>
                </div>

                <StakeAmountInput
                  value={pointsText}
                  onChange={setPointsText}
                  disabled={busy}
                  th={th}
                  accent="#f59e0b"
                  min={minStake}
                  max={Math.min(maxStake, Math.floor((demo ? demoWallet.balance : wallet ?? maxStake * cardCount) / cardCount))}
                  presets={[10, 20, 50, 100, 200, 500]}
                  label={th ? "เดิมพันต่อการ์ด" : "Stake per card"}
                />

                <div className="rounded-xl border border-white/[0.07] bg-black/25 p-3 text-xs text-white/55">
                  <div className="flex items-center justify-between">
                    <span>{th ? "เดิมพันรวม" : "Total stake"}</span>
                    <span className="font-mono text-base font-black text-white">{fmt(totalStake)}</span>
                  </div>
                  <div className="mt-1 text-[11px] text-white/35">
                    {th ? `หน่วยละ ${stakeUnit} พอยต์ · ${cardCount} การ์ด` : `${stakeUnit}-point units · ${cardCount} card${cardCount > 1 ? "s" : ""}`}
                  </div>
                </div>

                <Button variant="gold" size="lg" onClick={() => void play()} loading={busy} disabled={!canPlay}>
                  {th ? "ซื้อการ์ดและจั่ว" : "Buy cards & draw"}
                </Button>
                {stakePerCard % stakeUnit !== 0 && stakePerCard > 0 && (
                  <p className="text-center text-[12px] text-amber-300/80">
                    {th ? `เดิมพันต้องเป็นหน่วยละ ${stakeUnit} พอยต์` : `Stake in multiples of ${stakeUnit} points`}
                  </p>
                )}
                {!demo && !profile && (
                  <p className="text-center text-xs text-white/45">
                    <Link href="/login" className="font-semibold text-gold hover:underline">
                      {th ? "เข้าสู่ระบบ" : "Sign in"}
                    </Link>{" "}
                    {th ? "เพื่อเล่นด้วยพอยต์จริง" : "to play with real points"}
                  </p>
                )}
              </>
            )}

            {phase === "drawing" && (
              <Button variant="ghost" size="lg" onClick={skip}>
                <SkipForward className="h-4 w-4" /> {th ? "ข้ามไปดูผล" : "Skip to result"}
              </Button>
            )}

            {phase === "done" && (
              <Button variant="gold" size="lg" onClick={() => void play(true)}>
                {th ? "เล่นอีกรอบ" : "Play again"}
              </Button>
            )}

          </Card>

          <ArcadeHistory
            rows={history}
            th={th}
            detail={(row) => {
              const d = row.detail as { card_count?: number; best_line?: number } | null;
              const net = Number(row.payout_value) - Number(row.stake_value);
              return `${d?.card_count ?? 1} ${th ? "การ์ด" : "cards"} · ${d?.best_line ? `${th ? "ลูก" : "ball"} ${d.best_line}` : th ? "ไม่ครบเส้น" : "no line"} · ${net >= 0 ? "+" : "−"}${fmt(Math.abs(net))}`;
            }}
          />
        </>
      }
      mobileBar={
        <MobilePlayBar
          result={banner}
          label={phase === "betting" ? (th ? "เดิมพันรวม" : "Total stake") : phase === "drawing" ? (th ? "ลูกที่จั่ว" : "Balls drawn") : (th ? "รอบจบแล้ว" : "Round complete")}
          value={phase === "betting" ? `${fmt(totalStake)} · ${cardCount} ${th ? "ใบ" : "cards"}` : `${Math.min(revealCount, ballLimit)}/${ballLimit}`}
          actionLabel={phase === "betting" ? th ? "ซื้อและเริ่มจั่ว" : "Buy & draw" : phase === "drawing" ? th ? "ข้ามไปดูผล" : "Show result" : th ? "เล่นอีกรอบ" : "Play again"}
          onAction={phase === "betting" ? () => void play() : phase === "drawing" ? skip : () => void play(true)}
          disabled={phase === "betting" ? !canPlay : phase === "drawing" ? false : !config.bingo_enabled || configLoading || !validStake || (!demo && !profile)}
          loading={busy}
          secondary={phase === "done" ? (
            <MobileBarButton label={th ? "เปลี่ยนเดิมพัน" : "Change cards or stake"} onClick={reset}>
              {th ? "เปลี่ยน" : "Change"}
            </MobileBarButton>
          ) : null}
        />
      }
    />
  );
}
