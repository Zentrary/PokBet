/**
 * Mahjong Siam wallet validation — server only. Mirrors ayutthaya-wallet.ts.
 *
 * A paid round settles floor(bet × pay) where pay is the pre-generated session
 * multiplier (total-bet units, cascades + free spins included), scaled by the
 * admin payout_percent: admin can only scale the shipped paytable down.
 */
import {
  MAX_SESSION_MULTIPLIER,
  MAX_CASCADES,
  MAX_FREE_SPINS,
  ROWS_PER_REEL,
  SYMBOLS,
  BASE_LADDER,
  FREE_LADDER,
  COIN_SIZES,
  MAX_LEVEL,
  betTotal,
  type MahjongSession,
  type MahjongSpin,
  type MahjongStep,
} from "./mahjong";

export type MahjongWalletConfig = {
  revision: number;
  enabled: boolean;
  max_stake: number;
  payout_percent: number;
};

export type MahjongRequest = {
  idem: string;
  bet: number;
  revision: number;
  legal: boolean;
};

/** Every stake the bet wheel (coin × level × 20) can produce. */
export const MAHJONG_VALID_BETS: readonly number[] = (() => {
  const set = new Set<number>();
  for (const coin of COIN_SIZES) {
    for (let level = 1; level <= MAX_LEVEL; level += 1) {
      set.add(betTotal(coin, level));
    }
  }
  return [...set].sort((a, b) => a - b);
})();

export function parseMahjongConfig(value: unknown): MahjongWalletConfig {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("INVALID_CONFIG");
  const raw = value as Record<string, unknown>;
  const revision = typeof raw.revision === "number" ? raw.revision : 0;
  const enabled = raw.enabled === true;
  const max_stake = typeof raw.max_stake === "number" ? raw.max_stake : 1000;
  const payout_percent =
    typeof raw.payout_percent === "number" ? raw.payout_percent : 100;
  if (
    !Number.isInteger(revision) ||
    revision < 1 ||
    typeof raw.enabled !== "boolean" ||
    !MAHJONG_VALID_BETS.includes(max_stake) ||
    !Number.isInteger(payout_percent) ||
    payout_percent < 50 ||
    payout_percent > 100
  )
    throw new Error("INVALID_CONFIG");
  return { revision, enabled, max_stake, payout_percent };
}

export function parseMahjongRequest(value: unknown): MahjongRequest {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("INVALID_REQUEST");
  const raw = value as Record<string, unknown>;
  const idem = typeof raw.idem === "string" ? raw.idem : "";
  const bet = typeof raw.bet === "number" ? raw.bet : 0;
  const revision = typeof raw.revision === "number" ? raw.revision : 0;
  if (
    Object.keys(raw).some((k) => !["bet", "idem", "revision", "legal"].includes(k)) ||
    !/^[a-zA-Z0-9_-]{16,100}$/.test(idem) ||
    !MAHJONG_VALID_BETS.includes(bet) ||
    !Number.isSafeInteger(revision) ||
    revision < 1 ||
    (raw.legal !== undefined && raw.legal !== true)
  )
    throw new Error("INVALID_REQUEST");
  return { idem, bet, revision, legal: raw.legal === true };
}

const fixed = (value: number) => Number(value.toFixed(8));

/**
 * Scale a pre-generated session for the wallet (payout_percent ≤ 100).
 * Grids and gold frames are untouched; every pay value scales.
 */
export function mahjongWalletOutcome(
  session: MahjongSession,
  config: MahjongWalletConfig,
): MahjongSession {
  const scale = config.payout_percent / 100;
  const stepOut = (step: MahjongStep): MahjongStep => ({
    ...step,
    scatterPay: fixed(step.scatterPay * scale),
    basePay: fixed(step.basePay * scale),
    stepPay: fixed(step.stepPay * scale),
    wins: step.wins.map((w) => ({ ...w, pay: fixed(w.pay * scale) })),
  });
  const spinOut = (spin: MahjongSpin): MahjongSpin => ({
    ...spin,
    steps: spin.steps.map(stepOut),
    pay: fixed(spin.pay * scale),
  });
  return {
    spins: session.spins.map(spinOut),
    bonus: session.bonus,
    pay: fixed(session.pay * scale),
    capped: session.capped,
  };
}

const round6 = (value: number) => Math.round(value * 1e6) / 1e6;

function validStep(value: unknown, ladder: readonly number[]): boolean {
  if (!value || typeof value !== "object") return false;
  const step = value as Record<string, unknown>;
  if (!Array.isArray(step.grid) || step.grid.length !== 5) return false;
  for (let reel = 0; reel < 5; reel += 1) {
    const rows = ROWS_PER_REEL[reel];
    const cells = step.grid[reel];
    if (!Array.isArray(cells) || cells.length !== rows) return false;
    for (const cell of cells) {
      if (typeof cell !== "string" || !SYMBOLS.includes(cell as (typeof SYMBOLS)[number]))
        return false;
    }
  }
  if (!Array.isArray(step.gold) || step.gold.length !== 5) return false;
  for (let reel = 0; reel < 5; reel += 1) {
    const rows = ROWS_PER_REEL[reel];
    const flags = step.gold[reel];
    if (!Array.isArray(flags) || flags.length !== rows) return false;
    for (const flag of flags) if (typeof flag !== "boolean") return false;
  }
  if (!Array.isArray(step.goldToWild)) return false;
  for (const id of step.goldToWild) {
    if (!Number.isInteger(id) || id < 0 || id > 22) return false;
  }
  const basePay = step.basePay;
  const stepPay = step.stepPay;
  const mult = step.mult;
  if (typeof basePay !== "number" || !Number.isFinite(basePay) || basePay < 0 || basePay > 2000)
    return false;
  if (typeof stepPay !== "number" || !Number.isFinite(stepPay) || stepPay < 0 || stepPay > 2000)
    return false;
  if (typeof mult !== "number" || !ladder.includes(mult)) return false;
  if (Math.abs(round6(basePay * mult) - stepPay) > 0.01) return false;
  return true;
}

/** Structural gate before the settlement RPC sees a payload. */
export function validMahjongSession(value: unknown): value is MahjongSession {
  if (!value || typeof value !== "object") return false;
  const raw = value as Record<string, unknown>;
  if (!Array.isArray(raw.spins) || raw.spins.length < 1 || raw.spins.length > MAX_FREE_SPINS + 1)
    return false;
  if (typeof raw.pay !== "number" || !Number.isFinite(raw.pay) || raw.pay < 0 || raw.pay > MAX_SESSION_MULTIPLIER)
    return false;
  if (raw.bonus !== true && raw.bonus !== false) return false;
  if (raw.capped !== true && raw.capped !== false) return false;
  let total = 0;
  for (const entry of raw.spins) {
    if (!entry || typeof entry !== "object") return false;
    const spin = entry as Record<string, unknown>;
    const freeSpin = spin.freeSpin === true;
    const ladder = freeSpin ? FREE_LADDER : BASE_LADDER;
    if (!Array.isArray(spin.steps) || spin.steps.length < 1 || spin.steps.length > MAX_CASCADES)
      return false;
    let spinPay = 0;
    let sawEmpty = false;
    for (const step of spin.steps) {
      if (sawEmpty) return false; // nothing may follow a non-paying step
      if (!validStep(step, ladder)) return false;
      const s = step as Record<string, unknown>;
      spinPay += Number(s.stepPay);
      if (!Array.isArray((s as { wins?: unknown }).wins)) return false;
      if ((s.wins as unknown[]).length === 0) sawEmpty = true;
    }
    const scatterCount = Number(spin.scatterCount);
    const award = Number(spin.freeSpinsAwarded);
    if (!Number.isInteger(scatterCount) || scatterCount < 0 || scatterCount > 23) return false;
    if (!Number.isInteger(award) || award < 0 || award > 14) return false;
    if (!freeSpin && scatterCount >= 3 && award !== 10 + Math.min(2 * (scatterCount - 3), 4))
      return false;
    if ((!freeSpin && scatterCount < 3 && award !== 0)) return false;
    if (freeSpin && award !== 0) return false;
    const pay = spin.pay;
    if (typeof pay !== "number" || !Number.isFinite(pay) || pay < 0) return false;
    if (Math.abs(round6(spinPay) - pay) > 0.01) return false;
    total += pay;
  }
  return Math.abs(round6(total) - raw.pay) <= 0.01;
}
