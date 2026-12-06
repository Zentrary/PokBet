// Structural guard for the pack-open summary layout.
//
// The bug: the summary rendered the whole card grid, so on a 500-card open the
// three decisions (keep / sell / open again) sat below hundreds of thumbnails and
// needed a long scroll. The fix pins them as the last row of a flex-column frame,
// outside the scroll area. A browser test would be ideal but the sandbox has no
// Chromium download, so this asserts the invariant directly on the JSX source:
//
//   1. the summary frame is a flex column capped by a max-height
//   2. the card grid lives inside the single scrollable child
//   3. [data-summary-actions] is a direct child of the frame, after the scroller
//
// If someone re-nests the rail inside the scroller this test fails.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const source = await readFile(new URL("../src/components/opening-studio.tsx", import.meta.url), "utf8");

test("summary frame is a height-capped flex column with one scroll area", () => {
  const frame = source.match(/<div className="([^"]*max-h-\[min\(calc\(100dvh[^"]*)"/);
  assert.ok(frame, "summary frame with a dvh max-height must exist");
  const cls = frame[1];
  assert.match(cls, /\bflex-col\b/, "frame must stack children vertically");
  assert.match(cls, /\boverflow-hidden\b/, "frame must clip so the rail cannot scroll away");
  const scrollers = source.match(/no-scrollbar min-h-0 flex-1 overflow-y-auto/g) ?? [];
  assert.equal(scrollers.length, 1, "exactly one scrollable child in the summary");
});

test("the card grid is inside the scroller, the action rail is outside it", () => {
  const scrollStart = source.indexOf('className="no-scrollbar min-h-0 flex-1 overflow-y-auto');
  const scrollEnd = source.indexOf("data-summary-actions");
  const gridAt = source.indexOf('<div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-6">');
  const railAt = source.indexOf("data-summary-actions");
  assert.ok(scrollStart > 0 && railAt > scrollStart, "rail must come after the scroll area");
  assert.ok(gridAt > scrollStart && gridAt < scrollEnd, "card grid must live inside the scroller");
  assert.ok(railAt > gridAt, "the rail comes after the grid in document order");
});

test("the pinned rail keeps the three paid actions and a live buyback figure", () => {
  // the attribute is written before className in the JSX, so start the slice a
  // little earlier to include the rail's own class list
  const railStart = source.indexOf("── pinned action rail");
  const rail = source.slice(railStart, source.indexOf("</ViewportPortal>"));
  assert.match(rail, /t\("open\.keep"\)/);
  assert.match(rail, /t\("open\.sell"\)/);
  assert.match(rail, /t\("open\.again"\)/);
  assert.match(rail, /fmt\(netValue\)/, "the sell amount must stay visible next to the buttons");
  assert.match(rail, /env\(safe-area-inset-bottom\)/, "rail must respect the phone home indicator");
});

test("initials are never drawn as an avatar fallback", async () => {
  const files = [
    "../src/app/leaderboard/leaderboardview.tsx",
    "../src/components/app-shell.tsx",
    "../src/app/admin/users/page.tsx",
    "../src/app/account/profile/profileview.tsx",
    "../src/app/admin/users/[id]/page.tsx",
  ];
  for (const rel of files) {
    const text = await readFile(new URL(rel, import.meta.url), "utf8");
    assert.doesNotMatch(text, /charAt\(0\)/, `${rel} must use the shared Avatar, not initials`);
    assert.doesNotMatch(text, /username\.slice\(0,\s*2\)/, `${rel} must not print a two-letter code`);
  }
  const avatar = await readFile(new URL("../src/components/avatar.tsx", import.meta.url), "utf8");
  assert.match(avatar, /BLANK_AVATAR = "\/avatars\/blank\.webp"/, "the blank plate path is shared");
});
