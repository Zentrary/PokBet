import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Server-side reader for the global slot real-account gate.
 *
 * The four slots are still being stabilised, so the operator can close points-staked play for all
 * of them at once while leaving demo open. Every settlement path calls this before it spends a
 * point, which is what makes the switch authoritative rather than cosmetic: a browser holding a
 * cached `enabled: true` still cannot buy a round while the gate is shut.
 *
 * Two different "I could not read it" cases are deliberately distinguished:
 *
 *  - **The switch exists and says off.** Play is refused. This is the operator's decision.
 *  - **The switch cannot be read at all** (no migration yet, a legacy schema without
 *    `tcg_settings`, a network error). Play continues, because the per-game `enabled` column is
 *    still the authority there and a missing safety switch must not take live games down on a
 *    deployment that never had one.
 *
 * A row that *is* present but holds a malformed value is treated as closed — the switch exists,
 * so failing open would silently defeat it.
 */
export async function slotsRealPlayOpen(db: SupabaseClient): Promise<boolean> {
  let data: { value: unknown } | null = null;
  let failed = false;

  try {
    const result = await db
      .from("tcg_settings")
      .select("value")
      .eq("key", "slots_real_play_enabled")
      .maybeSingle();
    if (result.error) failed = true;
    else data = (result.data ?? null) as { value: unknown } | null;
  } catch {
    failed = true;
  }

  // The switch exists only when its row does — the migration that creates it also seeds it. So a
  // missing table, an unreadable table and an absent row all mean "this deployment has no switch",
  // and each game's own `enabled` column stays the authority (exactly as it was before this
  // feature). A row that IS present is always obeyed: off or malformed both refuse play.
  if (!data) return true;

  // A row without a `value` column is not the switch — treat it as absent rather than guessing.
  if (!("value" in (data as Record<string, unknown>))) return true;

  const raw = data.value;
  const text = typeof raw === "string" ? raw : JSON.stringify(raw ?? "");
  return /^(1|true|on|yes)$/i.test(text.replace(/^"|"$/g, ""));
}
