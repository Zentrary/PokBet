/**
 * TCGBet หวย (lottery) — Thai-style system, self-drawn.
 *
 * Draws run N times per day (draws_per_day, default 4). For a given Bangkok
 * date the draws happen evenly spaced through the day: slot 0 at 00:00, slot
 * 1 at (24/N)·1 hours after midnight, and so on (N=4 → 00:00, 06:00, 12:00, 18:00).
 * Draws are keyed `YYYY-MM-DD-d{i}` where i is the slot index. The purchase
 * window closes `close_minutes` (default 30) before the draw. Tickets are
 * 6-digit sets bought for `lottery_price` points each, one slip per unique set
 * per draw per user. Draw numbers are generated at draw time (no government
 * feed) and stored in tcg_lottery_draws; the DB is the source of truth for the
 * draw itself — everything here is derived for display (countdown, labels,
 * prize strip) and never gates purchases.
 *
 * Config comes from `tcg_lottery_public_config()` — with `draws_per_day` and
 * `close_minutes` — and is passed down explicitly so this module stays pure
 * (no globals, no fetches).
 */

export const BKK = "Asia/Bangkok";

/** defaults — used until the DB config has loaded */
export const DEFAULT_CLOSE_MINUTES = 30;
export const MIN_DRAWS_PER_DAY = 1;
export const MAX_DRAWS_PER_DAY = 24;
export const DEFAULT_DRAWS_PER_DAY = 4;
export const DEFAULT_TIER_PRIZES = [6000000, 200000, 80000, 40000, 20000, 2000, 2000];

/** admin tier-prize ceiling — must cover the top tier (Thai 6,000,000). */
export const MAX_TIER_PRIZE = 12000000;

/** number of digits in a Thai slip */
export const DIGITS = 6;

/** the seven Thai draw tiers, highest prize first (labels/desc are static) */
export const PRIZE_TIER_DEFS: {
  tier: string;
  label: string;
  labelEn: string;
  desc: string;
  descEn: string;
}[] = [
  { tier: "1", label: "รางวัลที่หนึ่ง", labelEn: "First prize", desc: "6/6 exact", descEn: "6/6 exact" },
  { tier: "2", label: "รางวัลที่สอง", labelEn: "Second prize", desc: "5/6", descEn: "5/6" },
  { tier: "3", label: "รางวัลที่สาม", labelEn: "Third prize", desc: "4/6", descEn: "4/6" },
  { tier: "4", label: "รางวัลสามตัวหน้า", labelEn: "Three front", desc: "First 3", descEn: "First 3" },
  { tier: "5", label: "รางวัลสามตัวท้าย", labelEn: "Three back", desc: "Last 3", descEn: "Last 3" },
  { tier: "6", label: "รางวัลสองตัวหน้า", labelEn: "Two front", desc: "First 2", descEn: "First 2" },
  { tier: "7", label: "รางวัลสองตัวท้าย", labelEn: "Two back", desc: "Last 2", descEn: "Last 2" },
];

export type LotteryConfig = {
  enabled: boolean;
  price: number;
  closeMinutes: number;
  /** number of draws per day (1–24) */
  drawsPerDay: number;
  tiers: number[]; // 7 prize points, index 0 = tier 1
};

export const DEFAULT_CONFIG: LotteryConfig = {
  enabled: true,
  price: 80,
  closeMinutes: DEFAULT_CLOSE_MINUTES,
  drawsPerDay: DEFAULT_DRAWS_PER_DAY,
  tiers: DEFAULT_TIER_PRIZES,
};

export type Slot = string;

export type LotteryDraw = {
  key: string;
  draw_date: string;
  slot: Slot;
  draws_at: string;
  numbers: string[] | null;
  prize_tiers?: number[] | null;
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
  draw_at?: string | null;
  status: "active" | "settled";
  payout_points: number;
  wins: { payout?: number; tier?: string | null; matched?: number } | null;
  created_at: string;
  updated_at: string;
};

export type WindowState = "open" | "closing" | "closed" | "drawn";

export type PrizeTier = {
  tier: string;
  label: string;
  labelEn: string;
  desc: string;
  descEn: string;
  prize: number;
};

/* ---- canonical helpers -------------------------------------------------- */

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

export function clampDrawsPerDay(n: unknown, fallback: number = DEFAULT_DRAWS_PER_DAY): number {
  const v = Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.min(MAX_DRAWS_PER_DAY, Math.max(MIN_DRAWS_PER_DAY, Math.round(v)));
}

/** Slot index for a draw key (d{i} → i), or null when the key is malformed. */
export function roundIndex(key: string): number | null {
  const m = key.match(/^(\d{4}-\d{2}-\d{2})-d(\d{1,2})$/);
  if (!m) return null;
  return Number(m[2]);
}

/** Draw time for a slot index and Bangkok date — draws are evenly spaced within the day. */
export function drawSlotTime(date: string, i: number, drawsPerDay: number): Date | null {
  const n = clampDrawsPerDay(drawsPerDay);
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date)) return null;
  if (!Number.isInteger(i) || i < 0 || i >= n) return null;
  const start = new Date(`${date}T00:00:00+07:00`);
  if (Number.isNaN(start.getTime())) return null;
  return new Date(start.getTime() + (i * 86_400_000) / n);
}

/** Draws key for a given moment — the slot that is next up (DB-mirrored). */
export function nextDrawKey(d: Date, config: Pick<LotteryConfig, "drawsPerDay"> = DEFAULT_CONFIG): string {
  const n = clampDrawsPerDay(config.drawsPerDay);
  const date = bkkDate(d);
  for (let i = 0; i < n; i++) {
    const t = drawSlotTime(date, i, n);
    if (t && t.getTime() > d.getTime()) return `${date}-d${i}`;
  }
  // no more draws today — tomorrow's first
  const tomorrow = new Date(new Date(`${date}T00:00:00+07:00`).getTime() + 24 * 3600_000);
  return `${bkkDate(tomorrow)}-d0`;
}

/** Draws key for a given moment — kept for compatibility with older callers. */
export function keyFor(d: Date): string {
  return nextDrawKey(d);
}

/** draws time as a UTC Date for a draw key (config-aware). */
export function drawTimeFor(
  key: string,
  config: Pick<LotteryConfig, "drawsPerDay"> = DEFAULT_CONFIG,
): Date | null {
  const m = key.match(/^(\d{4}-\d{2}-\d{2})-d(\d{1,2})$/);
  if (!m) return null;
  const [, date, iRaw] = m;
  const i = Number(iRaw);
  return drawSlotTime(date, i, config.drawsPerDay);
}

/** The draw keys after `startKey`, walking forward in time (up to `count`). */
export function upcomingDrawKeys(startKey: string, count: number, config: Pick<LotteryConfig, "drawsPerDay"> = DEFAULT_CONFIG): string[] {
  const m = startKey.match(/^(\d{4}-\d{2}-\d{2})-d(\d{1,2})$/);
  if (!m) return [];
  const n = clampDrawsPerDay(config.drawsPerDay);
  const keys: string[] = [];
  const [year, month, day] = m[1].split("-").map(Number);
  let slot = Number(m[2]);
  let date = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  let cursor = new Date(new Date(`${date}T00:00:00+07:00`).getTime());
  // advance to the slot right after the current one
  slot += 1;
  if (slot >= n) {
    slot = 0;
    cursor = new Date(cursor.getTime() + 24 * 3600_000);
    date = bkkDate(cursor);
  }
  while (keys.length < count) {
    keys.push(`${date}-d${slot}`);
    slot += 1;
    if (slot >= n) {
      slot = 0;
      cursor = new Date(cursor.getTime() + 24 * 3600_000);
      date = bkkDate(cursor);
    }
  }
  return keys;
}

export function drawDateLabel(key: string, lang: "th" | "en", config: Pick<LotteryConfig, "drawsPerDay"> = DEFAULT_CONFIG, drawsAt?: string): string {
  const d = drawsAt ? new Date(drawsAt) : drawTimeFor(key, config);
  if (!d) return key;
  return new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-US", {
    timeZone: BKK,
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(d);
}


/**
 * Relative day label for a draw key: วันนี้ / วันพรุ่งนี้ / วันมะรืน (today /
 * tomorrow / day after tomorrow) — anything further out falls back to the
 * full date. `now` anchors the comparison (Bangkok timezone).
 */
export function relativeDayLabel(key: string, lang: "th" | "en", now: Date): string {
  const d = drawTimeFor(key);
  if (!d) return drawDateLabel(key, lang);
  const dateStr = key.slice(0, 10);
  const todayBkk = bkkDate(now);
  if (dateStr === todayBkk) return lang === "th" ? "วันนี้" : "Today";
  const tomorrow = new Date(new Date(`${todayBkk}T00:00:00+07:00`).getTime() + 24 * 3600_000);
  if (dateStr === bkkDate(tomorrow)) return lang === "th" ? "วันพรุ่งนี้" : "Tomorrow";
  const dayAfter = new Date(tomorrow.getTime() + 24 * 3600_000);
  if (dateStr === bkkDate(dayAfter)) return lang === "th" ? "วันมะรืน" : "Day after tomorrow";
  return drawDateLabel(key, lang);
}

export function drawTimeLabel(key: string, lang: "th" | "en", config: Pick<LotteryConfig, "drawsPerDay"> = DEFAULT_CONFIG, drawsAt?: string): string {
  const d = drawsAt ? new Date(drawsAt) : drawTimeFor(key, config);
  if (!d) return "";
  return new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-US", {
    timeZone: BKK,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

export function windowState(
  draw: LotteryDraw,
  now: Date,
  config: Pick<LotteryConfig, "closeMinutes"> = DEFAULT_CONFIG,
): WindowState {
  if (draw.status === "drawn") return "drawn";
  if (draw.status === "closed") return "closed";
  const t = new Date(draw.draws_at);
  const diff = t.getTime() - now.getTime();
  if (diff <= 0) return "closed";
  if (diff <= (config.closeMinutes ?? DEFAULT_CLOSE_MINUTES) * 60_000) return "closing";
  return "open";
}

export type SlipView = {
  digits: string[];
  windowState: WindowState;
  /** seconds remaining until draw (0 once drawn) */
  secLeft: number;
  draw: LotteryDraw;
};

export function viewOf(
  draw: LotteryDraw,
  now: Date,
  config: Pick<LotteryConfig, "closeMinutes"> = DEFAULT_CONFIG,
): SlipView {
  const state = windowState(draw, now, config);
  const t = new Date(draw.draws_at);
  const secLeft = Math.max(0, Math.floor((t.getTime() - now.getTime()) / 1000));
  return { digits: [], windowState: state, secLeft, draw };
}

/** Format remaining seconds as HH:MM:SS (or minutes:seconds). */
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

/** Prize tiers merged with the configured prizes (labels stay constant). */
export function prizeTiers(config: Pick<LotteryConfig, "tiers"> = DEFAULT_CONFIG): PrizeTier[] {
  const prizes = config?.tiers ?? DEFAULT_CONFIG.tiers;
  return PRIZE_TIER_DEFS.map((def, i) => ({
    ...def,
    prize: Number(prizes?.[i] ?? DEFAULT_TIER_PRIZES[i]),
  }));
}

/** Thai-friendly round chip text ("รอบที่ 1" / "Round 1"). */
export function slotText(slot: Slot | string, lang: "th" | "en"): string {
  const m = String(slot ?? "").match(/^d(\d{1,2})$/);
  if (!m) return "";
  const i = Number(m[1]);
  return lang === "th" ? `รอบที่ ${i + 1}` : `Round ${i + 1}`;
}

/** Clamp a raw value coming from tcg_settings into a valid LotteryConfig. */
export function configFromSettings(raw: {
  enabled?: unknown;
  price?: unknown;
  close_minutes?: unknown;
  draws_per_day?: unknown;
  tiers?: unknown;
}): LotteryConfig {
  const tiers = Array.isArray(raw.tiers) ? raw.tiers : DEFAULT_CONFIG.tiers;
  return {
    enabled: raw.enabled !== false && String(raw.enabled ?? "").toLowerCase() !== "0" && String(raw.enabled ?? "").toLowerCase() !== "false",
    price: clampInt(raw.price, 10, 100000, 80),
    closeMinutes: clampInt(raw.close_minutes, 1, 120, DEFAULT_CLOSE_MINUTES),
    drawsPerDay: clampDrawsPerDay(raw.draws_per_day, DEFAULT_DRAWS_PER_DAY),
    tiers: DEFAULT_TIER_PRIZES.map((fb, i) => clampNum(tiers[i], 0, MAX_TIER_PRIZE, fb)),
  };
}

function clampInt(n: unknown, min: number, max: number, fallback: number): number {
  const v = Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, Math.round(v)));
}

function clampNum(n: unknown, min: number, max: number, fallback: number): number {
  const v = Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, v));
}

/** Match a slip by its full/partial number, draw key, or ticket reference. */
export function ticketMatchesQuery(ticket: Pick<LotteryTicket, "numbers" | "draw_key" | "id">, query: string): boolean {
  const text = query.trim().toLowerCase();
  if (!text) return true;
  return ticket.numbers.join("").includes(text.replace(/\s+/g, "")) ||
    ticket.draw_key.toLowerCase().includes(text) || ticket.id.toLowerCase().includes(text);
}

/** Display-only tier check, matching the server's first-applicable tier order. */
export function matchLotteryTier(draw: string[], ticket: string[]): string | null {
  if (!validDigits(draw) || !validDigits(ticket)) return null;
  const matches = ticket.reduce((n, digit, i) => n + Number(digit === draw[i]), 0);
  if (matches >= 4) return String(7 - matches);
  if (ticket.slice(0, 3).join("") === draw.slice(0, 3).join("")) return "4";
  if (ticket.slice(3).join("") === draw.slice(3).join("")) return "5";
  if (ticket.slice(0, 2).join("") === draw.slice(0, 2).join("")) return "6";
  if (ticket.slice(4).join("") === draw.slice(4).join("")) return "7";
  return null;
}

/** Unbiased random digit selection for the optional manual picker. */
export function randomLotteryDigits(): string[] {
  const digits: string[] = [];
  const buffer = new Uint8Array(16);
  while (digits.length < DIGITS) {
    crypto.getRandomValues(buffer);
    for (const value of buffer) {
      if (value < 250) digits.push(String(value % 10));
      if (digits.length === DIGITS) break;
    }
  }
  return digits;
}
