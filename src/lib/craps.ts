/**
 * แครปส์ (Craps).
 *
 * One hand = a come-out roll, and — if a point is established — as many rolls as it takes to repeat
 * the point or seven out. `tcg_craps_hand` runs the whole hand server-side and returns every roll, so
 * the table animation is a replay of a result that is already final.
 *
 * Bets that resolve on the come-out roll only (Field, Any 7, Any Craps, Yo, Aces, Twelve) are marked
 * as such in the UI; Pass / Don't Pass ride the whole hand.
 */

export type CrapsBetType = "pass" | "dontpass" | "field" | "any7" | "anycraps" | "yo" | "aces" | "twelve";

export type CrapsRoll = { a: number; b: number; sum: number; phase: "comeout" | "point" };
export type CrapsBets = Partial<Record<CrapsBetType, number>>;

export const CRAPS_BETS: {
  id: CrapsBetType;
  th: string;
  en: string;
  odds: string;
  singleRoll: boolean;
  hintTh: string;
  hintEn: string;
}[] = [
  { id: "pass", th: "ผ่าน (Pass)", en: "Pass line", odds: "1:1", singleRoll: false, hintTh: "7 หรือ 11 ออกก่อน = ชนะ", hintEn: "Win on 7 or 11, lose on 2/3/12" },
  { id: "dontpass", th: "ไม่ผ่าน", en: "Don't pass", odds: "1:1", singleRoll: false, hintTh: "แทงสวนเจ้ามือ · 12 เสมอ", hintEn: "Against the shooter · 12 pushes" },
  { id: "field", th: "ฟิลด์", en: "Field", odds: "2:1 · 3:1", singleRoll: true, hintTh: "2,3,4,9,10,11,12 ชนะ", hintEn: "2,3,4,9,10,11,12 win" },
  { id: "any7", th: "เจ็ดใดก็ได้", en: "Any 7", odds: "4:1", singleRoll: true, hintTh: "รวมได้ 7", hintEn: "Total is seven" },
  { id: "anycraps", th: "แครปส์ใดก็ได้", en: "Any craps", odds: "7:1", singleRoll: true, hintTh: "2, 3 หรือ 12", hintEn: "2, 3 or 12" },
  { id: "yo", th: "อีเลเว่น", en: "Yo (11)", odds: "15:1", singleRoll: true, hintTh: "รวมได้ 11", hintEn: "Total is eleven" },
  { id: "aces", th: "ดับเบิลหนึ่ง", en: "Aces (2)", odds: "30:1", singleRoll: true, hintTh: "1-1", hintEn: "Snake eyes" },
  { id: "twelve", th: "ดับเบิลหก", en: "Twelve (12)", odds: "30:1", singleRoll: true, hintTh: "6-6", hintEn: "Boxcars" },
];

export const CRAPS_RETURN: Record<CrapsBetType, number> = {
  pass: 2,
  dontpass: 2,
  field: 2,
  any7: 5,
  anycraps: 8,
  yo: 16,
  aces: 31,
  twelve: 31,
};

export type SettledCrapsBet = {
  id: CrapsBetType;
  stake: number;
  outcome: "win" | "lose" | "push";
  payout: number;
  reason: string;
};

export function crapsStake(bets: CrapsBets): number {
  return Object.values(bets).reduce((sum, n) => sum + Math.max(0, Math.floor(n ?? 0)), 0);
}

/**
 * Settle a complete hand. `rolls[0]` is the come-out; the rest are point rolls (empty when the
 * come-out decided the hand).
 */
export function settleCraps(
  rolls: CrapsRoll[],
  bets: CrapsBets,
): { rows: SettledCrapsBet[]; stake: number; payout: number; point: number | null; sevenOut: boolean } {
  const first = rolls[0];
  const point = first.sum === 7 || first.sum === 11 || [2, 3, 12].includes(first.sum) ? null : first.sum;
  const last = rolls[rolls.length - 1];
  const sevenOut = point !== null && last.sum === 7;
  const rows: SettledCrapsBet[] = [];

  const push = (id: CrapsBetType, stake: number, outcome: "win" | "lose" | "push", payout: number, reason: string) => {
    if (stake > 0) rows.push({ id, stake, outcome, payout, reason });
  };

  const s = (id: CrapsBetType) => Math.max(0, Math.floor(bets[id] ?? 0));

  // ── Pass line ───────────────────────────────────────────────────────────
  if (s("pass")) {
    if (first.sum === 7 || first.sum === 11) push("pass", s("pass"), "win", s("pass") * CRAPS_RETURN.pass, "come-out 7/11");
    else if ([2, 3, 12].includes(first.sum)) push("pass", s("pass"), "lose", 0, "come-out craps");
    else if (last.sum === point && point !== null) push("pass", s("pass"), "win", s("pass") * CRAPS_RETURN.pass, `point ${point} made`);
    else push("pass", s("pass"), "lose", 0, "seven-out");
  }

  // ── Don't pass ──────────────────────────────────────────────────────────
  if (s("dontpass")) {
    if (first.sum === 12) push("dontpass", s("dontpass"), "push", s("dontpass"), "twelve pushes");
    else if (first.sum === 2 || first.sum === 3) push("dontpass", s("dontpass"), "win", s("dontpass") * CRAPS_RETURN.dontpass, "come-out craps");
    else if (first.sum === 7 || first.sum === 11) push("dontpass", s("dontpass"), "lose", 0, "come-out natural");
    else if (last.sum === 7) push("dontpass", s("dontpass"), "win", s("dontpass") * CRAPS_RETURN.dontpass, "seven-out");
    else push("dontpass", s("dontpass"), "lose", 0, `point ${point} made`);
  }

  // ── Single-roll bets resolve on the come-out ────────────────────────────
  const comeOut = first.sum;
  if (s("field")) {
    if ([2, 12].includes(comeOut)) push("field", s("field"), "win", s("field") * 3, `field ${comeOut}`);
    else if ([3, 4, 9, 10, 11].includes(comeOut)) push("field", s("field"), "win", s("field") * CRAPS_RETURN.field, `field ${comeOut}`);
    else push("field", s("field"), "lose", 0, "field miss");
  }
  if (s("any7")) push("any7", s("any7"), comeOut === 7 ? "win" : "lose", comeOut === 7 ? s("any7") * CRAPS_RETURN.any7 : 0, "any seven");
  if (s("anycraps")) push("anycraps", s("anycraps"), [2, 3, 12].includes(comeOut) ? "win" : "lose", [2, 3, 12].includes(comeOut) ? s("anycraps") * CRAPS_RETURN.anycraps : 0, "any craps");
  if (s("yo")) push("yo", s("yo"), comeOut === 11 ? "win" : "lose", comeOut === 11 ? s("yo") * CRAPS_RETURN.yo : 0, "yo eleven");
  if (s("aces")) push("aces", s("aces"), comeOut === 2 ? "win" : "lose", comeOut === 2 ? s("aces") * CRAPS_RETURN.aces : 0, "aces");
  if (s("twelve")) push("twelve", s("twelve"), comeOut === 12 ? "win" : "lose", comeOut === 12 ? s("twelve") * CRAPS_RETURN.twelve : 0, "twelve");

  const stake = rows.reduce((sum, r) => sum + r.stake, 0);
  const payout = rows.reduce((sum, r) => sum + r.payout, 0);
  return { rows, stake, payout, point, sevenOut };
}

/** Demo-mode hand: roll the come-out, then chase the point like the server does. */
export function simulateHand(rand: () => number, maxRolls = 60): { rolls: CrapsRoll[]; point: number | null } {
  const roll = (phase: CrapsRoll["phase"]): CrapsRoll => {
    const a = 1 + Math.floor(rand() * 6);
    const b = 1 + Math.floor(rand() * 6);
    return { a, b, sum: a + b, phase };
  };
  const first = roll("comeout");
  const rolls: CrapsRoll[] = [first];
  if (first.sum === 7 || first.sum === 11 || [2, 3, 12].includes(first.sum)) return { rolls, point: null };
  const point = first.sum;
  for (let i = 0; i < maxRolls; i += 1) {
    const next = roll("point");
    rolls.push(next);
    if (next.sum === point || next.sum === 7) break;
  }
  return { rolls, point };
}
