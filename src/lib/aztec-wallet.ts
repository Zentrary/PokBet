import { CAP, COINS, amount, generateSession, type Session } from "./aztec";

export type WalletConfig = {
  revision: number;
  enabled: boolean;
  max_stake: number;
  payout_percent: number;
  scatter_weight: number;
  gold_chance: number;
};
export type WalletRound = {
  id: string;
  at: string;
  bet: number;
  payout: number;
  balance: number;
  outcome: Session;
  config: WalletConfig;
};
export const WALLET_BETS = [
  ...new Set(
    COINS.flatMap((coin) =>
      Array.from({ length: 10 }, (_, n) => amount({ coin, level: n + 1 })),
    ),
  ).values(),
]
  .filter(Number.isInteger)
  .sort((a, b) => a - b);
export function parseWalletRequest(value: unknown): {
  bet: number;
  idem: string;
  legal: true;
  revision: number;
} {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("INVALID_REQUEST");
  const v = value as Record<string, unknown>;
  if (
    Object.keys(v).some(
      (k) => !["bet", "idem", "legal", "revision"].includes(k),
    ) ||
    typeof v.bet !== "number" ||
    !WALLET_BETS.includes(v.bet) ||
    typeof v.idem !== "string" ||
    !/^[a-zA-Z0-9_-]{16,100}$/.test(v.idem) ||
    (v.legal !== undefined && v.legal !== true) ||
    !Number.isSafeInteger(v.revision) ||
    Number(v.revision) < 1
  )
    throw new Error("INVALID_REQUEST");
  return {
    bet: v.bet,
    idem: v.idem,
    legal: true,
    revision: v.revision as number,
  };
}
export function parseWalletConfig(value: unknown): WalletConfig {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("CONFIG_UNAVAILABLE");
  const normalized = { ...value } as Record<string, unknown>;
  for (const key of [
    "revision",
    "max_stake",
    "payout_percent",
    "scatter_weight",
    "gold_chance",
  ])
    if (
      typeof normalized[key] === "string" &&
      /^\d+(\.\d+)?$/.test(normalized[key] as string)
    )
      normalized[key] = Number(normalized[key]);
  const c = normalized as unknown as WalletConfig;
  if (
    !c ||
    !Number.isSafeInteger(c.revision) ||
    c.revision < 1 ||
    typeof c.enabled !== "boolean" ||
    !Number.isInteger(c.max_stake) ||
    c.max_stake < 1 ||
    c.max_stake > 180 ||
    !Number.isInteger(c.payout_percent) ||
    c.payout_percent < 50 ||
    c.payout_percent > 100 ||
    !Number.isFinite(c.scatter_weight) ||
    c.scatter_weight < 0.5 ||
    c.scatter_weight > 3 ||
    !Number.isFinite(c.gold_chance) ||
    c.gold_chance < 0.01 ||
    c.gold_chance > 0.08
  )
    throw new Error("CONFIG_UNAVAILABLE");
  return c;
}
/** Scale the visible paytable awards too; never roll again to reach a target RTP. */
export function walletOutcome(
  config: WalletConfig,
  rng?: () => number,
  preview = false,
): Session {
  const result = generateSession(rng, preview, {
    scatterWeight: config.scatter_weight,
    goldChance: config.gold_chance,
  });
  // Base math is six decimals; percent scaling needs at most eight.
  // Remove binary multiplication tails before SQL numeric/floor settlement.
  const scaled = (n: number) =>
    Number(((n * config.payout_percent) / 100).toFixed(8));
  for (const spin of result.spins) {
    for (const step of spin.steps) {
      for (const win of step.wins) win.pay = scaled(win.pay);
      step.pay = scaled(step.pay);
    }
    spin.pay = scaled(spin.pay);
  }
  result.pay = Math.min(CAP, scaled(result.pay));
  return result;
}
