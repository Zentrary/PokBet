import { describe, expect, it } from "vitest";
import { resolveNavActive } from "@/components/app-shell";

/**
 * Only one sidebar row may light up, and it must be the row the player is actually in.
 * Regression: `pathname.startsWith(href)` lit "คาสิโนล็อบบี้" on every /games screen, so the slot
 * hall showed two green rows and an opened loot box highlighted the casino lobby.
 */
describe("resolveNavActive", () => {
  it("never lights two rows for /games sub-routes", () => {
    expect(resolveNavActive("/games")).toBe("/games");
    expect(resolveNavActive("/games/blackjack")).toBe("/games");
    expect(resolveNavActive("/games/demo-slots")).toBe("/games/demo-slots");
    expect(resolveNavActive("/games/demo-slots/treasure")).toBe("/games/demo-slots");
  });

  it("sends game screens that belong to another row back to that row", () => {
    expect(resolveNavActive("/games/lootbox")).toBe("/lootbox");
    expect(resolveNavActive("/games/lootbox/street-market-vault")).toBe("/lootbox");
    expect(resolveNavActive("/games/packs")).toBe("/packs");
    expect(resolveNavActive("/lootbox")).toBe("/lootbox");
  });

  it("keeps the other rows honest", () => {
    expect(resolveNavActive("/lottery")).toBe("/lottery");
    expect(resolveNavActive("/live")).toBe("/live");
    expect(resolveNavActive("/packs/some-pack")).toBe("/packs");
    expect(resolveNavActive("/account/pokedex")).toBe("/account/pokedex");
    expect(resolveNavActive("/account/pokedex/set/A1")).toBe("/account/pokedex");
    expect(resolveNavActive("/account/game-guide")).toBe("/account/game-guide");
    expect(resolveNavActive("/admin/sync")).toBe("/admin");
    expect(resolveNavActive("/")).toBeNull();
  });
});
