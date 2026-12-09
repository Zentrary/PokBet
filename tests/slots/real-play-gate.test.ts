import { describe, expect, it } from "vitest";
import { slotsRealPlayOpen } from "@/lib/slot/real-play-gate";

/**
 * The value shape mirrors `tcg_settings.value` (jsonb). `tcg_game_enabled` unwraps it with
 * `#>> '{}'`, so the gate has to accept both a JSON string and a JSON boolean/number.
 */
function dbReturning(value: unknown, error: unknown = null) {
  return {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: error ? null : { value }, error }),
        }),
      }),
    }),
  } as never;
}

describe("slot real-account gate", () => {
  it("opens only for an explicit truthy value", async () => {
    for (const v of ["1", 1, true, "true", "on", "yes", '"1"']) {
      expect(await slotsRealPlayOpen(dbReturning(v))).toBe(true);
    }
  });

  it("closes for false, zero and junk values when the switch row exists", async () => {
    for (const v of ["0", 0, false, "false", "off", "", "nonsense", '"0"']) {
      expect(await slotsRealPlayOpen(dbReturning(v))).toBe(false);
    }
  });

  // A deployment without the switch must keep behaving exactly as it did before this feature:
  // each game's own `enabled` column stays the authority. That is why these three fall back
  // rather than closing — and why every settlement path re-checks server-side anyway.
  it("falls back to the per-game config when the switch cannot be read", async () => {
    expect(await slotsRealPlayOpen(dbReturning(null, new Error("boom")))).toBe(true);
    const exploding = {
      from() {
        throw new Error("no tcg_settings on this deployment");
      },
    } as never;
    expect(await slotsRealPlayOpen(exploding)).toBe(true);
    // Row absent (migration never applied).
    const noRow = {
      from: () => ({
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
      }),
    } as never;
    expect(await slotsRealPlayOpen(noRow)).toBe(true);
  });
});
