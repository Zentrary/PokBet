"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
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
 * Packs. Five cards are pulled from one weighted 100M-ticket drum; the pack's
 * value is the sum of the five card multipliers, so a single jackpot card turns
 * a dud pack into a monster. Tiers and faces mirror `tcg_packs_draw_card()`.
 */

type Card = { tier: string; face: number; mult: number };

const TIER_STYLE: Record<string, { name: [string, string]; ring: string; text: string }> = {
  common: { name: ["ธรรมดา", "Common"], ring: "border-white/15", text: "text-white/70" },
  uncommon: { name: ["ไม่ธรรมดา", "Uncommon"], ring: "border-emerald-400/40", text: "text-emerald-300" },
  rare: { name: ["หายาก", "Rare"], ring: "border-sky-400/45", text: "text-sky-300" },
  epic: { name: ["มหากาพย์", "Epic"], ring: "border-violet-400/50", text: "text-violet-300" },
  legendary: { name: ["ในตำนาน", "Legendary"], ring: "border-amber-400/60", text: "text-amber-300" },
  stake: { name: ["สเตค", "Stake"], ring: "border-gold/70", text: "text-gold" },
};

export function PacksGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile } = useAuth();
  const { push } = useToast();
  const { config, loading: configLoading, usingDefaults } = useOriginalsConfig();
  const { demo } = usePlayMode();
  const demoWallet = useDemoWallet();
  const { wallet, setWallet } = useArcadeWallet(profile?.id ?? null);
  const { rows: history, reload: reloadHistory } = useRoundHistory("packs", profile?.id ?? null);
  const idem = useIdem();
  const [demoRounds, setDemoRounds] = useState<RoundRow[]>([]);

  const [pointsText, setPointsText] = useState("100");
  const [busy, setBusy] = useState(false);
  const [cards, setCards] = useState<Card[] | null>(null);
  const [flipped, setFlipped] = useState(0);
  const [banner, setBanner] = useState<{ won: boolean; text: string; sub?: string } | null>(null);

  const points = Math.max(0, Math.floor(Number(pointsText) || 0));
  const maxStake = Number(config.packs.max_stake || 10000);
  const balance = demo ? demoWallet.balance : wallet;

  const canPlay =
    config.packs.enabled &&
    !configLoading &&
    !busy &&
    points >= config.min_points &&
    points <= maxStake &&
    (demo ? points <= demoWallet.balance : Boolean(profile) && (wallet === null || points <= wallet));

  const sum = cards ? cards.reduce((s, c) => s + c.mult, 0) : 0;

  const reveal = (deck: Card[], payout: number, stake: number, balanceAfter?: number) => {
    setCards(deck);
    setFlipped(0);
    // flip one card every 260ms so the pack reads as five beats
    deck.forEach((_, i) => {
      window.setTimeout(() => {
        setFlipped(i + 1);
        sfx.click();
      }, 240 * (i + 1));
    });
    window.setTimeout(() => {
      const total = deck.reduce((s, c) => s + c.mult, 0);
      const won = total > 1;
      if (won) sfx.win(); else sfx.land(false);
      setBanner({
        won,
        text: won ? (th ? "กำไร!" : "In profit") : th ? "ขาดทุน" : "No profit",
        sub: `×${total.toFixed(2)} · ${payout > 0 ? "+" : ""}${fmt(payout)}`,
      });
      setBusy(false);
      if (demo) {
        if (payout > 0) demoWallet.gain(payout);
        setDemoRounds((r) => [{ created_at: new Date().toISOString(), won, stake_value: stake, payout_value: payout, detail: { cards: deck } } as RoundRow, ...r].slice(0, 8));
      } else {
        if (typeof balanceAfter === "number") setWallet(balanceAfter);
        void reloadHistory();
      }
    }, 240 * 5 + 140);
  };

  const play = async () => {
    if (!canPlay) return;
    setBusy(true);
    setCards(null);
    setBanner(null);
    sfx.bet();

    if (demo) {
      demoWallet.spend(points);
      const tiers = [
        { w: 97877998, tier: "common", pays: [0.0028, 0.0057, 0.0113, 0.0227, 0.0453, 0.1133, 0.2266] },
        { w: 2000000, tier: "uncommon", pays: [0.1, 0.25, 0.5, 1, 2, 4, 8] },
        { w: 100000, tier: "rare", pays: [1, 2, 4, 8, 16, 32, 64] },
        { w: 20000, tier: "epic", pays: [10, 20, 40, 80, 160, 320, 640] },
        { w: 2000, tier: "legendary", pays: [100, 200, 400, 800, 1600, 3200, 6400] },
        { w: 2, tier: "stake", pays: [10000] },
      ];
      const deck: Card[] = [];
      for (let i = 0; i < 5; i++) {
        let roll = Math.random() * 100_000_000;
        let t = tiers[0];
        for (const tier of tiers) {
          if (roll < tier.w) { t = tier; break; }
          roll -= tier.w;
        }
        const face = Math.floor(Math.random() * t.pays.length) + 1;
        deck.push({ tier: t.tier, face, mult: t.pays[face - 1] });
      }
      const s = deck.reduce((a, c) => a + c.mult, 0);
      reveal(deck, Math.floor(points * s), points);
      return;
    }

    const key = idem.take();
    const { data, error } = await supabase.rpc("tcg_packs_open", {
      p_points: points,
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
    const payload = data as Settle & { cards: Card[]; sum: number };
    reveal(payload.cards.map((c) => ({ ...c, mult: Number(c.mult) })), Number(payload.payout_points), points, payload.balance);
  };

  return (
    <ArcadeLayout
      title={th ? "ซองการ์ด" : "Packs"}
      sub={th ? "เปิด 5 ใบ · มูล่ารวมจากการ์ดทั้งซอง" : "Open five cards · the pack pays the sum of all five"}
      stage={
        <div className="relative flex min-h-[22rem] flex-col justify-center gap-4 px-4 py-8">
          <ResultBanner mobileLast won={banner ? banner.won : null} text={banner?.text ?? ""} sub={banner?.sub} />
          <div className="flex flex-wrap items-stretch justify-center gap-3">
            {Array.from({ length: 5 }, (_, i) => {
              const card = cards?.[i];
              const shown = card && i < flipped;
              const style = card ? TIER_STYLE[card.tier] ?? TIER_STYLE.common : TIER_STYLE.common;
              return (
                <div
                  key={i}
                  className={cn(
                    "flex h-40 w-[5.6rem] flex-col items-center justify-center gap-1 rounded-2xl border-2 transition-all duration-300",
                    shown ? cn("bg-white/[0.06]", style.ring) : "border-white/10 bg-gradient-to-b from-white/[0.06] to-black/30",
                    shown ? "scale-100 opacity-100" : "opacity-90",
                  )}
                >
                  {shown && card ? (
                    <>
                      <Sparkles className={cn("h-4 w-4", style.text)} />
                      <div className={cn("font-mono text-lg font-bold tabular-nums", style.text)}>×{fmtMult(card.mult)}</div>
                      <div className={cn("text-[10px] font-semibold uppercase tracking-wider", style.text)}>{style.name[th ? 0 : 1]}</div>
                    </>
                  ) : (
                    <div className="text-2xl opacity-25">🂠</div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="text-center text-xs text-white/40">
            {cards ? (
              <>
                {th ? "รวม" : "Sum"} <span className="font-mono font-bold text-gold">×{sum.toFixed(2)}</span>
              </>
            ) : (
              th ? "กดเปิดซองเพื่อดูการ์ดทั้งห้า" : "Open a pack to reveal all five cards"
            )}
          </div>
        </div>
      }
      panel={
        <>
          <Card className="flex flex-col gap-3 p-4">
            <BalanceLine balance={balance} demo={demo} th={th} />
            <StakeAmountInput value={pointsText} onChange={setPointsText} th={th} max={maxStake} disabled={busy} />
            <div className="rounded-xl border border-white/[0.05] bg-black/20 px-3 py-2 text-[11px] leading-relaxed text-white/40">
              {th
                ? "ไพ่ในซอง: ธรรมดา 97.88% · ไม่ธรรมดา 2% · หายาก 0.1% · มหากาพย์ 0.02% · ในตำนาน 0.002% · สเตค 0.000002%"
                : "Tiers: common 97.88% · uncommon 2% · rare 0.1% · epic 0.02% · legendary 0.002% · stake 0.000002%"}
            </div>
            {!demo && !profile ? (
              <p className="rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2.5 text-center text-sm text-white/55">
                {th ? "เข้าสู่ระบบเพื่อเล่นจริง หรือใช้โหมดทดลอง" : "Sign in to play for real, or switch to demo"}
              </p>
            ) : (
              <Button onClick={play} disabled={!canPlay} className="w-full">
                {busy ? (th ? "กำลังเปิด…" : "Opening…") : th ? "เปิดซอง" : "Open pack"}
              </Button>
            )}
            <ConfigWarning show={usingDefaults} th={th} />
          </Card>
          <ArcadeHistory
            rows={demo ? demoRounds : history}
            th={th}
            detail={(row) => `${fmt(row.stake_value)} → ${fmt(row.payout_value)}`}
          />
        </>
      }
    />
  );
}
