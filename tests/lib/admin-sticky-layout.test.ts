import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const layout = readFileSync(
  new URL("../../src/app/admin/layout.tsx", import.meta.url),
  "utf8",
);

// AppShell omits the storefront header on /admin routes, so sticky controls anchor to the viewport.
describe("admin sticky offsets", () => {
  it("does not reserve space for a header that is not rendered", () => {
    expect(layout).toContain("sticky top-0 z-20");
    expect(layout).toContain("sticky top-4 max-h-[calc(100svh-2rem)]");
    expect(layout).not.toMatch(/sticky top-\[(?:56|72)px\]/);
  });
});
