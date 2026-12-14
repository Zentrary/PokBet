"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Layers, Pause, Play, RotateCcw } from "lucide-react";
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

/**
 * Packs. Five cards come out of one weighted drum and the pack pays the sum of their
 * multipliers.
 *
 * Two ways to play, as on the big sites:
 *   · manual — the pack is torn, five cards land face down and the player turns each one. The
 *     pack total stays hidden until the fifth card is up, so the game never spoils the ending.
 *   · auto — pick how many packs to run and the table opens and turns them itself; it stops on
 *     the last pack, on an empty balance, on an error, or when the player pauses it.
 */

type Card = { tier: string; face: number; mult: number };

type TierStyle = {
  name: [string, string];
  text: string;
  edge: string;
  face: string;
  sheen: string;
  glow: string;
  rank: number;
};

const TIER_STYLE: Record<string, TierStyle> = {
  common: {
    name: ["ธรรมดา", "Common"],
    text: "text-slate-100/85",
    edge: "border-slate-300/25",
    face: "linear-gradient(158deg,#39404c 0%,#232932 52%,#12161c 100%)",
    sheen: "radial-gradient(120% 80% at 20% 0%,rgba(255,255,255,0.16),transparent 60%)",
    glow: "rgba(203,213,225,0.18)",
    rank: 0,
  },
  uncommon: {
    name: ["ไม่ธรรมดา", "Uncommon"],
    text: "text-emerald-200",
    edge: "border-emerald-300/45",
    face: "linear-gradient(158deg,#1c5c46 0%,#0f3a2c 52%,#06180f 100%)",
    sheen: "radial-gradient(120% 80% at 20% 0%,rgba(167,243,208,0.22),transparent 62%)",
    glow: "rgba(52,211,153,0.32)",
    rank: 1,
  },
  rare: {
    name: ["หายาก", "Rare"],
    text: "text-sky-200",
    edge: "border-sky-300/50",
    face: "linear-gradient(158deg,#1a4a76 0%,#0f2c48 52%,#06121f 100%)",
    sheen: "radial-gradient(120% 80% at 20% 0%,rgba(147,214,255,0.24),transparent 62%)",
    glow: "rgba(56,189,248,0.34)",
    rank: 2,
  },
  epic: {
    name: ["มหากาพย์", "Epic"],
    text: "text-violet-200",
    edge: "border-violet-300/55",
    face: "linear-gradient(158deg,#4a2480 0%,#2b1450 52%,#150a26 100%)",
    sheen: "radial-gradient(120% 80% at 20% 0%,rgba(216,180,254,0.26),transparent 62%)",
    glow: "rgba(167,139,250,0.40)",
    rank: 3,
  },
  legendary: {
    name: ["ในตำนาน", "Legendary"],
    text: "text-amber-200",
    edge: "border-amber-300/70",
    face: "linear-gradient(158deg,#7a4a0c 0%,#4a2a06 52%,#1f1103 100%)",
    sheen: "radial-gradient(120% 80% at 20% 0%,rgba(253,230,138,0.30),transparent 62%)",
    glow: "rgba(251,191,36,0.45)",
    rank: 4,
  },
  stake: {
    name: ["สเตค", "Stake"],
    text: "text-amber-100",
    edge: "border-gold/80",
    face: "conic-gradient(from 210deg,#8a5a12,#f7e3a1,#c9902a,#8a5a12)",
    sheen: "radial-gradient(120% 80% at 20% 0%,rgba(255,255,255,0.35),transparent 65%)",
    glow: "rgba(245,194,75,0.60)",
    rank: 5,
  },
};

const AUTO_CHOICES = [5, 10, 25, 50];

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
  const [flipped, setFlipped] = useState<boolean[]>([false, false, false, false, false]);
  const [banner, setBanner] = useState<{ won: boolean; text: string; sub?: string } | null>(null);
  const [autoOn, setAutoOn] = useState(false);
  const [autoRounds, setAutoRounds] = useState(10);
  const [autoLeft, setAutoLeft] = useState(0);

  const alive = useRef(true);
  // the RPC returns the post-settlement balance; showing it early would tell the player how the
  // pack went before they have turned a single card, so it is held until the pack settles
  const pendingBalance = useRef<number | null>(null);
  const stopped = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      stopped.current = true;
    };
  }, []);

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

  const revealed = cards ? flipped.filter(Boolean).length : 0;
  const allUp = cards ? revealed === cards.length : false;
  const packTotal = cards && allUp ? cards.reduce((s, c) => s + c.mult, 0) : null;

  const wait = (ms: number) =>
    new Promise<void>((resolve) => {
      window.setTimeout(resolve, ms);
    });

  /** Draw one pack and hand back its five cards. Demo rolls locally, real play goes to the RPC. */
  const drawPack = useCallback(async (): Promise<Card[] | null> => {
    if (demo) {
      const tiers = [
        { w: 97877998, tier: "common", pays: [0.0028, 0.0057, 0.0113, 0.0227, 0.0453, 0.1133, 0.2266] },
        { w: 2000000, tier: "uncommon", pays: [0.1, 0.25, 0.5, 1, 2, 4, 8] },
        { w: 100000, tier: "rare", pays: [1, 2, 4, 8, 16, 32, 64] },
        { w: 20000, tier: "epic", pays: [10, 20, 40, 80, 160, 320, 640] },
        { w: 2000, tier: "legendary", pays: [100, 200, 400, 800, 1600, 3200, 6400] },
        { w: 2, tier: "stake", pays: [10000] },
      ];
      demoWallet.spend(points);
      const deck: Card[] = [];
      for (let i = 0; i < 5; i++) {
        let roll = Math.random() * 100_000_000;
        let t = tiers[0];
        for (const tier of tiers) {
          if (roll < tier.w) {
            t = tier;
            break;
          }
          roll -= tier.w;
        }
        const face = Math.floor(Math.random() * t.pays.length) + 1;
        deck.push({ tier: t.tier, face, mult: t.pays[face - 1] });
      }
      return deck;
    }

    const key = idem.take();
    const { data, error } = await supabase.rpc("tcg_packs_open", {
      p_points: points,
      p_idem: key,
      p_legal_confirmed: true,
    });
    if (error) {
      push(originalsError(error.message, th), "error");
      sfx.error();
      return null;
    }
    idem.clear();
    const payload = data as Settle & { cards: Card[]; sum: number };
    const deck = payload.cards.map((c) => ({ ...c, mult: Number(c.mult) }));
    if (typeof payload.balance === "number") pendingBalance.current = payload.balance;
    void reloadHistory();
    return deck;
  }, [demo, demoWallet, idem, points, push, reloadHistory, setWallet, th]);

  /** Settle the pack: the banner and the history row wait for the last card. */
  const settlePack = useCallback(
    (deck: Card[]) => {
      const total = deck.reduce((s, c) => s + c.mult, 0);
      const payout = Math.floor(points * total);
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
      if (!demo && pendingBalance.current !== null) {
        setWallet(pendingBalance.current);
        pendingBalance.current = null;
      }
      if (demo) {
        if (payout > 0) demoWallet.gain(payout);
        setDemoRounds((r) =>
          [
            {
              created_at: new Date().toISOString(),
              won,
              stake_value: points,
              payout_value: payout,
              detail: { cards: deck },
            } as RoundRow,
            ...r,
          ].slice(0, 8),
        );
      }
    },
    [demo, demoWallet, points, th],
  );

  const flipOne = useCallback((index: number) => {
    setFlipped((prev) => {
      if (prev[index]) return prev;
      const next = [...prev];
      next[index] = true;
      return next;
    });
  }, []);

  /** Manual opening: one press = one pack, face down. */
  const openPack = async () => {
    if (!canPlay) return;
    setBusy(true);
    setBanner(null);
    setCards(null);
    setFlipped([false, false, false, false, false]);
    sfx.bet();
    const deck = await drawPack();
    if (!alive.current) return;
    if (!deck) {
      setBusy(false);
      return;
    }
    setCards(deck);
    tableSfx.foilTear();
    setBusy(false);
  };

  const turnCard = (index: number) => {
    if (!cards || flipped[index]) return;
    const card = cards[index];
    const rank = TIER_STYLE[card.tier]?.rank ?? 0;
    if (rank >= 4) tableSfx.reveal(rank);
    else if (rank >= 1) tableSfx.cardFlip(0.02 + rank * 0.01);
    else sfx.click();
    flipOne(index);
    if (flipped.filter(Boolean).length + 1 === cards.length) settlePack(cards);
  };

  const revealAll = async (deck: Card[], gap: number) => {
    setBanner(null);
    setCards(deck);
    setFlipped([false, false, false, false, false]);
    tableSfx.foilTear();
    await wait(220);
    for (let i = 0; i < deck.length; i++) {
      if (!alive.current || stopped.current) return;
      const rank = TIER_STYLE[deck[i].tier]?.rank ?? 0;
      if (rank >= 4) tableSfx.reveal(rank);
      else if (rank >= 1) tableSfx.cardFlip(0.02 + rank * 0.01);
      else sfx.click();
      flipOne(i);
      await wait(gap);
    }
    if (!alive.current) return;
    settlePack(deck);
  };

  const stopAuto = () => {
    stopped.current = true;
    setAutoOn(false);
    setAutoLeft(0);
    setBusy(false);
  };

  const startAuto = async () => {
    if (!canPlay) return;
    stopped.current = false;
    setAutoOn(true);
    setAutoLeft(autoRounds);
    setBanner(null);
    for (let round = 0; round < autoRounds; round++) {
      if (stopped.current || !alive.current) break;
      if (demo ? demoWallet.balance < points : !(wallet === null || points <= wallet)) {
        push(th ? "ยอดคงเหลือไม่พอสำหรับรอบถัดไป" : "Balance too low for the next pack", "error");
        break;
      }
      setBusy(true);
      setAutoLeft(autoRounds - round);
      sfx.bet();
      const deck = await drawPack();
      if (!alive.current) return;
      if (!deck) break;
      await revealAll(deck, 240);
      if (stopped.current) break;
      setBusy(false);
      await wait(700);
    }
    if (alive.current) {
      setAutoOn(false);
      setAutoLeft(0);
      setBusy(false);
    }
  };

  const reset = () => {
    stopAuto();
    setCards(null);
    setFlipped([false, false, false, false, false]);
    setBanner(null);
  };

  const autoReady = config.packs.enabled && !configLoading && points >= config.min_points && points <= maxStake;

  return (
    <ArcadeLayout
      compactLayout
      title={th ? "ซองการ์ด" : "Card Packs"}
      sub={
        th
          ? "ฉีกซองได้ห้าใบ พลิกทีละใบ — ผลรวมทั้งซองจะบอกตอนเปิดครบห้าใบ"
          : "Tear the foil for five cards, turn them one by one — the pack total lands when the fifth is up."
      }
      stage={
        <div className="relative flex flex-col justify-center gap-4 px-3 py-6 sm:px-5">
          <ResultBanner compact mobileLast won={banner ? banner.won : null} text={banner?.text ?? ""} sub={banner?.sub} />

          {/* before the tear: a foil pack sitting on the felt */}
          {!cards ? (
            <div className="flex justify-center">
              <div className="relative h-[15rem] w-[10.5rem] overflow-hidden rounded-lg shadow-[0_22px_50px_-18px_rgba(0,0,0,0.9)] sm:h-[18rem] sm:w-[12rem]">
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      "linear-gradient(118deg,#3b2a63 0%,#5c3f96 22%,#8f6dd6 38%,#c9a9f5 46%,#7b57bd 56%,#4a3179 74%,#2e1f4d 100%)",
                  }}
                />
                <div
                  className="absolute inset-0 opacity-40 mix-blend-screen"
                  style={{
                    backgroundImage:
                      "repeating-linear-gradient(96deg, rgba(255,255,255,0.16) 0 1px, transparent 1px 7px), repeating-linear-gradient(-64deg, rgba(255,255,255,0.09) 0 1px, transparent 1px 11px)",
                  }}
                />
                <div className="absolute inset-x-0 top-0 h-4" style={{ background: "repeating-linear-gradient(90deg,#241735 0 5px,#3d2a5c 5px 10px)" }} />
                <div className="absolute inset-x-0 bottom-0 h-4" style={{ background: "repeating-linear-gradient(90deg,#241735 0 5px,#3d2a5c 5px 10px)" }} />
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
                  <div className="flex h-14 w-14 items-center justify-center rounded-full border border-gold/50 bg-black/35">
                    <Layers className="h-7 w-7 text-gold" />
                  </div>
                  <div className="font-mono text-lg font-black tracking-[0.18em] text-white/90">5 CARDS</div>
                  <div className="rounded-full bg-black/40 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.2em] text-gold/80">
                    {th ? "หมื่นเท่า" : "up to 10,000×"}
                  </div>
                </div>
                <div
                  className="pointer-events-none absolute -inset-y-6 left-[-40%] w-1/3 rotate-[18deg] bg-white/20 blur-md animate-[carousel-drift_2600ms_ease-in-out_infinite_alternate]"
                  style={{ ["--drift" as string]: "360%" }}
                />
              </div>
            </div>
          ) : null}

          {/* the five cards — face down until the player (or auto) turns them */}
          {cards ? (
            <div className="mx-auto grid w-full max-w-[38rem] grid-cols-6 items-stretch gap-2 sm:grid-cols-5 sm:gap-2.5">
              {cards.map((card, i) => {
                const style = TIER_STYLE[card.tier] ?? TIER_STYLE.common;
                const shown = flipped[i];
                const big = style.rank >= 4;
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => turnCard(i)}
                    disabled={shown || autoOn}
                    aria-label={
                      shown
                        ? `${style.name[th ? 0 : 1]} ×${fmtMult(card.mult)}`
                        : th
                          ? `เปิดการ์ดใบที่ ${i + 1}`
                          : `Turn card ${i + 1}`
                    }
                    className={cn(
                      "relative col-span-2 flex aspect-[3/4] min-w-0 flex-col items-center justify-center gap-1.5 overflow-hidden rounded-2xl border-2 transition-transform duration-300 sm:col-span-1 sm:aspect-[3/5]",
                      i === 3 && "col-start-2 sm:col-start-auto",
                      i === 4 && "col-start-4 sm:col-start-auto",
                      shown ? style.edge : "border-violet-300/25",
                      shown ? "cursor-default" : "cursor-pointer hover:-translate-y-0.5 hover:border-violet-200/60",
                    )}
                    style={
                      shown
                        ? {
                            background: `${style.sheen}, ${style.face}`,
                            backgroundBlendMode: "screen, normal",
                            boxShadow: `inset 0 1px 0 rgba(255,255,255,0.18), inset 0 0 0 1px rgba(0,0,0,0.35), 0 14px 30px -16px ${style.glow}, 0 0 24px -6px ${style.glow}`,
                            animation: `card-flip 520ms cubic-bezier(0.2,0.9,0.3,1.2) both`,
                          }
                        : {
                            background:
                              "radial-gradient(120% 90% at 50% 0%,#4b2f7d 0%,#31205a 45%,#1b1136 100%)",
                            boxShadow:
                              "inset 0 1px 0 rgba(255,255,255,0.14), inset 0 0 0 1px rgba(0,0,0,0.35), 0 12px 26px -18px rgba(0,0,0,0.9)",
                          }
                    }
                  >
                    {shown ? (
                      <>
                        <span className={cn("pointer-events-none absolute inset-2 rounded-xl border", style.edge)} aria-hidden />
                        {big ? (
                          <span className="pointer-events-none absolute inset-0 animate-[tap-pulse_1800ms_ease-out_infinite]" aria-hidden />
                        ) : null}
                        <span className={cn("font-mono text-[clamp(0.85rem,2.6vw,1.4rem)] font-black leading-none tabular-nums drop-shadow-[0_1px_3px_rgba(0,0,0,0.55)]", style.text)}>
                          ×{fmtMult(card.mult)}
                        </span>
                        <span className={cn("max-w-full truncate px-1 text-[10px] font-bold uppercase sm:tracking-[0.14em]", style.text)}>
                          {style.name[th ? 0 : 1]}
                        </span>
                      </>
                    ) : (
                      <>
                        {/* the card back: purple foil with a gold diamond, matching the pack */}
                        <span
                          className="pointer-events-none absolute inset-[3px] rounded-xl opacity-70"
                          style={{
                            background:
                              "repeating-linear-gradient(45deg, rgba(255,255,255,0.05) 0 6px, transparent 6px 12px), radial-gradient(circle at 50% 50%, rgba(201,169,245,0.18), transparent 62%)",
                          }}
                          aria-hidden
                        />
                        <span
                          className="pointer-events-none absolute inset-[7px] rounded-lg border border-gold/25"
                          aria-hidden
                        />
                        <span className="relative flex h-9 w-9 rotate-45 items-center justify-center rounded-[6px] border border-gold/60 bg-black/25">
                          <span className="h-3 w-3 rounded-[2px] bg-gold/70" />
                        </span>
                        <span className="relative text-[10px] font-bold uppercase tracking-[0.2em] text-gold/60">
                          {th ? "กดเปิด" : "Turn"}
                        </span>
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          ) : null}

          <div className="text-center text-xs text-white/45">
            {!cards
              ? th
                ? "ฉีกซองเพื่อดูการ์ดทั้งห้า"
                : "Tear the pack to deal the five cards"
              : allUp
                ? <>
                    {th ? "รวมทั้งซอง" : "Pack total"}{" "}
                    <span className={cn("font-mono text-lg font-black", (packTotal ?? 0) > 1 ? "text-gold" : "text-rose-300")}>
                      ×{(packTotal ?? 0).toFixed(2)}
                    </span>
                  </>
                : autoOn
                  ? th
                    ? `กำลังเปิดอัตโนมัติ · รอบ ${autoLeft}/${autoRounds}`
                    : `Auto-opening · pack ${autoLeft}/${autoRounds}`
                  : th
                    ? `เปิดแล้ว ${revealed}/5 — กดการ์ดที่เหลือเพื่อดูผล`
                    : `${revealed}/5 turned — tap the rest to reveal`}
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
            <StakeAmountInput value={pointsText} onChange={setPointsText} th={th} max={maxStake} disabled={busy || autoOn} />

            {!demo && !profile ? (
              <p className="rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2.5 text-center text-sm text-white/55">
                {th ? "เข้าสู่ระบบเพื่อเล่นจริง หรือใช้โหมดทดลอง" : "Sign in to play for real, or switch to demo"}
              </p>
            ) : autoOn ? (
              <Button onClick={stopAuto} variant="danger" className="w-full">
                <Pause className="mr-1.5 h-4 w-4" />
                {th ? `หยุดออโต้ · เหลือ ${autoLeft} รอบ` : `Stop auto · ${autoLeft} left`}
              </Button>
            ) : (
              <Button onClick={() => void openPack()} disabled={!canPlay} className="w-full">
                {busy ? (th ? "กำลังฉีกซอง…" : "Tearing…") : th ? "ฉีกซอง" : "Tear the pack"}
              </Button>
            )}

            {cards && !autoOn ? (
              <button
                type="button"
                onClick={reset}
                className="flex items-center justify-center gap-1.5 text-[11px] font-semibold text-white/40 hover:text-white/70"
              >
                <RotateCcw className="h-3 w-3" />
                {th ? "เริ่มซองใหม่" : "Start a new pack"}
              </button>
            ) : null}

            {/* auto play — how many packs, then it runs itself */}
            <div className="rounded-xl border border-white/[0.06] bg-black/25 p-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-white/45">
                  <Play className="h-3 w-3" />
                  {th ? "เล่นออโต้" : "Auto play"}
                </span>
                <span className="text-[11px] text-white/35">
                  {th ? "รอบละ" : "per pack"} {fmt(points)}
                </span>
              </div>
              <div className="mt-2 flex gap-1.5">
                {AUTO_CHOICES.map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setAutoRounds(n)}
                    disabled={autoOn}
                    className={cn(
                      "flex-1 rounded-lg border px-2 py-1.5 text-xs font-bold tabular-nums transition",
                      autoRounds === n
                        ? "border-[#33ff88]/50 bg-[#33ff88]/10 text-[#8ff3bd]"
                        : "border-white/10 bg-white/[0.03] text-white/50 hover:text-white/80",
                    )}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={autoRounds}
                  onChange={(e) => setAutoRounds(Math.min(200, Math.max(1, Math.floor(Number(e.target.value) || 1))))}
                  disabled={autoOn}
                  className="h-8 w-16 rounded-lg border border-white/10 bg-black/40 px-2 text-center font-mono text-xs text-white/80 outline-none focus:border-[#33ff88]/40 disabled:opacity-50"
                  aria-label={th ? "จำนวนรอบออโต้" : "Auto rounds"}
                />
                <span className="text-[11px] text-white/35">
                  {th ? "รอบ · ทั้งหมด" : "rounds · total"}{" "}
                  <b className="font-mono text-white/60">{fmt(autoRounds * points)}</b> {th ? "พอยต์" : "pts"}
                </span>
              </div>
              <Button
                onClick={() => void startAuto()}
                disabled={!autoReady || autoOn || (cards !== null && !allUp)}
                variant="ghost"
                className="mt-2 w-full"
              >
                {th ? `เริ่มออโต้ ${autoRounds} รอบ` : `Run ${autoRounds} packs`}
              </Button>
            </div>

            <ConfigWarning show={usingDefaults} th={th} />
          </Card>
        </>
      }
      mobileBar={
        <MobilePlayBar
          result={banner}
          label={th ? "เดิมพัน" : "Stake"}
          value={`${fmt(points)} ${th ? "พอยต์" : "pts"}`}
          actionLabel={
            autoOn ? (th ? "หยุด" : "Stop") : busy ? (th ? "กำลังฉีก…" : "Tearing…") : th ? "ฉีกซอง" : "Tear"
          }
          onAction={() => (autoOn ? stopAuto() : void openPack())}
          disabled={autoOn ? false : !canPlay}
          loading={busy}
        />
      }
    />
  );
}
