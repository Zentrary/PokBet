"use client";

import { useEffect, useRef, useState } from "react";
import { MoveHorizontal } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, ResultBanner, arcadeError, useArcadeWallet } from "@/components/arcade-ui";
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
 * Slide. A carousel of multiplier cards slides past a pointer; it stops where the
 * server's draw says, and the round pays ×target when the stop lands at or above
 * the target you set. Visually this is Limbo with a moving reel, which is exactly
 * what the reference board is — the maths is the same P(stop ≥ t) = (1−edge)/t.
 */

const TILES = 72;

export function SlideGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile } = useAuth();
  const { push } = useToast();
  const { config, loading: configLoading, usingDefaults } = useOriginalsConfig();
  const { demo } = usePlayMode();
  const demoWallet = useDemoWallet();
  const { wallet, setWallet } = useArcadeWallet(profile?.id ?? null);
  const { rows: history, reload: reloadHistory } = useRoundHistory("slide", profile?.id ?? null);
  const idem = useIdem();
  const [demoRounds, setDemoRounds] = useState<RoundRow[]>([]);

  const [pointsText, setPointsText] = useState("100");
  const [targetText, setTargetText] = useState("2");
  const [busy, setBusy] = useState(false);
  const [offset, setOffset] = useState(0);
  const [stop, setStop] = useState<number | null>(null);
  const [banner, setBanner] = useState<{ won: boolean; text: string; sub?: string } | null>(null);
  const lock = useRef(false);
  const rafRef = useRef<number | null>(null);

  const points = Math.max(0, Math.floor(Number(pointsText) || 0));
  const target = Math.max(0, Math.floor((Number(targetText) || 0) * 100) / 100);
  const maxStake = Number(config.slide.max_stake || 10000);
  const maxTarget = Number(config.slide.max_target || 1000000);
  const edge = Number(config.slide.edge || 2);
  const balance = demo ? demoWallet.balance : wallet;
  const winChance = target > 1 ? (100 - edge) / target : 100;

  const canPlay =
    config.slide.enabled &&
    !configLoading &&
    !busy &&
    target >= 1.01 &&
    target <= maxTarget &&
    points >= config.min_points &&
    points <= maxStake &&
    (demo ? points <= demoWallet.balance : Boolean(profile) && (wallet === null || points <= wallet));

  useEffect(() => () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); }, []);

  const animateTo = (mult: number) => {
    // the card that lands under the pointer carries the multiplier
    const idx = Math.min(TILES - 1, Math.max(0, Math.round((Math.log(Math.max(mult, 1.01)) / Math.log(maxTarget)) * (TILES - 1))));
    const targetOffset = -(idx * 92);
    const start = performance.now();
    const from = offset;
    const dur = 1400;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - t, 3);
      setOffset(from + (targetOffset - from) * eased);
      if (t < 1) rafRef.current = requestAnimationFrame(step);
      else {
        setStop(mult);
        setBusy(false);
        lock.current = false;
      }
    };
    rafRef.current = requestAnimationFrame(step);
  };

  const settle = (won: boolean, payout: number, mult: number, stake: number, balanceAfter?: number) => {
    if (won) {
      sfx.win();
      setBanner({ won: true, text: th ? "หยุดที่เป้า" : "Stopped on target", sub: `×${fmtMult(target)} · +${fmt(payout)}` });
    } else {
      sfx.land(false);
      setBanner({ won: false, text: th ? "เลยเป้า" : "Slid past", sub: `×${fmtMult(mult)} < ×${fmtMult(target)}` });
    }
    if (demo) {
      if (payout > 0) demoWallet.gain(payout);
      setDemoRounds((r) =>
        [{ created_at: new Date().toISOString(), won, stake_value: stake, payout_value: payout, detail: { stop: mult, target } } as RoundRow, ...r].slice(0, 8),
      );
    } else {
      if (typeof balanceAfter === "number") setWallet(balanceAfter);
      void reloadHistory();
    }
  };

  const play = async () => {
    if (!canPlay || lock.current) return;
    lock.current = true;
    setBusy(true);
    setBanner(null);
    setStop(null);
    sfx.bet();

    if (demo) {
      demoWallet.spend(points);
      const u = Math.random();
      const mult = Math.floor(Math.min(maxTarget, (1 - edge / 100) / Math.max(u, 1e-8)) * 100) / 100;
      const won = mult >= target;
      const payout = won ? Math.floor(points * target) : 0;
      animateTo(mult);
      window.setTimeout(() => settle(won, payout, mult, points), 1450);
      return;
    }

    const key = idem.take();
    const { data, error } = await supabase.rpc("tcg_slide_play", {
      p_points: points,
      p_target: target,
      p_idem: key,
      p_legal_confirmed: true,
    });
    if (error) {
      setBusy(false);
      lock.current = false;
      push(originalsError(error.message, th), "error");
      sfx.error();
      return;
    }
    idem.clear();
    const payload = data as Settle & { stop: number; won: boolean };
    animateTo(Number(payload.stop));
    window.setTimeout(() => settle(payload.won, Number(payload.payout_points), Number(payload.stop), points, payload.balance), 1450);
  };

  // the visible carousel cards: a repeating ladder so the strip never looks empty
  const cards = Array.from({ length: TILES }, (_, i) => {
    const v = 1.01 * Math.pow(maxTarget / 1.01, i / (TILES - 1));
    return Math.floor(v * 100) / 100;
  });

  return (
    <ArcadeLayout
      title={th ? "สไลด์" : "Slide"}
      sub={th ? "การ์ดตัวคูณเลื่อนผ่าน · ชนะเมื่อหยุดที่หรือเกินเป้า" : "Multiplier cards slide by · win if it stops on or past your target"}
      stage={
        <div className="relative flex min-h-[22rem] flex-col items-center justify-center gap-6 overflow-hidden px-4 py-8">
          <ResultBanner mobileLast won={banner ? banner.won : null} text={banner?.text ?? ""} sub={banner?.sub} />
          <div className="relative w-full">
            {/* pointer */}
            <div className="pointer-events-none absolute left-1/2 top-0 z-10 h-full w-px -translate-x-1/2 bg-gradient-to-b from-transparent via-gold to-transparent" />
            <div className="pointer-events-none absolute left-1/2 top-0 z-10 -translate-x-1/2">
              <div className="h-0 w-0 border-x-[7px] border-t-[10px] border-x-transparent border-t-gold" />
            </div>
            <div className="overflow-hidden py-3">
              <div className="flex gap-2" style={{ transform: `translateX(calc(50% - 46px + ${offset}px))` }}>
                {cards.map((v, i) => {
                  const isStop = stop !== null && Math.abs(v - stop) < 0.0001;
                  return (
                    <div
                      key={i}
                      className={cn(
                        "flex h-24 w-[88px] shrink-0 flex-col items-center justify-center rounded-xl border font-mono font-bold tabular-nums transition",
                        isStop ? "border-gold/60 bg-gold/15 text-gold" : "border-white/[0.07] bg-white/[0.03] text-white/55",
                      )}
                    >
                      <span className="text-lg">×{fmtMult(v)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="mt-2 flex justify-center">
              <div className="flex items-center gap-2 rounded-full border border-white/10 bg-black/40 px-3 py-1 text-xs text-white/50">
                <MoveHorizontal className="h-3.5 w-3.5" />
                {th ? "เป้า" : "Target"} <span className="font-mono font-bold text-gold">×{fmtMult(target)}</span>
              </div>
            </div>
          </div>
        </div>
      }
      panel={
        <>
          <Card className="flex flex-col gap-3 p-4">
            <BalanceLine balance={balance} demo={demo} th={th} />
            <StakeAmountInput value={pointsText} onChange={setPointsText} th={th} max={maxStake} disabled={busy} />
            <div>
              <div className="mb-1.5 flex items-center justify-between text-[12px] font-semibold uppercase tracking-[0.14em] text-white/40">
                <span>{th ? "เป้า" : "Target"}</span>
                <span className="text-white/55">{winChance.toFixed(2)}%</span>
              </div>
              <div className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-black/25 p-1">
                <button type="button" disabled={busy} onClick={() => setTargetText((t) => String(Math.max(1.01, Math.floor(Number(t) / 2 * 100) / 100)))} className="rounded-lg px-2.5 py-1.5 text-xs font-bold text-white/50 hover:bg-white/10 hover:text-white disabled:opacity-40">÷2</button>
                <input inputMode="decimal" value={targetText} onChange={(e) => setTargetText(e.target.value.replace(/[^0-9.]/g, ""))} disabled={busy} className="min-w-0 flex-1 bg-transparent text-center font-mono text-lg font-bold tabular-nums text-white outline-none" />
                <button type="button" disabled={busy} onClick={() => setTargetText((t) => String(Math.min(maxTarget, Math.floor(Number(t) * 2 * 100) / 100)))} className="rounded-lg px-2.5 py-1.5 text-xs font-bold text-white/50 hover:bg-white/10 hover:text-white disabled:opacity-40">×2</button>
              </div>
            </div>
            {!demo && !profile ? (
              <p className="rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2.5 text-center text-sm text-white/55">
                {th ? "เข้าสู่ระบบเพื่อเล่นจริง หรือใช้โหมดทดลอง" : "Sign in to play for real, or switch to demo"}
              </p>
            ) : (
              <Button onClick={play} disabled={!canPlay} className="w-full">
                {busy ? (th ? "กำลังเลื่อน…" : "Sliding…") : th ? "เลื่อน" : "Slide"}
              </Button>
            )}
            <ConfigWarning show={usingDefaults} th={th} />
          </Card>
          <ArcadeHistory
            rows={demo ? demoRounds : history}
            th={th}
            detail={(row) => {
              const d = row.detail as { stop?: number } | null;
              return `${fmt(row.stake_value)} → ${fmt(row.payout_value)}${d?.stop ? ` · ×${fmtMult(Number(d.stop))}` : ""}`;
            }}
          />
        </>
      }
    />
  );
}
