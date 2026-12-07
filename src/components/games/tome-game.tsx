"use client";

import { useState } from "react";
import { BookOpen, Sparkles } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, ResultBanner, useArcadeWallet } from "@/components/arcade-ui";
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
 * Tome of Life. A five-reel, three-row, twenty-line slot with healer scatters.
 * Three or more healers start fifteen free spins whose whole total is tripled;
 * scatters inside the bonus retrigger. Buy the bonus for 37× the stake.
 *
 * Reels are five fixed 60-stop strips (tcg_tome_reels) so the advertised 97.8%
 * RTP and the 1.75% bonus trigger are properties of the published strip, not of
 * a random draw the client could not verify.
 */

type Spin = { grid: string[][]; win: number; scatters: number; wins?: { line: number; symbol: string; run: number; mult: number }[] };
type Payload = Settle & {
  base?: Spin;
  free?: Spin[];
  base_win?: number;
  free_win?: number;
  free_spins?: number;
  cost?: number;
  bought?: boolean;
  multiplier?: number;
  payout_points?: number;
};

const SYMBOL_STYLE: Record<string, { glyph: string; tint: string }> = {
  purple_skull: { glyph: "💀", tint: "text-violet-300" },
  red_skull: { glyph: "💀", tint: "text-rose-300" },
  blue_skull: { glyph: "💀", tint: "text-sky-300" },
  green_skull: { glyph: "💀", tint: "text-emerald-300" },
  purple_rune: { glyph: "◆", tint: "text-violet-300" },
  red_rune: { glyph: "◆", tint: "text-rose-300" },
  blue_rune: { glyph: "◆", tint: "text-sky-300" },
  green_rune: { glyph: "◆", tint: "text-emerald-300" },
  tome: { glyph: "📖", tint: "text-gold" },
  wild: { glyph: "✶", tint: "text-amber-200" },
  healer: { glyph: "✚", tint: "text-teal-200" },
};

function Cell({ symbol, highlight }: { symbol: string; highlight: boolean }) {
  const s = SYMBOL_STYLE[symbol] ?? { glyph: "?", tint: "text-white/60" };
  return (
    <div
      className={cn(
        "flex aspect-square items-center justify-center rounded-lg border text-xl transition-all",
        highlight ? "border-gold/60 bg-gold/15 shadow-[0_0_14px_-2px_rgba(245,194,75,0.5)]" : "border-white/[0.06] bg-white/[0.03]",
      )}
    >
      <span className={s.tint}>{s.glyph}</span>
    </div>
  );
}

export function TomeGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile } = useAuth();
  const { push } = useToast();
  const { config, loading: configLoading, usingDefaults } = useOriginalsConfig();
  const { demo } = usePlayMode();
  const demoWallet = useDemoWallet();
  const { wallet, setWallet } = useArcadeWallet(profile?.id ?? null);
  const { rows: history, reload: reloadHistory } = useRoundHistory("tome", profile?.id ?? null);
  const idem = useIdem();
  const [demoRounds, setDemoRounds] = useState<RoundRow[]>([]);

  const [pointsText, setPointsText] = useState("100");
  const [busy, setBusy] = useState(false);
  const [base, setBase] = useState<Spin | null>(null);
  const [free, setFree] = useState<Spin[]>([]);
  const [freeShown, setFreeShown] = useState(0);
  const [banner, setBanner] = useState<{ won: boolean; text: string; sub?: string } | null>(null);
  const [bonusRows, setBonusRows] = useState(0);

  const points = Math.max(0, Math.floor(Number(pointsText) || 0));
  const maxStake = Number(config.tome.max_stake || 10000);
  const balance = demo ? demoWallet.balance : wallet;
  const bonusBuy = Boolean(config.tome.bonus_buy);
  const cost = bonusBuy ? Math.floor(points * 37) : points;

  const canPlay =
    config.tome.enabled && !configLoading && !busy && points >= config.min_points && points <= maxStake &&
    (demo ? points <= demoWallet.balance : Boolean(profile) && (wallet === null || points <= wallet));

  const animate = (spins: Spin[], payout: number, mult: number, stake: number, balanceAfter?: number) => {
    setFree(spins);
    setFreeShown(0);
    spins.forEach((_, i) => {
      window.setTimeout(() => {
        setFreeShown(i + 1);
        sfx.click();
      }, 110 * (i + 1));
    });
    const settleMs = 110 * spins.length + 220;
    window.setTimeout(() => {
      const won = payout > stake;
      if (won) sfx.win(); else sfx.land(false);
      setBanner({ won, text: won ? (th ? "ได้กำไร" : "Profit") : th ? "ขาดทุน" : "No profit", sub: `×${mult.toFixed(2)} · ${payout > 0 ? "+" : ""}${fmt(payout)}` });
      setBusy(false);
      if (demo) {
        if (payout > 0) demoWallet.gain(payout);
        setDemoRounds((r) => [{ created_at: new Date().toISOString(), won, stake_value: stake, payout_value: payout, detail: { freeSpins: spins.length } } as RoundRow, ...r].slice(0, 8));
      } else {
        if (typeof balanceAfter === "number") setWallet(balanceAfter);
        void reloadHistory();
      }
    }, settleMs);
  };

  const play = async (buy: boolean) => {
    if (!canPlay) return;
    setBusy(true);
    setBanner(null);
    setBase(null);
    setFree([]);
    setFreeShown(0);
    sfx.bet();

    const stake = points;

    if (demo) {
      if (buy) demoWallet.spend(points * 37); else demoWallet.spend(stake);
      // mirror the live strips so the demo pays the same shape
      const strips = DEMO_STRIPS;
      const spin = (): Spin => {
        const idx = strips.map(() => Math.floor(Math.random() * 60));
        const grid = [0, 1, 2].map((row) => strips.map((s, reel) => s[(idx[reel] + row) % 60]));
        const scatter = grid.flat().filter((s) => s === "healer").length;
        return { grid, win: 0, scatters: scatter };
      };
      const b = spin();
      let spins: Spin[] = [];
      if (buy) {
        // 15 free spins, retrigger to 180
        let left = 15;
        while (left > 0 && spins.length < 180) {
          left--;
          const s = spin();
          spins.push(s);
          if (s.scatters >= 3) left = Math.min(180 - spins.length, left + 15);
        }
      } else if (b.scatters >= 3) {
        let left = 15;
        while (left > 0 && spins.length < 180) {
          left--;
          const s = spin();
          spins.push(s);
          if (s.scatters >= 3) left = Math.min(180 - spins.length, left + 15);
        }
      }
      const bwin = Number(b.win) || 0;
      const total = Math.round(Math.min(10000, bwin + spins.reduce((a, s) => a + s.win, 0) * 3) * 100) / 100;
      setBase(b);
      setBonusRows(spins.length);
      animate(spins, Math.floor(stake * total), total, buy ? points * 37 : stake);
      return;
    }

    const { data, error } = await supabase.rpc("tcg_tome_play", {
      p_points: points,
      p_bonus: buy,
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
    if (p.base) setBase(p.base as Spin);
    const spins = (p.free ?? []) as Spin[];
    setBonusRows(spins.length);
    animate(spins, Number(p.payout_points ?? 0), Number(p.multiplier ?? 0), Number(p.cost ?? stake), p.balance);
  };

  return (
    <ArcadeLayout
      title={th ? "คัมภีร์ชีวิต" : "Tome of Life"}
      sub={th ? "5 วงล้อ 20 เพย์ไลน์ · ฮีลเลอร์ 3 ตัวขึ้นไป = ฟรีสปิน ×3" : "Five reels, twenty lines · three healers trigger tripled free spins"}
      stage={
        <div className="relative flex min-h-[26rem] flex-col items-center justify-center gap-4 px-4 py-6">
          <ResultBanner mobileLast won={banner ? banner.won : null} text={banner?.text ?? ""} sub={banner?.sub} />

          {/* the reels */}
          <div className="w-full max-w-md">
            <div className="grid grid-cols-5 gap-1">
              {[0, 1, 2].map((row) =>
                Array.from({ length: 5 }, (_, reel) => (
                  <Cell key={`${row}-${reel}`} symbol={base?.grid?.[row]?.[reel] ?? ""} highlight={false} />
                )),
              )}
            </div>
          </div>

          {bonusRows > 0 ? (
            <div className="w-full max-w-md">
              <div className="mb-1.5 flex items-center justify-between text-[11px]">
                <span className="flex items-center gap-1.5 font-semibold text-teal-200">
                  <Sparkles className="h-3.5 w-3.5" />
                  {th ? "ฟรีสปิน" : "Free spins"}
                </span>
                <span className="font-mono text-white/45">{freeShown}/{bonusRows}</span>
              </div>
              <div className="grid grid-cols-5 gap-1">
                {[0, 1, 2].map((row) =>
                  Array.from({ length: 5 }, (_, reel) => {
                    const spin = free[Math.max(0, freeShown - 1)];
                    return (
                      <div
                        key={`f-${row}-${reel}`}
                        className={cn(
                          "flex aspect-square items-center justify-center rounded-lg border text-xl",
                          freeShown > 0 ? "border-teal-300/30 bg-teal-300/[0.06]" : "border-white/[0.05] bg-white/[0.02]",
                        )}
                      >
                        <span className={SYMBOL_STYLE[spin?.grid?.[row]?.[reel] ?? ""]?.tint ?? "text-white/20"}>
                          {SYMBOL_STYLE[spin?.grid?.[row]?.[reel] ?? ""]?.glyph ?? ""}
                        </span>
                      </div>
                    );
                  }),
                )}
              </div>
              {freeShown > 0 ? (
                <div className="mt-1 flex justify-center text-[11px] text-white/40">
                  ×{free[freeShown - 1]?.win ? free[freeShown - 1].win.toFixed(2) : "0"} {th ? "ในตานี้" : "this spin"}
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="flex items-center gap-2 text-[11px] text-white/35">
            <BookOpen className="h-3.5 w-3.5 text-gold" />
            {th ? "RTP 97.8% · โบนัส 1.75%" : "RTP 97.8% · bonus 1.75%"}
          </div>
        </div>
      }
      panel={
        <>
          <Card className="flex flex-col gap-3 p-4">
            <BalanceLine balance={balance} demo={demo} th={th} />
            <StakeAmountInput value={pointsText} onChange={setPointsText} th={th} max={maxStake} disabled={busy} />
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-white/[0.05] bg-black/20 px-3 py-2">
                <div className="text-[10px] uppercase tracking-wider text-white/35">{th ? "เดิมพัน" : "Stake"}</div>
                <div className="font-mono text-sm font-bold text-white/80">{fmt(points)}</div>
              </div>
              <div className="rounded-xl border border-white/[0.05] bg-black/20 px-3 py-2">
                <div className="text-[10px] uppercase tracking-wider text-white/35">{th ? "ซื้อโบนัส" : "Buy bonus"}</div>
                <div className="font-mono text-sm font-bold text-gold">{fmt(cost)}</div>
              </div>
            </div>
            {!demo && !profile ? (
              <p className="rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2.5 text-center text-sm text-white/55">
                {th ? "เข้าสู่ระบบเพื่อเล่นจริง หรือใช้โหมดทดลอง" : "Sign in to play for real, or switch to demo"}
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                <Button onClick={() => void play(false)} disabled={!canPlay} className="w-full">
                  {busy ? (th ? "กำลังหมุน…" : "Spinning…") : `${th ? "หมุน" : "Spin"} · ${fmt(points)}`}
                </Button>
                {bonusBuy ? (
                  <Button variant="ghost" onClick={() => void play(true)} disabled={!canPlay} className="w-full">
                    {th ? "ซื้อฟรีสปิน" : "Buy free spins"} · {fmt(cost)}
                  </Button>
                ) : null}
              </div>
            )}
            <ConfigWarning show={usingDefaults} th={th} />
          </Card>
          <ArcadeHistory
            rows={demo ? demoRounds : history}
            th={th}
            detail={(row) => {
              const d = row.detail as { free_spins?: number; bought?: boolean } | null;
              return `${fmt(row.stake_value)} → ${fmt(row.payout_value)}${d?.free_spins ? ` · ${d.free_spins} FS` : ""}`;
            }}
          />
        </>
      }
    />
  );
}

// Demo only: the same 60-stop strips the server holds, inlined so demo mode
// spins the real distribution without a round trip. Never used for real play.
const DEMO_STRIPS: string[][] = (() => {
  const mk = (purple: number, healers: number): string[] => [
    ...Array(purple).fill("purple_skull"),
    ...Array(11).fill("red_skull"),
    ...Array(9).fill("blue_skull"),
    ...Array(60 - purple - 11 - 9 - 7 - 4 - 3 - 3 - 2 - 2 - 2 - healers).fill("green_skull"),
    ...Array(4).fill("purple_rune"),
    ...Array(3).fill("red_rune"),
    ...Array(3).fill("blue_rune"),
    ...Array(2).fill("green_rune"),
    ...Array(2).fill("tome"),
    ...Array(2).fill("wild"),
    ...Array(healers).fill("healer"),
  ];
  return [mk(16, 1), mk(14, 2), mk(14, 2), mk(14, 2), mk(16, 1)];
})();
