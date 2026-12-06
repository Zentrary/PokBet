"use client";

import Link from "next/link";
import { ArrowLeft, ArrowUpRight, Clock, Ticket, Trophy } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { SettingsForm, type SettingField } from "@/components/admin/settings-form";
import { usePageTitle } from "@/components/page-title";
import type { SettingSection } from "@/components/admin/settings-form";

/**
 * Admin → หวย settings.
 *
 * Separate category, kept ahead of the games index on purpose: หวย is its own
 * system, not just another game in the list. Manages the system toggle, price,
 * draw times, the purchase window and every prize tier.
 */
const PRIZE_DEFAULTS = [6000000, 200000, 80000, 40000, 20000, 2000, 2000];

/** tier-prize ceiling — must cover the top tier (Thai 6,000,000). */
const PRIZE_MAX = 12000000;

const LOTTERY_FIELDS: SettingField[] = [
  {
    key: "lottery_enabled",
    label: ["ระบบหวย", "Lottery system"],
    type: "toggle",
    options: [
      { value: "1", label: ["เปิดระบบ", "Enabled"] },
      { value: "0", label: ["ปิดระบบ", "Disabled"] },
    ],
  },
  {
    key: "lottery_price",
    label: ["ราคาต่อใบ (พอยต์)", "Price per slip (points)"],
    type: "number",
    min: 10,
    max: 100000,
    step: 10,
    hint: ["10–100,000 พอยต์", "10–100,000 points"],
  },
  {
    key: "lottery_draw_time_noon",
    label: ["ตั้งเวลาหวยออก — เที่ยง", "Noon draw time"],
    type: "time",
    hint: ["เวลาไทย (UTC+7) เช่น 12:00", "Bangkok time (UTC+7), e.g. 12:00"],
  },
  {
    key: "lottery_draw_time_midnight",
    label: ["ตั้งเวลาหวยออก — เที่ยงคืน", "Midnight draw time"],
    type: "time",
    hint: ["เวลาไทย (UTC+7) เช่น 00:00", "Bangkok time (UTC+7), e.g. 00:00"],
  },
  {
    key: "lottery_close_minutes",
    label: ["ปิดรับซื้อก่อนหวย (นาที)", "Close purchases (minutes before draw)"],
    type: "number",
    min: 1,
    max: 120,
    step: 5,
    hint: ["1–120 นาที ก่อนถึงเวลาออกหวย", "1–120 minutes before the draw"],
  },
  ...PRIZE_DEFAULTS.map((_, idx) => {
    const tier = idx + 1;
    const prizeDesc: [string, string][] = [
      ["รางวัลตรง 6 ตัว", "6/6 exact"],
      ["รางวัลตรง 5 ตัว", "5/6"],
      ["รางวัลตรง 4 ตัว", "4/6"],
      ["รางวัลตรง 3 ตัวหน้า", "First 3"],
      ["รางวัลตรง 3 ตัวท้าย", "Last 3"],
      ["รางวัลตรง 2 ตัวหน้า", "First 2"],
      ["รางวัลตรง 2 ตัวท้าย", "Last 2"],
    ];
    return {
      key: `lottery_tier_${tier}`,
      label: [`รางวัลที่ ${tier} — ${prizeDesc[idx][0]}`, `Tier ${tier} — ${prizeDesc[idx][1]}`] as [string, string],
      type: "number" as const,
      min: 0,
      max: PRIZE_MAX,
      step: 100,
      hint: [`0–${PRIZE_MAX.toLocaleString("th-TH")} พอยต์`, `0–${PRIZE_MAX.toLocaleString()} points`] as [string, string],
    };
  }),
];

const LOTTERY_SECTIONS: SettingSection[] = [
  {
    id: "system",
    label: ["ระบบและราคา", "System & price"],
    keys: ["lottery_enabled", "lottery_price"],
  },
  {
    id: "schedule",
    label: ["เวลาออกหวยและหน้าต่างรับซื้อ", "Draw times & purchase window"],
    keys: ["lottery_draw_time_noon", "lottery_draw_time_midnight", "lottery_close_minutes"],
  },
  {
    id: "prizes",
    label: ["รางวัลแต่ละระดับ", "Prize tiers"],
    keys: [
      "lottery_tier_1",
      "lottery_tier_2",
      "lottery_tier_3",
      "lottery_tier_4",
      "lottery_tier_5",
      "lottery_tier_6",
      "lottery_tier_7",
    ],
  },
];

const LOTTERY_DEFAULTS: Record<string, string> = {
  lottery_enabled: "1",
  lottery_price: "80",
  lottery_draw_time_noon: "12:00",
  lottery_draw_time_midnight: "00:00",
  lottery_close_minutes: "30",
  ...Object.fromEntries(PRIZE_DEFAULTS.map((v, i) => [`lottery_tier_${i + 1}`, String(v)])),
};

const TIME_RE = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

export default function AdminLotterySettings() {
  const { lang } = useI18n();
  const th = lang === "th";
  usePageTitle(th ? "ตั้งค่าหวย" : "Lottery");

  return (
    <div>
      <Link href="/admin/games" className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/55 transition hover:text-white">
        <ArrowLeft className="h-3.5 w-3.5" /> {th ? "เกมทั้งหมด" : "All games"}
      </Link>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-white/70">
            <Ticket className="h-5 w-5" />
          </span>
          <div>
            <h1 className="font-display text-xl font-extrabold">{th ? "หวย" : "Lottery"}</h1>
            <p className="text-[11px] text-white/40">{th ? "เวลาออก · ราคา · รางวัล" : "Schedule · price · prizes"}</p>
          </div>
        </div>
        <Link
          href="/lottery"
          className="inline-flex items-center gap-1.5 rounded-[10px] border border-white/10 px-3 py-2 text-xs font-semibold text-white/65 transition hover:bg-white/[0.06] hover:text-white"
        >
          <ArrowUpRight className="h-3.5 w-3.5" /> {th ? "เปิดหน้าหวย" : "Open lottery"}
        </Link>
      </div>

      <SettingsForm
        fields={LOTTERY_FIELDS}
        sections={LOTTERY_SECTIONS}
        defaults={LOTTERY_DEFAULTS}
        stickySave
        validate={(values) => {
          const price = Number(values.lottery_price);
          if (!Number.isInteger(price) || price < 10 || price > 100000) {
            return {
              ok: false,
              message: ["ราคาต่อใบต้องเป็นจำนวนเต็ม 10–100,000", "Price per slip must be a whole number from 10 to 100,000."],
            };
          }
          const clos = Number(values.lottery_close_minutes);
          if (!Number.isInteger(clos) || clos < 1 || clos > 120) {
            return {
              ok: false,
              message: ["หน้าต่างปิดรับซื้อต้องอยู่ที่ 1–120 นาที", "Close window must be 1–120 minutes."],
            };
          }
          if (!TIME_RE.test(String(values.lottery_draw_time_noon ?? ""))) {
            return { ok: false, message: ["เวลากลางวันต้องเป็น HH:MM (เช่น 12:00)", "Noon time must be HH:MM (e.g. 12:00)."] };
          }
          if (!TIME_RE.test(String(values.lottery_draw_time_midnight ?? ""))) {
            return {
              ok: false,
              message: ["เวลากลางคืนต้องเป็น HH:MM (เช่น 00:00)", "Midnight time must be HH:MM (e.g. 00:00)."],
            };
          }
          for (let i = 1; i <= 7; i++) {
            const v = Number(values[`lottery_tier_${i}`]);
            if (!Number.isFinite(v) || v < 0 || v > PRIZE_MAX) {
              return {
                ok: false,
                message: [`รางวัลที่ ${i} ต้องอยู่ระหว่าง 0–${PRIZE_MAX.toLocaleString("th-TH")}`, `Tier ${i} prize must be 0–${PRIZE_MAX.toLocaleString()}.`],
              };
            }
            if (v !== Math.floor(v)) {
              return { ok: false, message: [`รางวัลที่ ${i} ต้องเป็นจำนวนเต็ม`, `Tier ${i} prize must be a whole number.`] };
            }
          }
          return { ok: true };
        }}
        footer={
          <div className="mt-6 grid gap-3 text-[11px] leading-relaxed text-white/45 sm:grid-cols-2">
            <div className="flex gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <Clock className="h-4 w-4 shrink-0 text-gold/80" />
              <span>
                {th
                  ? "การตั้งเวลาหวยมีผลกับรอบที่เปิดรับซื้อใหม่เท่านั้น — รอบที่บันทึกไว้แล้ว (และผลลัพธ์ที่ออกไปแล้ว) จะยังคงเป็นไปตามช่วงเวลาเก่า"
                  : "Draw time changes apply to new purchases only — draws already recorded, and already-drawn results, keep their original times."}
              </span>
            </div>
            <div className="flex gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <Trophy className="h-4 w-4 shrink-0 text-gold/80" />
              <span>
                {th
                  ? "รางวัลแต่ละระดับจะถูกคำนวณใหม่อัตโนมัติเมื่อตอนรับรางวัล — ยังไม่ถูกคำนวณซ้ำกับถุงรางวัลเก่าที่รับไปแล้ว"
                  : "Tier prices are recalculated at claim time — tickets already claimed are not re-paid."}
              </span>
            </div>
          </div>
        }
      />
    </div>
  );
}
