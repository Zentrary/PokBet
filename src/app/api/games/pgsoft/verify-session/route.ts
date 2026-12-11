import { getSupabaseAdmin } from "@/lib/supabase-admin";
import {
  providerError,
  providerOk,
  readPgsoftBody,
  verifyProviderCredentials,
} from "@/lib/pgsoft/server";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { "Cache-Control": "no-store" } });

/**
 * POST /api/games/pgsoft/verify-session — the Operator API required by the
 * PGSoft Integration Guide (Seamless Mode). PGSoft calls this to validate the
 * `ops` session token when a player opens a game; unknown players are created
 * at launch time by us, so a valid open session is all we need to confirm.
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
  if (!verifyProviderCredentials(body)) {
    return json(providerError(1001, "INVALID_CREDENTIALS"), 401);
  }
  const session = body.operator_player_session ?? body.ops ?? "";
  if (!session) return json(providerError(1003, "INVALID_REQUEST"), 400);

  let db;
  try {
    db = getSupabaseAdmin();
  } catch {
    return json(providerError(1004, "SESSION_LOOKUP_FAILED"), 500);
  }
  const { data, error } = await db
    .from("tcg_pgsoft_sessions")
    .select("id,user_id,game_id,mode,player_session,status,expires_at")
    .eq("player_session", session)
    .maybeSingle();
  if (error) return json(providerError(1004, "SESSION_LOOKUP_FAILED"), 500);
  const row = data as
    | { mode: string; status: string; expires_at: string; user_id: string }
    | null;
  if (
    !row ||
    row.mode !== "real" ||
    row.status !== "open" ||
    new Date(row.expires_at) < new Date()
  ) {
    return json(providerError(1002, "SESSION_NOT_FOUND"), 200);
  }
  const balance = await db.rpc("tcg_pgsoft_balance", { p_uid: row.user_id });
  if (balance.error) return json(providerError(1004, "BALANCE_LOOKUP_FAILED"), 500);
  return json(
    providerOk({
      operator_player_session: session,
      balance: (balance.data as { balance: number } | null)?.balance ?? 0,
    }),
  );
}
