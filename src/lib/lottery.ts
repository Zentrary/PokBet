/**
 * TCGBet หวย (lottery) — Thai-style system, self-drawn.
 *
 * Draws run at Bangkok noon and Bangkok midnight (default 12:00 / 00:00),
 * configurable by admin in 12:00/00:00 style HH:MM strings. The purchase window
 * closes `lottery_close_minutes` (default 30) before the draw. Tickets are
 * 6-digit sets bought for `lottery_price` points each, one slip per unique set
 * per draw per user. Draw numbers are generated at draw time (no government
 * feed) and stored in tcg_lottery_draws; the DB is the source of truth for the
 * draw itself — everything here is derived for display (countdown, labels,
 * prize strip) and never gates purchases.
 *
 * Config comes from `tcg_lottery_public_config()` and is passed down explicitly
 * so this module stays pure (no globals, no fetches).
 */

export const BKK = "Asia/Bangkok";

/** defaults — used until the DB config has loaded */
export const DEFAULT_CLOSE_MINUTES = 30;
export const DEFAULT_NOON_TIME = "12:00";
export const DEFAULT_MIDNIGHT_TIME = "00:00";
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
  noonTime: string;
  midnightTime: string;
  tiers: number[]; // 7 prize points, index 0 = tier 1
};

export const DEFAULT_CONFIG: LotteryConfig = {
  enabled: true,
  price: 80,
  closeMinutes: DEFAULT_CLOSE_MINUTES,
  noonTime: DEFAULT_NOON_TIME,
  midnightTime: DEFAULT_MIDNIGHT_TIME,
  tiers: DEFAULT_TIER_PRIZES,
};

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

/** Next draw key (DB-mirrored): the earliest of today/tomorrow noon+midnight. */
export function nextDrawKey(d: Date, config: Pick<LotteryConfig, "noonTime" | "midnightTime"> = DEFAULT_CONFIG): string {
  const date = bkkDate(d);
  const noonToday = drawTimeFor(`${date}-noon`, config);
  const midToday = drawTimeFor(`${date}-midnight`, config);
  if (!noonToday || !midToday) return `${date}-noon`;
  const nextDay = new Date(new Date(`${date}T00:00:00+07:00`).getTime() + 24 * 3600_000);
  const nextDayStr = bkkDate(nextDay);
  const noonCandidate =
    noonToday.getTime() > d.getTime() ? `${date}-noon` : `${nextDayStr}-noon`;
  const midCandidate =
    midToday.getTime() > d.getTime() ? `${date}-midnight` : `${nextDayStr}-midnight`;
  const a = drawTimeFor(noonCandidate, config);
  const b = drawTimeFor(midCandidate, config);
  if (!a || !b) return noonCandidate;
  return a.getTime() <= b.getTime() ? noonCandidate : midCandidate;
}

/** Draws key for a given moment — kept for compatibility with older callers. */
export function keyFor(d: Date): string {
  return nextDrawKey(d);
}

/** draws time as a UTC Date for a draw key (config-aware). */
export function drawTimeFor(
  key: string,
  config: Pick<LotteryConfig, "noonTime" | "midnightTime"> = DEFAULT_CONFIG,
): Date | null {
  const m = key.match(/^(\d{4}-\d{2}-\d{2})-(noon|midnight)$/);
  if (!m) return null;
  const [, date, slot] = m;
  const t =
    slot === "noon"
      ? config.noonTime || DEFAULT_NOON_TIME
      : config.midnightTime || DEFAULT_MIDNIGHT_TIME;
  if (!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(t)) return null;
  const d = new Date(`${date}T${t}:00+07:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** The draw dates after `startKey`, alternating noon/midnight (up to `count`). */
export function upcomingDrawKeys(startKey: string, count: number): string[] {
  const m = startKey.match(/^(\d{4}-\d{2}-\d{2})-(noon|midnight)$/);
  if (!m) return [];
  const [, date, slot] = m;
  const day = new Date(`${date}T00:00:00+07:00`);
  const keys: string[] = [];
  let cursor = new Date(day.getTime());
  // the next slot after the current one, walking forward forever
  let curSlot: Slot = slot === "noon" ? "midnight" : "noon";
  while (keys.length < count) {
    keys.push(`${bkkDate(cursor)}-${curSlot}`);
    if (curSlot === "midnight") {
      cursor = new Date(cursor.getTime() + 24 * 3600_000);
      curSlot = "noon";
    } else {
      curSlot = "midnight";
    }
  }
  return keys;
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

export function windowState(
  draw: LotteryDraw,
  now: Date,
  config: Pick<LotteryConfig, "closeMinutes"> = DEFAULT_CONFIG,
): WindowState {
  if (draw.status === "drawn") return "drawn";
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

/** Thai-friendly slot chip text. */
export function slotText(slot: Slot | string, lang: "th" | "en"): string {
  return slot === "noon"
    ? lang === "th" ? "กลางวัน" : "Noon"
    : lang === "th" ? "กลางคืน" : "Midnight";
}

/** Clamp a raw value coming from tcg_settings into a valid LotteryConfig. */
export function configFromSettings(raw: {
  enabled?: unknown;
  price?: unknown;
  close_minutes?: unknown;
  noon_time?: unknown;
  midnight_time?: unknown;
  tiers?: unknown;
}): LotteryConfig {
  const tiers = Array.isArray(raw.tiers) ? raw.tiers : DEFAULT_CONFIG.tiers;
  return {
    enabled: raw.enabled !== false && String(raw.enabled ?? "").toLowerCase() !== "0" && String(raw.enabled ?? "").toLowerCase() !== "false",
    price: clampInt(raw.price, 10, 100000, 80),
    closeMinutes: clampInt(raw.close_minutes, 1, 120, DEFAULT_CLOSE_MINUTES),
    noonTime: normalizeTime(raw.noon_time, DEFAULT_NOON_TIME),
    midnightTime: normalizeTime(raw.midnight_time, DEFAULT_MIDNIGHT_TIME),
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

function normalizeTime(n: unknown, fallback: string): string {
  const s = String(n ?? "").trim();
  return /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(s) ? s : fallback;
}
