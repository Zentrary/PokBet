/**
 * Naga Fortune cabinet regression.
 *
 * Pure client-side demo — no auth, no wallet traffic, nothing is staked. Browses to the route,
 * checks the viewport never scrolls, spins three times (base + any free spins), opens the paytable,
 * and repeats the layout assertions on a 390×844 phone.
 *
 *   TEST_BASE_URL=http://localhost:3000 node tests/ui/naga-fortune.mjs
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const base = process.env.TEST_BASE_URL ?? "http://localhost:3000";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname), "local base url only");
const route = `${base}/games/naga-fortune`;
mkdirSync(".arena/shots", { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.BROWSER_EXECUTABLE_PATH,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

async function noScroll(page, label) {
  const metrics = await page.evaluate(() => ({
    docScroll: document.documentElement.scrollHeight - window.innerHeight,
    bodyScroll: document.body.scrollHeight - window.innerHeight,
  }));
  assert.ok(metrics.docScroll <= 2, `${label}: page scrolls vertically (${metrics.docScroll}px)`);
  assert.ok(metrics.bodyScroll <= 2, `${label}: body scrolls vertically (${metrics.bodyScroll}px)`);
}

async function run(viewport, label) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && !/favicon|supabase/i.test(message.text())) errors.push(message.text());
  });

  await page.goto(route, { waitUntil: "networkidle" });
  await page.waitForFunction(() => Boolean(window.__naga), null, { timeout: 15_000 });
  await page.waitForTimeout(1200);
  await noScroll(page, label);
  assert.ok(await page.locator("canvas").count(), `${label}: pixi canvas missing`);

  for (let i = 0; i < 3; i += 1) {
    await page.keyboard.press("Space");
    await page.waitForFunction(() => window.__naga.state().fsm === "IDLE", null, { timeout: 45_000 });
    await page.waitForTimeout(250);
    await noScroll(page, `${label} after spin ${i + 1}`);
  }

  const state = await page.evaluate(() => window.__naga.state());
  assert.equal(state.game.stats.spins, 3, `${label}: expected three settled base spins`);
  assert.ok(state.game.balance >= 0, `${label}: balance went negative`);

  await page.click('button[aria-label="paytable"]');
  await page.waitForSelector('[role="dialog"]', { timeout: 5_000 });
  await page.screenshot({ path: `.arena/shots/naga-${label}-paytable.png` });
  await page.keyboard.press("Escape");

  await page.screenshot({ path: `.arena/shots/naga-${label}.png` });
  assert.deepEqual(errors, [], `${label}: console errors: ${errors.join(" | ")}`);
  await context.close();
}

await run({ width: 1280, height: 900 }, "desktop");
await run({ width: 390, height: 844 }, "mobile");
await browser.close();
console.log("naga-fortune: layout, spin loop and paytable OK on desktop + mobile");
