"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CircleDollarSign, HandCoins, Sparkles, Wand2 } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobilePlayBar, arcadeError, newIdem, useArcadeWallet, type ArcadeHistoryRow } from "@/components/arcade-ui";
import { Stage3D, useCountUp, useShake } from "@/components/arcade-fx";
import { FortuneStage, HudLabel, StageStat, outcomeFor, useStageFx, type Outcome } from "@/components/games/fortune-stage";
import { ResultSummary } from "@/components/result-banner";
import { Card } from "@/components/ui";
import { StakeAmountInput } from "@/components/stake-amount-input";
import { useAuth } from "@/components/providers";
import { FANTAN, resolveFantan } from "@/lib/arcade-fortune";
import { useI18n } from "@/lib/i18n";
import { sfx } from "@/lib/sound";
import { supabase } from "@/lib/supabase";
import { useGameConfig, useRoundHistory } from "@/lib/use-game-config";
import { cn, fmt } from "@/lib/utils";

/**
 * Fan Tan (Round 80 rebuild).
 *
 * A real bead table: the house tips a heap of ivory counters onto a lacquer
 * tray, then sweeps them into fours. The player watches the count climb one
 * bead at a time, hears the clacks, and the last 1–4 beads are the result. The
 * heap physically slides into counted rows (CSS transitions), and a gold thread
 * wraps each group of four so "why did I lose" is always legible.
 *
 * Paytable: 3.84× on a 1-in-4 call = 96%.
 */

const BEAD_MAX = FANTAN.maxBeads;

/** Deterministic cloud positions: same heap every round, so the tray feels real. */
function heapPosition(i: number, total: number) {
  const golden = 2.399963229728653;
  const angle = i * golden;
  const radius = 4 + Math.sqrt(i / Math.max(1, total)) * 20;
  const x = 50 + Math.cos(angle) * radius * 1.6;
  const y = 38 + Math.sin(angle) * radius * 0.62;
  return { x, y };
}

/** Counted rows: twelve per row, four rows for the largest heap. */
function countedPosition(i: number) {
  const perRow = 12;
  const row = Math.floor(i / perRow);
  const col = i % perRow;
  const inRow = Math.min(perRow, i - row * perRow + 1);
  const offset = ((perRow - inRow) / 2) * 6.2;
  return { x: 10 + offset + col * 6.2, y: 56 + row * 10.5 };
}

export function FanTanGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile } = useAuth();
  const wallet = useArcadeWallet(profile?.id ?? null);
  const { config } = useGameConfig();
  const { rows: dbHistory, reload: reloadHistory } = useRoundHistory("fantan", profile?.id ?? null);
  const [pointsText, setPointsText] = useState("100");
  const [pick, setPick] = useState<1 | 2 | 3 | 4>(1);
  const [busy, setBusy] = useState(false);
  const [beads, setBeads] = useState<number | null>(null);
  const [counted, setCounted] = useState(0);
  const [remainder, setRemainder] = useState<number | null>(null);
  const [banner, setBanner] = useState<Outcome>(null);
  const [demoHistory, setDemoHistory] = useState<ArcadeHistoryRow[]>([]);
  const [round, setRound] = useState(0);

  const fx = useStageFx("#f5c24b");
  const shake = useShake();
  const timers = useRef<number[]>([]);

  const history: ArcadeHistoryRow[] = wallet.demo
    ? demoHistory
    : dbHistory.map((r) => ({
        id: r.created_at,
        stake: r.stake_value,
        payout: r.payout_value,
        net: r.payout_value - r.stake_value,
        label: r.detail?.remainder ? `#${r.detail.remainder}` : "—",
        createdAt: r.created_at,
      }));

  const stake = Math.max(config.min_points, Math.floor(Number(pointsText) || 0));
  const balance = wallet.effectiveBalance ?? 0;
  const shownBeads = useCountUp(counted, 120);

  useEffect(
    () => () => {
      for (const id of timers.current) window.clearTimeout(id);
      timers.current = [];
    },
    [],
  );

  /** Count the heap out loud, one bead at a time, then reveal the remainder. */
  async function countOut(total: number) {
    setBeads(total);
    setCounted(0);
    setRemainder(null);
    const perBead = total > 40 ? 26 : 34;
    for (let n = 1; n <= total; n += 1) {
      await new Promise<void>((resolve) => {
        const id = window.setTimeout(resolve, perBead);
        timers.current.push(id);
      });
      setCounted(n);
      if (n % 4 === 0) sfx.bead(Math.floor(n / 4) % 6);
      else if (n === total) sfx.bead(0);
    }
    const rem = ((total - 1) % 4) + 1;
    setRemainder(rem);
    sfx.select();
  }

  async function play() {
    if (busy || stake < config.min_points || stake > balance) return;
    setBusy(true);
    setBanner(null);
    setRound((n) => n + 1);
    sfx.bet();
    sfx.sweep();

    let total: number;
    let rem: number;
    let payout = 0;
    let serverBalance: number | null = null;

    if (wallet.demo) {
      const res = resolveFantan(pick, () => Math.random());
      total = res.beads;
      rem = res.remainder;
    } else {
      const { data, error } = await supabase.rpc("tcg_fantan_play", {
        p_points: stake,
        p_pick: pick,
        p_idem: newIdem(),
        p_legal_confirmed: true,
      });
      if (error) {
        setBanner({ won: false, text: arcadeError(error, th) });
        setBusy(false);
        return;
      }
      const res = data as { beads: number; remainder: number; payout_points: number; balance: number };
      total = res.beads;
      rem = res.remainder;
      payout = res.payout_points;
      serverBalance = res.balance;
    }

    await countOut(total);
    const won = rem === pick;

    if (wallet.demo) {
      payout = won ? Math.floor(stake * FANTAN.pay) : 0;
      wallet.applyDemoDelta(payout - stake);
      setDemoHistory((h) =>
        [{ id: String(Date.now()), stake, payout, net: payout - stake, label: `#${rem}`, createdAt: new Date().toISOString() }, ...h].slice(0, 12),
      );
    } else {
      wallet.setWallet(serverBalance);
      void reloadHistory();
    }

    setBanner(outcomeFor({ th, stake, payout, label: `#${rem}`, partialLabel: `${th ? "ออก" : "Result"} #${rem}` }));

    if (won) {
      sfx.win();
      fx.coins(0.5, 0.55, 22);
      fx.ring(0.5, 0.55, "#f5c24b");
      fx.label(`+${fmt(payout - stake)}`, 0.5, 0.42, "#fde68a");
      shake.fire(0.7);
    } else {
      sfx.lose();
      fx.sparks(0.5, 0.55, "#94a3b8", 10);
    }
    setBusy(false);
  }

  const remainderStart = beads === null ? 0 : beads - ((beads - 1) % 4) - 1;

  const beadNodes = useMemo(
    () =>
      Array.from({ length: beads ?? BEAD_MAX }, (_, i) => {
        const countedNow = i < counted;
        const pos = countedNow ? countedPosition(i) : heapPosition(i, beads ?? BEAD_MAX);
        const isRemainder = remainder !== null && i >= remainderStart;
        return { i, pos, countedNow, isRemainder };
      }),
    [beads, counted, remainder, remainderStart],
  );

  return (
    <ArcadeLayout
      title={th ? "กำถั่ว" : "Fan Tan"}
      sub={
        th
          ? "ทายเศษ 1–4 หลังแบ่งกองทีละ 4 เม็ด · จ่าย 3.84× · RTP 96%"
          : "Call the remainder after the beads are grouped by four · 3.84× · 96% RTP"
      }
      stage={
        <FortuneStage
          accent="#f5c24b"
          banner={banner}
          fx={fx}
          minH="min-h-[26rem] sm:min-h-[30rem]"
          hud={
            <>
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full border border-amber-300/40 bg-amber-400/10 text-amber-200">
                  <HandCoins className="h-4 w-4" />
                </span>
                <div>
                  <HudLabel>{th ? "กองถั่ว" : "The heap"}</HudLabel>
                  <div className="font-display text-base font-black leading-tight text-white">
                    {beads === null ? (th ? "พร้อมแบ่ง" : "Ready") : `${fmt(Math.round(shownBeads))} / ${beads}`}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <StageStat label={th ? "เศษ" : "Remainder"} value={remainder ?? "—"} accent="#f5c24b" />
                <StageStat label={th ? "ทาย" : "Call"} value={`#${pick}`} accent="#fbbf24" />
              </div>
            </>
          }
        >
          <div className={cn("flex w-full flex-col items-center gap-3", shake.className)} style={shake.style}>
            <Stage3D intensity={0.7} glow="#f5c24b" floor={false} className="w-full">
              <div className="relative mx-auto w-full max-w-[34rem]">
                {/* lacquer tray */}
                <div
                  className="relative aspect-[16/10] w-full overflow-hidden rounded-[28px] border-[6px] border-[#3a2412] shadow-[0_28px_60px_-24px_rgba(0,0,0,0.9),inset_0_0_50px_rgba(0,0,0,0.55)]"
                  style={{
                    background:
                      "radial-gradient(ellipse at 50% 30%, #2a1608 0%, #180d05 55%, #0b0603 100%)",
                  }}
                >
                  {/* felt rings + dealer's marks */}
                  <div className="pointer-events-none absolute inset-3 rounded-[22px] border border-amber-500/25" />
                  <div className="pointer-events-none absolute inset-6 rounded-[18px] border border-amber-500/10" />
                  <div className="pointer-events-none absolute left-1/2 top-2 -translate-x-1/2 font-display text-[10px] font-black uppercase tracking-[0.35em] text-amber-200/25">
                    {th ? "โต๊ะกำถั่ว" : "Fan Tan"}
                  </div>
                  {/* four goal boxes */}
                  <div className="pointer-events-none absolute inset-x-4 bottom-3 grid grid-cols-4 gap-2">
                    {[1, 2, 3, 4].map((n) => (
                      <div
                        key={n}
                        className={cn(
                          "rounded-lg border py-1 text-center font-display text-xs font-black transition",
                          remainder === n
                            ? "border-amber-300 bg-amber-400/25 text-amber-100 shadow-[0_0_18px_rgba(245,194,75,0.5)]"
                            : pick === n
                              ? "border-amber-400/40 bg-amber-400/10 text-amber-200/80"
                              : "border-white/10 bg-black/30 text-white/25",
                        )}
                      >
                        {n}
                      </div>
                    ))}
                  </div>

                  {/* the beads */}
                  <div className="absolute inset-0">
                    {beadNodes.map(({ i, pos, countedNow, isRemainder }) => (
                      <span
                        key={`${round}-${i}`}
                        className={cn(
                          "absolute aspect-square w-[3.4%] rounded-full transition-all duration-500 ease-out",
                          isRemainder
                            ? "bg-gradient-to-br from-amber-100 via-amber-300 to-amber-600 shadow-[0_0_8px_rgba(245,194,75,0.8)]"
                            : "bg-gradient-to-br from-[#fffdf2] via-[#efe3c8] to-[#b9a482] shadow-[0_2px_4px_rgba(0,0,0,0.55),inset_0_-1px_2px_rgba(0,0,0,0.25)]",
                          countedNow ? "opacity-100" : "opacity-95",
                        )}
                        style={{
                          left: `${pos.x}%`,
                          top: `${pos.y}%`,
                          transitionDelay: countedNow ? `${(i % 10) * 12}ms` : "0ms",
                          transform: `translate(-50%, -50%) scale(${i < counted ? 1 : 0.92})`,
                        }}
                      >
                        <span className="absolute left-1/2 top-1/2 h-[26%] w-[26%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/15" />
                      </span>
                    ))}
                  </div>

                  {/* counting rail */}
                  {remainder !== null && (
                    <div className="pointer-events-none absolute inset-x-3 top-3 flex items-center justify-between">
                      <span className="rounded-full border border-amber-300/40 bg-black/60 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                        {th ? `เศษ ${remainder}` : `Remainder ${remainder}`}
                      </span>
                      <span className="rounded-full border border-white/10 bg-black/50 px-2 py-0.5 font-mono text-[10px] text-white/60">
                        {beads} {th ? "เม็ด" : "beads"}
                      </span>
                    </div>
                  )}
                </div>

                {/* pick tiles */}
                <div className="mt-3 grid grid-cols-4 gap-2">
                  {([1, 2, 3, 4] as const).map((n) => (
                    <button
                      key={n}
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        sfx.select();
                        setPick(n);
                      }}
                      className={cn(
                        "group relative overflow-hidden rounded-xl border py-2.5 transition disabled:opacity-50",
                        pick === n
                          ? "border-amber-300 bg-gradient-to-b from-amber-400/30 to-amber-600/10 text-amber-100 shadow-[0_8px_24px_-12px_rgba(245,194,75,0.9)]"
                          : "border-white/12 bg-white/[0.04] text-white/60 hover:border-amber-300/40 hover:text-white",
                      )}
                    >
                      <span className="font-display text-lg font-black">{n}</span>
                      <span className="ml-1 text-[10px] font-semibold text-white/40">×3.84</span>
                    </button>
                  ))}
                </div>
              </div>
            </Stage3D>
          </div>
        </FortuneStage>
      }
      panel={
        <>
          <Card className="flex flex-col gap-3 p-4">
            <BalanceLine balance={wallet.effectiveBalance} demo={wallet.demo} th={th} />
            <ResultSummary result={banner} className="lg:hidden" />
            <StakeAmountInput value={pointsText} onChange={setPointsText} th={th} min={config.min_points} max={balance} disabled={busy} accent="#f5c24b" />
            <button
              type="button"
              disabled={busy || stake < config.min_points || stake > balance}
              onClick={play}
              className="h-12 w-full rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 font-display text-base font-extrabold text-black shadow-[0_10px_28px_-14px_rgba(245,194,75,0.9)] transition hover:brightness-110 disabled:opacity-40"
            >
              <Wand2 className="mr-1.5 inline h-4 w-4" /> {busy ? (th ? "กำลังแบ่ง..." : "Counting...") : th ? `ทาย #${pick} · แบ่งถั่ว` : `Call #${pick} · Deal`}
            </button>
            <p className="text-center text-[11px] leading-4 text-white/35">
              {th ? "เศษ 1–4 มีโอกาสเท่ากัน 25% — จ่าย 3.84 เท่า" : "Each remainder is a 25% chance and pays 3.84×."}
            </p>
          </Card>
          <ArcadeHistory rows={history} th={th} />
          <Card className="p-4">
            <div className="flex items-center gap-2">
              <CircleDollarSign className="h-3.5 w-3.5 text-amber-300" />
              <HudLabel>{th ? "วิธีเล่น" : "How the count works"}</HudLabel>
            </div>
            <ol className="mt-2 space-y-1.5 text-[11px] leading-5 text-white/45">
              <li className="flex gap-2"><span className="text-amber-300">1.</span>{th ? "เจ้ามือคว่ำถั่ว 20–47 เม็ดลงจาน" : "The dealer tips 20–47 beads onto the tray."}</li>
              <li className="flex gap-2"><span className="text-amber-300">2.</span>{th ? "กวาดออกทีละ 4 เม็ด จนเหลือ 1–4" : "Beads are swept away four at a time until 1–4 remain."}</li>
              <li className="flex gap-2"><span className="text-amber-300">3.</span>{th ? "เศษที่เหลือคือผล — เม็ดสุดท้ายจะเป็นสีทอง" : "The remainder is the result — the last beads glow gold."}</li>
            </ol>
            <div className="mt-3 grid grid-cols-4 gap-1.5">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="rounded-lg border border-white/[0.06] bg-black/25 py-1 text-center">
                  <div className="font-mono text-xs font-bold text-amber-200">#{n}</div>
                  <div className="text-[9px] text-white/35">25%</div>
                </div>
              ))}
            </div>
            <p className="mt-2 flex items-center gap-1.5 text-[10px] text-white/30">
              <Sparkles className="h-3 w-3 text-amber-300" /> {th ? "คืนทุนเฉลี่ย 96% ต่อรอบ" : "96% return per round"}
            </p>
          </Card>
        </>
      }
      mobileBar={
        <MobilePlayBar
          result={banner}
          label={th ? "ทายไว้" : "Your call"}
          value={`#${pick} · ${fmt(stake)}`}
          actionLabel={busy ? (th ? "กำลังแบ่ง…" : "Counting…") : th ? "แบ่งถั่ว" : "Deal"}
          onAction={play}
          disabled={busy || stake < config.min_points || stake > balance}
          loading={busy}
        />
      }
    />
  );
}
