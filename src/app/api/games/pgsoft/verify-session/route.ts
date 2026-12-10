import { getSupabaseAdmin } from "@/lib/supabase-admin";
import {
  providerError,
  providerOk,
  verifyProviderCredentials,
} from "@/lib/pgsoft/server";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { "Cache-Control": "no-store" } });

async function readForm(request: Request): Promise<Record<string, string>> {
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

/**
 * POST /api/games/pgsoft/verify-session — the Operator API required by the
 * PGSoft Integration Guide (Seamless Mode). PGSoft calls this to validate the
 * `ops` session token when a player opens a game; unknown players are created
 * at launch time by us, so a valid open session is all we need to confirm.
 */
export async function POST(request: Request) {
  let body: Record<string, string>;
  try {
    body = await readForm(request);
  } catch {
    return json(providerError(1003, "INVALID_REQUEST"), 400);
  }
  if (!verifyProviderCredentials(body)) {
    return json(providerError(1001, "INVALID_CREDENTIALS"), 401);
  }
  const session = body.operator_player_session ?? body.ops ?? "";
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
  const row = data as { status: string; expires_at: string; user_id: string } | null;
  if (!row || row.status !== "open" || new Date(row.expires_at) < new Date()) {
    return json(providerError(1002, "SESSION_NOT_FOUND"), 200);
  }
  const balance = await db.rpc("tcg_pgsoft_balance", { p_uid: row.user_id });
  return json(
    providerOk({
      operator_player_session: session,
      balance:
        ((balance.data as { balance: number } | null)?.balance ?? 0),
    }),
  );
}
