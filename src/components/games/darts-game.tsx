"use client";

import { useState } from "react";
import { Target } from "lucide-react";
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
 * Darts. A dart lands somewhere on a six-ring board; the ring it hits pays its
 * multiplier. Rings are area-weighted (11/9/7/5/3/1 of 36) so the outer ring is
 * the most likely and the bull the rarest — the paytables are solved to 98% RTP.
 */

type Diff = "easy" | "medium" | "hard" | "expert";

const RING_P = [11, 9, 7, 5, 3, 1];
const RING_R = [46, 38, 30, 22, 14, 7];

const TABLES: Record<Diff, number[]> = {
  easy: [0.39, 0.62, 0.94, 1.17, 2.11, 6.63],
  medium: [0.13, 0.25, 0.64, 1.27, 3.39, 10.6],
  hard: [0.05, 0.1, 0.26, 1.02, 3.84, 15.36],
  expert: [0.01, 0.02, 0.24, 0.47, 2.08, 24.73],
};

const COLORS = ["#2a2140", "#3b2f5c", "#4c3d75", "#5d4b8e", "#6e59a7", "#f5c24b"];

export function DartsGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile } = useAuth();
  const { push } = useToast();
  const { config, loading: configLoading, usingDefaults } = useOriginalsConfig();
  const { demo } = usePlayMode();
  const demoWallet = useDemoWallet();
  const { wallet, setWallet } = useArcadeWallet(profile?.id ?? null);
  const { rows: history, reload: reloadHistory } = useRoundHistory("darts", profile?.id ?? null);
  const idem = useIdem();
  const [demoRounds, setDemoRounds] = useState<RoundRow[]>([]);

  const [pointsText, setPointsText] = useState("100");
  const [diff, setDiff] = useState<Diff>("easy");
  const [busy, setBusy] = useState(false);
  const [ring, setRing] = useState<number | null>(null);
  const [angle, setAngle] = useState(0);
  const [banner, setBanner] = useState<{ won: boolean; text: string; sub?: string } | null>(null);

  const points = Math.max(0, Math.floor(Number(pointsText) || 0));
  const maxStake = Number(config.darts.max_stake || 10000);
  const balance = demo ? demoWallet.balance : wallet;
  const table = TABLES[diff];

  const canPlay =
    config.darts.enabled &&
    !configLoading &&
    !busy &&
    points >= config.min_points &&
    points <= maxStake &&
    (demo ? points <= demoWallet.balance : Boolean(profile) && (wallet === null || points <= wallet));

  const settle = (won: boolean, payout: number, r: number, mult: number, stake: number, balanceAfter?: number) => {
    window.setTimeout(() => {
      setRing(r);
      setBusy(false);
      if (won) {
        sfx.win();
        setBanner({ won: true, text: th ? `วงที่ ${7 - r}` : `Ring ${7 - r}`, sub: `×${fmtMult(mult)} · +${fmt(payout)}` });
      } else {
        sfx.land(false);
        setBanner({ won: false, text: th ? "วงนอก" : "Outer ring", sub: `×${fmtMult(mult)}` });
      }
      if (demo) {
        if (payout > 0) demoWallet.gain(payout);
        setDemoRounds((d) => [{ created_at: new Date().toISOString(), won, stake_value: stake, payout_value: payout, detail: { ring: r, difficulty: diff } } as RoundRow, ...d].slice(0, 8));
      } else {
        if (typeof balanceAfter === "number") setWallet(balanceAfter);
        void reloadHistory();
      }
    }, 700);
  };

  const play = async () => {
    if (!canPlay) return;
    setBusy(true);
    setRing(null);
    setBanner(null);
    sfx.bet();

    if (demo) {
      demoWallet.spend(points);
      // area-weighted draw; ring 1 = outer
      let roll = Math.random() * 36;
      let r = 1;
      for (let i = 0; i < 6; i++) {
        if (roll < RING_P[i]) { r = i + 1; break; }
        roll -= RING_P[i];
      }
      const mult = table[r - 1];
      setAngle(Math.random() * 360);
      settle(mult >= 1, Math.floor(points * mult), r, mult, points);
      return;
    }

    const key = idem.take();
    const { data, error } = await supabase.rpc("tcg_darts_play", {
      p_points: points,
      p_difficulty: diff,
      p_idem: key,
      p_legal_confirmed: true,
    });
    if (error) {
      setBusy(false);
      push(originalsError(error.message, th), "error");
      sfx.error();
      return;
    }
    idem.clear();
    const payload = data as Settle & { ring: number; angle: number; won: boolean };
    setAngle(Number(payload.angle));
    settle(payload.won, Number(payload.payout_points), Number(payload.ring), Number(payload.multiplier), points, payload.balance);
  };

  const hitRing = ring ? RING_R[ring - 1] : null;

  return (
    <ArcadeLayout
      title={th ? "ปาลูกดอก" : "Darts"}
      sub={th ? "โยนลูกดอกเข้ากระดาน 6 วง · วงในจ่ายสูง" : "Throw at a six-ring board · the inner rings pay more"}
      stage={
        <div className="relative flex min-h-[24rem] flex-col items-center justify-center gap-4 px-4 py-8">
          <ResultBanner mobileLast won={banner ? banner.won : null} text={banner?.text ?? ""} sub={banner?.sub} />
          <div className="relative">
            <svg viewBox="0 0 100 100" className="h-64 w-64 sm:h-72 sm:w-72">
              {[46, 38, 30, 22, 14, 7].map((r, i) => (
                <circle key={r} cx="50" cy="50" r={r} fill={i === 5 ? "#f5c24b" : COLORS[i]} stroke="#0b0813" strokeWidth="0.6" />
              ))}
              {/* ring value labels (inner = high) */}
              {[46, 38, 30, 22, 14, 7].map((r, i) => {
                const idx = 5 - i;
                const rr = (RING_R[idx] + (RING_R[idx + 1] ?? 0)) / 2 || 3.5;
                return (
                  <text key={`t${r}`} x="50" y={50 - rr + 1.6} textAnchor="middle" fontSize="3.2" fill={idx === 5 ? "#2a2140" : "#ffffff"} opacity="0.75" fontWeight="700">
                    ×{fmtMult(table[idx])}
                  </text>
                );
              })}
              {/* the dart */}
              {hitRing !== null ? (
                <g transform={`rotate(${angle} 50 50)`} style={{ transition: "transform 0.5s ease-out" }}>
                  <line x1="50" y1="50" x2="50" y2={50 - hitRing} stroke="#ff5d6c" strokeWidth="1.4" />
                  <circle cx="50" cy={50 - hitRing} r="2.2" fill="#ff5d6c" />
                  <circle cx="50" cy="50" r="3.4" fill="#0b0813" stroke="#ff5d6c" strokeWidth="1" />
                </g>
              ) : (
                <circle cx="50" cy="50" r="2.6" fill="#0b0813" opacity="0.6" />
              )}
            </svg>
          </div>
          <div className="flex items-center gap-2 text-xs text-white/45">
            <Target className="h-3.5 w-3.5 text-gold" />
            {th ? "กดเพื่อโยน" : "Tap to throw"}
          </div>
        </div>
      }
      panel={
        <>
          <Card className="flex flex-col gap-3 p-4">
            <BalanceLine balance={balance} demo={demo} th={th} />
            <StakeAmountInput value={pointsText} onChange={setPointsText} th={th} max={maxStake} disabled={busy} />
            <div>
              <div className="mb-1.5 text-[12px] font-semibold uppercase tracking-[0.14em] text-white/40">{th ? "ระดับ" : "Difficulty"}</div>
              <Seg
                value={diff}
                onChange={(v) => setDiff(v)}
                disabled={busy}
                options={[
                  { value: "easy", label: th ? "ง่าย" : "Easy" },
                  { value: "medium", label: th ? "กลาง" : "Medium" },
                  { value: "hard", label: th ? "ยาก" : "Hard" },
                  { value: "expert", label: th ? "โหด" : "Expert" },
                ]}
              />
            </div>
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-white/[0.05] bg-black/20 p-2 text-center text-[11px]">
              {table.map((m, i) => (
                <div key={i} className="flex items-center justify-between px-1 py-0.5">
                  <span className="text-white/35">{7 - (i + 1)}</span>
                  <span className="font-mono font-bold text-white/70">×{fmtMult(m)}</span>
                </div>
              ))}
            </div>
            {!demo && !profile ? (
              <p className="rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2.5 text-center text-sm text-white/55">
                {th ? "เข้าสู่ระบบเพื่อเล่นจริง หรือใช้โหมดทดลอง" : "Sign in to play for real, or switch to demo"}
              </p>
            ) : (
              <Button onClick={play} disabled={!canPlay} className="w-full">
                {busy ? (th ? "กำลังปา…" : "Throwing…") : th ? "ปาลูกดอก" : "Throw"}
              </Button>
            )}
            <ConfigWarning show={usingDefaults} th={th} />
          </Card>
          <ArcadeHistory
            rows={demo ? demoRounds : history}
            th={th}
            detail={(row) => {
              const d = row.detail as { ring?: number } | null;
              return `${fmt(row.stake_value)} → ${fmt(row.payout_value)}${d?.ring ? ` · ${th ? "วง" : "ring"} ${d.ring}` : ""}`;
            }}
          />
        </>
      }
    />
  );
}
