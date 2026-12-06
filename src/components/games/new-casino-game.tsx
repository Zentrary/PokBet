"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ArcadeHistory, ArcadeLayout, useArcadeWallet, type ArcadeHistoryRow } from "@/components/arcade-ui";
import { useAuth } from "@/components/providers";
import { Button, Card, Input } from "@/components/ui";
import { useDemoWallet, usePlayMode } from "@/lib/demo";
import { fanTanOutcome, totalReturn } from "@/lib/fantan-horse-rules";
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
  const [confirmed, setConfirmed] = useState(false); const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [cfg, setCfg] = useState<Config | null>(null); const [cfgError, setCfgError] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null); const [pendingLoaded, setPendingLoaded] = useState(false);
  const [animationId, setAnimationId] = useState(0);
  const [demoHistory, setDemoHistory] = useState<ArcadeHistoryRow[]>([]);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const lock = useRef(false);
  const name = game === "fantan" ? "fantan_v2" : "horseracing_v2";
  const { rows: history, reload: reloadHistory } = useRoundHistory(name, profile?.id ?? null);
  const n = game === "fantan" ? 4 : 6; const multiplier = game === "fantan" ? 3.8 : 5.7;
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

  async function play() {
    if (lock.current || busy || !pendingLoaded) return;
    if (pending && (demo || !profile || pending.user !== profile.id)) return;
    if (!pending && (!validStake || stake < min || stake > max || balance === null || stake > balance || (!demo && (!profile || !enabled || !confirmed)))) return;
    lock.current = true; setBusy(true); setError("");
    try {
      if (demo) {
        const result = demoResult(game, choice, stake);
        demoWallet.spend(stake); if (result.payout_points) demoWallet.gain(result.payout_points);
        setOutcome(result); setAnimationId(v => v + 1);
        setDemoHistory(rows => [{ id: uid(), stake, payout: result.payout_points, net: result.payout_points - stake, label: `${choice} → ${result.result}`, createdAt: new Date().toISOString() }, ...rows].slice(0, 8));
        return;
      }
      if (!profile) return;
      const request = pending ?? { user: profile.id, game: name, choice, stake, idem: uid() };
      // Persist before sending. If storage fails, do not risk an unrecoverable debit.
      try { localStorage.setItem(storageKey(profile.id, name), JSON.stringify(request)); } catch { setError(th ? "บันทึกรายการเพื่อกู้คืนไม่ได้ จึงยังไม่ส่งเดิมพัน" : "Could not save recovery data; bet was not sent."); return; }
      setPending(request);
      const { data, error: rpcError } = await supabase.rpc("tcg_new_games_play", { p_game: name, p_choice: request.choice, p_stake: request.stake, p_idem: request.idem, p_legal_confirmed: true });
      if (rpcError || !data) {
        // Network failures can occur after commit. Keep the exact request for retry.
        // A PostgreSQL error response is definitive: its transaction rolled back.
        if (rpcError?.code && /^[0-9A-Z]{5}$/.test(rpcError.code) && !rpcError.code.startsWith("PGRST") && rpcError.code !== "57014") {
          localStorage.removeItem(storageKey(profile.id, name)); setPending(null);
          setError(th ? `เดิมพันไม่สำเร็จ (${rpcError.message})` : `Bet rejected (${rpcError.message})`);
        } else setError(th ? "ยังยืนยันผลไม่ได้ กรุณากดตรวจสอบรายการเดิมอีกครั้ง" : "Result not confirmed. Retry the same request.");
        return;
      }
      const result = data as Outcome; setOutcome(result); setAnimationId(v => v + 1);
      if (typeof result.balance === "number") setWallet(result.balance);
      void reloadHistory();
      localStorage.removeItem(storageKey(profile.id, name)); setPending(null);
    } catch {
      setError(th ? "ยังยืนยันผลไม่ได้ หากมีรายการค้างให้กดตรวจสอบอีกครั้ง" : "Could not confirm result. Retry any pending request.");
    } finally { setBusy(false); lock.current = false; }
  }
  const canPlay = pending ? !demo && !!profile && pending.user === profile.id : validStake && stake >= min && stake <= max && balance !== null && stake <= balance && (demo || Boolean(profile && enabled && confirmed));
  const title = game === "fantan" ? "Fan Tan · ฟานถัน" : th ? "แข่งม้าจำลอง" : "Simulated horse racing";
  return <ArcadeLayout title={title} sub="" stage={
    <div className="relative min-h-[430px] overflow-hidden bg-[#091b16] px-4 py-6 sm:px-8 sm:py-9">
      <div aria-hidden className="absolute inset-0 bg-cover bg-center opacity-20" style={{ backgroundImage: `url(/games/${game === "fantan" ? "fantan-v2" : "horseracing-v2"}.jpg)` }} />
      <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-[#09231c]/60 via-[#0a2119]/70 to-[#07100d]" />
      <div className="relative mx-auto max-w-2xl">
        <p className="text-[10px] font-black uppercase tracking-[.3em] text-amber-200/70">{game === "fantan" ? "THE GOLDEN TABLE" : "SIMULATED RACE · 6 HORSES"}</p>
        <h2 className="mt-2 font-display text-2xl font-black text-[#fff0cd] sm:text-4xl">{game === "fantan" ? th ? "ทายเศษที่เหลือ" : "Pick the remainder" : th ? "เลือกม้าเข้าเส้นชัย" : "Pick the winning horse"}</h2>
        <p className="mt-2 text-sm text-white/60">{game === "fantan" ? th ? "แบ่งลูกปัดครั้งละ 4 เม็ด เลือกเศษ 1–4" : "Remove beads in groups of four; pick the remainder 1–4." : th ? "ม้าทั้ง 6 ตัวมีโอกาสชนะเท่ากัน · ไม่ใช่การแข่งขันจริง" : "Six equal chances · not a real-world race."}</p>
        <div className={`mt-7 grid gap-2 ${game === "fantan" ? "grid-cols-4" : "grid-cols-2 sm:grid-cols-3"}`} role="group" aria-label={th ? "ตัวเลือกเดิมพัน" : "Bet selection"}>
          {Array.from({ length: n }, (_, i) => i + 1).map(i => <button key={i} type="button" disabled={busy || !!pending} aria-pressed={choice === i} onClick={() => setChoice(i)} className={`relative min-h-24 rounded-2xl border p-3 text-center transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-200 disabled:opacity-60 ${choice === i ? "border-amber-300 bg-amber-300/20 ring-2 ring-amber-300/40" : "border-white/15 bg-black/30 hover:border-amber-200/50"}`}>
            <span className="block text-3xl font-black" style={{ color: game === "horse" ? horseColors[i-1] : "#f5d384" }}>{game === "horse" ? "♞" : i}</span>
            <span className="mt-1 block text-xs font-bold text-white/75">{game === "horse" ? `${th ? "ม้า" : "Horse"} ${i}` : `${th ? "เศษ" : "Remainder"} ${i}`}</span>
          </button>)}
        </div>
        {outcome && game === "fantan" && typeof outcome.beads === "number" && (
          <div key={`beads-${animationId}`} aria-hidden className="fantan-reveal mt-6 rounded-2xl border border-amber-200/20 bg-[#122920]/90 p-4 shadow-[inset_0_0_40px_#0008]">
            <div className="mb-3 flex items-center justify-between text-[10px] font-bold uppercase tracking-[.18em] text-amber-200/60"><span>THE BEADS</span><span>{outcome.beads} TOTAL</span></div>
            <div className="flex flex-wrap gap-1.5">{Array.from({ length: outcome.beads }, (_, i) => <span key={i} className={`h-3 w-3 rounded-full border shadow-[inset_-2px_-2px_3px_#0005] ${i >= outcome.beads! - outcome.result ? "border-amber-100 bg-amber-400" : "border-[#e4dcc4] bg-[#d8d0b6]"}`} />)}</div>
            <p className="mt-3 text-xs text-white/50">{th ? "เม็ดสีทองคือเศษที่เหลือหลังแบ่งทีละ 4" : "Gold beads show the remainder after removing groups of four."}</p>
          </div>
        )}
        {outcome?.ranking && game === "horse" && (
          <div key={`race-${animationId}`} aria-hidden className="mt-6 overflow-hidden rounded-2xl border border-amber-200/20 bg-[#0d2920] p-3 shadow-[inset_0_0_40px_#0008]">
            <div className="mb-2 flex justify-between px-1 text-[10px] font-bold uppercase tracking-[.18em] text-amber-200/60"><span>START</span><span>FINISH · {th ? "จำลอง" : "SIMULATED"}</span></div>
            {horseColors.map((color, index) => {
              const horse = index + 1, position = outcome.ranking!.indexOf(horse);
              const end = 91 - position * 10;
              return <div key={horse} className="relative my-1 h-8 overflow-hidden rounded-md border-b border-white/10 bg-white/[.035]"><div className="absolute inset-y-0 right-[5%] border-r border-dashed border-white/30" /><span className="absolute left-1 top-2 text-[10px] font-bold text-white/60">{horse}</span><span className="horse-finish absolute top-0 text-2xl leading-8" style={{ color, "--finish": `${end}%` } as CSSProperties}>♞</span></div>;
            })}
            <p className="mt-3 text-xs text-white/50">{th ? "แอนิเมชันแสดงอันดับผลจำลองที่ได้แล้ว ไม่ใช่การแข่งขันจริง" : "Animation illustrates the settled simulated order; this is not a real race."}</p>
          </div>
        )}
        <div role="status" aria-live="polite" className="mt-6 min-h-28 rounded-2xl border border-amber-200/20 bg-black/45 p-4 text-center">
          {outcome ? <><p className="text-xs uppercase tracking-widest text-amber-200/65">{th ? "ผลรอบล่าสุด" : "Latest result"}</p><p className="mt-2 text-xl font-black text-amber-100">{game === "fantan" ? `${th ? "เศษ" : "Remainder"} ${outcome.result} · ${outcome.beads} ${th ? "เม็ด" : "beads"}` : `${th ? "ผู้ชนะ ม้า" : "Winner: horse"} ${outcome.result}`}</p>{outcome.ranking && <p className="mt-1 text-xs text-white/60">{th ? "อันดับ" : "Finish order"}: {outcome.ranking.join(" → ")}</p>}<p className="mt-2 text-sm text-white/80">{th ? "รับคืน" : "Total return"} {fmt(outcome.payout_points)} pts · {th ? "สุทธิ" : "Net"} {fmt(outcome.payout_points - outcome.stake_value)}</p></> : <p className="pt-5 text-sm text-white/50">{th ? "เลือกเดิมพันและเริ่มเล่นเพื่อดูผล" : "Choose a bet and play to see the result."}</p>}
        </div>
      </div>
    </div>
  } panel={<Card className="p-5"><p className="text-xs font-bold uppercase tracking-widest text-gold/70">{demo ? "DEMO MODE" : "POINTS WALLET"}</p><p className="mt-2 text-2xl font-black text-white">{balance === null ? "—" : fmt(balance)} <span className="text-sm text-white/50">pts</span></p><label htmlFor={`${game}-stake`} className="mt-5 block text-sm font-bold">{th ? "จำนวนเดิมพัน" : "Stake"}</label><Input id={`${game}-stake`} type="number" min={min} max={max} step="1" value={stakeText} disabled={busy || !!pending} onChange={e => setStakeText(e.target.value)} className="mt-2" />
    <p className="mt-2 text-xs leading-relaxed text-white/50">{th ? `ขั้นต่ำ ${fmt(min)} · สูงสุด ${fmt(max)} พอยต์` : `Minimum ${fmt(min)} · maximum ${fmt(max)} points`}</p>
    <div className="mt-4 rounded-xl border border-white/10 bg-black/25 p-3 text-sm"><div className="flex justify-between"><span className="text-white/60">{th ? "โอกาสชนะ" : "Win chance"}</span><b>{game === "fantan" ? "25%" : "1 / 6"}</b></div><div className="mt-2 flex justify-between"><span className="text-white/60">{th ? "จ่ายรวมทุน" : "Total return"}</span><b className="text-gold">×{multiplier}</b></div><p className="mt-3 text-xs leading-relaxed text-white/45">{th ? "RTP ทฤษฎี 95% ก่อนปัดเศษ · ปัดรางวัลลงเป็นพอยต์เต็ม ทำให้ RTP จริงต่ำลงได้" : "Theoretical RTP 95% before rounding. Returns round down to whole points, reducing effective RTP."}</p></div>
    {!demo && !pending && <label className="mt-4 flex items-start gap-2 text-xs leading-relaxed text-white/70"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} className="mt-0.5" />{th ? "ฉันยืนยันว่าอ่านและยอมรับกติกาและเงื่อนไขของเว็บไซต์" : "I confirm that I have read and accept the rules and site terms."}</label>}
    {!demo && !enabled && !pending && <p className="mt-3 text-xs text-amber-200">{cfgError ? (th ? "โหลดการตั้งค่าไม่สำเร็จ เดิมพันจริงปิดอยู่" : "Configuration unavailable; real play is disabled.") : (th ? "เกมเงินจริงยังไม่เปิดให้บริการ" : "Real play is not yet available.")}</p>}
    {pending && <p role="alert" className="mt-3 text-xs text-amber-200">{th ? `มีรายการค้าง: ตัวเลือก ${pending.choice}, ${fmt(pending.stake)} พอยต์ โปรดใช้โหมดเล่นจริงเพื่อตรวจสอบรายการเดิม` : `Pending: choice ${pending.choice}, ${fmt(pending.stake)} points. Switch to real mode to retry the same request.`}</p>}
    {error && <p role="alert" className="mt-3 text-xs text-red-300">{error}</p>}
    <Button className="mt-5 w-full" size="lg" onClick={() => void play()} disabled={!canPlay || !pendingLoaded || busy} loading={busy}>{pending ? th ? "ตรวจสอบรายการเดิม" : "Retry pending round" : demo ? th ? "เล่นเดโม่" : "Play demo" : th ? "ยืนยันเดิมพัน" : "Place bet"}</Button>
  </Card>} below={<ArcadeHistory rows={demo ? demoHistory : history} th={th} />} />;
}
