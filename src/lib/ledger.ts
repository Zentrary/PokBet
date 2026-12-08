import type { SupabaseClient } from "@supabase/supabase-js";

export type LedgerDirection = "debit" | "credit";
export type LedgerEntry = {
  txId: string;
  accountId: string;
  direction: LedgerDirection;
  amount: number;
  currency: "POINTS";
  refType: "bet" | "win" | "deposit" | "withdraw" | "bonus" | "rollback";
  refId: string;
};
export const HOUSE_POINTS_ACCOUNT_ID = "7394baba-a5e6-4c4f-9c43-8d45554cfa01";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** @param {number} amount Positive decimal amount. @returns {bigint} Exact safe six-decimal units; throws on invalid precision/range. */
export function ledgerMicros(amount: number): bigint {
  const scaled = Math.round(amount * 1_000_000);
  if (
    !Number.isFinite(amount) ||
    amount <= 0 ||
    !Number.isSafeInteger(scaled) ||
    Number(amount.toFixed(6)) !== amount
  )
    throw new Error("INVALID_LEDGER_AMOUNT");
  return BigInt(scaled);
}

/** @param {LedgerEntry[]} entries Two to four legs of one transaction. @returns {void} Throws before I/O on imbalance, duplicates or invalid fields. */
export function validateLedger(entries: LedgerEntry[]): void {
  if (entries.length < 2 || entries.length > 4)
    throw new Error("INVALID_LEDGER");
  const tx = entries[0].txId;
  const seen = new Set<string>();
  let balance = BigInt(0);
  for (const entry of entries) {
    if (
      !UUID.test(entry.txId) ||
      !UUID.test(entry.accountId) ||
      entry.txId !== tx ||
      entry.currency !== "POINTS" ||
      !["debit", "credit"].includes(entry.direction) ||
      !["bet", "win", "deposit", "withdraw", "bonus", "rollback"].includes(
        entry.refType,
      ) ||
      typeof entry.refId !== "string" ||
      entry.refId.length < 1 ||
      entry.refId.length > 256
    )
      throw new Error("INVALID_LEDGER");
    const key = `${entry.accountId}:${entry.direction}`;
    if (seen.has(key)) throw new Error("DUPLICATE_LEDGER_LEG");
    seen.add(key);
    const units = ledgerMicros(entry.amount);
    balance += entry.direction === "debit" ? units : -units;
  }
  if (balance !== BigInt(0)) throw new Error("UNBALANCED_LEDGER");
}

/** @param {{betId:string,userId:string,betAmount:number,winAmount:number}} params UUID round/user IDs and nonnegative six-decimal POINTS; bet must be positive. @returns {LedgerEntry[]} Balanced player/house stake and optional win legs. No wallet mutation. */
export function buildDoubleEntry(params: {
  betId: string;
  userId: string;
  betAmount: number;
  winAmount: number;
}): LedgerEntry[] {
  if (
    params.userId.toLowerCase() === HOUSE_POINTS_ACCOUNT_ID ||
    !Number.isFinite(params.winAmount) ||
    params.winAmount < 0
  )
    throw new Error("INVALID_LEDGER");
  const common = {
    txId: params.betId,
    currency: "POINTS" as const,
    refId: params.betId,
  };
  const entries: LedgerEntry[] = [
    {
      ...common,
      accountId: params.userId,
      direction: "debit",
      amount: params.betAmount,
      refType: "bet",
    },
    {
      ...common,
      accountId: HOUSE_POINTS_ACCOUNT_ID,
      direction: "credit",
      amount: params.betAmount,
      refType: "bet",
    },
  ];
  if (params.winAmount > 0)
    entries.push(
      {
        ...common,
        accountId: params.userId,
        direction: "credit",
        amount: params.winAmount,
        refType: "win",
      },
      {
        ...common,
        accountId: HOUSE_POINTS_ACCOUNT_ID,
        direction: "debit",
        amount: params.winAmount,
        refType: "win",
      },
    );
  validateLedger(entries);
  return entries;
}

/** @param {unknown} value RPC payload. @returns {boolean} Whether the payload is a plain record. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** @param {SupabaseClient} supabase Trusted server client. @param {LedgerEntry[]} entries Balanced legs. @returns {Promise<{ok:true}|{ok:false,error:string}>} One atomic PostgreSQL insert/replay. Validation throws before I/O; this does not transact unrelated HTTP calls or alter wallets. */
export async function postLedger(
  supabase: SupabaseClient,
  entries: LedgerEntry[],
): Promise<{ ok: true } | { ok: false; error: string }> {
  validateLedger(entries);
  const { data, error } = await supabase.rpc("tcg_post_ledger", {
    p_entries: entries,
  });
  const result: unknown = data;
  if (error) return { ok: false, error: error.message };
  if (!isRecord(result) || result.ok !== true)
    return { ok: false, error: "INVALID_LEDGER_RESPONSE" };
  return { ok: true };
}

export type WalletAdjustment =
  { ok: true; newVersion: number } | { ok: false; reason: "version_mismatch" };

/** @param {{supabase:SupabaseClient,userId:string,delta:number,expectedVersion:number}} params Whole POINTS and optimistic version. @returns {Promise<WalletAdjustment>} Atomically changes wallet+both journals, or reports a definite stale version; transport/eligibility errors throw and must NOT be blindly retried. */
export async function adjustWalletAtomic(params: {
  supabase: SupabaseClient;
  userId: string;
  delta: number;
  expectedVersion: number;
}): Promise<WalletAdjustment> {
  if (
    !UUID.test(params.userId) ||
    !Number.isSafeInteger(params.delta) ||
    !Number.isSafeInteger(params.expectedVersion) ||
    params.expectedVersion < 0
  )
    throw new Error("INVALID_WALLET_ADJUSTMENT");
  const { data, error } = await params.supabase.rpc(
    "tcg_adjust_wallet_atomic",
    {
      p_user_id: params.userId,
      p_delta: params.delta,
      p_expected_version: params.expectedVersion,
      p_ref_id: crypto.randomUUID(),
    },
  );
  if (error) throw new Error(error.message);
  const result: unknown = data;
  if (
    isRecord(result) &&
    result.ok === false &&
    result.reason === "version_mismatch"
  )
    return { ok: false, reason: "version_mismatch" };
  if (
    !isRecord(result) ||
    result.ok !== true ||
    !Number.isSafeInteger(result.newVersion) ||
    Number(result.newVersion) < 0
  )
    throw new Error("INVALID_WALLET_RESPONSE");
  return { ok: true, newVersion: Number(result.newVersion) };
}

/** @param {{supabase:SupabaseClient,userId:string,delta:number,readVersion:()=>Promise<number>,wait?:(ms:number)=>Promise<void>}} params Trusted version reader and optional test clock. @returns {Promise<WalletAdjustment>} Initial attempt plus at most three confirmed-conflict retries (50/100/200ms); unknown outcomes are never retried. */
export async function adjustWalletWithRetry(params: {
  supabase: SupabaseClient;
  userId: string;
  delta: number;
  readVersion: () => Promise<number>;
  wait?: (ms: number) => Promise<void>;
}): Promise<WalletAdjustment> {
  const wait =
    params.wait ??
    (async (ms: number) => {
      const { scheduler } = await import("node:timers/promises");
      await scheduler.wait(ms);
    });
  for (let retry = 0; retry <= 3; retry++) {
    const result = await adjustWalletAtomic({
      ...params,
      expectedVersion: await params.readVersion(),
    });
    if (result.ok || retry === 3) return result;
    await wait(50 * 2 ** retry);
  }
  throw new Error("UNREACHABLE_WALLET_RETRY");
}
