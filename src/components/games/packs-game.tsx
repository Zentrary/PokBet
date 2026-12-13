"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobilePlayBar, ResultBanner, useArcadeWallet } from "@/components/arcade-ui";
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
import { cn, fmt } from "@/lib/utils";
import { useWinCelebration } from "@/lib/win-animations";
import { particlePresets, useFullscreenParticles } from "@/lib/particles";
import { rtpEngine } from "@/lib/rtp-stats";

/**
 * Packs. Five cards are pulled from one weighted 100M-ticket drum; the pack's
 * value is the sum of the five card multipliers, so a single jackpot card turns
 * a dud pack into a monster. Tiers and faces mirror `tcg_packs_draw_card()`.
 */

type Card = { tier: string; face: number; mult: number };

const TIER_STYLE: Record<string, { name: [string, string]; ring: string; text: string; face: string; glow: string }> = {
  common: {
    name: ["ธรรมดา", "Common"],
    ring: "border-white/20",
    text: "text-white/75",
    face: "linear-gradient(160deg,#3a4150,#1a1f28 65%,#0e1218)",
    glow: "rgba(255,255,255,0.10)",
  },
  uncommon: {
    name: ["ไม่ธรรมดา", "Uncommon"],
    ring: "border-emerald-400/45",
    text: "text-emerald-300",
    face: "linear-gradient(160deg,#17493a,#0d2b22 65%,#07160f)",
    glow: "rgba(52,211,153,0.28)",
  },
  rare: {
    name: ["หายาก", "Rare"],
    ring: "border-sky-400/50",
    text: "text-sky-300",
    face: "linear-gradient(160deg,#173a5c,#0d2236 65%,#060f1a)",
    glow: "rgba(56,189,248,0.30)",
  },
  epic: {
    name: ["มหากาพย์", "Epic"],
    ring: "border-violet-400/55",
    text: "text-violet-300",
    face: "linear-gradient(160deg,#3a1d5e,#231238 65%,#120a1d)",
    glow: "rgba(167,139,250,0.34)",
  },
  legendary: {
    name: ["ในตำนาน", "Legendary"],
    ring: "border-amber-400/65",
    text: "text-amber-300",
    face: "linear-gradient(160deg,#6b3d0b,#3d2206 62%,#1c1003)",
    glow: "rgba(251,191,36,0.40)",
  },
  stake: {
    name: ["สเตค", "Stake"],
    ring: "border-gold/80",
    text: "text-gold",
    face: "conic-gradient(from 210deg,#8a5a12,#f5d97a,#c9902a,#8a5a12)",
    glow: "rgba(245,194,75,0.55)",
  },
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
    tableSfx.foilTear();
    // flip one card every 300ms so the pack reads as five beats, each with its
    // own weight: a common barely clicks, a legendary gets a chime
    const rank: Record<string, number> = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4, stake: 5 };
    deck.forEach((c, i) => {
      window.setTimeout(() => {
        setFlipped(i + 1);
        const r = rank[c.tier] ?? 0;
        if (r >= 4) tableSfx.reveal(r);
        else if (r >= 1) tableSfx.cardFlip(0.02 + r * 0.01);
        else sfx.click();
      }, 300 * (i + 1));
    });
    window.setTimeout(() => {
      const total = deck.reduce((s, c) => s + c.mult, 0);
      const won = total > 1;
      if (won) {
        sfx.win(total >= 10);
        tableSfx.payout();
      } else sfx.land(false);
      setBanner({
        won,
        text: won ? (th ? "กำไร!" : "In profit") : th ? "ขาดทุน" : "No profit",
        sub: `${payout > 0 ? "+" : ""}${fmt(payout)} ${th ? "พอยต์" : "pts"}`,
      });
      setBusy(false);
      if (demo) {
        if (payout > 0) demoWallet.gain(payout);
        setDemoRounds((r) => [{ created_at: new Date().toISOString(), won, stake_value: stake, payout_value: payout, detail: { cards: deck } } as RoundRow, ...r].slice(0, 8));
      } else {
        if (typeof balanceAfter === "number") setWallet(balanceAfter);
        void reloadHistory();
      }
    }, 300 * 5 + 160);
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
      compactLayout
      title={th ? "ซองการ์ด" : "Card Packs"}
      sub={th ? "ฉีกซองเปิดห้าใบ · ผลรวมตัวคูณทั้งซองคือเงินรางวัล · มีสเตคหมื่นเท่า" : "Tear the foil · five cards · the sum of all five is the payout · a 10,000× Stake card is in there"}
      stage={
        <div className="relative flex flex-col justify-center gap-4 px-3 py-6 sm:px-5">
          <ResultBanner compact mobileLast won={banner ? banner.won : null} text={banner?.text ?? ""} sub={banner?.sub} />

          {/* before the tear: a foil pack sitting on the felt */}
          {!cards ? (
            <div className="flex justify-center">
              <div className="relative h-[15rem] w-[10.5rem] sm:h-[18rem] sm:w-[12rem] overflow-hidden rounded-lg shadow-[0_22px_50px_-18px_rgba(0,0,0,0.9)]">
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      "linear-gradient(118deg,#3b2a63 0%,#5c3f96 22%,#8f6dd6 38%,#c9a9f5 46%,#7b57bd 56%,#4a3179 74%,#2e1f4d 100%)",
                  }}
                />
                {/* the crinkle foil lines */}
                <div
                  className="absolute inset-0 opacity-40 mix-blend-screen"
                  style={{
                    backgroundImage:
                      "repeating-linear-gradient(96deg, rgba(255,255,255,0.16) 0 1px, transparent 1px 7px), repeating-linear-gradient(-64deg, rgba(255,255,255,0.09) 0 1px, transparent 1px 11px)",
                  }}
                />
                {/* crimped seals top and bottom */}
                <div className="absolute inset-x-0 top-0 h-4" style={{ background: "repeating-linear-gradient(90deg,#241735 0 5px,#3d2a5c 5px 10px)" }} />
                <div className="absolute inset-x-0 bottom-0 h-4" style={{ background: "repeating-linear-gradient(90deg,#241735 0 5px,#3d2a5c 5px 10px)" }} />
                {/* the emblem */}
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
                  <div className="flex h-14 w-14 items-center justify-center rounded-full border border-gold/50 bg-black/35">
                    <Sparkles className="h-7 w-7 text-gold" />
                  </div>
                  <div className="font-mono text-lg font-black tracking-[0.18em] text-white/90">5 CARDS</div>
                  <div className="rounded-full bg-black/40 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.2em] text-gold/80">
                    {th ? "หมื่นเท่า" : "up to 10,000×"}
                  </div>
                </div>
                {/* sheen sweep */}
                <div className="pointer-events-none absolute -inset-y-6 left-[-40%] w-1/3 rotate-[18deg] bg-white/20 blur-md animate-[carousel-drift_2600ms_ease-in-out_infinite_alternate]" style={{ ["--drift" as string]: "360%" }} />
              </div>
            </div>
          ) : null}

          {/* after the tear: five cards dealing out */}
          {cards ? (
            <div className="mx-auto grid w-full max-w-[36rem] grid-cols-6 sm:grid-cols-5 items-stretch gap-1.5 sm:gap-2">
              {Array.from({ length: 5 }, (_, i) => {
                const card = cards[i];
                const shown = i < flipped;
                const style = card ? TIER_STYLE[card.tier] ?? TIER_STYLE.common : TIER_STYLE.common;
                const big = card && (card.tier === "legendary" || card.tier === "stake");
                return (
                  <div
                    key={i}
                    className={cn(
                      "relative col-span-2 sm:col-span-1 flex aspect-[3/4] sm:aspect-[3/5] min-w-0 flex-col items-center justify-center gap-1 overflow-hidden rounded-xl border-2 transition-all duration-300",
                      i === 3 && "col-start-2 sm:col-start-auto",
                      i === 4 && "col-start-4 sm:col-start-auto",
                      shown ? style.ring : "border-white/[0.08]",
                      shown ? "opacity-100" : "opacity-60",
                    )}
                    style={
                      shown
                        ? {
                            background: style.face,
                            boxShadow: `0 0 0 1px rgba(0,0,0,0.4) inset, 0 12px 28px -14px ${style.glow}, 0 0 22px -4px ${style.glow}`,
                            animation: `card-flip 480ms cubic-bezier(0.2,0.9,0.3,1.2) ${i * 40}ms both`,
                          }
                        : { background: "linear-gradient(160deg,#1a1e26,#0d1015)" }
                    }
                  >
                    {shown && card ? (
                      <>
                        {big ? (
                          <div className="pointer-events-none absolute inset-0 animate-[tap-pulse_1800ms_ease-out_infinite]" />
                        ) : null}
                        <Sparkles className={cn("h-4 w-4", style.text)} />
                        <div className={cn("font-mono text-[clamp(0.7rem,2.2vw,1.125rem)] font-black leading-none tabular-nums", style.text)}>×{fmtMult(card.mult)}</div>
                        <div className={cn("max-w-full truncate px-0.5 text-[10px] sm:text-[10px] font-bold uppercase sm:tracking-[0.14em]", style.text)}>{style.name[th ? 0 : 1]}</div>
                        <div className="absolute bottom-1 left-0 right-0 text-center font-mono text-[10px] text-white/25">
                          {card.face}/7
                        </div>
                      </>
                    ) : (
                      <>
                        {/* the card back */}
                        <div
                          className="absolute inset-[3px] rounded-lg"
                          style={{
                            background:
                              "repeating-linear-gradient(45deg,#151a22 0 4px,#1d2430 4px 8px), radial-gradient(circle at 50% 50%, #232c3a 0%, #0f1218 75%)",
                          }}
                        />
                        <Sparkles className="relative h-4 w-4 text-white/10" />
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          ) : null}

          <div className="text-center text-xs text-white/40">
            {cards ? (
              <>
                {th ? "รวมทั้งซอง" : "Pack total"}{" "}
                <span className={cn("font-mono text-lg font-black", sum > 1 ? "text-gold" : "text-rose-300")}>×{sum.toFixed(2)}</span>
              </>
            ) : (
              th ? "ฉีกซองเพื่อดูการ์ดทั้งห้า" : "Tear the pack to reveal all five cards"
            )}
          </div>
        </div>
      }
      below={
        <ArcadeHistory
          compact
          rows={demo ? demoRounds : history}
          th={th}
          detail={(row) => `${fmt(row.stake_value)} → ${fmt(row.payout_value)}`}
        />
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
        </>
      }
      mobileBar={
        <MobilePlayBar
          result={banner}
          label={th ? "เดิมพัน" : "Stake"}
          value={`${fmt(points)} ${th ? "พอยต์" : "pts"}`}
          actionLabel={busy ? (th ? "กำลังเปิด…" : "Opening…") : th ? "เปิดซอง" : "Open pack"}
          onAction={() => void play()}
          disabled={!canPlay}
          loading={busy}
        />
      }
    />
  );
}
