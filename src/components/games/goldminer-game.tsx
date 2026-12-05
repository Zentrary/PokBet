"use client";

import { useEffect, useRef, useState } from "react";
import { Mountain, Pickaxe, Sparkles } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobilePlayBar, arcadeError, newIdem, useArcadeWallet, type ArcadeHistoryRow } from "@/components/arcade-ui";
import { Stage3D, useShake } from "@/components/arcade-fx";
import { FortuneStage, HudLabel, StageStat, outcomeFor, useStageFx, type Outcome } from "@/components/games/fortune-stage";
import { ResultSummary } from "@/components/result-banner";
import { Card } from "@/components/ui";
import { StakeAmountInput } from "@/components/stake-amount-input";
import { useAuth } from "@/components/providers";
import { GOLD_MINER_TIERS, resolveGoldMiner, type GoldMinerTier } from "@/lib/arcade-fortune";
import { useI18n } from "@/lib/i18n";
import { sfx } from "@/lib/sound";
import { supabase } from "@/lib/supabase";
import { useGameConfig, useRoundHistory } from "@/lib/use-game-config";
import { cn, fmt } from "@/lib/utils";

/**
 * Gold Miner (Round 80 rebuild).
 *
 * A side-on mine: headframe and winch on the surface, a shaft cut through four
 * rock strata, and a hook on a rope that swings out, drops to the seam, bites
 * and hauls an ore back to the cart. The ore that comes up is the one the round
 * paid for, so a diamond always looks like a diamond.
 *
 * Paytable — diamond 15× 1%, gold 4× 4%, silver 2× 12%, copper 1× 41%,
 * rock 0× 42% → 96%.
 */

type Phase = "idle" | "swing" | "down" | "haul" | "show";

export function GoldMinerGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile } = useAuth();
  const wallet = useArcadeWallet(profile?.id ?? null);
  const { config } = useGameConfig();
  const { rows: dbHistory, reload: reloadHistory } = useRoundHistory("goldminer", profile?.id ?? null);
  const [pointsText, setPointsText] = useState("100");
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [found, setFound] = useState<GoldMinerTier | null>(null);
  const [banner, setBanner] = useState<Outcome>(null);
  const [demoHistory, setDemoHistory] = useState<ArcadeHistoryRow[]>([]);

  const fx = useStageFx("#f59e0b");
  const shake = useShake();
  const timers = useRef<number[]>([]);

  const history: ArcadeHistoryRow[] = wallet.demo
    ? demoHistory
    : dbHistory.map((r) => ({
        id: r.created_at,
        stake: r.stake_value,
        payout: r.payout_value,
        net: r.payout_value - r.stake_value,
        label: r.detail?.multiplier !== undefined ? `${r.detail.multiplier}×` : "—",
        createdAt: r.created_at,
      }));

  const stake = Math.max(config.min_points, Math.floor(Number(pointsText) || 0));
  const balance = wallet.effectiveBalance ?? 0;

  useEffect(
    () => () => {
      for (const id of timers.current) window.clearTimeout(id);
    },
    [],
  );

  const wait = (ms: number) =>
    new Promise<void>((resolve) => {
      const id = window.setTimeout(resolve, ms);
      timers.current.push(id);
    });

  async function mine() {
    if (busy || stake < config.min_points || stake > balance) return;
    setBusy(true);
    setBanner(null);
    setFound(null);
    setPhase("swing");
    sfx.bet();
    sfx.thrust();
    await wait(420);
    setPhase("down");

    let tier: GoldMinerTier;
    let payout = 0;
    let serverBalance: number | null = null;

    if (wallet.demo) {
      tier = resolveGoldMiner(() => Math.random());
      await wait(680);
    } else {
      const { data, error } = await supabase.rpc("tcg_goldminer_play", {
        p_points: stake,
        p_idem: newIdem(),
        p_legal_confirmed: true,
      });
      if (error) {
        setBanner({ won: false, text: arcadeError(error, th) });
        setPhase("idle");
        setBusy(false);
        return;
      }
      const res = data as { multiplier: number; payout_points: number; balance: number };
      tier = GOLD_MINER_TIERS.find((t) => t.mult === Number(res.multiplier)) ?? GOLD_MINER_TIERS[GOLD_MINER_TIERS.length - 1];
      payout = res.payout_points;
      serverBalance = res.balance;
    }

    sfx.dig();
    fx.smoke(0.5, 0.82, 8);
    fx.sparks(0.5, 0.82, "#fcd34d", 12);
    setFound(tier);
    await wait(360);
    setPhase("haul");
    sfx.clawMotor();
    await wait(760);
    setPhase("show");

    if (wallet.demo) {
      payout = Math.floor(stake * tier.mult);
      wallet.applyDemoDelta(payout - stake);
      setDemoHistory((h) =>
        [{ id: String(Date.now()), stake, payout, net: payout - stake, label: tier.label, createdAt: new Date().toISOString() }, ...h].slice(0, 12),
      );
    } else {
      wallet.setWallet(serverBalance);
      void reloadHistory();
    }

    setBanner(outcomeFor({ th, stake, payout, label: tier.label, partialLabel: `${th ? "ขุดได้" : "Found"} ${tier.label}` }));

    if (tier.mult >= 4) {
      sfx.win(tier.mult >= 15);
      fx.confetti(tier.mult >= 15 ? 80 : 30);
      fx.coins(0.5, 0.5, 18);
      shake.fire(tier.mult >= 15 ? 1 : 0.6);
    } else if (tier.mult > 0) {
      sfx.coin();
    } else {
      sfx.lose();
    }
    setBusy(false);
  }

  return (
    <ArcadeLayout
      title={th ? "นักขุดทอง" : "Gold Miner"}
      sub={
        th
          ? "หย่อนตะขอลงเหมือง · เพชร 15× (1%) · ทอง 4× · หิน 0× · คืนทุน 96%"
          : "Drop the hook · diamond 15× at 1% · gold 4× · rock 0× · 96% return"
      }
      stage={
        <FortuneStage
          accent="#f59e0b"
          banner={banner}
          fx={fx}
          minH="min-h-[27rem] sm:min-h-[31rem]"
          hud={
            <>
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full border border-amber-300/40 bg-amber-400/10 text-amber-200">
                  <Mountain className="h-4 w-4" />
                </span>
                <div>
                  <HudLabel>{th ? "เหมือง" : "The mine"}</HudLabel>
                  <div className="font-display text-sm font-black leading-tight text-white">
                    {phase === "idle" ? (th ? "พร้อมหย่อนตะขอ" : "Ready") : th ? PHASE_TH[phase] : PHASE_EN[phase]}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <StageStat label={th ? "ขุดได้" : "Found"} value={found?.label ?? "—"} accent={found?.color ?? "#fbbf24"} />
                <StageStat label={th ? "แรร์สุด" : "Top"} value="15×" accent="#67e8f9" />
              </div>
            </>
          }
        >
          <div className={cn("flex w-full flex-col items-center gap-3", shake.className)} style={shake.style}>
            <Stage3D intensity={0.55} glow="#f59e0b" floor={false} className="w-full">
              <div className="relative mx-auto w-full max-w-[30rem] overflow-hidden rounded-[24px] border border-amber-200/15 shadow-[0_28px_70px_-34px_rgba(245,158,11,0.7)]">
                <svg viewBox="0 0 320 260" className="block w-full" role="img" aria-label={th ? "เหมืองทอง" : "Gold mine"}>
                  <defs>
                    <linearGradient id="gm-sky" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" stopColor="#1b1030" />
                      <stop offset="0.5" stopColor="#3b1f14" />
                      <stop offset="1" stopColor="#170c0a" />
                    </linearGradient>
                    <linearGradient id="gm-dirt" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" stopColor="#3a2415" />
                      <stop offset="1" stopColor="#150c07" />
                    </linearGradient>
                    <radialGradient id="gm-lamp" cx="0.5" cy="0.5" r="0.5">
                      <stop offset="0" stopColor="#fde68a" stopOpacity="0.55" />
                      <stop offset="1" stopColor="#fde68a" stopOpacity="0" />
                    </radialGradient>
                    <linearGradient id="gm-gold" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0" stopColor="#fef3c7" />
                      <stop offset="0.5" stopColor="#fbbf24" />
                      <stop offset="1" stopColor="#b45309" />
                    </linearGradient>
                  </defs>

                  <rect width="320" height="260" fill="url(#gm-sky)" />
                  {/* moon + hills */}
                  <circle cx="262" cy="34" r="14" fill="#fde68a" opacity="0.25" />
                  <path d="M0 96 L58 58 L104 92 L150 66 L206 100 L262 72 L320 104 L320 120 L0 120 Z" fill="#241528" opacity="0.9" />
                  {/* ground */}
                  <rect y="112" width="320" height="148" fill="url(#gm-dirt)" />
                  <path d="M0 112 Q60 104 120 112 T240 112 T320 112 L320 120 L0 120 Z" fill="#4a2f1c" />
                  {/* strata */}
                  {[
                    { y: 150, h: 12, c: "#2c1a10" },
                    { y: 196, h: 10, c: "#241409" },
                    { y: 236, h: 8, c: "#1b0f07" },
                  ].map((layer) => (
                    <rect key={layer.y} y={layer.y} width="320" height={layer.h} fill={layer.c} opacity="0.85" />
                  ))}
                  {/* ore veins in the seam */}
                  {[
                    [56, 170, 4, "#67e8f9"],
                    [84, 210, 3, "#fbbf24"],
                    [246, 182, 4, "#cbd5e1"],
                    [272, 222, 3, "#fb923c"],
                    [120, 246, 3, "#fbbf24"],
                    [200, 246, 3, "#67e8f9"],
                  ].map(([x, y, r, c], i) => (
                    <circle key={i} cx={x as number} cy={y as number} r={r as number} fill={c as string} opacity="0.7" />
                  ))}

                  {/* shaft */}
                  <rect x="132" y="112" width="56" height="148" fill="#0b0603" opacity="0.85" />
                  <rect x="128" y="112" width="6" height="148" fill="#5a3a20" />
                  <rect x="186" y="112" width="6" height="148" fill="#5a3a20" />
                  {[128, 150, 172, 194].map((x) => (
                    <rect key={x} x={x} y="112" width="4" height="148" fill="#3d2614" opacity="0.75" />
                  ))}
                  {/* lantern */}
                  <circle cx="160" cy="132" r="16" fill="url(#gm-lamp)" />
                  <circle cx="160" cy="132" r="3" fill="#fde68a" />

                  {/* headframe */}
                  <path d="M120 118 L160 52 L200 118" stroke="#6b4a2a" strokeWidth="5" fill="none" strokeLinecap="round" />
                  <path d="M132 100 L188 100 M140 82 L180 82" stroke="#523618" strokeWidth="3" />
                  {/* winch */}
                  <circle cx="160" cy="52" r="9" fill="#1f2937" stroke="#94a3b8" strokeWidth="2" />
                  <circle cx="160" cy="52" r="2.5" fill="#e2e8f0" />

                  {/* cart at the surface */}
                  <g transform="translate(214, 96)">
                    <path d="M0 0 h40 l-6 16 h-28 z" fill="#374151" stroke="#94a3b8" strokeWidth="1.5" />
                    <circle cx="9" cy="19" r="3.4" fill="#1f2937" stroke="#94a3b8" strokeWidth="1.2" />
                    <circle cx="31" cy="19" r="3.4" fill="#1f2937" stroke="#94a3b8" strokeWidth="1.2" />
                    {found && found.mult > 0 && phase === "show" && (
                      <g className="arcade-pop">
                        <circle cx="12" cy="-4" r="5" fill={found.color} />
                        <circle cx="22" cy="-6" r="4" fill={found.color} opacity="0.85" />
                        <circle cx="31" cy="-4" r="4.5" fill={found.color} opacity="0.9" />
                      </g>
                    )}
                  </g>

                  {/* miner */}
                  <g transform="translate(248, 78)">
                    <circle cx="0" cy="0" r="5" fill="#f2c9a0" />
                    <path d="M-6 -3 a6 6 0 0 1 12 0 z" fill="#f5c24b" />
                    <rect x="-4" y="4" width="8" height="12" rx="2" fill="#7c5cff" />
                    <line x1="-4" y1="7" x2="-9" y2="14" stroke="#7c5cff" strokeWidth="2.5" strokeLinecap="round" />
                    <line x1="4" y1="7" x2="9" y2="12" stroke="#7c5cff" strokeWidth="2.5" strokeLinecap="round" />
                  </g>
                  {phase === "show" && found && (
                    <text x="160" y="34" textAnchor="middle" fill={found.color} fontSize="16" fontWeight="900" style={{ fontFamily: "var(--font-display, system-ui)" }}>
                      {found.label}
                    </text>
                  )}
                </svg>

                {/* rope + hook (HTML so the height can be transitioned) */}
                <div
                  className="pointer-events-none absolute left-1/2 top-[20%] z-10 flex -translate-x-1/2 flex-col items-center"
                  style={{
                    transform: `translateX(-50%) rotate(${phase === "swing" ? "6deg" : "0deg"})`,
                    transformOrigin: "50% 0%",
                    transition: "transform 480ms ease-out",
                  }}
                >
                  <div
                    className="w-0.5 bg-gradient-to-b from-slate-200/80 to-slate-400/40"
                    style={{
                      height: phase === "down" ? "10.5rem" : phase === "haul" || phase === "show" ? "5.5rem" : "2.2rem",
                      transition: "height 700ms cubic-bezier(0.35, 0.8, 0.25, 1)",
                    }}
                  />
                  <div className="relative -mt-1">
                    <svg viewBox="0 0 24 28" className="h-7 w-6 drop-shadow" aria-hidden>
                      <path d="M12 0v9M4 11a8 8 0 1 0 16 0" fill="none" stroke="#cbd5e1" strokeWidth="2.6" strokeLinecap="round" />
                    </svg>
                    {found && (phase === "haul" || phase === "show") && (
                      <span
                        className="absolute left-1/2 top-6 h-4 w-4 -translate-x-1/2 rounded-full border border-white/50 shadow-[0_0_10px_rgba(255,255,255,0.5)]"
                        style={{ background: found.color }}
                      />
                    )}
                  </div>
                </div>

                {/* dust on impact */}
                {phase === "down" && (
                  <div className="pointer-events-none absolute bottom-4 left-1/2 h-10 w-16 -translate-x-1/2 rounded-[50%] bg-amber-900/40 blur-md" />
                )}
              </div>
            </Stage3D>

            {/* ore strip */}
            <div className="grid w-full max-w-[34rem] grid-cols-5 gap-1.5">
              {GOLD_MINER_TIERS.map((tier) => (
                <div
                  key={tier.label}
                  className={cn(
                    "rounded-lg border px-1 py-1.5 text-center transition",
                    found?.label === tier.label ? "border-amber-300/70 bg-amber-400/15" : "border-white/[0.07] bg-black/30",
                  )}
                >
                  <span className="mx-auto block h-3 w-3 rounded-sm" style={{ background: tier.color }} />
                  <div className="mt-1 font-mono text-[10px] font-bold text-white/80">{tier.label}</div>
                  <div className="text-[8px] text-white/30">{((tier.weight / 10000) * 100).toFixed(0)}%</div>
                </div>
              ))}
            </div>
          </div>
        </FortuneStage>
      }
      panel={
        <>
          <Card className="flex flex-col gap-3 p-4">
            <BalanceLine balance={wallet.effectiveBalance} demo={wallet.demo} th={th} />
            <ResultSummary result={banner} className="lg:hidden" />
            <StakeAmountInput value={pointsText} onChange={setPointsText} th={th} min={config.min_points} max={balance} disabled={busy} accent="#f59e0b" />
            <button
              type="button"
              disabled={busy || stake < config.min_points || stake > balance}
              onClick={mine}
              className="h-12 w-full rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 font-display text-base font-extrabold text-black shadow-[0_10px_28px_-14px_rgba(245,158,11,0.9)] transition hover:brightness-110 disabled:opacity-40"
            >
              <Pickaxe className="mr-1.5 inline h-4 w-4" /> {busy ? (th ? "กำลังขุด..." : "Mining...") : th ? "หย่อนตะขอ" : "Drop the hook"}
            </button>
            <p className="text-center text-[11px] leading-4 text-white/35">
              {th ? "ตะขอจะหยิบแร่ตามผลที่สุ่มได้จริง ไม่ใช่ตามตำแหน่งที่ตาเห็น" : "The hook brings up the ore the round actually rolled."}
            </p>
          </Card>
          <ArcadeHistory rows={history} th={th} />
          <Card className="p-4">
            <HudLabel>{th ? "โอกาส & รางวัล" : "Odds & payouts"}</HudLabel>
            <div className="mt-2 space-y-1.5">
              {GOLD_MINER_TIERS.map((tier) => (
                <div key={tier.label} className="flex items-center gap-2 rounded-lg border border-white/[0.06] bg-black/25 px-2 py-1.5">
                  <span className="h-3 w-3 rounded-sm" style={{ background: tier.color }} />
                  <span className="flex-1 text-[11px] text-white/60">{th ? tier.th : tier.name}</span>
                  <span className="font-mono text-xs font-bold text-white">{tier.label}</span>
                  <span className="w-9 text-right font-mono text-[10px] text-white/35">{((tier.weight / 10000) * 100).toFixed(0)}%</span>
                </div>
              ))}
            </div>
            <p className="mt-2 flex items-center gap-1.5 text-[10px] text-white/30">
              <Sparkles className="h-3 w-3 text-cyan-300" /> {th ? "เพชรคือรางวัลสูงสุด 15 เท่า" : "The diamond is the 15× top prize."}
            </p>
          </Card>
        </>
      }
      mobileBar={
        <MobilePlayBar
          result={banner}
          label={th ? "เดิมพัน" : "Stake"}
          value={fmt(stake)}
          actionLabel={busy ? (th ? "กำลังขุด…" : "Digging…") : th ? "หย่อนตะขอ" : "Drop the hook"}
          onAction={mine}
          disabled={busy || stake < config.min_points || stake > balance}
          loading={busy}
        />
      }
    />
  );
}

const PHASE_TH: Record<Phase, string> = {
  idle: "พร้อมหย่อนตะขอ",
  swing: "เหวี่ยงตะขอ",
  down: "หย่อนลงเหมือง",
  haul: "กำลังดึงขึ้น",
  show: "ได้แร่แล้ว",
};

const PHASE_EN: Record<Phase, string> = {
  idle: "Ready",
  swing: "Swinging",
  down: "Descending",
  haul: "Hauling",
  show: "Revealed",
};
