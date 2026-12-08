/**
 * Solara prototype end-to-end checks. No live database calls: intercept all
 * Supabase requests. Run against a local production build to exercise strict CSP.
 * TEST_BASE_URL=http://localhost:3001 BROWSER_EXECUTABLE_PATH=/path/to/chromium node tests/ui/solara-regression.mjs
 */
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const baseURL = process.env.TEST_BASE_URL ?? "http://localhost:3000";
assert.ok(
  ["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname),
  "Local test server only",
);
const key = "tcg_solara_demo_v1";
const errors = [],
  mutations = [],
  cspErrors = [];
const browser = await chromium.launch({
  executablePath: process.env.BROWSER_EXECUTABLE_PATH || undefined,
  args: [
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
  ],
});
await mkdir(".arena/solara-qa", { recursive: true });
async function pageAt(width = 390, options = {}, engine = browser) {
  const context = await engine.newContext({
    viewport: { width, height: 900 },
    reducedMotion: "reduce",
    ...options,
  });
  const page = await context.newPage();
  await page.route("https://fonts.googleapis.com/**", (r) => r.abort());
  await page.route("https://fonts.gstatic.com/**", (r) => r.abort());
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (
      /violates.*Content Security Policy|unsafe-eval.*please use/.test(m.text())
    )
      cspErrors.push(m.text());
  });
  await page.route("**/rest/v1/**", (route) => {
    if (
      route.request().method() !== "GET" &&
      !route.request().url().includes("tcg_site_settings")
    )
      mutations.push(route.request().url());
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: "[]",
    });
  });
  await page.route("**/auth/v1/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: "null",
    }),
  );
  return page;
}
async function go(page) {
  await page.goto(`${baseURL}/games/solara`);
  await page.getByRole("button", { name: /^บัญชีทดลอง/ }).click();
  await page
    .locator('[data-renderer]:not([data-renderer="loading"])')
    .waitFor({ timeout: 30000 });
  await page.getByRole("button", { name: "หมุนวงล้อ", exact: true }).waitFor();
}
async function noOverflow(page) {
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
  );
}
async function saved(page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)), key);
}
async function settle(page) {
  await page.waitForFunction(
    () =>
      document.querySelector("[data-solara-phase]")?.dataset.solaraPhase ===
      "settled",
    { timeout: 30000 },
  );
}
// Set determinism only AFTER hydration; never alter React initialization randomness.
async function draw(page, value) {
  await page.evaluate((value) => {
    Object.defineProperty(crypto, "getRandomValues", {
      configurable: true,
      value: (array) => {
        array.fill(Math.floor(value * 2 ** 32));
        return array;
      },
    });
  }, value);
}

try {
  for (const width of [320, 390, 768, 1024, 1440]) {
    const page = await pageAt(width);
    await go(page);
    await noOverflow(page);
    assert.equal(
      await page.locator("[data-renderer]").getAttribute("data-renderer"),
      "webgl",
      "Strict production CSP must support Pixi, not silently fall back",
    );
    assert.equal(await page.locator("canvas").count(), 1);
    assert.equal(
      await page.locator("[data-solara-credits]").innerText(),
      "50,000.00",
    );
    await page.screenshot({
      path: `.arena/solara-qa/${width}.png`,
      fullPage: true,
    });
    await page
      .getByRole("button", { name: "กติกาและตารางจ่าย", exact: true })
      .click();
    assert.equal(
      await page.locator("dialog.solara-dialog").evaluate((e) => e.open),
      true,
    );
    assert.equal(await page.locator(".solara-paytable > div").count(), 8);
    assert.ok(
      await page
        .locator("dialog.solara-dialog")
        .evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
    );
    await page.keyboard.press("Escape");
    assert.equal(
      await page.locator("dialog.solara-dialog").evaluate((e) => e.open),
      false,
    );
    await page.context().close();
    console.log(`Responsive Pixi + paytable: ${width}px OK`);
  }

  const page = await pageAt();
  await go(page);
  await page.getByRole("button", { name: "เปิดเสียง", exact: true }).click();
  assert.equal(
    await page
      .getByRole("button", { name: "ปิดเสียง", exact: true })
      .getAttribute("aria-pressed"),
    "true",
  );
  await page.getByRole("button", { name: "ปิดเสียง", exact: true }).click();
  await page.getByRole("button", { name: "เพิ่มเดิมพัน", exact: true }).click();
  assert.equal(await page.locator(".solara-bet strong").innerText(), "100.00");
  await page.getByRole("button", { name: "ลดเดิมพัน", exact: true }).click();
  // Force a loss and verify exactly one saved debit and no real-wallet traffic.
  await page.evaluate(() => {
    localStorage.setItem("solara_test_real_wallet", "123456");
  });
  await draw(page, 0.99999); // all scatter: base + 8 free spins, no symbol payout
  await page.getByRole("button", { name: "หมุนวงล้อ", exact: true }).click();
  assert.equal(
    await page
      .getByRole("button", { name: "เพิ่มเดิมพัน", exact: true })
      .isDisabled(),
    true,
  );
  await settle(page);
  let state = await saved(page);
  assert.equal(state.credits, 49950);
  assert.equal(state.records.length, 1);
  assert.equal(state.records[0].cost, 50);
  assert.equal(state.records[0].payout, 0);
  assert.equal(state.records[0].bonus, true);
  assert.equal(await page.locator(".solara-ways").innerText(), "ฟรีสปิน 8 / 8");
  await page.getByRole("button", { name: "ประวัติทดลอง", exact: true }).click();
  assert.equal(await page.locator(".solara-history > div").count(), 1);
  await page.keyboard.press("Escape");
  console.log(
    "Natural bonus: 8 free spins, no retrigger, exact saved debit OK",
  );

  await page.getByRole("button", { name: /ชมโบนัส/, exact: false }).click();
  await page
    .getByRole("button", { name: "เริ่มชมฟรีสปิน", exact: true })
    .click();
  await settle(page);
  state = await saved(page);
  assert.equal(state.credits, 49950);
  assert.equal(state.records[0].cost, 0);
  assert.equal(state.records.length, 2);
  await page.getByRole("button", { name: /เติมเครดิต/, exact: false }).click();
  assert.equal((await saved(page)).credits, 50000);
  console.log("Clearly labelled zero-cost bonus preview + refill OK");

  await draw(page, 0.8); // capped all-J winning cascades
  await page.getByRole("button", { name: "หมุนวงล้อ", exact: true }).click();
  await settle(page);
  state = await saved(page);
  assert.ok(state.records[0].payout > 0);
  assert.equal(state.credits, 50000 - 50 + state.records[0].payout);
  assert.equal(
    await page.locator("[data-solara-credits]").innerText(),
    state.credits.toLocaleString("en-US", { minimumFractionDigits: 2 }),
  );
  await page.screenshot({ path: ".arena/solara-qa/win.png", fullPage: true });
  await page.reload();
  await page.getByRole("button", { name: /^บัญชีทดลอง/ }).click();
  await page.locator('[data-renderer="webgl"]').waitFor({ timeout: 30000 });
  assert.deepEqual(await saved(page), state);
  console.log(
    "Winning cascades, cap, final balance, history and reload persistence OK",
  );

  // Reload DURING playback: the result is committed first and must not replay/debit twice.
  await draw(page, 0.99999);
  await page.getByRole("button", { name: "หมุนวงล้อ", exact: true }).click();
  const pending = await saved(page);
  assert.equal(pending.records.length, 4);
  await page.reload();
  await page.getByRole("button", { name: /^บัญชีทดลอง/ }).click();
  await page.locator('[data-renderer="webgl"]').waitFor({ timeout: 30000 });
  assert.deepEqual(await saved(page), pending);
  assert.equal(
    await page.evaluate(() => localStorage.getItem("solara_test_real_wallet")),
    "123456",
  );
  await page.getByRole("button", { name: /^en$/i }).click();
  await page.getByRole("button", { name: "Spin reels", exact: true }).waitFor();
  await page
    .getByRole("button", { name: "Rules and paytable", exact: true })
    .click();
  assert.ok(
    (await page.locator("dialog.solara-dialog").innerText()).includes(
      "No certified RNG or RTP claim",
    ),
  );
  await page.keyboard.press("Escape");
  await page.context().close();
  console.log("Mid-round reload, isolated demo balance and English rules OK");

  const fallbackBrowser = await chromium.launch({
    executablePath: process.env.BROWSER_EXECUTABLE_PATH || undefined,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-webgl"],
  });
  const fallback = await pageAt(390, {}, fallbackBrowser);
  await go(fallback);
  assert.equal(
    await fallback.locator("[data-renderer]").getAttribute("data-renderer"),
    "fallback",
  );
  await draw(fallback, 0.8);
  await fallback
    .getByRole("button", { name: "หมุนวงล้อ", exact: true })
    .click();
  await settle(fallback);
  assert.ok((await saved(fallback)).records[0].payout > 0);
  await noOverflow(fallback);
  await fallback.context().close();
  await fallbackBrowser.close();
  console.log("Unavailable WebGL: compatible DOM rendering and settlement OK");

  const lobby = await pageAt();
  await lobby.goto(`${baseURL}/games`);
  const tile = lobby.locator('a[href="/games/solara"]');
  assert.equal(await tile.count(), 1);
  assert.ok((await tile.innerText()).includes("Solara"));
  await tile.click();
  await lobby.locator('[data-renderer="webgl"]').waitFor({ timeout: 30000 });
  await lobby.context().close();
  console.log("Games lobby entry and route OK");
  assert.deepEqual(errors, [], "No uncaught browser errors");
  assert.deepEqual(cspErrors, [], "No weakened CSP or blocked Pixi execution");
  assert.deepEqual(mutations, [], "No database mutation or settlement calls");
  console.log("Solara regression passed. Screenshots: .arena/solara-qa/");
} finally {
  await browser.close();
}
