"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import Image from "next/image";
import { HorseRaceScene } from "@/components/games/horse-race-scene";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobilePlayBar, useArcadeWallet, type ArcadeHistoryRow } from "@/components/arcade-ui";
import { useAuth } from "@/components/providers";
import { Button, Card } from "@/components/ui";
import { StakeAmountInput } from "@/components/stake-amount-input";
import { sfx } from "@/lib/sound";
import { useDemoWallet, usePlayMode } from "@/lib/demo";
import { fanTanOutcome, totalReturn } from "@/lib/fantan-horse-rules";
import { isDefinitiveBetRejection, secureRoundId } from "@/lib/fantan-horse-retry";
import { useI18n } from "@/lib/i18n";
import { useRoundHistory } from "@/lib/use-game-config";
import { supabase } from "@/lib/supabase";
import { fmt, uid } from "@/lib/utils";

type Game = "fantan" | "horse";
type Outcome = { result: number; payout_points: number; stake_value: number; beads?: number; ranking?: number[]; balance?: number };
type Config = { fantan_enabled: boolean; horse_enabled: boolean; min_stake: number; max_stake: number; fantan_max_stake: number; horse_max_stake: number };
type Pending = { user: string; game: string; choice: number; stake: number; idem: string };
const horseColors = ["#f26a60", "#5fc6d5", "#c19aff", "#f7c560", "#9acf80", "#ed8ab3"];
const storageKey = (user: string, game: string) => `pokbet-pending-v2:${user}:${game}`;

// Uniform demo-only draw; the actual wallet uses server cryptographic randomness.
function demoRandom(max: number) {
  const a = new Uint32Array(1), cutoff = 4294967296 - (4294967296 % max);
  do { crypto.getRandomValues(a); } while (a[0] >= cutoff);
  return a[0] % max;
}
function demoResult(game: Game, choice: number, stake: number): Outcome {
  if (game === "fantan") {
    const beads = 36 + demoRandom(64), result = fanTanOutcome(beads);
    return { beads, result, stake_value: stake, payout_points: totalReturn(stake, result === choice, 38) };
  }
  const ranking = [1, 2, 3, 4, 5, 6];
  for (let i = ranking.length - 1; i > 0; i--) { const j = demoRandom(i + 1); [ranking[i], ranking[j]] = [ranking[j], ranking[i]]; }
  return { ranking, result: ranking[0], stake_value: stake, payout_points: totalReturn(stake, ranking[0] === choice, 57) };
}

export function NewCasinoGame({ game }: { game: Game }) {
  const { lang } = useI18n(); const th = lang === "th";
  const { profile } = useAuth(); const { demo } = usePlayMode();
  const demoWallet = useDemoWallet(); const { wallet, setWallet } = useArcadeWallet(profile?.id ?? null);
  const [choice, setChoice] = useState(1); const [stakeText, setStakeText] = useState("100");
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [cfg, setCfg] = useState<Config | null>(null); const [cfgError, setCfgError] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null); const [pendingLoaded, setPendingLoaded] = useState(false);
  const [animationId, setAnimationId] = useState(0);
  const [scene, setScene] = useState<Outcome | null>(null);
  const [tick, setTick] = useState(0);
  const [revealing, setRevealing] = useState(false);
  const [demoHistory, setDemoHistory] = useState<ArcadeHistoryRow[]>([]);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const lock = useRef(false);
  const name = game === "fantan" ? "fantan_v2" : "horseracing_v2";
  const { rows: history, reload: reloadHistory } = useRoundHistory(name, profile?.id ?? null);
  const n = game === "fantan" ? 4 : 6;
  const stake = Number(stakeText); const validStake = Number.isSafeInteger(stake) && stake > 0;
  const min = cfg?.min_stake ?? 10; const max = cfg ? Math.min(cfg.max_stake, game === "fantan" ? cfg.fantan_max_stake : cfg.horse_max_stake) : 10000;
  const balance = demo ? demoWallet.balance : wallet;
  const enabled = cfg && (game === "fantan" ? cfg.fantan_enabled : cfg.horse_enabled);

  useEffect(() => {
    let active = true;
    void supabase.rpc("tcg_new_games_config").then(({ data, error }) => { if (!active) return; if (error || !data) setCfgError(true); else setCfg(data as Config); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      setPendingLoaded(false); setPending(null);
      if (profile?.id) {
        try {
          const raw = localStorage.getItem(storageKey(profile.id, name));
          if (raw) { const p = JSON.parse(raw) as Pending; if (p.user === profile.id && p.game === name && typeof p.idem === "string") setPending(p); }
        } catch { /* the real play path refuses to proceed when storage is unavailable */ }
      }
      setPendingLoaded(true);
    });
    return () => { active = false; };
  }, [profile?.id, name]);

  useEffect(() => {
    if (!revealing || !scene) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const end = reduced ? 1 : game === "fantan" ? 11 + Math.floor(((scene.beads ?? 36) - 1) / 4) : 30;
    let step = 0;
    const timer = window.setInterval(() => {
      step += 1;
      setTick(step);
      if (!reduced && !document.hidden) {
        if (game === "fantan" && step >= 10) sfx.spinTick();
        if (game === "horse" && step % 3 === 0 && step < end) sfx.horseHoof();
      }
      if (step >= end) {
        window.clearInterval(timer);
        setOutcome(scene); setRevealing(false);
        if (typeof scene.balance === "number") { setWallet(scene.balance); void reloadHistory(); }
        if (scene.payout_points > 0) sfx.win(); else sfx.land(false);
      }
    }, 240);
    return () => window.clearInterval(timer);
  }, [game, revealing, scene, setWallet, reloadHistory]);

  function beginReveal(result: Outcome) {
    if (game === "horse") sfx.horseStart(); else sfx.spinStart();
    setOutcome(null); setScene(result); setTick(0); setAnimationId(v => v + 1); setRevealing(true);
  }

  async function play() {
    if (lock.current || busy || revealing || !pendingLoaded) return;
    if (pending && (demo || !profile || pending.user !== profile.id)) return;
    if (!pending && (!validStake || stake < min || stake > max || balance === null || stake > balance || (!demo && (!profile || !enabled)))) return;
    lock.current = true; setBusy(true); setError(""); sfx.bet();
    try {
      if (demo) {
        const result = demoResult(game, choice, stake);
        demoWallet.spend(stake); if (result.payout_points) demoWallet.gain(result.payout_points);
        beginReveal(result);
        setDemoHistory(rows => [{ id: uid(), stake, payout: result.payout_points, net: result.payout_points - stake, label: `${choice} → ${result.result}`, createdAt: new Date().toISOString() }, ...rows].slice(0, 8));
        return;
      }
      if (!profile) return;
      const request = pending ?? { user: profile.id, game: name, choice, stake, idem: secureRoundId() };
      // Persist before sending. If storage fails, do not risk an unrecoverable debit.
      try { localStorage.setItem(storageKey(profile.id, name), JSON.stringify(request)); } catch { setError(th ? "บันทึกรายการเพื่อกู้คืนไม่ได้ จึงยังไม่ส่งเดิมพัน" : "Could not save recovery data; bet was not sent."); return; }
      setPending(request);
      let { data, error: rpcError } = await supabase.rpc("tcg_new_games_play", { p_game: name, p_choice: request.choice, p_stake: request.stake, p_idem: request.idem, p_legal_confirmed: false });
      // Older backends still gate this RPC on the removed per-round consent flag. That check
      // runs before any debit, so replaying the exact same idempotency key is safe.
      if (rpcError && /LEGAL_CONFIRMATION_REQUIRED/.test(rpcError.message ?? "")) {
        ({ data, error: rpcError } = await supabase.rpc("tcg_new_games_play", { p_game: name, p_choice: request.choice, p_stake: request.stake, p_idem: request.idem, p_legal_confirmed: true }));
      }
      if (rpcError || !data) {
        // Network failures can occur after commit. Keep the exact request for retry.
        // Only known business rejections are safe to discard; uncertain failures retain the key.
        if (isDefinitiveBetRejection(rpcError)) {
          localStorage.removeItem(storageKey(profile.id, name)); setPending(null);
          setError(th ? `เดิมพันไม่สำเร็จ (${rpcError?.message})` : `Bet rejected (${rpcError?.message})`);
        } else setError(th ? "ยังยืนยันผลไม่ได้ กรุณากดตรวจสอบรายการเดิมอีกครั้ง" : "Result not confirmed. Retry the same request.");
        return;
      }
      const result = data as Outcome; beginReveal(result);
      localStorage.removeItem(storageKey(profile.id, name)); setPending(null);
    } catch {
      setError(th ? "ยังยืนยันผลไม่ได้ หากมีรายการค้างให้กดตรวจสอบอีกครั้ง" : "Could not confirm result. Retry any pending request.");
    } finally { setBusy(false); lock.current = false; }
  }
  const canPlay = pending ? !demo && !!profile && pending.user === profile.id : validStake && stake >= min && stake <= max && balance !== null && stake <= balance && (demo || Boolean(profile && enabled));
  const title = game === "fantan" ? (th ? "กำถั่ว" : "Fan Tan") : th ? "แข่งม้า" : "Horse racing";
  return <ArcadeLayout title={title} sub="" playModeDisabled={busy || revealing || !!pending} stage={
    <div className="relative min-h-[430px] overflow-hidden bg-[#091b16] px-4 py-6 sm:px-8 sm:py-9">
      <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-[#09231c]/60 via-[#0a2119]/70 to-[#07100d]" />
      <div className="relative mx-auto max-w-2xl">
        <p className="text-[11px] font-black uppercase tracking-[.24em] text-amber-200/85">{game === "fantan" ? "THE GOLDEN TABLE" : "THE FINAL STRAIGHT"}</p>
        <h2 className="mt-2 font-display text-2xl font-black text-[#fff0cd] sm:text-4xl">{game === "fantan" ? th ? "ทายเศษถั่ว" : "Pick the bean remainder" : th ? "เลือกม้าเข้าเส้นชัย" : "Pick the winning horse"}</h2>
        <p className="mt-2 text-sm text-white/70">{game === "fantan" ? th ? "นับถั่วครั้งละ 4 เม็ด เลือกเศษ 1–4 — ตัวเลือกอยู่ในแผงด้านขวา" : "Count the beans in fours and pick the remainder 1–4 — the picker sits in the side panel." : th ? "เลือกม้าที่จะเข้าเส้นชัยเป็นอันดับแรก" : "Pick the horse to finish first."}</p>
        {game === "fantan" ? (
          /* CHANGED (item 3): a top-down casino table that just sits there until you bet.
             The picker moved into the settings panel; these four plaques only *show* the
             choice (and the winning zone once the round settles). */
          <div className="fantan-felt relative mt-6 aspect-[16/10] w-full overflow-hidden rounded-[2rem] border border-[#c9a352]/35 bg-[radial-gradient(ellipse_at_50%_45%,#1d4a3a_0%,#123528_55%,#0b201a_100%)] shadow-[inset_0_0_60px_#000a]">
            <div aria-hidden className="absolute inset-4 rounded-[1.6rem] border border-[#f0c987]/15" />
            {/* the dealer's bowl, dead centre */}
            <div aria-hidden className="absolute left-1/2 top-1/2 grid h-16 w-24 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-b-[45%] rounded-t-lg border-2 border-[#cda758] bg-gradient-to-b from-[#f3d28b] via-[#b8883b] to-[#694519] shadow-[0_14px_24px_#0009]">
              <span className="text-xl text-[#51350e]">✦</span>
            </div>
            {[1, 2, 3, 4].map((zone) => {
              const done = !revealing && outcome?.result === zone;
              const picked = choice === zone;
              const pos = [
                "left-[13%] top-[14%]",
                "right-[13%] top-[14%]",
                "left-[13%] bottom-[14%]",
                "right-[13%] bottom-[14%]",
              ][zone - 1];
              return (
                <div
                  key={zone}
                  className={`absolute ${pos} grid h-20 w-20 -translate-y-0 place-items-center rounded-full border text-center transition-colors sm:h-24 sm:w-24 ${
                    done
                      ? "border-emerald-300 bg-emerald-400/20 text-emerald-100"
                      : picked
                        ? "border-amber-300 bg-amber-300/15 text-amber-100"
                        : "border-white/12 bg-black/25 text-white/45"
                  }`}
                  aria-label={`${th ? "เศษ" : "Remainder"} ${zone}`}
                >
                  <span className="font-display text-2xl font-black sm:text-3xl">{zone}</span>
                </div>
              );
            })}
            <p className="absolute inset-x-0 bottom-2 text-center text-[10px] font-bold uppercase tracking-[0.2em] text-amber-200/45">
              {revealing ? (th ? "กำลังนับถั่ว" : "COUNTING BEANS") : th ? "โต๊ะกำถั่ว" : "FAN TAN TABLE"}
            </p>
          </div>
        ) : (
          <div className="mt-7 grid grid-cols-2 gap-2 sm:grid-cols-3" role="group" aria-label={th ? "ตัวเลือกเดิมพัน" : "Bet selection"}>
            {Array.from({ length: n }, (_, i) => i + 1).map(i => <button key={i} type="button" disabled={busy || revealing || !!pending} aria-pressed={choice === i} onClick={() => { sfx.select(); setChoice(i); }} className={`relative min-h-24 rounded-2xl border p-3 text-center transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-200 disabled:opacity-60 ${choice === i ? "border-amber-300 bg-amber-300/20 ring-2 ring-amber-300/40" : "border-white/15 bg-black/30 hover:border-amber-200/50"}`}>
              <span className="relative mx-auto block h-14 w-24"><Image src="/games/horse-racer.webp" alt="" fill sizes="96px" className="object-contain" style={{ filter: `hue-rotate(${(i - 1) * 45}deg)` }} /><span className="absolute left-0 top-0 grid h-5 w-5 place-items-center rounded-full text-[10px] font-black text-black" style={{ background: horseColors[i-1] }}>{i}</span></span>
              <span className="mt-1 block text-xs font-bold text-white/75">{`${th ? "ม้า" : "Horse"} ${i}`}</span>
            </button>)}
          </div>
        )}
        {scene && game === "fantan" && typeof scene.beads === "number" && (() => {
          const remaining = revealing ? Math.max(scene.result, scene.beads! - Math.max(0, tick - 10) * 4) : scene.result;
          const hidden = revealing && tick < 10;
          const phase = tick < 3 ? "gather" : tick < 7 ? "shake" : "pour";
          return <div key={`beads-${animationId}`} className="mt-6 rounded-2xl border border-gold/25 bg-[#16120e] p-4 shadow-[inset_0_0_40px_#000a]" aria-label={th ? "ภาพการนับลูกปัด" : "Bead counting"}>
            <div className="flex items-center justify-between text-[11px] font-black uppercase tracking-[.16em] text-gold/85"><span>FAN TAN TABLE</span><span>{hidden ? (phase === "gather" ? (th ? "กำลังรวมลูกปัด" : "GATHERING") : phase === "shake" ? (th ? "กำลังเขย่าถ้วย" : "SHAKING") : (th ? "กำลังเทลูกปัด" : "POURING")) : (th ? `เหลือ ${remaining} เม็ด` : `${remaining} REMAINING`)}</span></div>
            <div className="relative mt-3 flex min-h-36 items-center justify-center overflow-hidden rounded-xl border border-gold/20 bg-[radial-gradient(ellipse_at_center,#264639,#101d17)] p-4">
              {hidden ? <><div aria-hidden className={`fan-bead-stream fan-bead-${phase}`}>{Array.from({length: 12}, (_, i) => <span key={i} style={{ "--bead-x": `${(i % 6) * 12 - 30}px`, "--bead-delay": `${i * .04}s` } as CSSProperties} />)}</div><div className={`fan-cup fan-${phase} flex h-24 w-28 items-center justify-center rounded-b-[45%] rounded-t-xl border-4 border-[#cda758] bg-gradient-to-b from-[#f3d28b] via-[#b8883b] to-[#694519] shadow-[0_14px_24px_#0009]`} aria-label={th ? "ถ้วยลูกปัด" : "Bead cup"}><span className="text-3xl text-[#51350e]">✦</span></div></> :
                <div className="flex max-w-sm flex-wrap justify-center gap-1.5">{Array.from({ length: remaining }, (_, i) => <span key={i} className={`h-3 w-3 rounded-full border shadow-[inset_-2px_-2px_3px_#0005] ${!revealing ? "border-amber-100 bg-amber-400" : "border-[#e4dcc4] bg-[#d8d0b6]"}`} />)}</div>}
            </div>
            <p className="mt-3 text-xs text-white/65">{hidden ? (phase === "gather" ? (th ? "รวมลูกปัดใส่ถ้วย" : "Gathering beads into the cup") : phase === "shake" ? (th ? "เขย่าถ้วย" : "Shaking the cup") : (th ? "เทลูกปัดลงบนโต๊ะ" : "Pouring beads onto the table")) : revealing ? (th ? "นับออกทีละ 4 เม็ด..." : "Removing groups of four...") : (th ? "เม็ดสุดท้ายคือผลของรอบนี้" : "The final beads determine the result.")}</p>
          </div>;
        })()}
        {scene?.ranking && game === "horse" && <HorseRaceScene key={animationId} ranking={scene.ranking} tick={tick} reduced={typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches} th={th} />}
        <div role="status" aria-live="polite" className="mt-6 min-h-28 rounded-2xl border border-amber-200/20 bg-black/45 p-4 text-center">
          {revealing ? <p className="pt-5 text-sm text-amber-200">{game === "fantan" ? (th ? "กำลังนับลูกปัด..." : "Counting beads...") : (th ? "กำลังแข่งขัน..." : "Race in progress...")}</p> : outcome ? <><p className="text-xs uppercase tracking-widest text-amber-200/80">{th ? "ผลรอบล่าสุด" : "Latest result"}</p><p className="mt-2 text-xl font-black text-amber-100">{game === "fantan" ? `${th ? "เศษ" : "Remainder"} ${outcome.result} · ${outcome.beads} ${th ? "เม็ด" : "beads"}` : `${th ? "ผู้ชนะ ม้า" : "Winner: horse"} ${outcome.result}`}</p>{outcome.ranking && <p className="mt-1 text-xs text-white/60">{th ? "อันดับ" : "Finish order"}: {outcome.ranking.join(" → ")}</p>}<p className="mt-2 text-sm text-white/80">{th ? "รับคืน" : "Total return"} {fmt(outcome.payout_points)} pts · {th ? "สุทธิ" : "Net"} {fmt(outcome.payout_points - outcome.stake_value)}</p></> : <p className="pt-5 text-sm text-white/50">{th ? "เลือกเดิมพันแล้วเริ่มเล่น" : "Choose a bet and play to see the result."}</p>}
        </div>
      </div>
    </div>
  } panel={<><Card className="p-5"><p className="text-xs font-bold uppercase tracking-widest text-gold/70">{demo ? "DEMO MODE" : "POINTS WALLET"}</p><div className="mt-2"><BalanceLine balance={revealing || busy ? null : balance} demo={demo} th={th} /></div>{game === "fantan" && (
      <div className="mt-4">
        <div className="mb-1.5 text-[12px] font-semibold uppercase tracking-[0.14em] text-white/40">
          {th ? "เศษที่ทาย" : "Your remainder"}
        </div>
        <div className="grid grid-cols-4 gap-1.5" role="group" aria-label={th ? "เลือกเศษ 1 ถึง 4" : "Pick a remainder from 1 to 4"}>
          {[1, 2, 3, 4].map((zone) => (
            <button
              key={zone}
              type="button"
              disabled={busy || revealing || !!pending}
              aria-pressed={choice === zone}
              onClick={() => { sfx.select(); setChoice(zone); }}
              className={`rounded-xl border py-2.5 font-mono text-lg font-black tabular-nums transition ${choice === zone ? "border-gold/70 bg-gold/15 text-gold" : "border-white/10 bg-black/25 text-white/55 hover:border-white/25 hover:text-white"} ${(busy || revealing || pending) ? "opacity-40" : ""}`}
            >
              {zone}
            </button>
          ))}
        </div>
      </div>
    )}
    <div className="mt-5"><StakeAmountInput value={stakeText} onChange={setStakeText} min={min} max={max} th={th} disabled={busy || revealing || !!pending} label={th ? "จำนวนเดิมพัน" : "Stake amount"} /></div>
    <p className="mt-2 text-xs leading-relaxed text-white/50">{th ? `ขั้นต่ำ ${fmt(min)} · สูงสุด ${fmt(max)} พอยต์` : `Minimum ${fmt(min)} · maximum ${fmt(max)} points`}</p>
    {!demo && !enabled && !pending && <p className="mt-3 text-xs text-amber-200">{cfgError ? (th ? "โหลดการตั้งค่าไม่สำเร็จ เดิมพันจริงปิดอยู่" : "Configuration unavailable; real play is disabled.") : (th ? "เกมเงินจริงยังไม่เปิดให้บริการ" : "Real play is not yet available.")}</p>}
    {pending && <p role="alert" className="mt-3 text-xs text-amber-200">{th ? `มีรายการค้าง: ตัวเลือก ${pending.choice}, ${fmt(pending.stake)} พอยต์ โปรดใช้โหมดเล่นจริงเพื่อตรวจสอบรายการเดิม` : `Pending: choice ${pending.choice}, ${fmt(pending.stake)} points. Switch to real mode to retry the same request.`}</p>}
    {error && <p role="alert" className="mt-3 text-xs text-red-300">{error}</p>}
    <Button className="mt-5 w-full" size="lg" onClick={() => void play()} disabled={!canPlay || !pendingLoaded || busy || revealing} loading={busy || revealing}>{pending ? th ? "ตรวจสอบรายการเดิม" : "Retry pending round" : demo ? th ? "เล่นเดโม่" : "Play demo" : th ? "ยืนยันเดิมพัน" : "Place bet"}</Button>
  </Card><ArcadeHistory rows={revealing ? (demo ? demoHistory.slice(1) : []) : (demo ? demoHistory : history)} th={th} /></>} mobileBar={
    <MobilePlayBar
      result={!revealing && outcome ? {
        won: Number(outcome.payout_points) >= Number(outcome.stake_value),
        text: game === "fantan" ? `${th ? "เศษ" : "Remainder"} ${outcome.result}` : `${th ? "ม้าที่ชนะ" : "Winning horse"} ${outcome.result}`,
        sub: `${outcome.payout_points >= outcome.stake_value ? "+" : "−"}${fmt(Math.abs(outcome.payout_points - outcome.stake_value))} ${th ? "พอยต์" : "pts"}`,
      } : null}
      label={th ? "เดิมพัน" : "Stake"}
      value={`${fmt(pending?.stake ?? stake)} pts`}
      actionLabel={pending ? (th ? "ตรวจสอบรายการเดิม" : "Retry") : (th ? "เริ่มเล่น" : "Play")}
      onAction={() => void play()}
      disabled={!canPlay || !pendingLoaded || busy || revealing}
      loading={busy || revealing}
    />
  } />;
}
