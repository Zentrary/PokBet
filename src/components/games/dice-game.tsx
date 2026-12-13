"use client";

import { useRef, useState } from "react";
import { Dices } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobileBarButton, MobilePlayBar, ResultBanner, arcadeError, useArcadeWallet } from "@/components/arcade-ui";
import { useAuth, useToast } from "@/components/providers";
import { StakeAmountInput } from "@/components/stake-amount-input";
import { ConfigWarning } from "@/components/stake-builder";
import { Button, Card } from "@/components/ui";
import { useDemoWallet, usePlayMode } from "@/lib/demo";
import { useI18n } from "@/lib/i18n";
import { sfx } from "@/lib/sound";
import { supabase } from "@/lib/supabase";
import { useGameConfig, useRoundHistory, type RoundRow } from "@/lib/use-game-config";
import { cn, fmt, uid } from "@/lib/utils";
import { useWinCelebration } from "@/lib/win-animations";
import { particlePresets, useFullscreenParticles } from "@/lib/particles";
import { rtpEngine } from "@/lib/rtp-stats";

/**
 * Dice (Round 52): slide the win chance (1–95%), roll 0.00–99.99 under it to win
 * stake × (100 / chance) × (1 − edge). The bar fills to the chance line and the
 * roll marker slides to the drawn number.
 */

export function DiceGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile } = useAuth();
  const { push } = useToast();
  const { config, loading: configLoading, usingDefaults } = useGameConfig();
  const { demo } = usePlayMode();
  const demoWallet = useDemoWallet();
  const { wallet, setWallet } = useArcadeWallet(profile?.id ?? null);
  const { rows: history, reload: reloadHistory } = useRoundHistory("dice", profile?.id ?? null);
  const [demoRounds, setDemoRounds] = useState<RoundRow[]>([]);

  // Enhancement: Win Celebration
  const { state: winState, celebrate: celebrateWin } = useWinCelebration();

  // Enhancement: Fullscreen Particles
  const { trigger: triggerParticles } = useFullscreenParticles();

  const [pointsText, setPointsText] = useState("100");
  const [chance, setChance] = useState(50);
  const [busy, setBusy] = useState(false);
  const [roll, setRoll] = useState<number | null>(null);
  const [displayRoll, setDisplayRoll] = useState(0);
  const [outcome, setOutcome] = useState<boolean | null>(null);
  const [banner, setBanner] = useState<{ won: boolean; text: string; sub?: string } | null>(null);
  const rafRef = useRef<number | null>(null);
  const operationKey = useRef<string | null>(null);
  // Spam-click lock: `busy` state only lands on the next render, so a burst of
  // clicks in the same tick could all pass the state check. This ref flips
  // synchronously and is the real gate — a new roll cannot start until the
  // previous round has fully settled (animation + payout + history).
  const lockRef = useRef(false);

  const points = Math.max(0, Math.floor(Number(pointsText) || 0));
  const maxStake = Number(config.dice_max_stake || 20000);
  const edge = Number(config.dice_edge_percent || 3);
  const mult = Math.round((100 / chance) * (1 - edge / 100) * 10000) / 10000;
  const balance = demo ? demoWallet.balance : wallet;
  const canPlay =
    config.dice_enabled &&
    !configLoading &&
    !busy &&
    points >= config.min_points &&
    points <= maxStake &&
    (demo ? points <= demoWallet.balance : Boolean(profile) && (wallet === null || points <= wallet));

  const animateRoll = (result: number, won: boolean, payout: number, stakeValue: number, balanceAfter?: number) => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    setOutcome(null);
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const duration = reducedMotion ? 180 : 750;
    const started = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - started) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayRoll(result * eased);
      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick);
        return;
      }
      setDisplayRoll(result);
      setBusy(false);
      lockRef.current = false;
      setOutcome(won);
      if (won) {
        sfx.land(true);
        setBanner({ won: true, text: result.toFixed(2), sub: `+${fmt(payout)} ${th ? "พอยต์" : "points"}` });
      } else {
        sfx.land(false);
        setBanner({ won: false, text: result.toFixed(2), sub: `-${fmt(stakeValue)} ${th ? "พอยต์" : "points"}` });
      }
      if (demo) {
        if (payout > 0) demoWallet.gain(payout);
        setDemoRounds((r) =>
          [
            {
              created_at: new Date().toISOString(),
              won,
              stake_value: stakeValue,
              payout_value: payout,
              detail: { chance, roll: result },
            } as RoundRow,
            ...r,
          ].slice(0, 8),
        );
      } else {
        if (typeof balanceAfter === "number") setWallet(balanceAfter);
        void reloadHistory();
      }

      // Enhancement: RTP tracking
      rtpEngine.recordRound("dice", stakeValue, payout, demo);

      // Enhancement: Win celebration for big wins
      const multiplier = stakeValue > 0 ? payout / stakeValue : 1;
      if (multiplier >= 5) {
        celebrateWin({
          tier: multiplier >= 100 ? "jackpot" : multiplier >= 20 ? "huge" : multiplier >= 10 ? "big" : "medium",
          multiplier,
          payout,
          stake: stakeValue,
          gameId: "dice",
          onComplete: () => {},
        });
        triggerParticles("bigWin", window.innerWidth / 2, window.innerHeight / 2);
      }
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const play = async () => {
    // One round in flight at a time: the button stays locked from the tap
    // until the roll animation settles — it used to unlock the moment the RPC
    // answered, so spam-clicks could stack new rounds over the sweeping
    // marker and cancel the in-flight settle.
    if (!canPlay || lockRef.current) return;
    lockRef.current = true;
    setBanner(null);
    setOutcome(null);
    setBusy(true);
    sfx.dice();
    if (demo) {
      demoWallet.spend(points);
      const result = Math.floor(Math.random() * 10000) / 100;
      const won = result < chance;
      const payout = won ? Math.floor(points * mult) : 0;
      setRoll(result);
      animateRoll(result, won, payout, points);
      return;
    }
    const idem = operationKey.current ?? uid();
    operationKey.current = idem;
    const { data, error } = await supabase.rpc("tcg_dice_play", {
      p_points: points,
      p_chance: chance,
      p_idem: idem,
      p_legal_confirmed: true,
    });
    if (error) {
      setBusy(false);
      lockRef.current = false;
      push(arcadeError(error, th), "error");
      sfx.error();
      return;
    }
    operationKey.current = null;
    const payload = data as { roll: number; won: boolean; payout_points: number; balance?: number };
    // The balance lands with the result, not with the tap: applying it while the
    // roll is still counting up gives the outcome away early.
    setRoll(Number(payload.roll));
    animateRoll(Number(payload.roll), payload.won, Number(payload.payout_points), points, payload.balance);
  };

  const shownRoll = roll === null ? 0 : displayRoll;
  const rollPhase = busy ? "rolling" : outcome === null ? "ready" : outcome ? "win" : "loss";

  return (
    <ArcadeLayout
      title={th ? "ไดซ์" : "Dice"}
      sub={th ? "ทอยให้ต่ำกว่าเส้นเป้าหมาย" : "Set the target line — roll under it to win"}
      stage={
        // CHANGED (item 5): the result banner sat above the console, which made the card a frame
        // around a second, smaller frame. The console now stretches to the whole card and the
        // result is mirrored in the action bar / panel instead of taking a band of its own.
        <div className="dice-stage relative flex h-full flex-col overflow-hidden px-3 py-4 sm:px-5 sm:py-5" data-roll-state={rollPhase}>
          <div className="dice-console">
            <div className="dice-console__header">
              <div className="dice-console__brand">
                <span className="dice-console__mark"><Dices className="h-4 w-4" /></span>
                <span className="min-w-0">
                  <strong>{th ? "เส้นความน่าจะเป็น" : "PROBABILITY DIE"}</strong>
                  <small>{th ? "สุ่มผล 00.00–99.99" : "ROLL RANGE · 00.00–99.99"}</small>
                </span>
              </div>
              <span className="dice-console__status">
                <i aria-hidden="true" />
                {rollPhase === "rolling" ? (th ? "กำลังทอย" : "ROLLING")
                  : rollPhase === "win" ? (th ? "ชนะ" : "WIN")
                    : rollPhase === "loss" ? (th ? "พลาด" : "MISS")
                      : (th ? "พร้อม" : "READY")}
              </span>
            </div>

            <div className="dice-console__readout">
              <div className="dice-console__eyebrow">{th ? "เลขที่ทอยได้" : "YOUR ROLL"}</div>
              <div className="dice-console__number" data-outcome={rollPhase}>
                {roll === null ? "--.--" : shownRoll.toFixed(2)}
              </div>
              <div className="dice-console__serial" aria-hidden="true">
                <span>00.00</span>
                <span>{busy ? (th ? "กำลังคำนวณผล" : "GENERATING RESULT") : th ? "ผลทอย" : "RESULT DISPLAY"}</span>
                <span>99.99</span>
              </div>
            </div>

            <div className="dice-meter-wrap">
              <div className="dice-meter-heading">
                <span>{th ? "ช่วงที่ชนะ" : "WIN ZONE"}</span>
                <strong>{th ? `ต่ำกว่า ${chance}%` : `UNDER ${chance}%`}</strong>
              </div>
              <div className="dice-meter" role="img" aria-label={th ? `โอกาสชนะต่ำกว่า ${chance} เปอร์เซ็นต์` : `Winning zone under ${chance} percent`}>
                <div className="dice-meter__win" style={{ width: `${chance}%` }} />
                <div className="dice-meter__loss" style={{ left: `${chance}%` }} />
                <div className="dice-meter__ticks" aria-hidden="true">
                  {Array.from({ length: 21 }, (_, index) => (
                    <span key={index} style={{ left: `${index * 5}%` }} />
                  ))}
                </div>
                <div className="dice-meter__threshold" style={{ left: `${chance}%` }} aria-hidden="true">
                  <span>{chance}</span>
                </div>
                {roll !== null && (
                  <div className="dice-meter__cursor" style={{ left: `${shownRoll}%` }} aria-hidden="true">
                    <span>{shownRoll.toFixed(2)}</span>
                  </div>
                )}
              </div>
              <div className="dice-meter-scale" aria-hidden="true"><span>0</span><span>25</span><span>50</span><span>75</span><span>100</span></div>
            </div>

            <div className="dice-console__stats">
              {[
                { label: th ? "ตัวคูณ" : "Multiplier", value: `×${mult.toFixed(2)}` },
                { label: th ? "รับได้สูงสุด" : "Potential return", value: fmt(Math.floor(points * mult)) },
              ].map((stat) => (
                <div key={stat.label} className="dice-console__stat">
                  <span>{stat.label}</span>
                  <strong>{stat.value}</strong>
                </div>
              ))}
            </div>
          </div>
        </div>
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
              disabled={busy}
              rtpPercent={100 - config.dice_edge_percent}
            />
            <div>
              <div className="mb-1.5 flex items-center justify-between text-[12px] font-semibold uppercase tracking-[0.14em] text-white/40">
                <span>{th ? "เส้นเป้าหมาย" : "Target line"}</span>
                <span className="font-mono text-sm font-bold text-gold">{chance}%</span>
              </div>
              <input
                type="range"
                min={1}
                max={95}
                step={1}
                value={chance}
                disabled={busy}
                onChange={(e) => setChance(Number(e.target.value))}
                className="w-full accent-[#f5c24b]"
              />
              <div className="mt-1.5 flex gap-1.5">
                {[10, 25, 50, 75, 90].map((c) => (
                  <button
                    key={c}
                    type="button"
                    disabled={busy}
                    onClick={() => setChance(c)}
                    className={cn(
                      "flex-1 rounded-lg border py-1 font-mono text-[12px] font-bold transition",
                      chance === c
                        ? "border-gold/50 bg-gold/15 text-gold"
                        : "border-white/10 bg-white/[0.04] text-white/50 hover:bg-white/10 hover:text-white",
                    )}
                  >
                    {c}%
                  </button>
                ))}
              </div>
            </div>
            {!demo && !profile ? (
              <p className="rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2.5 text-center text-sm text-white/55">
                {th ? "เข้าสู่ระบบเพื่อเล่นจริง หรือใช้โหมดทดลอง" : "Sign in to play for real points, or switch to demo mode"}
              </p>
            ) : (
              <Button onClick={play} disabled={!canPlay} className="w-full">
                {busy ? (th ? "กำลังทอย…" : "Rolling…") : th ? "ทอยลูกเต๋า" : "Roll"}
              </Button>
            )}
            <ConfigWarning show={usingDefaults} th={th} />
          </Card>
          <ArcadeHistory
            rows={demo ? demoRounds : history}
            th={th}
            detail={(row) => {
              const d = row.detail as { chance?: number; roll?: number } | null;
              return d?.roll !== undefined
                ? `${th ? "ทอย" : "Roll"} ${Number(d.roll).toFixed(2)} / < ${Number(d.chance)}%`
                : `${fmt(row.stake_value)} → ${fmt(row.payout_value)}`;
            }}
          />
        </>
      }
      mobileBar={
        <MobilePlayBar
          result={banner}
          label={th ? "เดิมพัน · ชนะต่ำกว่า" : "Stake · win below"}
          value={`${fmt(points)} ${th ? "พอยต์" : "pts"} · ${chance}%`}
          actionLabel={busy ? (th ? "กำลังทอย…" : "Rolling…") : th ? "ทอยลูกเต๋า" : "Roll dice"}
          onAction={() => void play()}
          disabled={!canPlay}
          loading={busy}
          secondary={(
            <MobileBarButton
              label={th ? `เปลี่ยนโอกาสชนะ ปัจจุบัน ${chance}%` : `Change win threshold, currently ${chance}%`}
              onClick={() => {
                const choices = [10, 25, 50, 75, 90];
                setChance(choices[(choices.indexOf(chance) + 1) % choices.length]);
              }}
              disabled={busy}
            >
              {chance}%
            </MobileBarButton>
          )}
        />
      }
    />
  );
}
