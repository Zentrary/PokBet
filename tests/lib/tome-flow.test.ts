import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { canAffordTomeBonus, TOME_BONUS_COST_MULTIPLIER, TOME_FREE_SPINS, tomeBonusCost } from "@/lib/tome-game";

const read = (relativePath: string) => readFileSync(path.join(process.cwd(), relativePath), "utf8");

describe("Herbal Tome bonus flow", () => {
  it("uses the advertised eight free spins and charges seven times the stake", () => {
    expect(TOME_FREE_SPINS).toBe(8);
    expect(TOME_BONUS_COST_MULTIPLIER).toBe(7);
    expect(tomeBonusCost(101)).toBe(707);
  });

  it("requires the full bonus cost when the wallet balance is known", () => {
    expect(canAffordTomeBonus(699, 700)).toBe(false);
    expect(canAffordTomeBonus(700, 700)).toBe(true);
    expect(canAffordTomeBonus(null, 700)).toBe(true);
  });

  it("keeps the catalogue and rules aligned with the live bonus (no ×3 claim)", () => {
    const userFacingCopy = [
      read("src/components/game-tile.tsx"),
      read("src/components/games/tome-game.tsx"),
      read("src/lib/game-guide.ts"),
      read("src/app/games/tome/page.tsx"),
    ].join("\n");
    expect(userFacingCopy).not.toMatch(/tripled free spins|free spins ×3|ฟรีสปินคูณสาม|ฟรีสปิน ×3/i);
    expect(userFacingCopy).toContain("TOME_FREE_SPINS");
  });

  it("preserves the base result and winning-line details in the server payload", () => {
    const migration = read("supabase/migrations/20261210150000_tome_result_flow.sql");
    expect(migration).toContain("v_base_spin jsonb");
    expect(migration).toContain("'base', v_base_spin");
    expect(migration).toContain("'wins', v_spin->'wins'");
    expect(migration).toContain("v_free_spins constant integer := 8");
  });
});
