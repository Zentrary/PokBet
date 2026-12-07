"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { ArrowLeft, ArrowRight, BookOpen, Lightbulb, ListChecks, TriangleAlert } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { gameGuide, type GuideEntry } from "@/lib/game-guide";
import { KENO_TABLES, PLINKO_TABLES } from "@/lib/arcade-tables";
import { FISH_SPECIES, fishName } from "@/lib/fishing";
import { useGameConfig } from "@/lib/use-game-config";
import { useCasinoConfig } from "@/lib/use-casino-config";
import { usePageTitle } from "@/components/page-title";

function PokDengPayouts({ th }: { th: boolean }) {
  const { config: c, loading, usingDefaults } = useCasinoConfig();
  return <section className="mt-6 rounded-2xl border border-white/10 bg-black/25 p-5 text-sm text-white/75">
    <h2 className="font-bold text-white">{th ? "อัตราจ่ายปัจจุบัน" : "Current payouts"}</h2>
    {loading ? <p className="mt-2">{th ? "กำลังโหลด" : "Loading"}…</p> : usingDefaults ? <p className="mt-2 text-amber-200">{th ? "ไม่สามารถโหลดอัตราปัจจุบัน กรุณาลองใหม่ก่อนเล่น" : "Current rates unavailable; retry before playing."}</p> : <>
      <p className="mt-2">{th ? "กำไรเมื่อชนะปกติ" : "Normal win profit"}: {(c.pokdeng_win_profit_percent / 100).toFixed(2)} : 1</p>
      <p>{th ? "ป็อก · คู่ · เด้ง" : "Pok · pair · deng"}: ×{c.pokdeng_pok_multiplier} / ×{c.pokdeng_pair_multiplier} / ×{c.pokdeng_deng_multiplier}</p>
      <p>{th ? "สเตรท · ฟลัช · ไพ่รูป 3 ใบ" : "Straight · flush · three pictures"}: ×{c.pokdeng_straight_multiplier} / ×{c.pokdeng_flush_multiplier} / ×{c.pokdeng_pictures_multiplier}</p>
      <p>{th ? "สเตรทฟลัช · ตอง" : "Straight flush · three of a kind"}: ×{c.pokdeng_straight_flush_multiplier} / ×{c.pokdeng_trips_multiplier}</p>
      <p className="mt-2 text-xs text-white/50">{th ? "ตัวคูณใช้กับกำไรเมื่อชนะ ปัดลงเป็นพอยต์เต็ม (กำไรขั้นต่ำ 1 พอยต์เมื่ออัตราและตัวคูณมากกว่า 0) คืนทุนเมื่อชนะหรือเสมอ การตั้งค่าอาจเปลี่ยนได้" : "Multipliers apply to win profit, rounded down to whole points, with at least 1 point when both rate and multiplier are positive. Stake is returned on a win or tie. Settings may change."}</p>
    </>}
  </section>;
}

function CasinoPayouts({ game, th }: { game: string; th: boolean }) {
  const { config: c, loading, usingDefaults } = useCasinoConfig();
  let rows: [string, string | number][] = [];
  if (game === "roulette") rows = [[th ? "เลขเดี่ยว" : "Straight up", c.roulette_straight_payout], [th ? "โหล / คอลัมน์" : "Dozen / column", c.roulette_dozen_payout], [th ? "แดงดำ / คู่คี่ / สูงต่ำ" : "Even-money bets", c.roulette_even_payout]];
  if (game === "updown") rows = [[th ? "ต่ำ 2–6 (15/36)" : "Down 2–6 (15/36)", c.updown_down_payout], [th ? "เจ็ด (6/36)" : "Seven (6/36)", c.updown_seven_payout], [th ? "สูง 8–12 (15/36)" : "Up 8–12 (15/36)", c.updown_up_payout]];
  if (game === "sicbo") rows = [[th ? "เล็ก / ใหญ่" : "Small / big", c.sicbo_small_big_payout], ["4 / 17", c.sicbo_total_4_17_payout], ["5 / 16", c.sicbo_total_5_16_payout], ["6 / 15", c.sicbo_total_6_15_payout], ["7 / 14", c.sicbo_total_7_14_payout], ["8 / 13", c.sicbo_total_8_13_payout], ["9–12", c.sicbo_total_9_12_payout], [th ? "ตองใดก็ได้" : "Any triple", c.sicbo_any_triple_payout], [th ? "เฉพาะตอง" : "Specific triple", c.sicbo_triple_payout], [th ? "คู่เหมือน" : "Double", c.sicbo_double_payout], [th ? "คอมโบ" : "Combo", c.sicbo_combo_payout], [th ? "เลขเดี่ยว 1 / 2 / 3 ลูก" : "Single 1 / 2 / 3 hits", `${c.sicbo_single_1_payout} / ${c.sicbo_single_2_payout} / ${c.sicbo_single_3_payout}`]];
  if (game === "videopoker") rows = [["Royal flush", c.videopoker_royal_payout], ["Straight flush", c.videopoker_straight_flush_payout], ["Four of a kind", c.videopoker_quads_payout], ["Full house", c.videopoker_full_house_payout], ["Flush", c.videopoker_flush_payout], ["Straight", c.videopoker_straight_payout], ["Three of a kind", c.videopoker_trips_payout], ["Two pair", c.videopoker_two_pair_payout], ["Jacks or better", c.videopoker_jacks_payout]];
  if (game === "bingo") { const limits = [c.bingo_tier1_max_ball,c.bingo_tier2_max_ball,c.bingo_tier3_max_ball,c.bingo_tier4_max_ball,c.bingo_ball_limit]; const values = [c.bingo_tier1_payout,c.bingo_tier2_payout,c.bingo_tier3_payout,c.bingo_tier4_payout,c.bingo_tier5_payout]; rows = limits.map((end,i) => [`${i ? limits[i-1]+1 : 1}–${end} ${th ? "ลูก" : "balls"}`, values[i]]); }
  return <section className="mt-6 rounded-2xl border border-white/10 bg-black/25 p-5 text-sm text-white/75"><h2 className="font-bold text-white">{th ? "อัตราจ่ายปัจจุบัน" : "Current payouts"}</h2>{loading ? <p>{th ? "กำลังโหลด" : "Loading"}…</p> : usingDefaults ? <p className="mt-2 text-amber-200">{th ? "ไม่สามารถโหลดอัตราปัจจุบัน กรุณาลองใหม่ก่อนเล่น" : "Current rates unavailable; retry before playing."}</p> : <><div className="mt-3 space-y-2">{rows.map(([label,value]) => <div key={label} className="flex justify-between gap-3"><span>{label}</span><b>×{value}</b></div>)}</div><p className="mt-3 text-xs text-white/50">{th ? "ตัวคูณเป็นยอดคืนรวมทุน (กรณีเลขเดี่ยว Sic Bo จ่ายตามจำนวนลูกที่ตรง) การตั้งค่าอาจเปลี่ยนได้" : "Multipliers are total return including stake (Sic Bo single payout depends on hits). Settings may change."}</p></>}</section>;
}

function KenoPayouts({ th }: { th: boolean }) {
 return <section className="mt-6 rounded-2xl border border-white/10 bg-black/25 p-5 text-sm text-white/75"><h2 className="font-bold text-white">{th ? "ตารางจ่ายรวมทุน" : "Total return table"}</h2>{Object.entries(KENO_TABLES).map(([picks, rates]) => <details key={picks} className="mt-2 rounded-xl border border-white/10 p-3"><summary className="cursor-pointer font-bold">{th ? "เลือก" : "Picks"} {picks}</summary><div className="mt-2 space-y-1">{rates.map((value, hits) => <div key={hits} className="flex justify-between"><span>{hits} {th ? "ตัวตรง" : "hits"}</span><span>×{value}</span></div>)}</div></details>)}</section>;
}
function FishPayouts({ th }: { th: boolean }) {
 const {config: c, loading, usingDefaults} = useCasinoConfig();
 return <section className="mt-6 rounded-2xl border border-white/10 bg-black/25 p-5 text-sm text-white/75"><h2 className="font-bold text-white">{th ? "ปลาและอัตราจ่ายปัจจุบัน" : "Current fish payouts"}</h2>{loading ? <p>{th ? "กำลังโหลด" : "Loading"}…</p> : usingDefaults ? <p className="text-amber-200">{th ? "ไม่สามารถโหลดอัตราปัจจุบัน กรุณาลองใหม่ก่อนเล่น" : "Rates unavailable; retry before playing."}</p> : <div className="mt-3 space-y-2">{FISH_SPECIES.map(fish => <div key={fish.id} className="flex justify-between gap-3"><span>{fishName(fish, th)}</span><span>{c.fish_species[fish.id].chance_bp / 100}% · ×{c.fish_species[fish.id].multiplier}</span></div>)}</div>}<p className="mt-3 text-xs text-white/50">{th ? "ตัวคูณคือยอดคืนรวมทุนเมื่อจับได้ การตั้งค่าอาจเปลี่ยนได้" : "Multiplier is the total return when caught. Settings may change."}</p></section>;
}

function ArcadeRates({game, th}: {game:string; th:boolean}) {
 const {config: c, loading, usingDefaults} = useGameConfig();
 const edge = game === "mines" ? c.mines_edge_percent : game === "crash" ? c.crash_edge_percent : game === "dice" ? c.dice_edge_percent : game === "limbo" ? c.limbo_edge_percent : c.casebreak_edge_percent;
 const explanation = game === "crash" ? (th ? `โอกาสแตกทันที ${edge}% และโอกาสไปถึงค่าบนจอ D ประมาณ (100 − ${edge}) / (D + 1) เปอร์เซ็นต์ โดยค่าบนจอเริ่มที่ศูนย์ แต่ตัวคูณยอดคืนเริ่มที่หนึ่ง` : `Immediate bust chance is ${edge}%; chance to reach the displayed value D is approximately (100 − ${edge}) / (D + 1) percent. The display starts at zero, while the return multiplier starts at one.`) : game === "limbo" ? (th ? `โอกาสถึงเป้า M โดยประมาณคือ (100 − ${edge}) / M เปอร์เซ็นต์` : `Approximate chance to reach target M is (100 − ${edge}) / M percent.`) : game === "dice" ? (th ? `เลือกโอกาสสำเร็จ C เปอร์เซ็นต์ ตัวคูณยอดคืนรวมทุนคือ (100 − ${edge}) / C ปัดเป็น 4 ตำแหน่ง และยอดคืนปัดลงเป็นพอยต์เต็ม` : `For a selected chance C percent, the total-return multiplier is (100 − ${edge}) / C, rounded to four decimals; the return is rounded down to whole points.`) : game === "mines" ? (th ? `ตัวคูณคำนวณจากโอกาสรอดและค่าธรรมเนียม ${edge}%` : `Multipliers are based on survival odds and a ${edge}% edge.`) : (th ? `มูลค่าเป้าหมายคือมูลค่ากองหลังหัก ${edge}% ปัดลงเป็นพอยต์เต็มและขั้นต่ำ 1 พอยต์ การ์ดที่ได้รับจริงอาจมีมูลค่าต่างจากเป้าหมาย` : `The target card value is the case value after a ${edge}% fee, rounded down to whole points with a minimum of 1. The actual card value may differ from the target.`);
 return <section className="mt-6 rounded-2xl border border-white/10 bg-black/25 p-5 text-sm text-white/75"><h2 className="font-bold text-white">{th ? "โอกาสและอัตราจ่าย" : "Odds and payouts"}</h2>{loading ? <p>{th ? "กำลังโหลด" : "Loading"}…</p> : usingDefaults ? <p className="text-amber-200">{th ? "ไม่สามารถโหลดการตั้งค่าปัจจุบัน กรุณาลองใหม่" : "Current settings unavailable; please retry."}</p> : <><p className="mt-2">{explanation}</p>{game !== "casebreak" && <p className="mt-2">{th ? `RTP ทฤษฎี ${100-edge}% ก่อนปัดเศษและข้อจำกัดของเกม` : `Theoretical RTP ${100-edge}% before rounding and game limits.`}</p>}</>}</section>;
}

function PlinkoRates({ th }: { th: boolean }) {
  return <section className="mt-6 rounded-2xl border border-white/10 bg-black/25 p-5 text-sm text-white/75"><h2 className="font-bold text-white">{th ? "ตารางจ่ายรวมทุน" : "Total return tables"}</h2><p className="mt-2 text-xs text-white/50">{th ? "เลือกความเสี่ยงและจำนวนแถว ช่องนับจากซ้ายเริ่มที่ 0 ตัวคูณคูณกับเดิมพันและปัดลงเป็นพอยต์เต็ม" : "Choose risk and row count. Bins are numbered from zero at the left; the multiplier is applied to the stake and rounded down to whole points."}</p>{(["low", "med", "high"] as const).map(risk => <details key={risk} className="mt-3 rounded-xl border border-white/10 p-3"><summary className="cursor-pointer font-bold text-white">{risk === "low" ? (th ? "ต่ำ" : "Low") : risk === "med" ? (th ? "กลาง" : "Medium") : (th ? "สูง" : "High")}</summary>{Object.entries(PLINKO_TABLES[risk]).map(([rows, values]) => <details key={rows} className="mt-2 rounded-lg border border-white/10 p-3"><summary className="cursor-pointer">{rows} {th ? "แถว" : "rows"}</summary><div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">{values.map((value, bin) => <div key={bin} className="flex justify-between gap-2"><span>{th ? "ช่อง" : "Bin"} {bin}</span><span>×{value}</span></div>)}</div></details>)}</details>)}</section>;
}

function HiloRates({ th }: { th: boolean }) {
  const { config, loading, usingDefaults } = useGameConfig();
  return <section className="mt-6 rounded-2xl border border-white/10 bg-black/25 p-5 text-sm text-white/75"><h2 className="font-bold text-white">{th ? "โอกาสและตัวคูณ" : "Odds and multipliers"}</h2>{loading ? <p className="mt-2">{th ? "กำลังโหลด…" : "Loading…"}</p> : usingDefaults ? <p className="mt-2 text-amber-200">{th ? "โหลดการตั้งค่าปัจจุบันไม่สำเร็จ กรุณาลองใหม่" : "Current settings unavailable; please retry."}</p> : <><p className="mt-2">{th ? `ไพ่ใหม่สุ่มจาก 13 ระดับอย่างอิสระ เสมอมีโอกาส 1/13 และไม่เปลี่ยนตัวคูณ หากมี N ระดับที่ทายถูก โอกาสถูกในการจั่วหนึ่งครั้งคือ N/13 และตัวคูณเมื่อถูกคือ (1 − ${config.hilo_edge_percent}/100) × 12/N ปัดเป็น 4 ตำแหน่ง` : `Each new rank is drawn independently from 13 ranks. A tie has probability 1/13 and leaves the multiplier unchanged. If N ranks win, the chance on one draw is N/13 and the multiplier for a correct call is (1 − ${config.hilo_edge_percent}/100) × 12/N, rounded to four decimals.`}</p><p className="mt-2 text-xs text-white/50">{th ? "ค่าธรรมเนียมถูกกำหนดเมื่อเริ่มรอบ ตัวคูณและยอดถอนมีเพดานและการปัดเศษ" : "The edge is fixed at round start; multiplier and cash-out are subject to limits and rounding."}</p></>}</section>;
}

function CoinFlipRates({ th }: { th: boolean }) {
  const { config, loading, usingDefaults } = useGameConfig();
  return <section className="mt-6 rounded-2xl border border-white/10 bg-black/25 p-5 text-sm text-white/75"><h2 className="font-bold text-white">{th ? "โอกาสและอัตราจ่าย" : "Odds and payouts"}</h2>{loading ? <p className="mt-2">{th ? "กำลังโหลด…" : "Loading…"}</p> : usingDefaults ? <p className="mt-2 text-amber-200">{th ? "โหลดอัตราปัจจุบันไม่สำเร็จ กรุณาลองใหม่" : "Current rates unavailable; please retry."}</p> : <p className="mt-2">{th ? `แต่ละด้านมีโอกาส 50% เมื่อทายถูกคืนรวมทุน ×${(2 * (1 - config.coinflip_edge_percent / 100)).toFixed(2)} ปัดลงเป็นพอยต์เต็ม การตั้งค่าอาจเปลี่ยนได้` : `Each side has a 50% chance. A correct call returns ×${(2 * (1 - config.coinflip_edge_percent / 100)).toFixed(2)} including stake, rounded down to whole points. Settings may change.`}</p>}</section>;
}

function UpgradeRates({ th }: { th: boolean }) {
  const [state, setState] = useState<{ loading: boolean; error: boolean; cap: number; difficulty: number; min: number }>({ loading: true, error: false, cap: 0, difficulty: 0, min: 0 });
  useEffect(() => {
    let active = true;
    void supabase.rpc("tcg_upgrade_public_config").then(({ data, error }) => {
      if (!active) return;
      const cap = Number(data?.max_chance), difficulty = Number(data?.difficulty_percent), min = Number(data?.min_chance);
      if (error || !data || !Number.isFinite(cap) || !Number.isFinite(difficulty) || !Number.isFinite(min) || cap <= 0 || difficulty <= 0 || min <= 0) {
        setState({ loading: false, error: true, cap: 0, difficulty: 0, min: 0 }); return;
      }
      setState({ loading: false, error: false, cap, difficulty, min: Math.min(cap, min) });
    });
    return () => { active = false; };
  }, []);
  return <section className="mt-6 rounded-2xl border border-white/10 bg-black/25 p-5 text-sm text-white/75"><h2 className="font-bold text-white">{th ? "โอกาสสำเร็จ" : "Success chance"}</h2>
    {state.loading ? <p className="mt-2">{th ? "กำลังโหลด…" : "Loading…"}</p> : state.error ? <p role="alert" className="mt-2 text-amber-200">{th ? "โหลดการตั้งค่าปัจจุบันไม่สำเร็จ กรุณาลองใหม่" : "Could not load current settings. Please try again."}</p> : <><p className="mt-2">{th ? `โอกาส (%) = มูลค่าการ์ดที่ใช้ ÷ มูลค่าการ์ดเป้าหมาย × ${state.difficulty} ปัดลงเป็นจำนวนเต็ม แล้วจำกัดระหว่าง ${state.min}% ถึง ${state.cap}%` : `Chance (%) = submitted card value ÷ target card value × ${state.difficulty}, rounded down to a whole number and bounded between ${state.min}% and ${state.cap}%.`}</p><p className="mt-2 text-xs text-white/50">{th ? "การ์ดเป้าหมายต้องมีมูลค่าสูงกว่าการ์ดที่ใช้และไม่เกินเพดานที่ระบบกำหนด การตั้งค่าอาจเปลี่ยนได้" : "The target must be worth more than the submitted cards and stay within the server's limit. Settings may change."}</p></>}
  </section>;
}

function TradeUpRates({ th }: { th: boolean }) {
  const { config, loading, usingDefaults } = useGameConfig();
  const tiers = ["common", "uncommon", "rare", "ultra", "illustration"];
  return <section className="mt-6 rounded-2xl border border-white/10 bg-black/25 p-5 text-sm text-white/75">
    <h2 className="font-bold text-white">{th ? "โอกาสสำเร็จ" : "Success chance"}</h2>
    {loading ? <p className="mt-2">{th ? "กำลังโหลด…" : "Loading…"}</p> : usingDefaults ? <p className="mt-2 text-amber-200">{th ? "ไม่สามารถโหลดการตั้งค่าปัจจุบัน กรุณาลองใหม่" : "Current settings unavailable; please retry."}</p> : <>
      <p className="mt-2">{th ? `คำนวณจากมูลค่าการ์ดที่ใช้ ÷ ค่ากลางของระดับเป้าหมาย × (100 − ${config.tradeup_fee_percent}) ปัดเป็นทศนิยมสองตำแหน่ง แล้วจำกัดอย่างน้อย 2% และไม่เกินเพดาน ${config.tradeup_max_chance}% (หากเพดานต่ำกว่า 2% ใช้ 2%)` : `Chance is card stake value ÷ typical target-tier value × (100 − ${config.tradeup_fee_percent}), rounded to two decimals, then bounded below by 2% and above by ${config.tradeup_max_chance}% (if the cap is below 2%, the minimum is 2%).`}</p>
      <p className="mt-3 text-xs text-white/50">{th ? "ค่ากลางต่อระดับเริ่มต้น (พอยต์):" : "Typical target value by starting tier (points):"}</p>
      <div className="mt-2 space-y-1">{tiers.map(tier => <div key={tier} className="flex justify-between gap-2"><span className="capitalize">{tier}</span><span>{Number(config.tradeup_tier_values?.[tier] ?? 0) > 0 ? Number(config.tradeup_tier_values?.[tier]).toLocaleString("en-US") : "—"}</span></div>)}</div>
      <p className="mt-3 text-xs text-white/50">{th ? "การตั้งค่าและมูลค่าการ์ดอาจเปลี่ยนได้ เซิร์ฟเวอร์คำนวณและตัดสินผลเมื่อยืนยัน" : "Settings and card values can change. The server calculates and settles the result on confirmation."}</p>
    </>}
  </section>;
}

type LootGuideBox = { id: string; name: string; name_th: string | null; name_en: string | null; price_points: number };
type LootGuideItem = { id: string; box_id: string; name: string; weight: number; value_points: number };

function LootBoxRates({ th }: { th: boolean }) {
  const [state, setState] = useState<{ loading: boolean; error: boolean; boxes: LootGuideBox[]; items: LootGuideItem[] }>({ loading: true, error: false, boxes: [], items: [] });
  useEffect(() => {
    let active = true;
    void (async () => {
      const boxesResult = await supabase.from("tcg_loot_boxes").select("id,name,name_th,name_en,price_points", { count: "exact" }).eq("is_active", true).order("sort_order");
      if (!active) return;
      if (boxesResult.error || boxesResult.count === null || boxesResult.count !== boxesResult.data?.length) { setState({ loading: false, error: true, boxes: [], items: [] }); return; }
      const boxes = (boxesResult.data ?? []) as LootGuideBox[];
      if (!boxes.length) { setState({ loading: false, error: false, boxes, items: [] }); return; }
      const itemsResult = await supabase.from("tcg_loot_items").select("id,box_id,name,weight,value_points", { count: "exact" }).in("box_id", boxes.map(box => box.id)).order("sort_order");
      if (!active) return;
      if (itemsResult.error || itemsResult.count === null || itemsResult.count !== itemsResult.data?.length) { setState({ loading: false, error: true, boxes: [], items: [] }); return; }
      setState({ loading: false, error: false, boxes, items: (itemsResult.data ?? []) as LootGuideItem[] });
    })();
    return () => { active = false; };
  }, []);
  return <section className="mt-6 rounded-2xl border border-white/10 bg-black/25 p-5 text-sm text-white/75">
    <h2 className="font-bold text-white">{th ? "รายการรางวัลและโอกาสปัจจุบัน" : "Current rewards and odds"}</h2>
    <p className="mt-2 text-xs text-white/50">{th ? "โอกาสคำนวณจากน้ำหนักของรางวัลแต่ละชิ้นในกล่อง การตั้งค่าอาจเปลี่ยนได้" : "Odds are calculated from each item's weight within its box. Settings may change."}</p>
    {state.loading ? <p className="mt-3">{th ? "กำลังโหลด…" : "Loading…"}</p> : state.error ? <p role="alert" className="mt-3 text-amber-200">{th ? "โหลดรายการปัจจุบันไม่สำเร็จ กรุณาลองใหม่" : "Could not load current rewards. Please try again."}</p> : state.boxes.length === 0 ? <p className="mt-3">{th ? "ไม่มีกล่องที่เปิดขาย" : "No boxes are currently available."}</p> : state.boxes.map(box => {
      const items = state.items.filter(item => item.box_id === box.id);
      const total = items.reduce((sum, item) => sum + Number(item.weight), 0);
      return <details key={box.id} className="mt-3 rounded-xl border border-white/10 p-3"><summary className="cursor-pointer font-bold text-white">{(th ? box.name_th : box.name_en) || box.name} · {Number(box.price_points).toLocaleString("en-US")} pts</summary>
        {total > 0 ? <div className="mt-3 space-y-2">{items.map(item => <div key={item.id} className="flex items-start justify-between gap-3"><span className="min-w-0 break-words">{item.name} · {Number(item.value_points).toLocaleString("en-US")} pts</span><span className="shrink-0 tabular-nums">{(Number(item.weight) / total * 100).toFixed(2)}%</span></div>)}</div> : <p className="mt-2 text-amber-200">{th ? "ไม่มีน้ำหนักรางวัลที่ใช้ได้ในกล่องนี้" : "No usable reward weights in this box."}</p>}
      </details>;
    })}
  </section>;
}

export function GuideDetailView({ entry }: { entry: GuideEntry }) {
  const { t, lang } = useI18n();
  const th = lang === "th";
  usePageTitle(th ? `คู่มือเกม: ${entry.title}` : `Game guide: ${entry.title}`);

  const cover = entry.cover;
  const chapterEntries = gameGuide.filter((item) => item.chapter === entry.chapter && item.id !== entry.id).slice(0, 3);
  const newsletterFocus = th ? "อ่านขั้นตอนนี้ทีละขั้น แล้วค่อยเปิดเกม" : "Follow the steps first, then open the game";

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      {/* back / status row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/account/game-guide"
          className="inline-flex items-center gap-1.5 text-sm text-white/55 transition-colors hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" /> {t("guide.back_to_guide")}
        </Link>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/30 bg-gold/10 px-3 py-1 text-[12px] font-bold uppercase tracking-widest text-gold">
          <BookOpen className="h-3.5 w-3.5" /> {t("guide.eyebrow")}
        </span>
      </div>

      {/* hero */}
      <header className="relative mt-4 overflow-hidden rounded-2xl border border-white/10 bg-[#0d0f14]">
        <div className="relative aspect-[16/8] sm:aspect-[16/6]">
          <Image
            src={cover.image}
            alt=""
            fill
            sizes="(min-width: 1024px) 1024px, 100vw"
            className="object-cover"
            style={{ objectPosition: cover.focus }}
            priority
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0d0f14] via-[#0d0f14]/35 to-transparent" />
          <div className="absolute inset-x-4 bottom-4 sm:inset-x-6 sm:bottom-6">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.28em] text-gold/90">
              {t(`guide.chapter.${entry.chapter}`)}
            </div>
            <h1 className="mt-1.5 font-display text-3xl font-extrabold leading-tight text-white sm:text-5xl">
              {entry.title}
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-white/75 sm:text-base sm:leading-7">
              {entry.summary[th ? 0 : 1]}
            </p>
          </div>
        </div>
      </header>

      {/* CTA */}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Link
          href={entry.href}
          className="inline-flex h-12 items-center gap-2 rounded-[10px] border border-gold/50 bg-gradient-to-b from-gold/30 to-gold/10 px-6 text-sm font-bold text-gold shadow-[0_10px_30px_-12px_rgba(224,168,46,0.55)] transition hover:from-gold/40 hover:to-gold/20"
        >
          {t("guide.open_game")}: {entry.title}
          <ArrowRight className="h-4 w-4" />
        </Link>
        <span className="text-xs text-white/40">{newsletterFocus}</span>
      </div>

      {/* steps */}
      <section className="mt-8 rounded-2xl border border-white/10 bg-[#101218] p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <ListChecks className="h-5 w-5 text-gold/80" />
          <h2 className="font-display text-lg font-bold text-white sm:text-xl">{t("guide.steps_title")}</h2>
        </div>
        <ol className="mt-4 space-y-3 sm:grid sm:grid-cols-2 sm:gap-3 sm:space-y-0">
          {entry.steps.map(([thText, enText], i) => (
            <li key={i} className="flex items-start gap-3 rounded-xl border border-white/[0.07] bg-black/25 p-3.5">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gold/15 text-[13px] font-bold text-gold">
                {i + 1}
              </span>
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-white/35">
                  {t("guide.step_label")} {i + 1}
                </div>
                <p className="mt-1 text-sm leading-6 text-white/80">{th ? thText : enText}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* note callout */}
      <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-400/25 bg-amber-500/[0.07] p-4">
        <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
        <p className="text-sm leading-6 text-amber-100/85">{entry.note[th ? 0 : 1]}</p>
      </div>

      {/* details */}
      <section className="mt-8">
        <h2 className="font-display text-lg font-bold text-white sm:text-xl">{t("guide.details_title")}</h2>
        <div className="mt-3 space-y-3">
          {entry.details.map(([thText, enText], i) => (
            <p key={i} className="text-sm leading-7 text-white/65 sm:text-[15px] sm:leading-8">
              {th ? thText : enText}
            </p>
          ))}
        </div>
      </section>


      {["mines", "crash", "dice", "limbo", "casebreak"].includes(entry.id) && <ArcadeRates game={entry.id} th={th} />}
      {entry.id === "keno" && <KenoPayouts th={th} />}
      {entry.id === "fishing" && <FishPayouts th={th} />}
      {entry.id === "lootbox" && <LootBoxRates th={th} />}
      {entry.id === "tradeup" && <TradeUpRates th={th} />}
      {entry.id === "upgrade" && <UpgradeRates th={th} />}
      {entry.id === "coinflip" && <CoinFlipRates th={th} />}
      {entry.id === "hilo" && <HiloRates th={th} />}
      {entry.id === "plinko" && <PlinkoRates th={th} />}
      {entry.id === "pokdeng" && <PokDengPayouts th={th} />}
      {["roulette", "sicbo", "updown", "videopoker", "bingo"].includes(entry.id) && <CasinoPayouts game={entry.id} th={th} />}
      {/* tips */}
      <section className="mt-8 rounded-2xl border border-white/10 bg-[#101218] p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <Lightbulb className="h-5 w-5 text-gold/80" />
          <h2 className="font-display text-lg font-bold text-white sm:text-xl">{t("guide.tips_title")}</h2>
        </div>
        <ul className="mt-4 grid gap-2.5 sm:grid-cols-2">
          {entry.tips.map(([thText, enText], i) => (
            <li
              key={i}
              className="flex items-start gap-2.5 rounded-xl border border-white/[0.07] bg-black/25 p-3.5 text-sm leading-6 text-white/75"
            >
              <Lightbulb className="mt-1 h-3.5 w-3.5 shrink-0 text-gold/70" />
              {th ? thText : enText}
            </li>
          ))}
        </ul>
      </section>

      {/* related */}
      {chapterEntries.length > 0 && (
        <section className="mt-10">
          <h2 className="font-display text-lg font-bold text-white sm:text-xl">{t("guide.related_title")}</h2>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {chapterEntries.map((item) => (
              <Link
                key={item.id}
                href={`/account/game-guide/${item.id}`}
                className="group flex min-w-0 items-center gap-3 rounded-xl border border-white/10 bg-[#101218] p-3 transition-colors hover:border-white/25"
              >
                <div className="relative h-14 w-20 shrink-0 overflow-hidden rounded-lg bg-[#090b10]">
                  <Image
                    src={item.cover.image}
                    alt=""
                    fill
                    sizes="80px"
                    className="object-cover"
                    style={{ objectPosition: item.cover.focus }}
                  />
                </div>
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-white">{item.title}</div>
                  <div className="mt-1 inline-flex items-center gap-1 text-[12px] font-semibold text-gold/80">
                    {t("guide.read_guide")}
                    <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
