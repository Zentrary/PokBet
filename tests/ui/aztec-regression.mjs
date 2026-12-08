/** Website integration regression. Bundled game media is required; Supabase is mocked. */
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
const base = process.env.TEST_BASE_URL ?? "http://localhost:3000";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname));
const key = "tcg_aztec_independent_demo_v1",
  errors = [],
  csp = [],
  writes = [];
const launch = (extra) =>
  chromium.launch({
    executablePath: process.env.BROWSER_EXECUTABLE_PATH || undefined,
    args: ["--no-sandbox", "--disable-dev-shm-usage", ...extra],
  });
const browser = await launch([
  "--use-angle=swiftshader",
  "--enable-unsafe-swiftshader",
]);
await mkdir(".arena/aztec-qa", { recursive: true });
async function create(width = 390, height = 844, engine = browser) {
  const p = await engine.newPage({
    viewport: { width, height },
    reducedMotion: "reduce",
  });
  await p.route("https://fonts.googleapis.com/**", (r) => r.abort());
  await p.route("https://fonts.gstatic.com/**", (r) => r.abort());
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (
      /violates.*Content Security Policy|unsafe-eval.*please use/.test(m.text())
    )
      csp.push(m.text());
  });
  await p.route("**/rest/v1/**", (r) => {
    if (
      r.request().method() !== "GET" &&
      !r.request().url().includes("tcg_site_settings")
    )
      writes.push(r.request().url());
    return r.fulfill({
      status: 200,
      contentType: "application/json",
      body: "[]",
    });
  });
  await p.route("**/auth/v1/**", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: "null" }),
  );
  return p;
}
async function go(p) {
  await p.goto(base + "/games/aztec");
  await p
    .getByRole("button", { name: /^บัญชีทดลอง/ })
    .waitFor({ timeout: 30000 });
  await p.getByRole("button", { name: /^บัญชีทดลอง/ }).click();
  await p
    .locator('[data-aztec-renderer]:not([data-aztec-renderer="loading"])')
    .waitFor({ timeout: 30000 });
}
async function noOverflow(p) {
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
    false,
  );
}
async function state(p) {
  return p.evaluate((key) => JSON.parse(localStorage.getItem(key)), key);
}
async function settle(p) {
  await p.waitForFunction(
    () =>
      document.querySelector("[data-aztec-phase]").dataset.aztecPhase ===
      "settled",
    { timeout: 30000 },
  );
}
async function seed(p, seed) {
  await p.evaluate((seed) => {
    let n = seed;
    Object.defineProperty(crypto, "getRandomValues", {
      configurable: true,
      value: (a) => {
        for (let i = 0; i < a.length; i++) {
          n ^= n << 13;
          n ^= n >>> 17;
          n ^= n << 5;
          a[i] = n >>> 0;
        }
        return a;
      },
    });
  }, seed);
}
async function constant(p, n) {
  await p.evaluate((n) => {
    Object.defineProperty(crypto, "getRandomValues", {
      configurable: true,
      value: (a) => {
        a.fill(Math.floor(n * 2 ** 32));
        return a;
      },
    });
  }, n);
}
try {
  for (const [width, height] of [
    [320, 740],
    [390, 844],
    [768, 1024],
    [1024, 900],
    [1440, 900],
  ]) {
    const p = await create(width, height);
    await go(p);
    assert.equal(
      await p
        .locator("[data-aztec-renderer]")
        .getAttribute("data-aztec-renderer"),
      "webgl",
    );
    await noOverflow(p);
    assert.ok(
      await p
        .locator(".aztec-machine")
        .evaluate((e) => e.getBoundingClientRect().bottom <= innerHeight + 1),
    );
    await p.screenshot({
      path: `.arena/aztec-qa/${width}.png`,
      fullPage: true,
    });
    await p
      .getByRole("button", { name: "ตั้งค่าเดิมพันทดลอง", exact: true })
      .click();
    assert.equal(
      await p.locator("dialog.aztec-dialog").evaluate((e) => e.open),
      true,
    );
    assert.ok(
      await p
        .locator("dialog.aztec-dialog")
        .evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
    );
    const centered = await p
      .locator(".aztec-bet-wheels > div")
      .evaluateAll((wheels) =>
        wheels.map((w) => {
          const b = w.querySelector(".selected").getBoundingClientRect(),
            r = w.getBoundingClientRect();
          return Math.abs((b.top + b.bottom - r.top - r.bottom) / 2) < 3;
        }),
      );
    assert.ok(
      centered.every(Boolean),
      "Selected coin and level must line up at the center",
    );
    await p.keyboard.press("Escape");
    await p.getByRole("button", { name: "เมนูเกม", exact: true }).click();
    await p.getByRole("button", { name: "ตารางจ่าย", exact: true }).click();
    assert.equal(await p.locator(".aztec-paytable > div").count(), 12);
    assert.ok(
      await p
        .locator("dialog.aztec-dialog")
        .evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
    );
    await p.getByRole("button", { name: "กฎ", exact: true }).click();
    assert.ok(
      (await p.locator("dialog.aztec-dialog").innerText()).includes(
        "ไม่ใช่ซอฟต์แวร์",
      ),
    );
    await p.keyboard.press("Escape");
    await p.close();
    console.log(
      `Responsive cabinet, centered bet wheels, rules/paytable: ${width}px OK`,
    );
  }
  const p = await create();
  await go(p);
  await p
    .getByRole("button", { name: "ตั้งค่าเดิมพันทดลอง", exact: true })
    .click();
  await p.getByRole("button", { name: "เดิมพันสูงสุด", exact: true }).click();
  assert.equal(await p.locator("[data-aztec-draft]").innerText(), "180.00");
  await p.getByRole("button", { name: "ยืนยัน", exact: true }).click();
  assert.equal(await p.locator("[data-aztec-bet]").innerText(), "180.00");
  await p
    .getByRole("button", { name: "ตั้งค่าเดิมพันทดลอง", exact: true })
    .click();
  await p
    .locator(".aztec-bet-wheels > div")
    .first()
    .getByRole("button", { name: "0.30", exact: true })
    .click();
  await p
    .locator(".aztec-level-wheel")
    .getByRole("button", { name: "2", exact: true })
    .click();
  await p.getByRole("button", { name: "ยืนยัน", exact: true }).click();
  assert.equal(await p.locator("[data-aztec-bet]").innerText(), "12.00");
  await p.getByRole("button", { name: "เปิดเสียง", exact: true }).click();
  await p.getByRole("button", { name: "ปิดเสียง", exact: true }).click();
  await seed(p, 2);
  await p.getByRole("button", { name: "หมุนวงล้อทดลอง", exact: true }).click();
  assert.equal(
    await p
      .getByRole("button", { name: "ตั้งค่าเดิมพันทดลอง", exact: true })
      .isDisabled(),
    true,
  );
  await settle(p);
  let s = await state(p);
  assert.equal(s.records.length, 1);
  assert.equal(s.records[0].payout, 281.35);
  assert.equal(s.credits, 100000 - 12 + 281.35);
  assert.equal(
    await p.locator("[data-aztec-credits]").innerText(),
    "100,269.35",
  );
  await p.screenshot({ path: ".arena/aztec-qa/win.png", fullPage: true });
  await p.getByRole("button", { name: "เมนูเกม", exact: true }).click();
  await p.getByRole("button", { name: "ประวัติ", exact: true }).click();
  assert.equal(await p.locator(".aztec-history > div").count(), 1);
  await p.keyboard.press("Escape");
  console.log(
    "Bet formula, winning cascades, gold-to-Wild sequence, exact payout/history OK",
  );
  await constant(p, 0.99999);
  await p.getByRole("button", { name: "หมุนวงล้อทดลอง", exact: true }).click();
  await settle(p);
  s = await state(p);
  assert.equal(s.records[0].bonus, 20);
  assert.equal(s.records[0].payout, 0);
  assert.equal(s.credits, 100269.35 - 12);
  assert.ok(
    (await p.locator(".aztec-bonus-link").innerText()).includes("20/20"),
  );
  console.log(
    "Natural Scatter bonus: 20 spins, no retriggers and one demo debit OK",
  );
  await p.getByRole("button", { name: /ชมโบนัสฟรี/ }).click();
  await p.getByRole("button", { name: "เริ่มชมโบนัส", exact: true }).click();
  await settle(p);
  s = await state(p);
  assert.equal(s.records[0].cost, 0);
  assert.equal(s.records[0].preview, true);
  assert.equal(s.records[0].bonus, 10);
  assert.equal(s.records.length, 3);
  console.log("Explicit free bonus preview: 10 free spins and zero cost OK");
  await seed(p, 5);
  await p.getByRole("button", { name: "หมุนวงล้อทดลอง", exact: true }).click();
  const pending = await state(p);
  assert.equal(pending.records.length, 4);
  await p.reload();
  await p.getByRole("button", { name: /^บัญชีทดลอง/ }).waitFor();
  assert.deepEqual(await state(p), pending);
  await p.getByRole("button", { name: /^บัญชีทดลอง/ }).click();
  await p.locator('[data-aztec-renderer="webgl"]').waitFor({ timeout: 30000 });
  await p.getByRole("button", { name: /^en$/i }).click();
  await p.getByRole("button", { name: "Game menu", exact: true }).click();
  await p.getByRole("button", { name: "Rules", exact: true }).click();
  assert.ok(
    (await p.locator("dialog.aztec-dialog").innerText()).includes(
      "No certified RTP/RNG",
    ),
  );
  await p.close();
  console.log("Mid-round reload, persistent demo credits and English rules OK");
  const glOff = await launch(["--disable-webgl"]);
  const f = await create(390, 844, glOff);
  await go(f);
  assert.equal(
    await f
      .locator("[data-aztec-renderer]")
      .getAttribute("data-aztec-renderer"),
    "fallback",
  );
  await seed(f, 5);
  await f.getByRole("button", { name: "หมุนวงล้อทดลอง", exact: true }).click();
  await settle(f);
  assert.ok((await state(f)).records[0].payout > 0);
  await f.close();
  await glOff.close();
  console.log("Disabled WebGL: independent DOM fallback and demo payout OK");
  const missing = await create();
  await missing.route("**/games/aztec/media/manifest.json", (r) =>
    r.fulfill({ status: 404, body: "not installed" }),
  );
  await missing.goto(base + "/games/aztec");
  await missing.getByText("โหลดภาพเกมไม่สำเร็จ", { exact: true }).waitFor();
  assert.equal(
    await missing.getByRole("button", { name: /^บัญชีทดลอง/ }).count(),
    0,
  );
  await noOverflow(missing);
  await missing.close();
  console.log(
    "Failed media load: visible error notice, no pretend gameplay OK",
  );
  const lobby = await create();
  await lobby.goto(base + "/games");
  const tile = lobby.locator('a[href="/games/aztec"]');
  assert.equal(await tile.count(), 1);
  assert.ok(!(await tile.innerText()).includes("ทดลองเล่นเท่านั้น"));
  await tile.click();
  await lobby.getByRole("button", { name: /^บัญชีทดลอง/ }).waitFor();
  await lobby.close();
  assert.deepEqual(errors, [], "No uncaught page errors");
  assert.deepEqual(csp, [], "No Pixi CSP violations");
  assert.deepEqual(writes, [], "No account settlement or mutation RPCs");
  console.log(
    "Aztec independent demo regression passed. Screenshots: .arena/aztec-qa/",
  );
} finally {
  await browser.close();
}
