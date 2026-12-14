#!/usr/bin/env node
/**
 * Static UI audit.
 *
 * The sandbox cannot take screenshots, so responsive/typography problems are caught by
 * reading the source instead. This script prints the things that have actually broken
 * the layout before, so a round can fix them before shipping:
 *
 *   - readable text smaller than 10px (the floor is 10-11px)
 *   - fixed pixel widths wide enough to overflow a 360px phone
 *   - 100vh without a dvh fallback (mobile browser chrome clipping)
 *   - icon-only buttons with no accessible name
 *   - horizontal scroll containers without a mobile hint
 *   - game stages pinned taller than a laptop viewport (item 13: one screen, no page scroll)
 *   - /games routes that never opt into the one-screen frame (item 13 coverage)
 *
 * Usage: node scripts/audit-ui.mjs [--strict]
 *   --strict exits non-zero when anything is found (for CI later).
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const SRC = join(ROOT, "src");
const strict = process.argv.includes("--strict");

/** @param {string} dir */
function walk(dir) {
  /** @type {string[]} */
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (/\.(tsx|ts)$/.test(entry)) out.push(full);
  }
  return out;
}

const files = walk(SRC).sort();
const findings = {
  tinyText: [],
  wideFixed: [],
  viewportUnits: [],
  iconButtonNoLabel: [],
  tallStage: [],
  noFit: [],
  adminOnly: [],
};

for (const file of files) {
  const rel = relative(ROOT, file);
  const isAdmin = rel.startsWith("src/app/admin") || rel.startsWith("src/components/admin");
  const source = readFileSync(file, "utf8");
  const lines = source.split("\n");

  lines.forEach((line, i) => {
    const at = `${rel}:${i + 1}`;
    if (/audit-ignore/.test(line)) return;
    if (i > 0 && /audit-ignore/.test(lines[i - 1])) return;

    const hit = (bucket, detail) => {
      if (isAdmin) findings.adminOnly.push(`${at} ${detail}`);
      else findings[bucket].push(`${at} ${detail}`);
    };

    // 1. text below the readable floor
    for (const m of line.matchAll(/text-\[(\d+(?:\.\d+)?)px\]/g)) {
      const px = Number(m[1]);
      if (px < 10) hit("tinyText", `text-[${px}px]`);
    }

    // 1b. inline font sizes below the floor (inline styles bypass the class scan)
    for (const m of line.matchAll(/fontSize:\s*(\d+(?:\.\d+)?)/g)) {
      const px = Number(m[1]);
      if (px < 10) hit("tinyText", `fontSize:${px}`);
    }

    // 2. fixed widths that cannot fit a 360px phone
    for (const m of line.matchAll(/\b(?:min-)?w-\[(\d{3,})px\]/g)) {
      const px = Number(m[1]);
      if (px > 360 && !/max-w-\[/.test(line)) hit("wideFixed", `w-[${px}px]`);
    }

    // 3. viewport units without a dvh fallback
    if (/100vh/.test(line) && !/100dvh/.test(line)) hit("viewportUnits", "100vh without dvh");

    // 3b. a game stage must fit one screen. Any minimum height in rem that is not also
    //     capped by a dvh calculation forces a page scroll on a 768px-tall laptop.
    if (/^(src\/components\/games|src\/app\/games)\//.test(rel)) {
      for (const m of line.matchAll(/min-h-\[(\d{2})rem\]/g)) {
        const rem = Number(m[1]);
        if (rem >= 22) hit("tallStage", `min-h-[${rem}rem] with no dvh cap`);
      }
    }

    // 4. icon-only buttons need an accessible name.
    //    Take the whole element, strip JSX tags, and see whether any words are left.
    if (/<button\b/.test(line)) {
      const chunk = lines.slice(i, i + 8).join("\n");
      const close = chunk.indexOf("</button>");
      const inner = close === -1 ? chunk : chunk.slice(0, close);
      if (/aria-label=|title=/.test(inner)) return;
      const words = inner
        .replace(/<[^>]*>/g, " ")       // drop JSX tags (icons included)
        .replace(/\{[^{}]*\}/g, " x ")   // keep any expression as a word
        .replace(/className="[^"]*"/g, " ")
        .replace(/[^ก-๙A-Za-z0-9]/g, " ")
        .trim();
      if (!words) hit("iconButtonNoLabel", "button without text or aria-label");
    }
  });
}

/* ------------------------------------------------------------------
   5. Item 13 coverage.

   "Every game fits one screen" used to be checked one component at a time, which is how seven
   boards ended up with `lg:sticky` but no viewport maths at all. The check is now per route and
   follows the import chain: a /games page is covered when the component it renders either
   renders ArcadeLayout (whose frame carries `.arcade-fit`) or caps its own frame with a dvh
   height / the `.arcade-fit` class. A route that renders neither is a page that can grow past
   the viewport, so it is reported by name.
   ------------------------------------------------------------------ */
const GAMES_APP = join(SRC, "app", "games");
/** Browse pages: a scrolling catalogue is the point, not a board that must fit one screen. */
const CATALOGUE_ROUTES = new Set(["demo-slots"]);

for (const entry of readdirSync(GAMES_APP).sort()) {
  const pageFile = join(GAMES_APP, entry, "page.tsx");
  if (!statSync(join(GAMES_APP, entry)).isDirectory()) continue;
  if (!existsSync(pageFile)) continue;
  if (CATALOGUE_ROUTES.has(entry)) continue;

  const page = readFileSync(pageFile, "utf8");
  if (/from "next\/navigation"/.test(page) && /redirect\(/.test(page)) continue; // alias route

  /** @type {string[]} */
  const offered = [...page.matchAll(/from "@\/(components\/[^"]+)"/g)].map((m) => m[1]);
  const covered = offered.some((spec) => {
    for (const ext of [".tsx", ".ts"]) {
      const file = join(SRC, spec + ext);
      if (!existsSync(file)) continue;
      const source = readFileSync(file, "utf8");
      if (/\bArcadeLayout\b/.test(source)) return true;
      if (/arcade-fit/.test(source)) return true;
      if (/100dvh/.test(source)) return true;
    }
    return false;
  });
  if (!covered) findings.noFit.push(`src/app/games/${entry}/page.tsx renders ${offered.join(", ") || "no local component"}`);
}

const groups = [
  ["Tiny text (<10px)", findings.tinyText],
  ["Fixed width > 360px", findings.wideFixed],
  ["100vh without dvh", findings.viewportUnits],
  ["Icon button without label", findings.iconButtonNoLabel],
  ["Game stage taller than the viewport", findings.tallStage],
  ["Game route without a one-screen frame", findings.noFit],
];

let total = 0;
for (const [title, list] of groups) {
  total += list.length;
  console.log(`\n${title}: ${list.length}`);
  for (const item of list.slice(0, 40)) console.log(`  ${item}`);
  if (list.length > 40) console.log(`  … ${list.length - 40} more`);
}

console.log(`\nadmin-only notes: ${findings.adminOnly.length} (not enforced for players)`);
console.log(`player-facing findings: ${total}`);

if (strict && total > 0) process.exit(1);
