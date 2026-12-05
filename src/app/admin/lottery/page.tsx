"use client";

import Link from "next/link";
import { ArrowLeft, ArrowUpRight, Ticket } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { SettingsForm, type SettingField } from "@/components/admin/settings-form";
import { usePageTitle } from "@/components/page-title";
import type { SettingSection } from "@/components/admin/settings-form";

/**
 * Admin → หวย settings (Round 90: split out of the Games settings, like the games
 * index does — หวย is its own section, not just another game in the list).
 */
const LOTTERY_KEYS = ["lottery_enabled", "lottery_price"];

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
];

const LOTTERY_SECTIONS: SettingSection[] = [
  { id: "lottery-main", label: ["", ""], keys: LOTTERY_KEYS },
];

const LOTTERY_DEFAULTS: Record<string, string> = { lottery_enabled: "1", lottery_price: "100" };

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
          <h1 className="font-display text-xl font-extrabold">{th ? "หวย" : "Lottery"}</h1>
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
          return { ok: true };
        }}
      />
    </div>
  );
}
