import { requireIdempotencyKey } from "@/lib/idempotency";
import { settleSlotWallet } from "@/lib/slot-wallet-server";
import { randomInt } from "node:crypto";
import { getSupabaseAdmin, userIdFromBearer } from "@/lib/supabase-admin";
import { slotsRealPlayOpen } from "@/lib/slot/real-play-gate";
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
    let key: string;
    try {
      key = requireIdempotencyKey(request.headers.get("Idempotency-Key"));
    } catch (error) {
      return json(
        {
          error:
            error instanceof Error ? error.message : "invalid_idempotency_key",
        },
        400,
      );
    }
    if (key !== input.idem.toLowerCase())
      return json({ error: "IDEMPOTENCY_CONFLICT" }, 409);
    const response = await settleSlotWallet({
      db,
      game: "solara",
      userId: uid,
      key,
      bet: input.bet,
      revision: input.revision,
      generate: async () => {
        const { data, error } = await db
          .from("tcg_solara_config")
          .select("*")
          .eq("id", true)
          .single();
        if (error) throw new Error("CONFIG_UNAVAILABLE");
        const config = parseSolaraConfig(data);
        if (!config.enabled) throw new Error("GAME_DISABLED");
        // Global slot gate: the operator can close points play for every slot at once. Checked
        // here, inside the settlement path, so a stale client config cannot buy a round.
        if (!(await slotsRealPlayOpen(db))) throw new Error("REAL_PLAY_LOCKED");
        if (config.revision !== input.revision)
          throw new Error("CONFIG_CHANGED");
        if (input.bet > config.max_stake) throw new Error("INVALID_BET");
        const outcome = solaraWalletOutcome(
          config,
          () => randomInt(0, 2 ** 32) / 2 ** 32,
        );
        return outcome;
      },
    });
    return json(response);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const code = [...knownErrors, "IDEMPOTENCY_IN_FLIGHT"].find((c) =>
      message.includes(c),
    );
    if (!code) {
      // Do not log raw database errors (they may contain financial/user data).
      console.error("slot_wallet_error", {
        game: "solara",
        stage: "settlement",
        category:
          message === "MISSING_SUPABASE_SERVER_ENV"
            ? "server_configuration"
            : "dependency_or_settlement",
      });
    }
    return json({ error: code ?? "WALLET_UNAVAILABLE" }, code ? 409 : 503);
  }
}
