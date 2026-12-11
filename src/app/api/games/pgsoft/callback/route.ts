import { getSupabaseAdmin } from "@/lib/supabase-admin";
import {
  providerError,
  providerOk,
  readPgsoftBody,
  verifyProviderCredentials,
} from "@/lib/pgsoft/server";
import type { PgsoftAction } from "@/lib/pgsoft/types";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { "Cache-Control": "no-store" } });

const KNOWN: Record<string, number> = {
  GAME_DISABLED: 2002,
  INVALID_BET: 2003,
  INSUFFICIENT_POINTS: 2001,
  DAILY_LIMIT_REACHED: 2004,
  ACCOUNT_INELIGIBLE: 2005,
  ROLLBACK_CONFLICT: 2006,
  DEBIT_REVERSED: 2007,
  INVALID_REQUEST: 1003,
};

const alias = (body: Record<string, string>, ...names: string[]) => {
  for (const name of names) if (body[name]) return body[name];
  return "";
};

/**
 * POST /api/games/pgsoft/callback — the seamless-wallet endpoints the provider
 * calls in real time: get_balance, debit, credit, rollback. Every action is
 * idempotent on the provider transaction id. The shared provider credentials
 * and an open, unexpired real-play session are both required for every action.
 */
export async function POST(request: Request) {
  let body: Record<string, string>;
  try {
    body = await readPgsoftBody(request);
  } catch (error) {
    const tooLarge = error instanceof Error && error.message === "TOO_LARGE";
    return json(
      providerError(1003, tooLarge ? "REQUEST_TOO_LARGE" : "INVALID_REQUEST"),
      tooLarge ? 413 : 400,
    );
  }
  const rawAction = alias(body, "action", "method", "type").toLowerCase();
  const action = (
    {
      balance: "get_balance",
      get_balance: "get_balance",
      getbalance: "get_balance",
      debit: "debit",
      bet: "debit",
      credit: "credit",
      win: "credit",
      rollback: "rollback",
      refund: "rollback",
    } as Record<string, PgsoftAction>
  )[rawAction];
  if (!action) return json(providerError(1003, "INVALID_ACTION"), 400);

  // Player-visible session tokens are not wallet authorization. Require both
  // provider credentials and the documented session GUID for every wallet read
  // or mutation; a free-form player_id must never select a wallet on its own.
  if (!verifyProviderCredentials(body))
    return json(providerError(1001, "INVALID_CREDENTIALS"), 401);
  const sessionToken = alias(
    body,
    "operator_player_session",
    "session",
    "ops",
    "token",
  );
  if (!sessionToken) return json(providerError(1003, "INVALID_REQUEST"), 400);

  let db;
  try {
    db = getSupabaseAdmin();
  } catch {
    return json(providerError(1004, "WALLET_UNAVAILABLE"), 500);
  }
  const { data, error } = await db
    .from("tcg_pgsoft_sessions")
    .select("user_id,mode,status,expires_at")
    .eq("player_session", sessionToken)
    .maybeSingle();
  if (error) return json(providerError(1004, "SESSION_LOOKUP_FAILED"), 500);
  const row = data as
    | { user_id: string; mode: string; status: string; expires_at: string }
    | null;
  if (
    !row ||
    row.mode !== "real" ||
    row.status !== "open" ||
    new Date(row.expires_at) < new Date()
  ) {
    return json(providerError(1002, "SESSION_NOT_FOUND"), 200);
  }
  const uid = row.user_id;

  const round = alias(body, "round_id", "round", "roundId");
  const txn = alias(body, "txn_id", "transaction_id", "transactionId", "txn");
  const amountRaw = alias(body, "amount", "bet", "win", "payout");

  try {
    if (action === "get_balance") {
      const result = await db.rpc("tcg_pgsoft_balance", { p_uid: uid });
      if (result.error) throw new Error(result.error.message);
      return json(providerOk(result.data as Record<string, unknown>));
    }
    if (action === "debit") {
      const amount = Number(amountRaw);
      if (!round || !txn || !Number.isSafeInteger(amount) || amount <= 0)
        return json(providerError(1003, "INVALID_REQUEST"), 400);
      const result = await db.rpc("tcg_pgsoft_debit", {
        p_uid: uid,
        p_game: alias(body, "game_id", "game") || "pgsoft",
        p_round: round,
        p_txn: txn,
        p_bet: amount,
        p_session: sessionToken || null,
      });
      if (result.error) throw new Error(result.error.message);
      return json(providerOk(result.data as Record<string, unknown>));
    }
    if (action === "credit") {
      const amount = Number(amountRaw || "0");
      if (!round || !txn || !Number.isSafeInteger(amount) || amount < 0)
        return json(providerError(1003, "INVALID_REQUEST"), 400);
      const result = await db.rpc("tcg_pgsoft_credit", {
        p_uid: uid,
        p_round: round,
        p_txn: txn,
        p_payout: amount,
      });
      if (result.error) throw new Error(result.error.message);
      return json(providerOk(result.data as Record<string, unknown>));
    }
    const txnRef = alias(body, "txn_ref", "original_txn", "originalTxn", "ref");
    if (!round || !txn || !txnRef)
      return json(providerError(1003, "INVALID_REQUEST"), 400);
    const result = await db.rpc("tcg_pgsoft_rollback", {
      p_uid: uid,
      p_round: round,
      p_txn_ref: txnRef,
      p_txn: txn,
    });
    if (result.error) throw new Error(result.error.message);
    return json(providerOk(result.data as Record<string, unknown>));
  } catch (error) {
    const code = error instanceof Error ? error.message : "unknown";
    const mapped = KNOWN[code];
    if (mapped) return json(providerError(mapped, code), 200);
    console.error("pgsoft wallet callback failed", {
      action,
      code,
    });
    return json(providerError(1004, "WALLET_UNAVAILABLE"), 500);
  }
}
