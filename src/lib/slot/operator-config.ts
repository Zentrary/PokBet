import {
  DEFAULT_CONFIG,
  MODEL_SCALE,
  SYMBOLS,
  type Config,
  type SymbolId,
} from "./types";
import { PAYTABLE } from "./model-defaults";

export type SlotTuning = {
  weights: number[];
  paytable: Record<SymbolId, [number, number, number]>;
  scale: { STANDARD: number; BONUS_BUY: number };
  maxWin: number;
  cascadeDepth: number;
  featureBuy: number;
  bonusBuy: number;
  superBuy: number;
  antePercent: number;
  doubleChancePercent: number;
  freeSpins: number;
  superSpins: number;
  maxFreeSpins: number;
  scatterPays: [number, number, number];
};
export type OperatorSettings = {
  minBet: number;
  maxBet: number;
  betStep: number;
  dailyLimit: number;
  rules: Config & { tuning: SlotTuning };
};
export type OperatorConfig = {
  revision: number;
  enabled: boolean;
  settings: OperatorSettings;
};
export const DEFAULT_TUNING: SlotTuning = {
  weights: [38, 24, 18, 12, 8, 5, 3, 1, 2, 4, 4],
  paytable: structuredClone(PAYTABLE) as SlotTuning["paytable"],
  scale: { ...MODEL_SCALE },
  maxWin: 25000,
  cascadeDepth: 6,
  featureBuy: 100,
  bonusBuy: 80,
  superBuy: 150,
  antePercent: 25,
  doubleChancePercent: 50,
  freeSpins: 10,
  superSpins: 8,
  maxFreeSpins: 50,
  scatterPays: [2, 5, 20],
};
export const DEFAULT_OPERATOR: OperatorConfig = {
  revision: 1,
  enabled: false,
  settings: {
    minBet: 1,
    maxBet: 1000,
    betStep: 1,
    dailyLimit: 300,
    rules: {
      ...structuredClone(DEFAULT_CONFIG),
      tuning: structuredClone(DEFAULT_TUNING),
    },
  },
};
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error("INVALID_CONFIG");
  return value as Record<string, unknown>;
}
function num(value: unknown, min: number, max: number, integer = true): number {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < min ||
    value > max ||
    (integer && !Number.isInteger(value))
  )
    throw Error("INVALID_CONFIG_RANGE");
  return value;
}
export function validateSettings(value: unknown): OperatorSettings {
  const s = record(value),
    r = record(s.rules),
    t = record(r.tuning),
    p = record(t.paytable),
    scale = record(t.scale);
  const minBet = num(s.minBet, 1, 1000),
    maxBet = num(s.maxBet, minBet, 1000),
    betStep = num(s.betStep, 1, 1000);
  if ((maxBet - minBet) % betStep !== 0)
    throw Error("BET_RANGE_MUST_MATCH_STEP");
  if (
    !["lines", "cluster", "megaways", "anywhere", "multiway", "dual"].includes(
      String(r.mode),
    ) ||
    !["STANDARD", "BONUS_BUY"].includes(String(r.variant)) ||
    !["low", "medium", "high"].includes(String(r.volatility)) ||
    typeof r.ante !== "boolean" ||
    r.force !== null
  )
    throw Error("INVALID_RULES");
  const enabled = r.enabled;
  if (
    !Array.isArray(enabled) ||
    enabled.length > 70 ||
    new Set(enabled).size !== enabled.length ||
    enabled.some((n) => !Number.isInteger(n) || n < 1 || n > 70)
  )
    throw Error("INVALID_FEATURES");
  if (!Array.isArray(t.weights) || t.weights.length !== 11)
    throw Error("INVALID_WEIGHTS");
  const paytable = {} as SlotTuning["paytable"];
  for (const symbol of SYMBOLS) {
    const row = p[symbol];
    if (!Array.isArray(row) || row.length !== 3)
      throw Error("INVALID_PAYTABLE");
    paytable[symbol] = row.map((n) => num(n, 0, 5000, false)) as [
      number,
      number,
      number,
    ];
    if (
      paytable[symbol][0] > paytable[symbol][1] ||
      paytable[symbol][1] > paytable[symbol][2]
    )
      throw Error("PAYTABLE_MUST_INCREASE");
    if (
      ["Sun", "Coin"].includes(symbol) &&
      paytable[symbol].some((n) => n !== 0)
    )
      throw Error("SPECIAL_SYMBOL_LINE_PAY_MUST_BE_ZERO");
  }
  const tuning: SlotTuning = {
    weights: t.weights.map((n) => num(n, 1, 100)),
    paytable,
    scale: {
      STANDARD: num(scale.STANDARD, 0.001, 5, false),
      BONUS_BUY: num(scale.BONUS_BUY, 0.001, 5, false),
    },
    maxWin: num(t.maxWin, 1, 25000),
    cascadeDepth: num(t.cascadeDepth, 1, 6),
    featureBuy: num(t.featureBuy, 1, 200),
    bonusBuy: num(t.bonusBuy, 1, 200),
    superBuy: num(t.superBuy, 1, 200),
    antePercent: num(t.antePercent, 0, 100),
    doubleChancePercent: num(t.doubleChancePercent, 0, 100),
    freeSpins: num(t.freeSpins, 1, 50),
    superSpins: num(t.superSpins, 1, 50),
    maxFreeSpins: num(t.maxFreeSpins, 1, 50),
    scatterPays: [] as unknown as [number, number, number],
  };
  if (tuning.maxFreeSpins < Math.max(tuning.freeSpins, tuning.superSpins))
    throw Error("FREE_SPIN_LIMIT_TOO_SMALL");
  if (!Array.isArray(t.scatterPays) || t.scatterPays.length !== 3)
    throw Error("INVALID_SCATTER_PAY");
  tuning.scatterPays = t.scatterPays.map((n) => num(n, 0, 100, false)) as [
    number,
    number,
    number,
  ];
  return {
    minBet,
    maxBet,
    betStep,
    dailyLimit: num(s.dailyLimit, 1, 10000),
    rules: {
      mode: r.mode as Config["mode"],
      variant: r.variant as Config["variant"],
      volatility: r.volatility as Config["volatility"],
      hitFrequency: num(r.hitFrequency, 5, 45),
      ante: r.ante,
      force: null,
      enabled: [...enabled],
      tuning,
    },
  };
}
export function parseOperator(value: unknown): OperatorConfig {
  const v = record(value);
  if (typeof v.enabled !== "boolean") throw Error("INVALID_ENABLED");
  return {
    revision: num(v.revision, 1, 2147483646),
    enabled: v.enabled,
    settings: validateSettings(v.settings),
  };
}
/** Every change needs fresh review of this exact revision; an old approval never floats forward. */
export function realRelease(
  config: OperatorConfig,
  env: Record<string, string | undefined> = process.env,
) {
  return (
    !config.settings.rules.enabled.some((id) => [24, 64].includes(id)) &&
    config.enabled &&
    env.AZTEC_GOLD_REAL_ENABLED === "true" &&
    env.AZTEC_GOLD_MATH_APPROVED === "true" &&
    env.AZTEC_GOLD_APPROVED_REVISION === String(config.revision) &&
    !!env.AZTEC_GOLD_SESSION_SECRET &&
    env.AZTEC_GOLD_SESSION_SECRET.length >= 32
  );
}
export const featureActive = (state: {
  bonus: unknown;
  freeSpins: number;
  respins: number;
}) => !!state.bonus || state.freeSpins > 0 || state.respins > 0;
export function checkOperatorBet(bet: number, settings: OperatorSettings) {
  if (
    !Number.isInteger(bet) ||
    bet < settings.minBet ||
    bet > settings.maxBet ||
    (bet - settings.minBet) % settings.betStep !== 0
  )
    throw Error("INVALID_BET");
}
