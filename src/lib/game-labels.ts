/**
 * One source of truth for the display name of every lobby game.
 *
 * The lobby hero, the search filter and the tile all need the same string; keeping a copy in
 * each component is how "Dragon's Nest" ends up spelled three ways. Thai first, English second.
 */
const TITLES: Record<string, [th: string, en: string]> = {
  upgrade: ["ตีบวกการ์ด", "Card upgrade"],
  tradeup: ["แลกขั้นการ์ด", "Card trade-up"],
  casebreak: ["ทุบกองการ์ด", "Case break"],
  crash: ["แครช", "Crash"],
  mines: ["กับระเบิดการ์ด", "Card mines"],
  plinko: ["พลิงโก้", "Plinko"],
  limbo: ["ลิมโบ", "Limbo"],
  dice: ["ไดซ์", "Dice"],
  wheel: ["วงล้อแรร์", "Rarity wheel"],
  keno: ["คีโน", "Keno"],
  hilo: ["ไพ่สูง–ต่ำ", "Hi-Lo"],
  tower: ["ปีนหอคอยยิม", "Gym tower"],
  blackjack: ["แบล็คแจ็ค", "Blackjack"],
  coinflip: ["ทายหัวก้อย", "Coin flip"],
  baccarat: ["บาคาร่า", "Baccarat"],
  roulette: ["รูเล็ต", "Roulette"],
  sicbo: ["สิกโบ", "Sic Bo"],
  updown: ["เซเว่น", "7 Up Down"],
  pokdeng: ["ป๊อกเด้ง", "Pok Deng"],
  videopoker: ["วิดีโอโป๊กเกอร์", "Video Poker"],
  bingo: ["บิงโก 75", "Bingo 75"],
  fishing: ["ยิงปลา", "Fish Hunter"],
  chicken: ["ไก่ข้ามถนน", "Chicken Road"],
  drill: ["แท่นเจาะ", "Drill Rig"],
  moles: ["ทุบตุ่น", "Whack-a-Mole"],
  dragontower: ["รังมังกร", "Dragon's Nest"],
  snakes: ["กระดานงู", "Snakes & Ladders"],
  slide: ["รางเลื่อน", "Carousel"],
  darts: ["ปาลูกดอก", "Darts"],
  bars: ["แท่งไม้วัด", "Bar Gauge"],
  packs: ["ซองการ์ด", "Card Packs"],
  rps: ["เป่ายิ้งฉุบ", "RPS Chain"],
  tome: ["คัมภีร์สมุนไพร", "Herbal Tome"],
  fantan: ["กำถั่ว", "Fan Tan"],
  horseracing: ["แข่งม้า", "Horse race"],
  fpc: ["น้ำเต้า ปู ปลา", "Fish–Prawn–Crab"],
  hilothai: ["ไฮโลไทย", "Thai Hi-Lo"],
  shell: ["ถ้วยสลับ", "Shell Shuffle"],
  craps: ["แครปส์", "Craps"],
  penalty: ["ยิงจุดโทษ", "Penalty Shootout"],
};

export function gameTitle(id: string, th: boolean): string {
  const entry = TITLES[id];
  if (!entry) return id;
  return th ? entry[0] : entry[1];
}
