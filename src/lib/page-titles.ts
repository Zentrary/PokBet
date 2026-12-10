/**
 * One table for the browser-tab title of every route.
 *
 * The tab used to read "Crash | TCGBet" on game pages but "TCGBet | …" on the home page,
 * because the layout template appended the brand instead of prefixing it. The owner wants the
 * brand first everywhere, in the language currently selected — so the route → page-name table
 * lives here as a pure module and the client `PageTitleProvider` applies it.
 *
 * Kept dependency-free on purpose: it is unit-tested in Node and read on every navigation.
 */

export type TitleLang = "th" | "en";

export const BRAND = "TCGBet";

/** "TCGBet | Crash" — or just the brand when a route has no page name yet. */
export function formatPageTitle(page?: string | null): string {
  const name = (page ?? "").trim();
  return name ? `${BRAND} | ${name}` : BRAND;
}

type Rule = { pattern: RegExp; th: string; en: string };

/**
 * Ordered: the first match wins, so specific routes must come before their wildcards.
 * Dynamic entity pages (a pack, a loot box, a member, a game's settings) match here with a
 * neutral name and then override it with the real one through `usePageTitle`.
 */
const RULES: Rule[] = [
  { pattern: /^\/$/, th: "แพลตฟอร์มเปิดซองการ์ดออนไลน์", en: "Online card-pack platform" },

  { pattern: /^\/packs$/, th: "ซองการ์ดทั้งหมด", en: "All packs" },
  { pattern: /^\/packs\/not-found$/, th: "ไม่พบซองนี้", en: "Pack not found" },
  { pattern: /^\/packs\/[^/]+$/, th: "ซองการ์ด", en: "Pack" },

  { pattern: /^\/live$/, th: "เปิดล่าสุดทั้งระบบ", en: "Live pulls" },

  { pattern: /^\/lottery$/, th: "หวย", en: "Lottery" },

  { pattern: /^\/games$/, th: "เกมทั้งหมด", en: "Games" },
  { pattern: /^\/games\/upgrade$/, th: "ตีบวกการ์ด", en: "Card upgrade" },
  { pattern: /^\/games\/tradeup$/, th: "แลกขั้นการ์ด", en: "Card trade-up" },
  { pattern: /^\/games\/casebreak$/, th: "ทุบกองการ์ด", en: "Case break" },
  { pattern: /^\/games\/crash$/, th: "แครช", en: "Crash" },
  { pattern: /^\/games\/mines$/, th: "กับระเบิดการ์ด", en: "Card mines" },
  { pattern: /^\/games\/fantan$/, th: "ฟานถัน", en: "Fan Tan" },
  { pattern: /^\/games\/horseracing$/, th: "แข่งม้า", en: "Horse racing" },
  { pattern: /^\/games\/plinko$/, th: "พลิงโก้", en: "Plinko" },
  { pattern: /^\/games\/limbo$/, th: "ลิมโบ", en: "Limbo" },
  { pattern: /^\/games\/dice$/, th: "ไดซ์", en: "Dice" },
  { pattern: /^\/games\/wheel$/, th: "วงล้อแรร์", en: "Rarity wheel" },
  { pattern: /^\/games\/keno$/, th: "คีโน", en: "Keno" },
  { pattern: /^\/games\/coinflip$/, th: "ทายหัวก้อย", en: "Coin flip" },
  // 2026-12-13: five new casino tables.
  { pattern: /^\/games\/fpc$/, th: "น้ำเต้า ปู ปลา", en: "Fish–Prawn–Crab" },
  { pattern: /^\/games\/hilothai$/, th: "ไฮโลไทย", en: "Thai Hi-Lo" },
  { pattern: /^\/games\/shell$/, th: "ถ้วยสลับ", en: "Shell Shuffle" },
  { pattern: /^\/games\/craps$/, th: "แครปส์", en: "Craps" },
  { pattern: /^\/games\/penalty$/, th: "ยิงจุดโทษ", en: "Penalty Shootout" },
  { pattern: /^\/games\/hilo$/, th: "ไพ่สูง–ต่ำ", en: "Hi-Lo" },
  { pattern: /^\/games\/tower$/, th: "ปีนหอคอยยิม", en: "Gym tower" },
  { pattern: /^\/games\/chicken$/, th: "ไก่ข้ามถนน", en: "Chicken road" },
  { pattern: /^\/games\/blackjack$/, th: "แบล็คแจ็ค", en: "Blackjack" },
  { pattern: /^\/games\/baccarat$/, th: "บาคาร่า", en: "Baccarat" },
  // CHANGED: casino pack — roulette, Sic Bo, 7 Up 7 Down, Pok Deng, Video Poker, Bingo and Fish Hunter.
  { pattern: /^\/games\/roulette$/, th: "รูเล็ต", en: "Roulette" },
  { pattern: /^\/games\/sicbo$/, th: "สิกโบ", en: "Sic Bo" },
  { pattern: /^\/games\/updown$/, th: "เซเว่น อัป–ดาวน์", en: "7 Up 7 Down" },
  { pattern: /^\/games\/pokdeng$/, th: "ป๊อกเด้ง", en: "Pok Deng" },
  { pattern: /^\/games\/videopoker$/, th: "วิดีโอโป๊กเกอร์", en: "Video Poker" },
  { pattern: /^\/games\/bingo$/, th: "บิงโก 75", en: "Bingo 75" },
  { pattern: /^\/games\/fishing$/, th: "ยิงปลา", en: "Fish Hunter" },
  { pattern: /^\/games\/lootbox$/, th: "กล่องสุ่ม", en: "Loot boxes" },
  { pattern: /^\/games\/lootbox\/[^/]+$/, th: "กล่องสุ่ม", en: "Loot box" },
  // 2026-12-08: the ten Stake-style originals.
  { pattern: /^\/games\/drill$/, th: "แท่นเจาะ", en: "Drill Rig" },
  { pattern: /^\/games\/moles$/, th: "ทุบตุ่น", en: "Whack-a-Mole" },
  { pattern: /^\/games\/dragontower$/, th: "รังมังกร", en: "Dragon's Nest" },
  { pattern: /^\/games\/snakes$/, th: "งูบันไดกระดาน", en: "Snakes & Ladders" },
  { pattern: /^\/games\/slide$/, th: "รางเลื่อน", en: "Carousel" },
  { pattern: /^\/games\/darts$/, th: "ปาลูกดอก", en: "Darts" },
  { pattern: /^\/games\/bars$/, th: "แท่งไม้วัด", en: "Bar Gauge" },
  { pattern: /^\/games\/packs$/, th: "ซองการ์ด", en: "Card Packs" },
  { pattern: /^\/games\/rps$/, th: "เป่ายิ้งฉุบต่อเนื่อง", en: "RPS Chain" },
  { pattern: /^\/games\/aztec$/, th: "สมบัติแห่งแอซเทก · ระบบอิสระ", en: "Treasures of Aztec · Independent game" },
  { pattern: /^\/games\/solara$/, th: "วิหารสุริยัน", en: "Solara" },
  { pattern: /^\/games\/ayutthaya$/, th: "สมบัติอยุธยา", en: "Ayutthaya Gold" },
  { pattern: /^\/games\/mahjong$/, th: "มาจองสยาม", en: "Mahjong Siam" },
  { pattern: /^\/games\/pgsoft$/, th: "คลังเกมผู้ให้บริการ", en: "Provider Games" },
  { pattern: /^\/games\/tome$/, th: "คัมภีร์สมุนไพร", en: "Herbal Tome" },

  { pattern: /^\/leaderboard$/, th: "กระดานผู้นำ", en: "Leaderboard" },
  { pattern: /^\/help$/, th: "ศูนย์ช่วยเหลือ", en: "Help center" },
  { pattern: /^\/legal$/, th: "ข้อกำหนดและนโยบาย", en: "Terms & policies" },
  { pattern: /^\/status$/, th: "สถานะระบบ", en: "System status" },
  { pattern: /^\/login$/, th: "เข้าสู่ระบบ", en: "Sign in" },
  { pattern: /^\/register$/, th: "สมัครสมาชิก", en: "Create account" },

  { pattern: /^\/account$/, th: "บัญชีของฉัน", en: "My account" },
  { pattern: /^\/account\/game-guide$/, th: "คู่มือเกม", en: "Game guide" },
  { pattern: /^\/account\/game-guide\/[^/]+$/, th: "คู่มือเกม", en: "Game guide" },
  { pattern: /^\/account\/vault$/, th: "คลังการ์ด", en: "My vault" },
  { pattern: /^\/account\/history$/, th: "ประวัติการเล่น", en: "Play history" },
  { pattern: /^\/account\/pokedex$/, th: "ความคืบหน้าคอลเลกชัน", en: "Collection progress" },
  { pattern: /^\/account\/profile$/, th: "ข้อมูลส่วนตัว", en: "Profile" },
  { pattern: /^\/account\/shipping$/, th: "ที่อยู่จัดส่ง", en: "Shipping address" },
  { pattern: /^\/account\/topup$/, th: "เติมพอยต์", en: "Top up" },
  { pattern: /^\/account\/withdraw$/, th: "ถอนเงิน", en: "Withdraw" },

  { pattern: /^\/admin$/, th: "แดชบอร์ด", en: "Dashboard" },
  { pattern: /^\/admin\/topups$/, th: "อนุมัติการเติมเงิน", en: "Top-up approvals" },
  { pattern: /^\/admin\/withdrawals$/, th: "อนุมัติการถอนเงิน", en: "Withdrawals" },
  { pattern: /^\/admin\/packs$/, th: "จัดการซอง", en: "Packs" },
  { pattern: /^\/admin\/cards$/, th: "จัดการการ์ด", en: "Cards" },
  { pattern: /^\/admin\/rates$/, th: "เรตดรอป", en: "Drop rates" },
  { pattern: /^\/admin\/codes$/, th: "คูปอง", en: "Coupons" },
  { pattern: /^\/admin\/shipping$/, th: "จัดส่ง", en: "Fulfillment" },
  { pattern: /^\/admin\/users$/, th: "สมาชิก", en: "Members" },
  { pattern: /^\/admin\/users\/[^/]+$/, th: "สมาชิก", en: "Member" },
  { pattern: /^\/admin\/sync$/, th: "ซิงก์แค็ตตาล็อก", en: "Catalog sync" },
  { pattern: /^\/admin\/settings$/, th: "ตั้งค่าร้าน", en: "Store settings" },
  { pattern: /^\/admin\/games$/, th: "จัดการเกม", en: "Games" },
  { pattern: /^\/admin\/lottery$/, th: "ตั้งค่าหวย", en: "Lottery settings" },
  { pattern: /^\/admin\/games\/lootbox$/, th: "จัดการกล่องสุ่ม", en: "Loot box manager" },
  { pattern: /^\/admin\/games\/lootbox\/new$/, th: "สร้างกล่องใหม่", en: "New loot box" },
  { pattern: /^\/admin\/games\/lootbox\/[^/]+$/, th: "แก้ไขกล่องสุ่ม", en: "Edit loot box" },
  { pattern: /^\/admin\/games\/[^/]+$/, th: "ตั้งค่าเกม", en: "Game settings" },
];

/** Normalise a pathname: drop the query/hash, the trailing slash and any duplicate slashes. */
export function normalizePath(pathname: string): string {
  const path = (pathname || "/").split(/[?#]/)[0].replace(/\/{2,}/g, "/");
  if (path.length > 1) return path.replace(/\/+$/, "");
  return path || "/";
}

/** The page part of the tab title for a route, in the requested language. */
export function pageTitleFor(pathname: string, lang: TitleLang): string {
  const path = normalizePath(pathname);
  const hit = RULES.find((rule) => rule.pattern.test(path));
  return hit ? hit[lang] : lang === "th" ? "แพลตฟอร์มเปิดซองการ์ดออนไลน์" : "Online card-pack platform";
}

/** Convenience: the full tab title ("TCGBet | …") for a route and language. */
export function tabTitleFor(pathname: string, lang: TitleLang): string {
  return formatPageTitle(pageTitleFor(pathname, lang));
}
