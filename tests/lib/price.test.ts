import { describe, expect, it } from "vitest";
import { formatBaht, isLivePrice, isUnpricedAtSource, liveValue } from "@/lib/price";

describe("price provenance", () => {
  it("accepts only prices the sync actually read", () => {
    expect(isLivePrice("tcgdex market 2026-12-13")).toBe(true);
    expect(isLivePrice("tcgdex unavailable 2026-12-13")).toBe(false);
    expect(isLivePrice("curve-2026-11-30")).toBe(false);
    expect(isLivePrice(null)).toBe(false);
    expect(isLivePrice(undefined)).toBe(false);
    expect(isLivePrice("")).toBe(false);
  });

  it("recognises cards the source has no price for", () => {
    expect(isUnpricedAtSource("tcgdex unavailable 2026-12-13")).toBe(true);
    expect(isUnpricedAtSource("tcgdex market 2026-12-13")).toBe(false);
    expect(isUnpricedAtSource(null)).toBe(false);
  });

  it("never lets a placeholder become a displayed value", () => {
    expect(liveValue("tcgdex market 2026-12-13", 1234.5)).toBe(1234.5);
    expect(liveValue("curve", 1234.5)).toBe(0);
    expect(liveValue(null, 1234.5)).toBe(0);
    expect(liveValue("tcgdex market 2026-12-13", null)).toBe(0);
    expect(liveValue("tcgdex market 2026-12-13", Number.NaN)).toBe(0);
    expect(liveValue("tcgdex market 2026-12-13", -5)).toBe(0);
  });

  it("formats baht without decimals or a sign", () => {
    expect(formatBaht(0)).toBe("฿0");
    expect(formatBaht(19.5)).toBe("฿20");
    expect(formatBaht(83492.36)).toBe("฿83,492");
    expect(formatBaht(null)).toBe("฿0");
    expect(formatBaht(Number.NaN)).toBe("฿0");
  });
});
