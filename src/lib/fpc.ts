/**
 * น้ำเต้า ปู ปลา (Fish–Prawn–Crab).
 *
 * Three dice, six symbols, any combination of side bets. The settlement here is the exact same
 * arithmetic the `tcg_fpc_play` RPC runs, so demo mode and real mode can never disagree:
 *
 *   hits = how many of the three dice show the symbol
 *   return = stake × (1 + payPerDie × hits)          when hits ≥ 1
 *          + stake × tripleBonus                     when hits = 3
 *   nothing for hits = 0
 *
 * With the classic 1:1-per-die table the return is 92.12%; the defaults (1.06 per die + a 2× triple
 * bonus) lift it to ≈96.06%, which is where the rest of the casino pack sits. The operator can move
 * both knobs from Admin → Games, and `fpcRtp()` shows the resulting number in the paytable.
 */

export const FPC_SYMBOLS = [
  { id: "prawn", th: "กุ้ง", en: "Prawn", face: "🦐", hue: "#ff7a59" },
  { id: "crab", th: "ปู", en: "Crab", face: "🦀", hue: "#ff5d73" },
  { id: "fish", th: "ปลา", en: "Fish", face: "🐟", hue: "#4fc3f7" },
  { id: "rooster", th: "ไก่", en: "Rooster", face: "🐓", hue: "#ffb648" },
  { id: "gourd", th: "น้ำเต้า", en: "Gourd", face: "🥒", hue: "#8bd46b" },
  { id: "tiger", th: "เสือ", en: "Tiger", face: "🐯", hue: "#ffd166" },
] as const;

export type FpcSymbol = (typeof FPC_SYMBOLS)[number]["id"];
export type FpcBets = Partial<Record<FpcSymbol, number>>;

export type FpcConfig = {
  enabled: boolean;
  minBet: number;
  maxBet: number;
  payPerDie: number;
  tripleBonus: number;
};

export const DEFAULT_FPC_CONFIG: FpcConfig = {
  enabled: true,
  minBet: 10,
  maxBet: 50_000,
  payPerDie: 1.06,
  tripleBonus: 2,
};

export const fpcSymbol = (id: string) => FPC_SYMBOLS.find((s) => s.id === id);

export function fpcStake(bets: FpcBets): number {
  return FPC_SYMBOLS.reduce((sum, s) => sum + Math.max(0, Math.floor(bets[s.id] ?? 0)), 0);
}

export type FpcSettledRow = {
  symbol: FpcSymbol;
  stake: number;
  hits: number;
  won: boolean;
  payout: number;
};

export function settleFpc(dice: FpcSymbol[], bets: FpcBets, cfg: Pick<FpcConfig, "payPerDie" | "tripleBonus">) {
  const rows: FpcSettledRow[] = FPC_SYMBOLS.map((s) => {
    const stake = Math.max(0, Math.floor(bets[s.id] ?? 0));
    const hits = dice.filter((d) => d === s.id).length;
    let payout = 0;
    if (stake > 0 && hits > 0) {
      payout = Math.floor(stake * (1 + cfg.payPerDie * hits));
      if (hits === 3) payout += Math.floor(stake * cfg.tripleBonus);
    }
    return { symbol: s.id, stake, hits, won: payout > 0, payout };
  });
  const payout = rows.reduce((sum, r) => sum + r.payout, 0);
  const stake = rows.reduce((sum, r) => sum + r.stake, 0);
  return { rows, stake, payout, net: payout - stake };
}

/**
 * Exact return-to-player for one unit staked on a single symbol.
 * P(hits = 1,2,3) for one symbol across three fair dice.
 */
export function fpcRtp(cfg: Pick<FpcConfig, "payPerDie" | "tripleBonus">): number {
  const p1 = 3 * (1 / 6) * (5 / 6) ** 2;
  const p2 = 3 * (1 / 6) ** 2 * (5 / 6);
  const p3 = (1 / 6) ** 3;
  return p1 * (1 + cfg.payPerDie) + p2 * (1 + 2 * cfg.payPerDie) + p3 * (1 + 3 * cfg.payPerDie + cfg.tripleBonus);
}

/** What the dice tray promises, so the client can render the multiplier badge on each plaque. */
export function fpcPayoutLabel(cfg: Pick<FpcConfig, "payPerDie" | "tripleBonus">) {
  return {
    perDie: cfg.payPerDie,
    triple: cfg.payPerDie * 3 + cfg.tripleBonus,
  };
}
