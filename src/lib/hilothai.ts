/**
 * ไฮโลไทย (Thai Hi-Lo).
 *
 * The Thai board is a cousin of Sic Bo but pays the local way: ต่ำ/สูง (4–10 / 11–17, a triple loses),
 * คี่/คู่, a single number paid per die, a specific pair, any triple, a specific triple, and the full
 * sum table. The maths below is mirrored one-to-one by `tcg_hilothai_play`.
 */

export type HiLoThaiBetType =
  | "low"
  | "high"
  | "odd"
  | "even"
  | "single"
  | "pair"
  | "triple"
  | "anytriple"
  | "sum";

export type HiLoThaiBet = { type: HiLoThaiBetType; value?: number; points: number };

export type HiLoThaiPayouts = {
  lowHigh: number;
  oddEven: number;
  single1: number;
  single2: number;
  single3: number;
  pair: number;
  triple: number;
  anyTriple: number;
  /** total-return multipliers for sums 4..17, index = sum */
  sums: Record<number, number>;
};

export const DEFAULT_HILO_PAYOUTS: HiLoThaiPayouts = {
  lowHigh: 1,
  oddEven: 1,
  single1: 1,
  single2: 2,
  single3: 3,
  pair: 10,
  triple: 150,
  anyTriple: 30,
  sums: {
    4: 60, 5: 30, 6: 17, 7: 12, 8: 8, 9: 6, 10: 6,
    11: 6, 12: 6, 13: 8, 14: 12, 15: 17, 16: 30, 17: 60,
  },
};

export const DEFAULT_HILOTHAI_STAKE = { minBet: 10, maxBet: 50_000 };

export function betKey(bet: Pick<HiLoThaiBet, "type" | "value">): string {
  return bet.value === undefined ? bet.type : `${bet.type}:${bet.value}`;
}

export function parseBetKey(key: string): Pick<HiLoThaiBet, "type" | "value"> {
  const [type, value] = key.split(":");
  return { type: type as HiLoThaiBetType, value: value === undefined ? undefined : Number(value) };
}

export type SettledHiLoBet = HiLoThaiBet & { multiplier: number; won: boolean; payout: number };

/**
 * `multiplier` is the TOTAL return multiple (stake included), matching the server payload:
 * a 1:1 win returns 2× the stake.
 */
export function settleHiLoThai(
  dice: number[],
  bets: HiLoThaiBet[],
  payouts: HiLoThaiPayouts,
): { rows: SettledHiLoBet[]; stake: number; payout: number; sum: number; triple: boolean } {
  const sum = dice.reduce((a, b) => a + b, 0);
  const triple = dice[0] === dice[1] && dice[1] === dice[2];
  const counts = new Map<number, number>();
  for (const d of dice) counts.set(d, (counts.get(d) ?? 0) + 1);

  const rows = bets.map<SettledHiLoBet>((bet) => {
    const points = Math.max(0, Math.floor(bet.points));
    let win = false;
    let multiplier = 0;
    switch (bet.type) {
      case "low":
        win = !triple && sum >= 4 && sum <= 10;
        if (win) multiplier = 1 + payouts.lowHigh;
        break;
      case "high":
        win = !triple && sum >= 11 && sum <= 17;
        if (win) multiplier = 1 + payouts.lowHigh;
        break;
      case "odd":
        win = !triple && sum % 2 === 1;
        if (win) multiplier = 1 + payouts.oddEven;
        break;
      case "even":
        win = !triple && sum % 2 === 0;
        if (win) multiplier = 1 + payouts.oddEven;
        break;
      case "single": {
        const hits = counts.get(bet.value ?? 0) ?? 0;
        if (hits === 1) multiplier = 1 + payouts.single1;
        else if (hits === 2) multiplier = 1 + payouts.single2;
        else if (hits === 3) multiplier = 1 + payouts.single3;
        win = multiplier > 0;
        break;
      }
      case "pair": {
        const hits = counts.get(bet.value ?? 0) ?? 0;
        if (hits === 2) {
          win = true;
          multiplier = 1 + payouts.pair;
        }
        break;
      }
      case "triple":
        if (triple && dice[0] === bet.value) {
          win = true;
          multiplier = 1 + payouts.triple;
        }
        break;
      case "anytriple":
        if (triple) {
          win = true;
          multiplier = 1 + payouts.anyTriple;
        }
        break;
      case "sum": {
        const table = payouts.sums[bet.value ?? 0] ?? 0;
        if (sum === bet.value && table > 0) {
          win = true;
          multiplier = table;
        }
        break;
      }
    }
    return { ...bet, points, multiplier, won: win, payout: win ? Math.floor(points * multiplier) : 0 };
  });

  return {
    rows,
    sum,
    triple,
    stake: rows.reduce((s, r) => s + r.points, 0),
    payout: rows.reduce((s, r) => s + r.payout, 0),
  };
}

/** Exact RTP of the low/high paddle, for the paytable card. */
export function lowHighRtp(side: "low" | "high", payouts: HiLoThaiPayouts): number {
  // 216 outcomes, triples excluded (18 of them split 6 per side, but a triple never wins either side)
  let wins = 0;
  for (let a = 1; a <= 6; a += 1)
    for (let b = 1; b <= 6; b += 1)
      for (let c = 1; c <= 6; c += 1) {
        const sum = a + b + c;
        const triple = a === b && b === c;
        if (triple) continue;
        if (side === "low" && sum >= 4 && sum <= 10) wins += 1;
        if (side === "high" && sum >= 11 && sum <= 17) wins += 1;
      }
  return (wins / 216) * (1 + payouts.lowHigh);
}
