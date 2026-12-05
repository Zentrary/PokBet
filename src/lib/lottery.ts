/**
 * TCGBet หวย (lottery) — Thai-style system, self-drawn.
 *
 * Draws run every noon (12:00) and every midnight (00:00) Asia/Bangkok. The
 * purchase window closes 30 minutes before the draw. Tickets are 6-digit sets
 * bought for 100 points each, one slip per unique set per draw per user.
 * Draw numbers are generated at draw time (no government feed) and stored in
 * tcg_lottery_draws; the client never trusts its own clock for anything except
 * status labels — the DB decides.
 */

export const BKK = "Asia/Bangkok";
/** minutes before the draw at which purchases close */
export const CLOSE_MINUTES = 30;
/** number of digits in a Thai slip */
export const DIGITS = 6;

export type Slot = "noon" | "midnight";

export type LotteryDraw = {
  key: string;
  draw_date: string;
  slot: Slot;
  draws_at: string;
  numbers: string[] | null;
  status: "open" | "closed" | "drawn";
  created_at: string;
  updated_at: string;
};

export type LotteryTicket = {
  id: string;
  user_id: string;
  draw_key: string;
  numbers: string[];
  price_points: number;
  status: "active" | "settled";
  payout_points: number;
  wins: { payout?: number; tier?: string | null; matched?: number } | null;
  created_at: string;
  updated_at: string;
};

export type WindowState = "open" | "closing" | "closed" | "drawn";

/** 'YYYY-MM-DD' in Bangkok — the date used for the draw key. */
export function bkkDate(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: BKK,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

/** 'HH:MM:SS' clock parts (Bangkok). */
export function bkkClock(d: Date): { h: number; m: number; s: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: BKK,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(d);
  const [h, m, s] = parts.split(":").map(Number);
  return { h, m, s };
}

/** draws key for a given moment, e.g. '2026-12-05-noon'. */
export function keyFor(d: Date): string {
  const { h } = bkkClock(d);
  return `${bkkDate(d)}-${h >= 12 ? "midnight" : "noon"}`;
}

/** draws time as a UTC Date for a draw key. */
export function drawTimeFor(key: string): Date | null {
  const m = key.match(/^(\d{4}-\d{2}-\d{2})-(noon|midnight)$/);
  if (!m) return null;
  const [, date, slot] = m;
  const iso = slot === "noon" ? `${date}T12:00:00+07:00` : `${date}T00:00:00+07:00`;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function drawDateLabel(key: string, lang: "th" | "en"): string {
  const d = drawTimeFor(key);
  if (!d) return key;
  return new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-US", {
    timeZone: BKK,
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(d);
}

export function drawTimeLabel(key: string, lang: "th" | "en"): string {
  const d = drawTimeFor(key);
  if (!d) return "";
  return new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-US", {
    timeZone: BKK,
    hour: "2-digit",
    minute: "2-digit",
    hour12: lang === "th",
  }).format(d);
}

export function windowState(draw: LotteryDraw, now: Date = new Date()): WindowState {
  if (draw.status === "drawn") return "drawn";
  const t = new Date(draw.draws_at);
  const diff = t.getTime() - now.getTime();
  if (diff <= 0) return "closed";
  if (diff <= CLOSE_MINUTES * 60_000) return "closing";
  return "open";
}

export type SlipView = {
  digits: string[];
  windowState: WindowState;
  /** seconds remaining until draw (negative once drawn) */
  secLeft: number;
  draw: LotteryDraw;
};

/** A slip the user is holding/holding-to: digits, times, state. */
export function viewOf(draw: LotteryDraw, now: Date = new Date()): SlipView {
  const state = windowState(draw, now);
  const t = new Date(draw.draws_at);
  const secLeft = Math.max(0, Math.floor((t.getTime() - now.getTime()) / 1000));
  return { digits: [], windowState: state, secLeft, draw };
}

/** Format remaining seconds as HH:MM:SS (or minutes,seconds). */
export function formatCountdown(secLeft: number): string {
  const s = Math.max(0, Math.floor(secLeft));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  if (h <= 0) return `${String(m).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
}

/** Slip validity: 6 digits, each a single 0-9. */
export function validDigits(digits: string[]): boolean {
  return digits.length === DIGITS && digits.every((d) => /^[0-9]$/.test(d));
}

/** Prize tier catalogue (Thai order, highest prize first). */
export const PRIZE_TIERS: {
  tier: string;
  prize: number;
  label: string;
  labelEn: string;
  desc: string;
  descEn: string;
}[] = [
  { tier: "1", prize: 250000, label: "รางวัลที่หนึ่ง", labelEn: "First prize", desc: "เลข 6 ตัวตรง", descEn: "6/6 exact" },
  { tier: "2", prize: 30000, label: "รางวัลที่สอง", labelEn: "Second prize", desc: "ตรง 5 ตัว", descEn: "5/6" },
  { tier: "3", prize: 10000, label: "รางวัลที่สาม", labelEn: "Third prize", desc: "ตรง 4 ตัว", descEn: "4/6" },
  { tier: "4", prize: 1500, label: "รางวัลสามตัวหน้า", labelEn: "Three front", desc: "3 ตัวหน้าตรง", descEn: "First 3" },
  { tier: "5", prize: 1500, label: "รางวัลสามตัวท้าย", labelEn: "Three back", desc: "3 ตัวท้ายตรง", descEn: "Last 3" },
  { tier: "6", prize: 450, label: "รางวัลสองตัวหน้า", labelEn: "Two front", desc: "2 ตัวหน้าตรง", descEn: "First 2" },
  { tier: "7", prize: 450, label: "รางวัลสองตัวท้าย", labelEn: "Two back", desc: "2 ตัวท้ายตรง", descEn: "Last 2" },
];

/** Thai-friendly slot chip text. */
export function slotText(slot: Slot | string, lang: "th" | "en"): string {
  return slot === "noon"
    ? lang === "th" ? "กลางวัน" : "Noon"
    : lang === "th" ? "กลางคืน" : "Midnight";
}
