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
 * the number of draws per day (and the purchase window), and every prize tier.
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
    key: "lottery_draws_per_day",
    label: ["ออกหวยกี่รอบต่อวัน", "Draws per day"],
    type: "number",
    min: 1,
    max: 24,
    step: 1,
    hint: [
      "1–24 รอบต่อวัน (เช่น 4 = ออกทุก 6 ชั่วโมง) — เวลาไทย",
      "1–24 draws per day (e.g. 4 = every 6 hours) — Bangkok time",
    ],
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
    label: ["รอบการออกหวยและหน้าต่างรับซื้อ", "Draws per day & purchase window"],
    keys: ["lottery_draws_per_day", "lottery_close_minutes"],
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
  lottery_draws_per_day: "4",
  lottery_close_minutes: "30",
  ...Object.fromEntries(PRIZE_DEFAULTS.map((v, i) => [`lottery_tier_${i + 1}`, String(v)])),
};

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
            <p className="text-[12px] text-white/40">{th ? "รอบออกหวย — ราคา — รางวัล" : "Schedule — price — prizes"}</p>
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
          const draws = Number(values.lottery_draws_per_day);
          if (!Number.isInteger(draws) || draws < 1 || draws > 24) {
            return {
              ok: false,
              message: ["จำนวนรอบต่อวันต้องเป็นจำนวนเต็ม 1–24", "Draws per day must be a whole number from 1 to 24."],
            };
          }
          if (clos >= 1440 / draws) {
            return { ok: false, message: ["เวลาปิดรับซื้อต้องน้อยกว่าระยะห่างระหว่างรอบ", "The close window must be shorter than the interval between draws."] };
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
          <div className="mt-6 grid gap-3 text-[12px] leading-relaxed text-white/45 sm:grid-cols-2">
            <div className="flex gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <Clock className="h-4 w-4 shrink-0 text-gold/80" />
              <span>
                {th
                  ? "เพื่อป้องกันรอบชนกัน ระบบจะไม่อนุญาตให้เปลี่ยนจำนวนรอบหากมีงวดวันนี้หรืออนาคต ต้องให้ผู้ดูแลวางแผนเปลี่ยนตารางอย่างปลอดภัย"
                  : "To prevent collisions, schedule changes are blocked while today’s or future draws exist. An operator must plan a safe schedule migration."}
              </span>
            </div>
            <div className="flex gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <Trophy className="h-4 w-4 shrink-0 text-gold/80" />
              <span>
                {th
                  ? "รางวัลถูกบันทึกไว้เมื่อสร้างงวด การแก้ค่าจะมีผลกับงวดที่สร้างหลังจากนั้น"
                  : "Prize amounts are captured when a draw is created; changes apply to subsequently created draws."}
              </span>
            </div>
          </div>
        }
      />
    </div>
  );
}
