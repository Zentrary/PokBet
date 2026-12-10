"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUpRight, Play } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { GameEntry } from "@/lib/games";
import { cn } from "@/lib/utils";

export function GameTile({ game, className }: { game: GameEntry; className?: string }) {
  const { lang } = useI18n();
  const th = lang === "th";
  const [goldPointsEnabled, setGoldPointsEnabled] = useState(false);
  useEffect(() => {
    if (game.id !== "aztec-gold") return;
    const controller = new AbortController();
    void fetch("/api/games/aztec-gold", { signal: controller.signal })
      .then((r) => r.json())
      .then((data) => setGoldPointsEnabled(data.realEnabled === true))
      .catch(() => {});
    return () => controller.abort();
  }, [game.id]);

  const labels: Record<string, { tag: string; title: string; blurb: string }> = {
    "aztec-gold": {
      tag: th ? "สล็อตต้นฉบับ" : "ORIGINAL SLOT",
      title: "Aztec Gold",
      blurb: goldPointsEnabled
        ? th ? "20 เส้นจ่าย · เลือก Demo หรือพอยต์" : "20 paylines · demo or POINTS."
        : th ? "ทดลองฟรี 10,000 เครดิต" : "10,000 free demo credits",
    },
    aztec: { tag: th ? "ต้นแบบอิสระ · ทดลองเล่น" : "INDEPENDENT PROTOTYPE · DEMO", title: th ? "สมบัติแห่งแอซเทก" : "Treasures of Aztec", blurb: th ? "ระบบที่เขียนใหม่ · ใช้ภาพที่ผู้ใช้จัดเตรียม" : "Independently rebuilt demo" },
    "candy-wonder": {
      tag: th ? "สล็อต · ทดลองเล่น" : "SLOT · DEMO",
      title: th ? "แคนดี้ วันเดอร์แลนด์" : "Candy Wonderland",
      blurb: th ? "6×5 สแกตเทอร์เพย์ · คูณไวลด์" : "6×5 scatter pays · multiplier wilds",
    },
    solara: { tag: th ? "สล็อตต้นฉบับ · ทดลองเล่น" : "ORIGINAL SLOT · DEMO", title: th ? "วิหารสุริยัน" : "Solara", blurb: th ? "1,024 วิธีชนะ · ฟรีสปิน" : "1,024 ways · free spins" },
    ayutthaya: { tag: th ? "สล็อต 3×3 · โกลเด้นรีสปิน" : "3×3 SLOT · GOLDEN RESPIN", title: th ? "สมบัติอยุธยา" : "Ayutthaya Gold", blurb: th ? "5 แถวคงที่ · โกลเด้น ×10" : "5 fixed lines · golden ×10" },
    mahjong: { tag: th ? "สล็อต 2000 วิธี · กระเบื้องล้ม" : "2000-WAYS SLOT · TUMBLE", title: th ? "มาจองสยาม" : "Mahjong Siam", blurb: th ? "กรอบทองเป็น WILD · ฟรีสปิน x10" : "gold-frame WILD · x10 free spins" },
    pgsoft: { tag: th ? "เกมผู้ให้บริการ · เดโม/กระเป๋าจริง" : "PROVIDER GAMES · DEMO/REAL", title: th ? "คลังเกมผู้ให้บริการ" : "Provider Games", blurb: th ? "Seamless Wallet · ทดลองฟรี" : "Seamless Wallet · free demo" },
    fantan: { tag: th ? "พอยต์ · ฟานถัน" : "POINTS · FAN TAN", title: th ? "ฟานถัน" : "Fan Tan", blurb: th ? "ทายเศษลูกปัด 1–4" : "Predict the remaining beads." },
    horseracing: { tag: th ? "พอยต์ · แข่งม้า" : "POINTS · HORSE RACE", title: th ? "แข่งม้า" : "Horse race", blurb: th ? "เลือกม้าที่จะชนะ" : "Pick the winner." },
    upgrade: { tag: th ? "การ์ดอัปเกรด" : "CARD UPGRADE", title: th ? "ตีบวกการ์ด" : "Card upgrade", blurb: th ? "เลือกการ์ดจากคลังแล้วอัปเกรด" : "Pick cards and upgrade." },
    tradeup: { tag: th ? "การ์ด + พอยต์" : "CARDS + POINTS", title: th ? "แลกขั้นการ์ด" : "Card trade-up", blurb: th ? "5 ใบแลก 1 ใบสูงกว่า" : "Five become one higher tier." },
    casebreak: { tag: th ? "การ์ด + พอยต์" : "CARDS + POINTS", title: th ? "ทุบกองการ์ด" : "Case break", blurb: th ? "รวมทั้งกองเป็นการ์ดใบเดียว" : "Melt a pile into one card." },
    crash: { tag: th ? "พอยต์ · ตัวคูณวิ่ง" : "POINTS · MULTIPLIER", title: th ? "แครช" : "Crash", blurb: th ? "กดถอนก่อนแตก" : "Cash out before bust." },
    mines: { tag: th ? "พอยต์ · หลบระเบิด" : "POINTS · MINES", title: th ? "กับระเบิดการ์ด" : "Card mines", blurb: th ? "เปิดการ์ดหลบระเบิด" : "Reveal and dodge mines." },
    plinko: { tag: th ? "พอยต์ · ปล่อยลูกบอล" : "POINTS · PLINKO", title: th ? "พลิงโก้" : "Plinko", blurb: th ? "เด้งลงช่องตัวคูณ ×1,000" : "Drop through pegs — ×1,000." },
    limbo: { tag: th ? "พอยต์ · ตั้งเป้าตัวคูณ" : "POINTS · LIMBO", title: th ? "ลิมโบ" : "Limbo", blurb: th ? "ตั้งเป้าแล้วรู้ผลทันที" : "Set target, instant result." },
    dice: { tag: th ? "พอยต์ · ทายเลข" : "POINTS · DICE", title: th ? "ไดซ์" : "Dice", blurb: th ? "ทอยให้ต่ำกว่าเป้า" : "Roll under target." },
    wheel: { tag: th ? "พอยต์ · วงล้อ" : "POINTS · WHEEL", title: th ? "วงล้อแรร์" : "Rarity wheel", blurb: th ? "แดง/ดำ ×2 เขียว ×14" : "Red/black ×2 green ×14" },
    keno: { tag: th ? "พอยต์ · คีโน" : "POINTS · KENO", title: th ? "คีโน" : "Keno", blurb: th ? "เลือกเลขสูงสุด 10 ตัว" : "Pick up to 10 numbers." },
    hilo: { tag: th ? "พอยต์ · ไพ่สูงต่ำ" : "POINTS · HI-LO", title: th ? "ไพ่สูง–ต่ำ" : "Hi-Lo", blurb: th ? "ทายสูงหรือต่ำ" : "Call higher or lower." },
    tower: { tag: th ? "พอยต์ · ปีนหอคอย" : "POINTS · TOWER", title: th ? "ปีนหอคอยยิม" : "Gym tower", blurb: th ? "ปีน 9 ชั้น หลบกับดัก" : "Climb 9 floors." },
    blackjack: { tag: th ? "พอยต์ · 21 แต้ม" : "POINTS · BLACKJACK", title: th ? "แบล็คแจ็ค" : "Blackjack", blurb: th ? "สู้ดีลเลอร์ · 3:2" : "Vs dealer · 3:2" },
    coinflip: { tag: th ? "พอยต์ · หัวก้อย" : "POINTS · COIN FLIP", title: th ? "ทายหัวก้อย" : "Coin flip", blurb: th ? "โปเกบอลหรือดาว" : "Poké Ball or star." },
    baccarat: { tag: th ? "พอยต์ · บาคาร่า" : "POINTS · BACCARAT", title: th ? "บาคาร่า" : "Baccarat", blurb: th ? "ผู้เล่น vs เจ้ามือ" : "Player vs banker." },
    roulette: { tag: th ? "คาสิโน · รูเล็ต" : "CASINO · ROULETTE", title: th ? "รูเล็ต" : "Roulette", blurb: th ? "0–36 · 35:1" : "0–36 · 35:1" },
    sicbo: { tag: th ? "คาสิโน · สิกโบ" : "CASINO · SIC BO", title: th ? "สิกโบ" : "Sic Bo", blurb: th ? "ตองจ่าย 180:1" : "Triple 180:1" },
    updown: { tag: th ? "คาสิโน · เซเว่น" : "CASINO · 7 UP/DOWN", title: th ? "เซเว่น" : "7 Up Down", blurb: th ? "เซเว่นจ่าย 5.7×" : "Seven 5.7×" },
    pokdeng: { tag: th ? "คาสิโน · ป๊อกเด้ง" : "CASINO · POK DENG", title: th ? "ป๊อกเด้ง" : "Pok Deng", blurb: th ? "ป็อก 8/9 สูงสุด 15×" : "Pok 8/9 up to 15×" },
    videopoker: { tag: th ? "คาสิโน · โป๊กเกอร์" : "CASINO · VIDEO POKER", title: th ? "วิดีโอโป๊กเกอร์" : "Video Poker", blurb: th ? "รอยัล 250×" : "Royal 250×" },
    bingo: { tag: th ? "คาสิโน · บิงโก" : "CASINO · BINGO 75", title: th ? "บิงโก 75" : "Bingo 75", blurb: th ? "40 ลูก · 17×" : "40 balls · 17×" },
    fishing: { tag: th ? "คาสิโน · ยิงปลา" : "CASINO · FISH", title: th ? "ยิงปลา" : "Fish Hunter", blurb: th ? "8 ชนิด · 100×" : "8 species · 100×" },
    lootbox: { tag: th ? "พอยต์ · กล่องสุ่ม" : "POINTS · LOOTBOX", title: th ? "กล่องสุ่ม" : "Loot boxes", blurb: th ? "ยิ่งแรร์ยิ่งจ่ายเยอะ" : "Rarer pays more." },
    chicken: { tag: th ? "พอยต์ · ข้ามถนน" : "POINTS · CROSSING", title: th ? "ไก่ข้ามถนน" : "Chicken road", blurb: th ? "ถอนก่อนพลาด" : "Cash out before fail." },
    drill: { tag: th ? "แท่นเจาะ" : "RIG · DRILL", title: th ? "แท่นเจาะ" : "Drill Rig", blurb: th ? "เจาะให้ถึงเป้า" : "Reach the depth." },
    moles: { tag: th ? "ทุบตุ่น" : "MOLES", title: th ? "ทุบตุ่น" : "Whack-a-Mole", blurb: th ? "ทุบให้โดนตุ่น" : "Hit the mole." },
    dragontower: { tag: th ? "รังมังกร" : "DRAGON'S NEST", title: th ? "รังมังกร" : "Dragon's Nest", blurb: th ? "หลบกะโหลก" : "Dodge skulls." },
    snakes: { tag: th ? "งูบันได" : "SNAKES & LADDERS", title: th ? "งูบันได" : "Snakes & Ladders", blurb: th ? "หลบงู 5 ตา" : "Dodge snakes." },
    slide: { tag: th ? "รางเลื่อน" : "CAROUSEL", title: th ? "รางเลื่อน" : "Carousel", blurb: th ? "หยุดให้ตรงเป้า" : "Stop on target." },
    darts: { tag: th ? "ปาลูกดอก" : "DARTS", title: th ? "ปาลูกดอก" : "Darts", blurb: th ? "วัวกลางจ่ายสุด" : "Bull pays most." },
    bars: { tag: th ? "แท่งไม้" : "BAR GAUGE", title: th ? "แท่งไม้วัด" : "Bar Gauge", blurb: th ? "แท่งสูงจ่ายสูง" : "Higher pays more." },
    packs: { tag: th ? "ซองการ์ด" : "CARD PACKS", title: th ? "ซองการ์ด" : "Card Packs", blurb: th ? "5 ใบต่อซอง" : "5 cards a pack." },
    rps: { tag: th ? "เป่ายิ้งฉุบ" : "RPS CHAIN", title: th ? "เป่ายิ้งฉุบ" : "RPS Chain", blurb: th ? "ชนะต่อเนื่อง" : "Chain wins." },
    tome: { tag: th ? "คัมภีร์" : "HERBAL TOME", title: th ? "คัมภีร์สมุนไพร" : "Herbal Tome", blurb: th ? "ฟรีสปินคูณสาม" : "Free spins ×3" },
    fpc: { tag: th ? "คาสิโน · น้ำเต้า ปู ปลา" : "CASINO · FISH PRAWN CRAB", title: th ? "น้ำเต้า ปู ปลา" : "Fish–Prawn–Crab", blurb: th ? "ลูกเต๋าใต้ฝาทอง" : "Dice under brass." },
    hilothai: { tag: th ? "คาสิโน · ไฮโลไทย" : "CASINO · THAI HI-LO", title: th ? "ไฮโลไทย" : "Thai Hi-Lo", blurb: th ? "เสื่อสาน ถ้วยมะพร้าว" : "Rattan mat, coconut bowl." },
    shell: { tag: th ? "คาสิโน · ถ้วยสลับ" : "CASINO · SHELL SHUFFLE", title: th ? "ถ้วยสลับ" : "Shell Shuffle", blurb: th ? "หาลูกมุก 2.85×" : "Track the pearl · 2.85×" },
    craps: { tag: th ? "คาสิโน · แครปส์" : "CASINO · CRAPS", title: th ? "แครปส์" : "Craps", blurb: th ? "pass · field · แต้มเป้า" : "Pass, field, point." },
    penalty: { tag: th ? "คาสิโน · ยิงจุดโทษ" : "CASINO · PENALTY", title: th ? "ยิงจุดโทษ" : "Penalty Shootout", blurb: th ? "ห้าลูก ไต่ถึง 5.99×" : "Five shots · to 5.99×" },
  };
  const label = labels[game.id] ?? { tag: th ? "เกม" : "GAME", title: game.id, blurb: "" };

  return (
    <Link
      href={game.href}
      aria-label={label.title}
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-2xl border border-white/[0.07] bg-[#151a22] transition duration-200 hover:-translate-y-0.5 hover:border-[#33ff88]/30 hover:shadow-[0_26px_55px_-34px_rgba(51,255,136,0.55)]",
        className,
      )}
    >
      {/* image */}
      <div className="relative aspect-[16/10] overflow-hidden bg-[#10141b]">
        {game.image ? (
          <img
            src={game.image}
            alt=""
            className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]"
            loading="lazy"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-white/10">
            <Play className="h-8 w-8" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/5 to-transparent" />
        {/* tag removed — show only game name per request, no duplicate type */}
        {game.demoOnly && !(game.id === "aztec-gold" && goldPointsEnabled) && (
          <span className="absolute right-2 top-2 rounded-full bg-amber-500/90 px-2 py-0.5 text-[10px] font-black tracking-wider text-black">
            {th ? "ทดลอง" : "DEMO"}
          </span>
        )}
        {/* play overlay */}
        <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition bg-black/20 backdrop-blur-[1px]">
          <span className="bc-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-black">
            <Play className="h-3.5 w-3.5" /> Play
          </span>
        </div>
        {/* bottom title */}
        <div className="absolute inset-x-0 bottom-0 p-3">
          <h3 className="truncate text-sm font-extrabold text-white drop-shadow">{label.title}</h3>
          <p className="truncate text-[11px] text-white/60">{label.blurb}</p>
        </div>
      </div>
      {/* footer — only Play, no duplicate category */}
      <div className="flex items-center justify-end gap-2 border-t border-white/[0.06] bg-[#12161d] px-3 py-2.5">
        <span className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-bold text-white/70 transition group-hover:border-[#33ff88]/40 group-hover:bg-[#33ff88] group-hover:text-[#04150c]">
          Play <ArrowUpRight className="h-3 w-3" />
        </span>
      </div>
    </Link>
  );
}
