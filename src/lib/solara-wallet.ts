import { BETS, generateSession, type SolaraSession } from "./solara";
export type SolaraWalletConfig = {
  revision: number;
  enabled: boolean;
  max_stake: number;
  payout_percent: number;
  scatter_weight: number;
  wild_weight: number;
};
export function parseSolaraConfig(value: unknown): SolaraWalletConfig {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("CONFIG_UNAVAILABLE");
  const normalized = { ...value } as Record<string, unknown>;
  for (const key of [
    "revision",
    "max_stake",
    "payout_percent",
    "scatter_weight",
    "wild_weight",
  ])
    if (
      typeof normalized[key] === "string" &&
      /^\d+(\.\d+)?$/.test(normalized[key] as string)
    )
      normalized[key] = Number(normalized[key]);
  const c = normalized as unknown as SolaraWalletConfig;
  if (
    !c ||
    !Number.isSafeInteger(c.revision) ||
    c.revision < 1 ||
    typeof c.enabled !== "boolean" ||
    !Number.isInteger(c.max_stake) ||
    c.max_stake < 10 ||
    c.max_stake > 500 ||
    !Number.isInteger(c.payout_percent) ||
    c.payout_percent < 50 ||
    c.payout_percent > 100 ||
    !Number.isFinite(c.scatter_weight) ||
    c.scatter_weight < 0.5 ||
    c.scatter_weight > 3 ||
    !Number.isFinite(c.wild_weight) ||
    c.wild_weight < 0.5 ||
    c.wild_weight > 3
  )
    throw new Error("CONFIG_UNAVAILABLE");
  return c;
}
export function parseSolaraRequest(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("INVALID_REQUEST");
  const v = value as Record<string, unknown>;
  if (
    Object.keys(v).some(
      (k) => !["bet", "idem", "revision", "legal"].includes(k),
    ) ||
    typeof v.bet !== "number" ||
    !(BETS as readonly number[]).includes(v.bet) ||
    typeof v.idem !== "string" ||
    !/^[a-zA-Z0-9_-]{16,100}$/.test(v.idem) ||
    !Number.isSafeInteger(v.revision) ||
    Number(v.revision) < 1 ||
    (v.legal !== undefined && v.legal !== true)
  )
    throw new Error("INVALID_REQUEST");
  return { bet: v.bet, idem: v.idem, revision: v.revision as number };
}
export function solaraWalletOutcome(
  config: SolaraWalletConfig,
  rng?: () => number,
  preview = false,
): SolaraSession {
  const outcome = generateSession(rng, preview, {
    scatterWeight: config.scatter_weight,
    wildWeight: config.wild_weight,
  });
  const scale = (n: number) =>
    Number(((n * config.payout_percent) / 100).toFixed(8));
  for (const spin of outcome.spins) {
    for (const step of spin.steps) {
      for (const win of step.wins) win.pay = scale(win.pay);
      step.pay = scale(step.pay);
    }
    spin.pay = scale(spin.pay);
  }
  outcome.pay = scale(outcome.pay);
  return outcome;
}
