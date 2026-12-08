import { randomInt } from "node:crypto";
import { getSupabaseAdmin, userIdFromBearer } from "@/lib/supabase-admin";
import {
  parseSolaraConfig,
  parseSolaraRequest,
  solaraWalletOutcome,
} from "@/lib/solara-wallet";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
const knownErrors = [
  "GAME_DISABLED",
  "CONFIG_CHANGED",
  "INVALID_BET",
  "INSUFFICIENT_POINTS",
  "DAILY_LIMIT_REACHED",
  "ACCOUNT_INELIGIBLE",
  "IDEMPOTENCY_CONFLICT",
];

export async function POST(request: Request) {
  try {
    // Bounded stream, not just Content-Length (which an attacker can omit).
    const reader = request.body?.getReader();
    if (!reader) return json({ error: "INVALID_REQUEST" }, 400);
    let size = 0;
    const chunks: Uint8Array[] = [];
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 2048) {
        await reader.cancel();
        return json({ error: "INVALID_REQUEST" }, 413);
      }
      chunks.push(value);
    }
    let input;
    try {
      input = parseSolaraRequest(
        JSON.parse(Buffer.concat(chunks).toString("utf8")),
      );
    } catch {
      return json({ error: "INVALID_REQUEST" }, 400);
    }
    const token = request.headers
      .get("authorization")
      ?.match(/^Bearer (.+)$/i)?.[1];
    const uid = token ? await userIdFromBearer(token) : null;
    if (!uid) return json({ error: "AUTH_REQUIRED" }, 401);
    const db = getSupabaseAdmin();
    // Return the committed response before generating anything, even if settings changed.
    const cached = await db
      .from("tcg_game_rounds")
      .select("detail,points_in")
      .eq("user_id", uid)
      .eq("game", "solara")
      .eq("idempotency_key", input.idem)
      .maybeSingle();
    if (cached.error) return json({ error: "WALLET_UNAVAILABLE" }, 503);
    if (cached.data)
      return cached.data.points_in === input.bet
        ? json(cached.data.detail)
        : json({ error: "IDEMPOTENCY_CONFLICT" }, 409);
    const { data, error } = await db
      .from("tcg_solara_config")
      .select("*")
      .eq("id", true)
      .single();
    if (error) return json({ error: "CONFIG_UNAVAILABLE" }, 503);
    const config = parseSolaraConfig(data);
    if (!config.enabled) return json({ error: "GAME_DISABLED" }, 403);
    if (config.revision !== input.revision)
      return json({ error: "CONFIG_CHANGED" }, 409);
    if (input.bet > config.max_stake)
      return json({ error: "INVALID_BET" }, 400);
    const outcome = solaraWalletOutcome(
      config,
      () => randomInt(0, 2 ** 32) / 2 ** 32,
    );
    const settled = await db.rpc("tcg_solara_settle", {
      p_uid: uid,
      p_idem: input.idem,
      p_bet: input.bet,
      p_revision: config.revision,
      p_outcome: outcome,
    });
    if (settled.error) {
      const code = knownErrors.find((c) => settled.error!.message.includes(c));
      return json({ error: code ?? "WALLET_UNAVAILABLE" }, code ? 409 : 503);
    }
    return json(settled.data);
  } catch {
    return json({ error: "WALLET_UNAVAILABLE" }, 503);
  }
}
