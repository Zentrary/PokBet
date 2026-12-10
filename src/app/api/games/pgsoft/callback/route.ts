import { getSupabaseAdmin } from "@/lib/supabase-admin";
import {
  providerError,
  providerOk,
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

async function readBody(request: Request): Promise<Record<string, string>> {
  const type = request.headers.get("content-type") ?? "";
  const text = await request.text();
  if (text.length > 8192) throw new Error("TOO_LARGE");
  if (type.includes("application/json")) {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    return Object.fromEntries(
      Object.entries(parsed).map(([k, v]) => [k, String(v)]),
    );
  }
  return Object.fromEntries(new URLSearchParams(text));
}

const alias = (body: Record<string, string>, ...names: string[]) => {
  for (const name of names) if (body[name]) return body[name];
  return "";
};

/**
 * POST /api/games/pgsoft/callback — the seamless-wallet endpoints the provider
 * calls in real time: get_balance, debit, credit, rollback. Every action is
 * idempotent on the provider transaction id (replays return the stored result,
 * a rollback for an unseen bet records a tombstone). Live calls carry the
 * shared operator_token/secret_key; the sandbox client authenticates with its
 * session token and is confined to sandbox mode.
 */
export async function POST(request: Request) {
  let body: Record<string, string>;
  try {
    body = await readBody(request);
  } catch {
    return json(providerError(1003, "INVALID_REQUEST"), 400);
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

  // Resolve the player: session token first (documented `operator_player_session`),
  // then the operator player id the provider echoes back.
  const sessionToken = alias(
    body,
    "operator_player_session",
    "session",
    "ops",
    "token",
  );
  if (!sessionToken && !verifyProviderCredentials(body))
    return json(providerError(1001, "INVALID_CREDENTIALS"), 401);
  let db;
  try {
    db = getSupabaseAdmin();
  } catch {
    return json(providerError(1004, "WALLET_UNAVAILABLE"), 500);
  }
  let uid = "";
  if (sessionToken) {
    const { data, error } = await db
      .from("tcg_pgsoft_sessions")
      .select("user_id,mode,status,expires_at")
      .eq("player_session", sessionToken)
      .maybeSingle();
    if (error) return json(providerError(1004, "SESSION_LOOKUP_FAILED"), 500);
    const row = data as
      | { user_id: string; mode: string; status: string; expires_at: string }
      | null;
    if (!row || row.status !== "open" || new Date(row.expires_at) < new Date())
      return json(providerError(1002, "SESSION_NOT_FOUND"), 200);
    uid = row.user_id;
    // Credentials: live providers use the shared pair; the sandbox client has
    // no secret, so it is accepted only while the config runs in sandbox mode
    // and only for the user its own session resolves to.
    if (!verifyProviderCredentials(body)) {
      const { data: cfg } = await db
        .from("tcg_pgsoft_config")
        .select("mode")
        .eq("id", true)
        .single();
      if ((cfg as { mode: string } | null)?.mode !== "sandbox")
        return json(providerError(1001, "INVALID_CREDENTIALS"), 401);
    }
  } else {
    uid = alias(body, "player_id", "player", "uid");
    if (!uid) return json(providerError(1003, "INVALID_REQUEST"), 400);
  }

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
