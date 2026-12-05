"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, Cherry, Clover, Coins, Crown, Gem, Sparkles, Ticket } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobilePlayBar, arcadeError, newIdem, useArcadeWallet, type ArcadeHistoryRow } from "@/components/arcade-ui";
import { useShake } from "@/components/arcade-fx";
import { FortuneStage, HudLabel, StageStat, outcomeFor, useStageFx, type Outcome } from "@/components/games/fortune-stage";
import { ResultSummary } from "@/components/result-banner";
import { Card } from "@/components/ui";
import { StakeAmountInput } from "@/components/stake-amount-input";
import { useAuth } from "@/components/providers";
import { SCRATCH_TIERS, resolveScratch } from "@/lib/arcade-fortune";
import { useI18n } from "@/lib/i18n";
import { sfx } from "@/lib/sound";
import { supabase } from "@/lib/supabase";
import { useGameConfig, useRoundHistory } from "@/lib/use-game-config";
import { cn, fmt } from "@/lib/utils";

/**
 * Scratch Card (Round 80 rebuild).
 *
 * A real scratch-off: the card sits under a gold foil canvas, and dragging a
 * finger or pointer rubs the foil away. Each of the nine windows is revealed
 * when it has actually been scrubbed, and once six windows are open the rest of
 * the foil sweeps away automatically (nobody wants to keep rubbing for 3%).
 *
 * Paytable — 25× 1%, 8× 3%, 3× 8%, 1.5× 15%, blank 73% → 95.5% return.
 */

type SymbolDef = { id: string; label: string; mult: number; Icon: typeof Gem; color: string };

const SYMBOLS: SymbolDef[] = [
  { id: "gem", label: "GEM", mult: 25, Icon: Gem, color: "text-cyan-300" },
  { id: "crown", label: "CROWN", mult: 8, Icon: Crown, color: "text-amber-300" },
  { id: "clover", label: "CLOVER", mult: 3, Icon: Clover, color: "text-emerald-300" },
  { id: "coin", label: "COIN", mult: 1.5, Icon: Coins, color: "text-yellow-300" },
  { id: "cherry", label: "CHERRY", mult: 0, Icon: Cherry, color: "text-rose-400" },
  { id: "bell", label: "BELL", mult: 0, Icon: Bell, color: "text-sky-300" },
];

const byId = (id: string) => SYMBOLS.find((s) => s.id === id) ?? SYMBOLS[4];
const DECOYS = ["cherry", "bell", "cherry", "bell", "cherry", "bell"];

/** Build a 3×3 board that can only pay what the table says it pays. */
function buildBoard(winMult: number) {
  const cells: string[] = Array(9).fill("");
  if (winMult > 0) {
    const symbol = SYMBOLS.find((s) => s.mult === winMult) ?? SYMBOLS[0];
    const spots = [0, 1, 2, 3, 4, 5, 6, 7, 8].sort(() => Math.random() - 0.5).slice(0, 3);
    for (const spot of spots) cells[spot] = symbol.id;
    for (let i = 0; i < 9; i += 1) if (!cells[i]) cells[i] = DECOYS[Math.floor(Math.random() * DECOYS.length)];
    return cells;
  }
  // No win: every symbol may appear at most twice.
  const counts: Record<string, number> = {};
  const pool = [...SYMBOLS.map((s) => s.id), "cherry", "bell"];
  for (let i = 0; i < 9; i += 1) {
    let pick = pool[Math.floor(Math.random() * pool.length)];
    for (let guard = 0; guard < 30 && (counts[pick] ?? 0) >= 2; guard += 1) {
      pick = pool[Math.floor(Math.random() * pool.length)];
    }
    counts[pick] = (counts[pick] ?? 0) + 1;
    cells[i] = pick;
  }
  return cells;
}

export function ScratchGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile } = useAuth();
  const wallet = useArcadeWallet(profile?.id ?? null);
  const { config } = useGameConfig();
  const { rows: dbHistory, reload: reloadHistory } = useRoundHistory("scratch", profile?.id ?? null);
  const [pointsText, setPointsText] = useState("100");
  const [grid, setGrid] = useState<string[]>(Array(9).fill(""));
  const [revealed, setRevealed] = useState<boolean[]>(Array(9).fill(false));
  const [playing, setPlaying] = useState(false);
  const [winMult, setWinMult] = useState(0);
  const [activeStake, setActiveStake] = useState(0);
  const [banner, setBanner] = useState<Outcome>(null);
  const [demoHistory, setDemoHistory] = useState<ArcadeHistoryRow[]>([]);
  const [round, setRound] = useState(0);

  const fx = useStageFx("#f59e0b");
  const shake = useShake();
  const settled = useRef(false);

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
  const revealedCount = revealed.filter(Boolean).length;

  const settle = useCallback(
    (all: boolean[]) => {
      if (settled.current) return;
      settled.current = true;
      const payout = Math.floor(activeStake * winMult);
      const net = payout - activeStake;

      if (wallet.demo && payout > 0) wallet.applyDemoDelta(payout);
      if (wallet.demo) {
        setDemoHistory((h) =>
          [
            { id: String(Date.now()), stake: activeStake, payout, net, label: winMult > 0 ? `×${winMult}` : "0×", createdAt: new Date().toISOString() },
            ...h,
          ].slice(0, 12),
        );
      }
      setRevealed(all);
      setBanner(outcomeFor({ th, stake: activeStake, payout, label: `×${winMult}`, partialLabel: th ? "ไม่ถูกรางวัล" : "No match" }));

      if (winMult >= 8) {
        sfx.win(true);
        fx.confetti(100);
        fx.coins(0.5, 0.5, 26);
        shake.fire(1.1);
      } else if (winMult > 0) {
        sfx.win();
        fx.coins(0.5, 0.5, 14);
        fx.ring(0.5, 0.5, "#fbbf24");
      } else {
        sfx.lose();
      }
      setPlaying(false);
    },
    [activeStake, winMult, wallet, th, fx, shake],
  );

  function onCell(index: number) {
    if (!playing) return;
    setRevealed((prev) => {
      if (prev[index]) return prev;
      const next = [...prev];
      next[index] = true;
      if (next.every(Boolean)) settle(next);
      return next;
    });
  }

  function finishBoard() {
    if (!playing) return;
    settle(Array(9).fill(true));
  }

  async function buyCard() {
    if (playing || stake < config.min_points || stake > balance) return;
    setBanner(null);
    setRound((n) => n + 1);
    settled.current = false;
    sfx.bet();

    let mult = 0;
    let serverBalance: number | null = null;

    if (wallet.demo) {
      wallet.applyDemoDelta(-stake);
      mult = resolveScratch(() => Math.random()).mult;
    } else {
      const { data, error } = await supabase.rpc("tcg_scratch_play", {
        p_points: stake,
        p_idem: newIdem(),
        p_legal_confirmed: true,
      });
      if (error) {
        setBanner({ won: false, text: arcadeError(error, th) });
        return;
      }
      const res = data as { multiplier: number; balance: number };
      mult = Number(res.multiplier);
      serverBalance = res.balance;
      wallet.setWallet(serverBalance);
      void reloadHistory();
    }

    setActiveStake(stake);
    setGrid(buildBoard(mult));
    setRevealed(Array(9).fill(false));
    setWinMult(mult);
    setPlaying(true);
    sfx.card();
  }

  return (
    <ArcadeLayout
      title={th ? "ขูดบัตรลุ้นโชค" : "Scratch Card"}
      sub={
        th
          ? "ขูดทองออกเพื่อดูสัญลักษณ์ · เจอซ้ำ 3 ตัวรับรางวัลสูงสุด 25× · คืนทุน 95.5%"
          : "Rub the foil off — match three symbols for up to 25× · 95.5% return"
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
                  <Ticket className="h-4 w-4" />
                </span>
                <div>
                  <HudLabel>{th ? "บัตรขูด" : "Scratch card"}</HudLabel>
                  <div className="font-display text-sm font-black leading-tight text-white">
                    {th ? "บัตรที่" : "Card"} #{String(round).padStart(3, "0")}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <StageStat label={th ? "เปิดแล้ว" : "Opened"} value={`${revealedCount}/9`} accent="#fcd34d" />
                <StageStat label={th ? "รางวัล" : "Prize"} value={winMult > 0 ? `×${winMult}` : "—"} accent="#fbbf24" />
              </div>
            </>
          }
        >
          <div className={cn("flex w-full flex-col items-center gap-3", shake.className)} style={shake.style}>
            <div className="w-full max-w-[24rem]">
              {/* ticket */}
              <div className="relative overflow-hidden rounded-[20px] border-2 border-amber-200/30 bg-[linear-gradient(160deg,#211a10,#120d07_60%)] p-3 shadow-[0_26px_60px_-30px_rgba(245,158,11,0.7)]">
                {/* perforation */}
                <div className="pointer-events-none absolute inset-y-2 left-2 w-1 rounded-full bg-[repeating-linear-gradient(to_bottom,#ffffff22_0_5px,transparent_5px_10px)]" />
                <div className="pointer-events-none absolute inset-y-2 right-2 w-1 rounded-full bg-[repeating-linear-gradient(to_bottom,#ffffff22_0_5px,transparent_5px_10px)]" />

                <div className="flex items-center justify-between px-2">
                  <div>
                    <div className="font-display text-[13px] font-black uppercase tracking-[0.22em] text-amber-200">
                      POKBET
                    </div>
                    <div className="text-[9px] uppercase tracking-[0.3em] text-amber-200/40">{th ? "บัตรขูด" : "Scratch"}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-[9px] uppercase tracking-[0.16em] text-white/30">{th ? "รางวัลสูงสุด" : "Top prize"}</div>
                    <div className="font-mono text-sm font-black text-amber-300">×25</div>
                  </div>
                </div>

                {/* play area */}
                <div className="relative mt-2 overflow-hidden rounded-xl border border-amber-200/20 bg-[#0b0a08] p-2">
                  <div className="grid grid-cols-3 gap-1.5">
                    {grid.map((id, i) => {
                      const symbol = byId(id);
                      const Icon = symbol.Icon;
                      return (
                        <div
                          key={`${round}-${i}`}
                          className={cn(
                            "relative flex aspect-square items-center justify-center rounded-lg border transition",
                            revealed[i] ? "border-amber-300/25 bg-black/60" : "border-white/[0.06] bg-white/[0.02]",
                          )}
                        >
                          <Icon
                            className={cn(
                              "h-8 w-8 transition-all duration-300",
                              symbol.color,
                              revealed[i] ? "scale-100 opacity-100" : "scale-75 opacity-0",
                            )}
                          />
                          <span className="absolute bottom-0.5 right-1 font-mono text-[8px] text-white/20">
                            {revealed[i] && symbol.mult > 0 ? `×${symbol.mult}` : ""}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {playing && <ScratchFoil key={round} onCell={onCell} onFinish={finishBoard} />}

                  {!playing && revealedCount === 0 && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/45 backdrop-blur-[1px]">
                      <Sparkles className="h-5 w-5 text-amber-300" />
                      <span className="text-[11px] font-semibold text-white/50">
                        {th ? "ซื้อบัตรเพื่อเริ่มขูด" : "Buy a card to start scratching"}
                      </span>
                    </div>
                  )}
                </div>

                <div className="mt-2 flex items-center justify-between px-1 text-[9px] uppercase tracking-[0.16em] text-white/25">
                  <span>{th ? "เจอซ้ำ 3 ตัว = รับรางวัล" : "Match 3 = win"}</span>
                  <span className="font-mono">{th ? "คืนทุน" : "RTP"} 95.5%</span>
                </div>
              </div>

              {playing && (
                <button
                  type="button"
                  onClick={finishBoard}
                  className="mt-3 w-full rounded-xl border border-white/15 bg-white/[0.05] py-2.5 text-xs font-semibold text-white/70 transition hover:bg-white/10"
                >
                  {th ? `ขูดที่เหลือทั้งหมด (${9 - revealedCount})` : `Reveal the rest (${9 - revealedCount})`}
                </button>
              )}
            </div>
          </div>
        </FortuneStage>
      }
      panel={
        <>
          <Card className="flex flex-col gap-3 p-4">
            <BalanceLine balance={wallet.effectiveBalance} demo={wallet.demo} th={th} />
            <ResultSummary result={banner} className="lg:hidden" />
            <StakeAmountInput value={pointsText} onChange={setPointsText} th={th} min={config.min_points} max={balance} disabled={playing} accent="#f59e0b" />
            <button
              type="button"
              disabled={playing || stake < config.min_points || stake > balance}
              onClick={buyCard}
              className="h-12 w-full rounded-xl bg-gradient-to-r from-amber-300 to-amber-500 font-display text-base font-extrabold text-black shadow-[0_10px_28px_-14px_rgba(245,158,11,0.9)] transition hover:brightness-110 disabled:opacity-40"
            >
              <Ticket className="mr-1.5 inline h-4 w-4" /> {playing ? (th ? `ขูดต่อ... ${revealedCount}/9` : `Scratching... ${revealedCount}/9`) : th ? "ซื้อบัตรขูด" : "Buy a card"}
            </button>
            <p className="text-center text-[11px] leading-4 text-white/35">
              {th ? "ลากนิ้วบนแผ่นทองเพื่อขูด — เปิดครบ 6 ช่องระบบจะเผยที่เหลือให้" : "Drag across the foil; six windows open and the rest is revealed for you."}
            </p>
          </Card>
          <ArcadeHistory rows={history} th={th} />
          <Card className="p-4">
            <HudLabel>{th ? "ตารางรางวัล" : "Paytable"}</HudLabel>
            <div className="mt-2 space-y-1.5">
              {SCRATCH_TIERS.map((tier) => {
                const symbol = SYMBOLS.find((s) => s.mult === tier.mult);
                return (
                  <div key={tier.label} className="flex items-center gap-2 rounded-lg border border-white/[0.06] bg-black/25 px-2 py-1.5">
                    {symbol ? <symbol.Icon className={cn("h-4 w-4", symbol.color)} /> : <span className="h-4 w-4" />}
                    <span className="flex-1 text-[11px] text-white/60">{symbol ? symbol.label : th ? "ไม่ถูกรางวัล" : "No match"}</span>
                    <span className="font-mono text-xs font-bold text-white">{tier.label}</span>
                    <span className="w-10 text-right font-mono text-[10px] text-white/35">{((tier.weight / 10000) * 100).toFixed(0)}%</span>
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-[10px] leading-4 text-white/30">
              {th ? "ทุกช่องมีสัญลักษณ์จริงบนบัตร — ตัวคูณถูกกำหนดก่อนขูด" : "The symbols on the card are real; the prize is sealed before you scratch."}
            </p>
          </Card>
        </>
      }
       mobileBar={
        <MobilePlayBar
          result={banner}
          label={playing ? (th ? "ช่องที่เปิด" : "Windows open") : th ? "ราคาบัตร" : "Card price"}
          value={playing ? `${revealedCount}/9` : fmt(stake)}
          actionLabel={playing ? (th ? "เผยที่เหลือ" : "Reveal the rest") : th ? "ซื้อบัตรขูด" : "Buy a card"}
          onAction={playing ? finishBoard : buyCard}
          disabled={!playing && (stake < config.min_points || stake > balance)}
          loading={playing}
        />
      }
   />
  );
}

/**
 * Gold foil over the 3×3 board.
 *
 * The canvas is the scratch surface; the grid underneath is plain DOM. A window
 * counts as opened only once the pointer has actually rubbed across it a handful
 * of times, and after six windows the leftover foil sweeps away so a round can
 * never stall at 8/9.
 */
function ScratchFoil({ onCell, onFinish }: { onCell: (index: number) => void; onFinish: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawing = useRef(false);
  const hitCount = useRef<number[]>(Array(9).fill(0));
  const openedRef = useRef<boolean[]>(Array(9).fill(false));
  const finished = useRef(false);

  const paintFoil = useCallback((canvas: HTMLCanvasElement) => {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const w = rect.width;
    const h = rect.height;
    const gradient = ctx.createLinearGradient(0, 0, w, h);
    gradient.addColorStop(0, "#f8e6b0");
    gradient.addColorStop(0.35, "#d9a94a");
    gradient.addColorStop(0.55, "#f7e7b6");
    gradient.addColorStop(0.8, "#c99537");
    gradient.addColorStop(1, "#efd79a");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
    // brushed streaks
    for (let i = 0; i < 70; i += 1) {
      ctx.globalAlpha = 0.05 + Math.random() * 0.08;
      ctx.strokeStyle = i % 2 ? "#ffffff" : "#7a5720";
      ctx.lineWidth = 0.6 + Math.random() * 1.2;
      const y = Math.random() * h;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y + (Math.random() - 0.5) * 6);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = "rgba(64,44,12,0.5)";
    ctx.font = `900 ${Math.max(11, Math.round(w / 15))}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("SCRATCH", w / 2, h / 2 - 8);
    ctx.font = `700 ${Math.max(8, Math.round(w / 26))}px system-ui, sans-serif`;
    ctx.fillStyle = "rgba(64,44,12,0.35)";
    ctx.fillText("POKBET", w / 2, h / 2 + Math.max(12, w / 16));
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    paintFoil(canvas);
    const ro = new ResizeObserver(() => {
      // Re-paint at the new size but keep what has been scratched away is not
      // possible without a snapshot; the board is small and static, so simply
      // repaint and keep the opened windows counted.
      paintFoil(canvas);
    });
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [paintFoil]);

  const rub = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas || finished.current) return;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    if (x < 0 || y < 0 || x > rect.width || y > rect.height) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 3; i += 1) {
      ctx.beginPath();
      ctx.arc(x + (Math.random() - 0.5) * 10, y + (Math.random() - 0.5) * 10, 13 + Math.random() * 6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";

    const col = Math.min(2, Math.max(0, Math.floor((x / rect.width) * 3)));
    const row = Math.min(2, Math.max(0, Math.floor((y / rect.height) * 3)));
    const index = row * 3 + col;
    if (openedRef.current[index]) return;
    hitCount.current[index] += 1;
    if (hitCount.current[index] >= 4) {
      openedRef.current[index] = true;
      const next = openedRef.current.filter(Boolean).length;
      onCell(index);
      if (next >= 6 && !finished.current) {
        finished.current = true;
        window.setTimeout(() => {
          canvas.style.transition = "opacity 420ms ease-out";
          canvas.style.opacity = "0";
          onFinish();
        }, 320);
      }
    }
  };

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 h-full w-full cursor-crosshair touch-none rounded-lg"
      onPointerDown={(event) => {
        drawing.current = true;
        event.currentTarget.setPointerCapture(event.pointerId);
        rub(event.clientX, event.clientY);
        sfx.scratch();
      }}
      onPointerMove={(event) => {
        if (!drawing.current) return;
        rub(event.clientX, event.clientY);
        if (Math.random() < 0.25) sfx.scratch();
      }}
      onPointerUp={() => {
        drawing.current = false;
      }}
      onPointerCancel={() => {
        drawing.current = false;
      }}
      aria-label="Scratch foil"
    />
  );
}
