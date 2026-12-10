/**
 * Ayutthaya Gold wallet config and request validation — server only.
 * A paid round pays floor(bet × pay) where pay is the pre-generated session
 * multiplier, scaled by the admin payout_percent exactly like Solara: admin
 * can only scale the shipped paytable down, never inflate it.
 */
import {
  BETS,
  FEATURE_MULTIPLIER,
  MAX_SPINS,
  MAX_SESSION_MULTIPLIER,
  SYMBOLS,
  type AyutthayaSession,
  type AyutthayaSpin,
} from "./ayutthaya";

export type AyutthayaWalletConfig = {
  revision: number;
  enabled: boolean;
  max_stake: number;
  payout_percent: number;
};

export type AyutthayaRequest = {
  idem: string;
  bet: number;
  revision: number;
  legal: boolean;
};

export function parseAyutthayaConfig(value: unknown): AyutthayaWalletConfig {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("INVALID_CONFIG");
  const raw = value as Record<string, unknown>;
  const revision = typeof raw.revision === "number" ? raw.revision : 0;
  const enabled = raw.enabled === true;
  const max_stake = typeof raw.max_stake === "number" ? raw.max_stake : 500;
  const payout_percent =
    typeof raw.payout_percent === "number" ? raw.payout_percent : 100;
  if (
    !Number.isInteger(revision) ||
    revision < 1 ||
    typeof raw.enabled !== "boolean" ||
    !(BETS as readonly number[]).includes(max_stake) ||
    !Number.isInteger(payout_percent) ||
    payout_percent < 50 ||
    payout_percent > 100
  )
    throw new Error("INVALID_CONFIG");
  return { revision, enabled, max_stake, payout_percent };
}

export function parseAyutthayaRequest(value: unknown): AyutthayaRequest {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("INVALID_REQUEST");
  const raw = value as Record<string, unknown>;
  const idem = typeof raw.idem === "string" ? raw.idem : "";
  const bet = typeof raw.bet === "number" ? raw.bet : 0;
  const revision = typeof raw.revision === "number" ? raw.revision : 0;
  if (
    Object.keys(raw).some(
      (k) => !["bet", "idem", "revision", "legal"].includes(k),
    ) ||
    !/^[a-zA-Z0-9_-]{16,100}$/.test(idem) ||
    !(BETS as readonly number[]).includes(bet) ||
    !Number.isSafeInteger(revision) ||
    revision < 1 ||
    (raw.legal !== undefined && raw.legal !== true)
  )
    throw new Error("INVALID_REQUEST");
  return { idem, bet, revision, legal: raw.legal === true };
}

const fixed = (value: number) => Number(value.toFixed(8));

/**
 * Scale a pre-generated session for the wallet. Multipliers and pay values
 * scale with payout_percent to the eighth decimal; the demo path uses the raw
 * session unchanged. Structural invariants are re-checked before the rows ever
 * reach the settlement RPC.
 */
export function ayutthayaWalletOutcome(
  session: AyutthayaSession,
  config: AyutthayaWalletConfig,
): AyutthayaSession {
  const scale = config.payout_percent / 100;
  const spins: AyutthayaSpin[] = session.spins.map((spin) => ({
    grid: spin.grid,
    golden: spin.golden,
    goldenSymbol: spin.goldenSymbol,
    wins: spin.wins.map((win) => ({ ...win, pay: fixed(win.pay * scale) })),
    linePay: fixed(spin.linePay * scale),
    featureMult: spin.featureMult,
    pay: fixed(spin.pay * scale),
  }));
  return { spins, pay: fixed(session.pay * scale), capped: session.capped };
}

/** Structural gate before the settlement RPC sees a payload. */
export function validAyutthayaSession(value: unknown): value is AyutthayaSession {
  if (!value || typeof value !== "object") return false;
  const raw = value as Record<string, unknown>;
  if (!Array.isArray(raw.spins) || raw.spins.length < 1 || raw.spins.length > MAX_SPINS)
    return false;
  if (typeof raw.pay !== "number" || !Number.isFinite(raw.pay) || raw.pay < 0 || raw.pay > MAX_SESSION_MULTIPLIER)
    return false;
  let total = 0;
  for (const entry of raw.spins) {
    if (!entry || typeof entry !== "object") return false;
    const spin = entry as Record<string, unknown>;
    if (!Array.isArray(spin.grid) || spin.grid.length !== 3) return false;
    for (const reel of spin.grid) {
      if (!Array.isArray(reel) || reel.length !== 3) return false;
      for (const cell of reel) {
        if (typeof cell !== "string" || !SYMBOLS.includes(cell as (typeof SYMBOLS)[number]))
          return false;
      }
    }
    if (spin.golden !== true && spin.golden !== false) return false;
    if (spin.featureMult !== 1 && spin.featureMult !== FEATURE_MULTIPLIER) return false;
    if (spin.golden !== (spin.featureMult === FEATURE_MULTIPLIER)) return false;
    if (!Array.isArray(spin.wins)) return false;
    for (const entryWin of spin.wins) {
      const win = entryWin as Record<string, unknown>;
      if (typeof win.pay !== "number" || win.pay < 0 || win.pay > MAX_SESSION_MULTIPLIER)
        return false;
    }
    if (typeof spin.linePay !== "number" || spin.linePay < 0 || spin.linePay > MAX_SESSION_MULTIPLIER)
      return false;
    if (typeof spin.pay !== "number" || !Number.isFinite(spin.pay) || spin.pay < 0 || spin.pay > MAX_SESSION_MULTIPLIER)
      return false;
    total += spin.pay;
  }
  return Math.abs(total - (raw.pay as number)) < 0.001;
}
