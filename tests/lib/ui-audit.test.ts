import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The static UI audit is the only layout check available in this sandbox (no screenshots), so it
 * runs as a test: tiny text, fixed widths that overflow a phone, 100vh without a dvh fallback,
 * unlabelled icon buttons and game stages pinned taller than a laptop viewport all fail here.
 */
describe("UI audit", () => {
  it("reports no player-facing findings", () => {
    const script = join(process.cwd(), "scripts", "audit-ui.mjs");
    const output = execFileSync(process.execPath, [script, "--strict"], { encoding: "utf8" });
    expect(output).toContain("player-facing findings: 0");
  });
});
