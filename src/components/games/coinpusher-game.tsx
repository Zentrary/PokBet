"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDownToLine, Coins, MoveDown, Sparkles } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobilePlayBar, arcadeError, newIdem, useArcadeWallet, type ArcadeHistoryRow } from "@/components/arcade-ui";
import { BulbStrip, Stage3D, useShake } from "@/components/arcade-fx";
import { FortuneStage, HudLabel, StageStat, outcomeFor, useStageFx, type Outcome } from "@/components/games/fortune-stage";
import { ResultSummary } from "@/components/result-banner";
import { Card } from "@/components/ui";
import { StakeAmountInput } from "@/components/stake-amount-input";
import { useAuth } from "@/components/providers";
import { COIN_PUSHER_TIERS, resolveCoinPusher, type CoinPusherTier } from "@/lib/arcade-fortune";
import { useI18n } from "@/lib/i18n";
import { sfx } from "@/lib/sound";
import { supabase } from "@/lib/supabase";
import { useGameConfig, useRoundHistory } from "@/lib/use-game-config";
import { cn, fmt } from "@/lib/utils";

/**
 * Coin Pusher (Round 80 rebuild).
 *
 * A 3D cabinet: a raked coin field, a pusher blade on a rail, a drop chute and a
 * payout tray under the lip. The blade actually travels, the front row tips over
 * the edge, and the number of coins that spill matches the multiplier.
 *
 * Paytable: 10× 1%, 5× 4%, 2× 12%, 1× 42%, blank 41% → 96% (was 71%).
 */

type Phase = "idle" | "drop" | "push" | "spill";

const COLS = 13;
const ROWS = 8;
const FIELD = Array.from({ length: COLS * ROWS }, (_, i) => {
  const h = (n: number) => {
    const x = Math.sin((n + 1) * 127.1) * 43758.5453;
    return x - Math.floor(x);
  };
  return {
    col: i % COLS,
    row: Math.floor(i / COLS),
    jx: (h(i) - 0.5) * 2.4,
    jy: (h(i + 99) - 0.5) * 2.2,
    tilt: (h(i + 7) - 0.5) * 26,
    tone: h(i + 13) > 0.82 ? "#f5c24b" : h(i + 13) > 0.5 ? "#d4a63c" : "#b98a2c",
  };
});

export function CoinPusherGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile } = useAuth();
  const wallet = useArcadeWallet(profile?.id ?? null);
  const { config } = useGameConfig();
  const { rows: dbHistory, reload: reloadHistory } = useRoundHistory("coinpusher", profile?.id ?? null);
  const [pointsText, setPointsText] = useState("100");
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [tier, setTier] = useState<CoinPusherTier | null>(null);
  const [banner, setBanner] = useState<Outcome>(null);
  const [demoHistory, setDemoHistory] = useState<ArcadeHistoryRow[]>([]);
  const [round, setRound] = useState(0);
  const [tray, setTray] = useState(0);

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

  async function play() {
    if (busy || stake < config.min_points || stake > balance) return;
    setBusy(true);
    setBanner(null);
    setTier(null);
    setTray(0);
    setRound((n) => n + 1);
    setPhase("drop");
    sfx.bet();
    sfx.coinDrop();
    await wait(420);

    let resolved: CoinPusherTier;
    let payout = 0;
    let serverBalance: number | null = null;

    if (wallet.demo) {
      resolved = resolveCoinPusher(() => Math.random());
    } else {
      const { data, error } = await supabase.rpc("tcg_coinpusher_play", {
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
      resolved = COIN_PUSHER_TIERS.find((t) => t.mult === Number(res.multiplier)) ?? COIN_PUSHER_TIERS[COIN_PUSHER_TIERS.length - 1];
      payout = res.payout_points;
      serverBalance = res.balance;
    }

    setTier(resolved);
    setPhase("push");
    sfx.pusher();
    await wait(620);
    setPhase("spill");
    const spilled = resolved.mult === 0 ? 1 : Math.min(9, Math.max(2, Math.round(resolved.mult * 2)));
    setTray(spilled);
    sfx.tray();
    fx.coins(0.5, 0.75, 6 + spilled * 3);
    await wait(520);

    if (wallet.demo) {
      payout = Math.floor(stake * resolved.mult);
      wallet.applyDemoDelta(payout - stake);
      setDemoHistory((h) =>
        [{ id: String(Date.now()), stake, payout, net: payout - stake, label: resolved.label, createdAt: new Date().toISOString() }, ...h].slice(0, 12),
      );
    } else {
      wallet.setWallet(serverBalance);
      void reloadHistory();
    }

    setBanner(outcomeFor({ th, stake, payout, label: resolved.label, partialLabel: `${th ? "ได้" : "Pushed"} ${resolved.label}` }));

    if (resolved.mult >= 5) {
      sfx.win(true);
      fx.confetti(70);
      shake.fire(1);
    } else if (payout > stake) {
      sfx.win();
      shake.fire(0.5);
    } else if (payout > 0) {
      sfx.coin();
    } else {
      sfx.lose();
    }

    await wait(700);
    setPhase("idle");
    setBusy(false);
  }

  return (
    <ArcadeLayout
      title={th ? "ตู้ดันเหรียญ" : "Coin Pusher"}
      sub={
        th
          ? "หยอดเหรียญ ดันแถวหน้าให้ร่วง · 10× (1%) · คืนทุน 96%"
          : "Drop a coin, shove the front row over the lip · 10× at 1% · 96% return"
      }
      stage={
        <FortuneStage
          accent="#f5c24b"
          banner={banner}
          fx={fx}
          minH="min-h-[28rem] sm:min-h-[32rem]"
          hud={
            <>
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full border border-amber-300/40 bg-amber-400/10 text-amber-200">
                  <Coins className="h-4 w-4" />
                </span>
                <div>
                  <HudLabel>{th ? "ถาดรับเหรียญ" : "Payout tray"}</HudLabel>
                  <div className="font-display text-base font-black leading-tight text-white">
                    {tray} <span className="text-[10px] font-bold text-white/40">{th ? "เหรียญ" : "coins"}</span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <StageStat label={th ? "รางวัล" : "Prize"} value={tier?.label ?? "—"} accent="#fcd34d" />
                <StageStat label={th ? "สูงสุด" : "Top"} value="10×" accent="#fbbf24" />
              </div>
            </>
          }
        >
          <div className={cn("flex w-full flex-col items-center gap-3", shake.className)} style={shake.style}>
            <Stage3D intensity={0.45} glow="#f5c24b" floor={false} className="w-full">
              <div className="mx-auto w-full max-w-[30rem]">
                {/* cabinet frame */}
                <div className="relative overflow-hidden rounded-[24px] border-[5px] border-[#2a1d0d] bg-[linear-gradient(165deg,#1a1207,#0a0703)] shadow-[0_30px_70px_-34px_rgba(245,194,75,0.6)]">
                  <BulbStrip count={16} color="#f5c24b" className="px-3 py-1.5" />
                  {/* glass playfield */}
                  <div className="relative h-[19rem] overflow-hidden sm:h-[21rem]" style={{ perspective: "900px" }}>
                    {/* back wall */}
                    <div className="absolute inset-x-0 top-0 h-1/3 bg-[radial-gradient(ellipse_at_50%_0%,rgba(245,194,75,0.18),transparent_70%)]" />
                    <div className="absolute inset-x-0 top-0 h-8 bg-gradient-to-b from-black/70 to-transparent" />

                    {/* chute */}
                    <div className="absolute left-1/2 top-1 z-20 h-6 w-14 -translate-x-1/2 rounded-b-lg border border-white/20 bg-gradient-to-b from-slate-600 to-slate-800 shadow">
                      <div className="mx-auto mt-1 h-3 w-8 rounded-sm bg-black/70" />
                    </div>
                    {phase === "drop" && (
                      <span
                        key={`drop-${round}`}
                        className="absolute left-1/2 top-6 z-30 h-4 w-4 -translate-x-1/2 rounded-full border border-amber-200 bg-gradient-to-br from-amber-100 to-amber-600 shadow-[0_0_10px_rgba(245,194,75,0.9)]"
                        style={{ animation: "coin-drop 420ms cubic-bezier(0.4, 0, 0.9, 0.6) forwards" }}
                      />
                    )}

                    {/* raked field */}
                    <div
                      className="absolute inset-x-2 top-8 bottom-14 origin-top overflow-hidden rounded-md border border-amber-900/40 bg-[linear-gradient(180deg,#2b1f0e,#1a1308)]"
                      style={{ transform: "rotateX(46deg) scale(1.05)", transformStyle: "preserve-3d" }}
                    >
                      {/* pusher blade */}
                      <div
                        className="absolute inset-x-0 top-0 h-10 rounded-b-md border-b-2 border-white/25 bg-gradient-to-b from-slate-300/70 to-slate-600/70 shadow-[0_10px_20px_-10px_rgba(0,0,0,0.9)]"
                        style={{
                          transform: `translateY(${phase === "idle" ? 0 : phase === "drop" ? -6 : 18}px)`,
                          transition: "transform 600ms cubic-bezier(0.35, 0.8, 0.3, 1)",
                        }}
                      >
                        <div className="mt-1 text-center text-[8px] font-black uppercase tracking-[0.3em] text-slate-900/60">
                          {th ? "ที่ดัน" : "Pusher"}
                        </div>
                      </div>

                      {/* coin field */}
                      {FIELD.map((coin, i) => {
                        const nearEdge = coin.row >= ROWS - 2;
                        const tip = phase === "spill" && nearEdge;
                        return (
                          <span
                            key={`${round}-${i}`}
                            className="absolute rounded-[50%] border border-amber-900/60"
                            style={{
                              left: `${(coin.col / COLS) * 100 + coin.jx}%`,
                              top: `${(coin.row / ROWS) * 100 + coin.jy}%`,
                              width: "6.2%",
                              height: "10%",
                              background: `radial-gradient(circle at 35% 30%, #fff3c4, ${coin.tone} 60%, #7a5410)`,
                              boxShadow: "0 2px 3px rgba(0,0,0,0.5), inset 0 -2px 3px rgba(0,0,0,0.35)",
                              transform: `rotate(${coin.tilt}deg) ${tip ? "translateY(26px)" : ""}`,
                              opacity: tip ? 0 : 1,
                              transition: `transform 480ms ease-in ${coin.col * 12}ms, opacity 480ms ease-in ${coin.col * 12}ms`,
                            }}
                          />
                        );
                      })}
                    </div>

                    {/* lip + tray */}
                    <div className="absolute inset-x-0 bottom-0 h-14">
                      <div className="absolute inset-x-0 top-0 h-2 bg-gradient-to-b from-amber-700/70 to-amber-950" />
                      <div className="absolute inset-x-3 bottom-2 flex h-9 items-end justify-center gap-1 overflow-hidden rounded-md border border-amber-800/50 bg-black/70 px-2">
                        {Array.from({ length: tray }, (_, i) => (
                          <span
                            key={`${round}-tray-${i}`}
                            className="arcade-pop h-3 w-5 rounded-[50%] border border-amber-800 bg-gradient-to-br from-amber-100 to-amber-600"
                            style={{ animationDelay: `${i * 60}ms` }}
                          />
                        ))}
                        {tray === 0 && (
                          <span className="pb-1 text-[9px] uppercase tracking-[0.2em] text-white/25">
                            {th ? "ถาดรับเหรียญ" : "Payout tray"}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* glass */}
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-transparent via-white/[0.04] to-white/[0.1]" />
                    <div className="pointer-events-none absolute -left-1/4 top-0 h-full w-1/3 -skew-x-12 bg-white/[0.045]" />
                  </div>

                  {/* deck */}
                  <div className="flex items-center justify-between gap-2 border-t border-white/10 bg-black/55 px-3 py-2">
                    <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">
                      <MoveDown className="h-3.5 w-3.5 text-amber-300" /> {th ? "หยอดเหรียญ" : "Drop zone"}
                    </span>
                    <span className="flex items-center gap-1 text-[10px] text-white/35">
                      <ArrowDownToLine className="h-3 w-3 text-amber-300" /> {th ? "เหรียญร่วงลงถาด = รางวัล" : "Coins over the lip = prize"}
                    </span>
                  </div>
                </div>
              </div>
            </Stage3D>

            <div className="grid w-full max-w-[30rem] grid-cols-5 gap-1.5">
              {COIN_PUSHER_TIERS.map((t) => (
                <div
                  key={t.label}
                  className={cn(
                    "rounded-lg border px-1 py-1.5 text-center transition",
                    tier?.label === t.label ? "border-amber-300/70 bg-amber-400/15" : "border-white/[0.07] bg-black/30",
                  )}
                >
                  <div className="font-mono text-[11px] font-bold text-white/85">{t.label}</div>
                  <div className="text-[9px] text-white/30">{((t.weight / 10000) * 100).toFixed(0)}%</div>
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
            <StakeAmountInput value={pointsText} onChange={setPointsText} th={th} min={config.min_points} max={balance} disabled={busy} accent="#f5c24b" />
            <button
              type="button"
              disabled={busy || stake < config.min_points || stake > balance}
              onClick={play}
              className="h-12 w-full rounded-xl bg-gradient-to-r from-amber-300 to-amber-500 font-display text-base font-extrabold text-black shadow-[0_10px_28px_-14px_rgba(245,194,75,0.9)] transition hover:brightness-110 disabled:opacity-40"
            >
              <Coins className="mr-1.5 inline h-4 w-4" /> {busy ? (th ? "กำลังดัน..." : "Pushing...") : th ? "หยอดเหรียญ" : "Drop a coin"}
            </button>
            <p className="text-center text-[11px] leading-4 text-white/35">
              {th ? "ทุกเหรียญที่หยอดจะถูกรวมเข้าสนามและดันแถวหน้า" : "Every coin joins the field and shoves the front row."}
            </p>
          </Card>
          <ArcadeHistory rows={history} th={th} />
          <Card className="p-4">
            <HudLabel>{th ? "ตารางรางวัล" : "Paytable"}</HudLabel>
            <div className="mt-2 space-y-1.5">
              {COIN_PUSHER_TIERS.map((t) => (
                <div key={t.label} className="flex items-center gap-2 rounded-lg border border-white/[0.06] bg-black/25 px-2 py-1.5">
                  <span className="h-3 w-3 rounded-full bg-gradient-to-br from-amber-200 to-amber-600" />
                  <span className="flex-1 font-mono text-[11px] text-white/60">{t.label}</span>
                  <span className="font-mono text-[10px] font-bold text-white/80">{((t.weight / 10000) * 100).toFixed(0)}%</span>
                </div>
              ))}
            </div>
            <p className="mt-2 flex items-center gap-1.5 text-[10px] text-white/30">
              <Sparkles className="h-3 w-3 text-amber-300" /> {th ? "ตัวคูณกำหนดจำนวนเหรียญที่ร่วงลงถาด" : "The multiplier sets how many coins spill into the tray."}
            </p>
          </Card>
        </>
      }
      mobileBar={
        <MobilePlayBar
          result={banner}
          label={th ? "เดิมพัน" : "Stake"}
          value={fmt(stake)}
          actionLabel={busy ? (th ? "กำลังดัน…" : "Pushing…") : th ? "หยอดเหรียญ" : "Drop a coin"}
          onAction={play}
          disabled={busy || stake < config.min_points || stake > balance}
          loading={busy}
        />
      }
    />
  );
}
