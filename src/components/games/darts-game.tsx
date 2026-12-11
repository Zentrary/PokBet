"use client";

import { useState } from "react";
import { Target } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobilePlayBar, ResultBanner, Seg, useArcadeWallet } from "@/components/arcade-ui";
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
import { fmt } from "@/lib/utils";
import { useMotionScale, useSleep } from "@/lib/table-fx";

/**
 * Darts. A dart lands somewhere on a six-ring board; the ring it hits pays its
 * multiplier. Rings are area-weighted (11/9/7/5/3/1 of 36) so the outer ring is
 * the most likely and the bull the rarest — the paytables are solved to 98% RTP.
 */

type Diff = "easy" | "medium" | "hard" | "expert";

const RING_P = [11, 9, 7, 5, 3, 1];
const RING_R = [46, 38, 30, 22, 14, 7];
const DART_FLIGHT_MS = 520;

const TABLES: Record<Diff, number[]> = {
  easy: [0.39, 0.62, 0.94, 1.17, 2.11, 6.63],
  medium: [0.13, 0.25, 0.64, 1.27, 3.39, 10.6],
  hard: [0.05, 0.1, 0.26, 1.02, 3.84, 15.36],
  expert: [0.01, 0.02, 0.24, 0.47, 2.08, 24.73],
};

const COLORS = ["#2a2140", "#3b2f5c", "#4c3d75", "#5d4b8e", "#6e59a7", "#f5c24b"];
/** Sisal board alt-colours, so each ring has fibre banding rather than flat paint. */
const ALT = ["#241c38", "#332a50", "#433567", "#54427f", "#654f96", "#e0aa33"];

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
  const [flight, setFlight] = useState<{ ring: number } | null>(null);
  const [angle, setAngle] = useState(0);
  const [banner, setBanner] = useState<{ won: boolean; text: string; sub?: string } | null>(null);
  const motionScale = useMotionScale();
  const sleep = useSleep();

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

  const settle = async (
    won: boolean,
    payout: number,
    r: number,
    mult: number,
    stake: number,
    landingAngle: number,
    balanceAfter?: number,
  ) => {
    // Reveal the fixed server/demo result, then keep the table locked until the
    // dart finishes its flight. The old flow unlocked play as the dart appeared.
    setAngle(landingAngle);
    setFlight({ ring: r });
    tableSfx.dartThrow();
    await sleep(Math.round(DART_FLIGHT_MS * motionScale));

    setFlight(null);
    setRing(r);
    tableSfx.dartThud(r >= 5);
    if (won) {
      sfx.win(mult >= 3);
      setBanner({ won: true, text: th ? `วงที่ ${7 - r}` : `Ring ${7 - r}`, sub: `×${fmtMult(mult)} · +${fmt(payout)}` });
    } else {
      sfx.land(false);
      setBanner({ won: false, text: th ? "วงนอก" : "Outer ring", sub: `×${fmtMult(mult)}` });
    }
    if (demo) {
      if (payout > 0) demoWallet.gain(payout);
      setDemoRounds((rounds) => [{ created_at: new Date().toISOString(), won, stake_value: stake, payout_value: payout, detail: { ring: r, difficulty: diff } } as RoundRow, ...rounds].slice(0, 8));
    } else {
      if (typeof balanceAfter === "number") setWallet(balanceAfter);
      void reloadHistory();
    }
    setBusy(false);
  };

  const play = async () => {
    if (!canPlay) return;
    setBusy(true);
    setRing(null);
    setFlight(null);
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
      await settle(mult >= 1, Math.floor(points * mult), r, mult, points, Math.random() * 360);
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
    await settle(
      payload.won,
      Number(payload.payout_points),
      Number(payload.ring),
      Number(payload.multiplier),
      points,
      Number(payload.angle),
      payload.balance,
    );
  };

  const impactRing = flight?.ring ?? ring;
  const hitRing = impactRing ? RING_R[impactRing - 1] : null;

  return (
    <ArcadeLayout
      compactLayout
      title={th ? "ปาลูกดอก" : "Darts"}
      sub={th ? "กระดานซิสซัลหกวง · เลือกระดับความยาก · วงในสุดจ่ายสูงสุด 24.7 เท่า" : "Six-ring sisal board · pick a difficulty · the bull pays up to 24.7×"}
      stage={
        <div className="relative flex flex-col items-center justify-center gap-3 px-3 py-5">
          <ResultBanner compact mobileLast won={banner ? banner.won : null} text={banner?.text ?? ""} sub={banner?.sub} />

          <div className="relative w-full max-w-[21rem] sm:max-w-[24rem] lg:max-w-[28rem] xl:max-w-[30rem]">
            <svg viewBox="0 0 100 100" className="w-full drop-shadow-[0_22px_44px_rgba(0,0,0,0.7)]">
              <defs>
                <radialGradient id="dart-sheen" cx="0.34" cy="0.28" r="0.75">
                  <stop offset="0%" stopColor="rgba(255,255,255,0.16)" />
                  <stop offset="55%" stopColor="rgba(255,255,255,0)" />
                </radialGradient>
                <radialGradient id="dart-bull" cx="0.5" cy="0.38" r="0.7">
                  <stop offset="0%" stopColor="#fff3c4" />
                  <stop offset="60%" stopColor="#f5c24b" />
                  <stop offset="100%" stopColor="#c9902a" />
                </radialGradient>
              </defs>

              {/* the black rim and the sisal face */}
              <circle cx="50" cy="50" r="48.5" fill="#0a0812" stroke="#2c2340" strokeWidth="1.2" />
              <circle cx="50" cy="50" r="46" fill={COLORS[0]} />

              {/* sector banding on each ring, like packed sisal */}
              {[0, 1, 2, 3, 4, 5].map((band) => {
                const rOut = RING_R[band];
                const rIn = RING_R[band + 1] ?? 0;
                if (band === 5) return null;
                return (
                  <g key={`b${band}`}>
                    {Array.from({ length: 24 }, (_, k) => {
                      if (k % 2) return null;
                      const a0 = (k * 360) / 24;
                      const a1 = ((k + 1) * 360) / 24;
                      const P = (r: number, deg: number) => {
                        const rad = ((deg - 90) * Math.PI) / 180;
                        return [50 + r * Math.cos(rad), 50 + r * Math.sin(rad)];
                      };
                      const [x0, y0] = P(rOut, a0);
                      const [x1, y1] = P(rOut, a1);
                      const [x2, y2] = P(rIn, a1);
                      const [x3, y3] = P(rIn, a0);
                      return <path key={k} d={`M${x0} ${y0} A${rOut} ${rOut} 0 0 1 ${x1} ${y1} L${x2} ${y2} A${rIn} ${rIn} 0 0 0 ${x3} ${y3} Z`} fill={ALT[band]} />;
                    })}
                  </g>
                );
              })}

              {/* ring dividers */}
              {RING_R.map((r, i) => (
                <circle key={`r${i}`} cx="50" cy="50" r={r} fill="none" stroke="#0b0813" strokeWidth={i === 5 ? 1.6 : 0.55} opacity={i === 5 ? 0.9 : 0.55} />
              ))}
              {ring !== null ? (
                <g pointerEvents="none">
                  <circle
                    cx="50"
                    cy="50"
                    r={(RING_R[ring - 1] + (RING_R[ring] ?? 0)) / 2}
                    fill="none"
                    stroke="#fff0b5"
                    strokeWidth={Math.max(1, RING_R[ring - 1] - (RING_R[ring] ?? 0) - 1)}
                    opacity="0.22"
                  />
                  <circle cx="50" cy="50" r={RING_R[ring - 1]} fill="none" stroke="#fff7da" strokeWidth="0.8" opacity="0.9" />
                </g>
              ) : null}
              {/* the bull */}
              <circle cx="50" cy="50" r="7" fill="url(#dart-bull)" stroke="#0b0813" strokeWidth="0.7" />
              <circle cx="50" cy="50" r="3.4" fill="none" stroke="#8a5c10" strokeWidth="0.4" opacity="0.7" />

              {/* ring values, on the top of each band */}
              {RING_R.map((r, i) => {
                const idx = 5 - i;
                const rr = (RING_R[idx] + (RING_R[idx + 1] ?? 0)) / 2 || 3.5;
                return (
                  <text
                    key={`t${i}`}
                    x="50"
                    y={50 - rr + 1.4}
                    textAnchor="middle"
                    fontSize={idx === 5 ? 3.4 : 3.1}
                    fill={idx === 5 ? "#4a3208" : "#ffffff"}
                    opacity={idx === 5 ? 0.95 : 0.62}
                    fontWeight="800"
                  >
                    ×{fmtMult(table[idx])}
                  </text>
                );
              })}

              {/* sheen over the whole face */}
              <circle cx="50" cy="50" r="46" fill="url(#dart-sheen)" pointerEvents="none" />

              {/* the flight line — where the dart came from */}
              {hitRing !== null ? (
                <line
                  x1={50 - Math.sin((angle * Math.PI) / 180) * 62}
                  y1={50 + Math.cos((angle * Math.PI) / 180) * 62}
                  x2={50 - Math.sin((angle * Math.PI) / 180) * (hitRing + 3)}
                  y2={50 + Math.cos((angle * Math.PI) / 180) * (hitRing + 3)}
                  stroke="#ff5d6c"
                  strokeWidth="0.35"
                  opacity="0.25"
                  strokeDasharray="1.6 1.6"
                />
              ) : null}

              {/* the dart itself: shaft, flight, and a tip buried in the ring */}
              <g transform={`rotate(${angle} 50 50)`}>
                {hitRing !== null ? (
                  <g
                    className="animate-[dart-fly_520ms_cubic-bezier(0.2,0.8,0.3,1)_both]"
                    style={{ animationDuration: `${DART_FLIGHT_MS * motionScale}ms` }}
                  >
                    {/* flight */}
                    <path d={`M50 ${50 - hitRing - 16} l-3.4 -5.6 l6.8 0 z`} fill="#ff5d6c" stroke="#0b0813" strokeWidth="0.25" />
                    {/* shaft */}
                    <line x1="50" y1={50 - hitRing - 15} x2="50" y2={50 - hitRing} stroke="#d9d4c6" strokeWidth="0.9" />
                    <line x1="50" y1={50 - hitRing - 15} x2="50" y2={50 - hitRing} stroke="#8d8577" strokeWidth="0.3" strokeDasharray="1 1" />
                    {/* tip */}
                    <circle cx="50" cy={50 - hitRing} r="1.5" fill="#0b0813" stroke="#ff5d6c" strokeWidth="0.55" />
                    {/* impact ring */}
                    <circle cx="50" cy={50 - hitRing} r="3.4" fill="none" stroke="#ff5d6c" strokeWidth="0.3" opacity="0.5" />
                  </g>
                ) : null}
              </g>
            </svg>

            {/* the struck band, called out under the board */}
            {ring !== null ? (
              <div className="pointer-events-none absolute inset-x-0 -bottom-1 flex justify-center">
                <span className="rounded-full border border-gold/35 bg-black/80 px-3 py-1 font-mono text-xs font-bold text-gold">
                  {th ? "วงที่" : "Ring"} {7 - ring} · ×{fmtMult(table[6 - ring])}
                </span>
              </div>
            ) : null}
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[10px] text-white/35">
            <span className="flex items-center gap-1"><Target className="h-3 w-3 text-gold" />{th ? "วงในจ่ายสูงสุด" : "Inner rings pay most"}</span>
            <span className="font-mono">{th ? "โอกาสกลาง" : "Mid-ring chance"} {(RING_P[3] / 36 * 100).toFixed(0)}%</span>
          </div>
        </div>
      }
      below={
        <ArcadeHistory
          compact
          rows={demo ? demoRounds : history}
          th={th}
          detail={(row) => {
            const d = row.detail as { ring?: number } | null;
            return `${fmt(row.stake_value)} → ${fmt(row.payout_value)}${d?.ring ? ` · ${th ? "วง" : "ring"} ${d.ring}` : ""}`;
          }}
        />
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
        </>
      }
      mobileBar={
        <MobilePlayBar
          result={banner}
          label={th ? "เดิมพัน · ตัวคูณ" : "Stake · multiplier"}
          value={`${fmt(points)} ${th ? "พอยต์" : "pts"} · ${th ? "ระดับ" : "difficulty"} ${diff}`}
          actionLabel={busy ? (th ? "กำลังขว้าง…" : "Throwing…") : th ? "ขว้างปา" : "Throw dart"}
          onAction={() => void play()}
          disabled={!canPlay}
          loading={busy}
        />
      }
    />
  );
}
