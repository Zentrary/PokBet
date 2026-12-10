import type { SupabaseClient } from "@supabase/supabase-js";
import { withIdempotency } from "./idempotency";

export type SlotSettlementParams = {
  db: SupabaseClient;
  game: "aztec" | "solara" | "ayutthaya" | "mahjong";
  userId: string;
  key: string;
  bet: number;
  revision: number;
  /** Must read/validate current global settings and generate only on the server. */
  generate: () => Promise<unknown>;
};

/**
 * @param {SlotSettlementParams} params Verified owner, matching UUID header/body and server-only outcome generator.
 * @returns {Promise<unknown>} Durable committed round; never retries money through a second RPC after an error.
 * Schema-dependent v2 is opt-in AFTER migration/release verification. With no opt-in,
 * use the existing atomic, replay-safe settlement (not a nontransactional wallet write).
 */
export async function settleSlotWallet(
  params: SlotSettlementParams,
): Promise<unknown> {
  const { db, game, userId, key, bet, revision } = params;

  /** @returns {Promise<{found:false}|{found:true,result:unknown}>} Owner/game-scoped legacy round, before settings/RNG. Read errors must never be mistaken for absence. */
  const committed = async (): Promise<
    { found: false } | { found: true; result: unknown }
  > => {
    const cached = await db
      .from("tcg_game_rounds")
      .select("detail,points_in")
      .eq("user_id", userId)
      .eq("game", game)
      .eq("idempotency_key", key)
      .maybeSingle();
    if (cached.error) throw new Error("WALLET_HISTORY_UNAVAILABLE");
    if (!cached.data) return { found: false };
    if (Number(cached.data.points_in) !== bet)
      throw new Error("IDEMPOTENCY_CONFLICT");
    if (cached.data.detail === null || cached.data.detail === undefined)
      throw new Error("INVALID_WALLET_RESPONSE");
    return { found: true, result: cached.data.detail as unknown };
  };

  // Select ONE protocol before any money operation. In particular, do NOT catch
  // v2 failures and fall back: a timeout can mean the first RPC already committed.
  if (process.env.SLOT_WALLET_IDEMPOTENCY_V2_ENABLED !== "true") {
    const cached = await committed();
    if (cached.found) return cached.result;
    const outcome = await params.generate();
    const settled = await db.rpc(`tcg_${game}_settle`, {
      p_uid: userId,
      p_idem: key,
      p_bet: bet,
      p_revision: revision,
      p_outcome: outcome,
    });
    if (settled.error) throw new Error(settled.error.message);
    if (settled.data === null) throw new Error("INVALID_WALLET_RESPONSE");
    return settled.data as unknown;
  }

  const response = await withIdempotency(
    db,
    {
      key,
      scope: `spin:${game}`,
      userId,
      requestBody: { bet, revision },
    },
    async (attempt) => {
      // Recover pre-v2 rounds too: the user's saved key must never be discarded
      // or recharged merely because a deployment changed the protocol/settings.
      const cached = await committed();
      if (cached.found) return cached.result;
      const outcome = await params.generate();
      const settled = await db.rpc("tcg_slot_settle_idempotent", {
        p_game: game,
        p_storage_key: attempt.storageKey,
        p_attempt_id: attempt.attemptId,
        p_uid: userId,
        p_idem: key,
        p_bet: bet,
        p_revision: revision,
        p_outcome: outcome,
      });
      if (settled.error) throw new Error(settled.error.message);
      if (settled.data === null) throw new Error("INVALID_WALLET_RESPONSE");
      return settled.data as unknown;
    },
  );
  return response.result;
}
