/** Independent interaction regression; never calls or copies the reference site. */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
const base = process.env.TEST_BASE_URL ?? "http://localhost:3001";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname));
const browser = await chromium.launch({
  executablePath: process.env.BROWSER_EXECUTABLE_PATH || undefined,
  args: [
    "--no-sandbox",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
  ],
});
const errors = [],
  writes = [];
const key = "tcg_aztec_independent_demo_v1";
const today = new Date().toLocaleDateString("en-CA", {
  timeZone: "Asia/Bangkok",
});
const yesterday = new Date(Date.now() - 86400000).toLocaleDateString("en-CA", {
  timeZone: "Asia/Bangkok",
});
const row = (id, day, cost, payout) => ({
  id,
  at: `${day}T12:00:00+07:00`,
  cost,
  payout,
  bet: 12,
  bonus: 0,
  preview: cost === 0,
});
await mkdir(".arena/aztec-interactions", { recursive: true });
async function create(width, height, credits = 100000) {
  const p = await browser.newPage({
    viewport: { width, height },
    reducedMotion: "reduce",
  });
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/rest/v1/**", (r) => {
    if (
      r.request().method() !== "GET" &&
      !r.request().url().includes("tcg_site_settings")
    )
      writes.push(r.request().url());
    return r.fulfill({ json: [] });
  });
  await p.route("**/auth/v1/**", (r) => r.fulfill({ json: null }));
  await p.addInitScript(
    ({ key, records, credits }) =>
      localStorage.setItem(
        key,
        JSON.stringify({ version: 1, credits, records }),
      ),
    {
      key,
      credits,
      records: [
        row("today-round", today, 12, 20),
        row("yesterday-round", yesterday, 12, 0),
      ],
    },
  );
  await p.goto(base + "/games/aztec");
  await p.getByRole("button", { name: /^บัญชีทดลอง/ }).click();
  await p
    .locator('[data-aztec-renderer]:not([data-aztec-renderer="loading"])')
    .waitFor({ timeout: 30000 });
  return p;
}
const button = (p, name) => p.getByRole("button", { name, exact: true });
try {
  for (const [width, height] of [
    [320, 740],
    [390, 844],
    [768, 1024],
    [1440, 900],
    [844, 390],
  ]) {
    const p = await create(width, height);
    const panel = p.locator("dialog.aztec-panel");
    await button(p, "เปิดกระเป๋าทดลอง").click();
    if (width <= 540)
      assert.equal(
        await panel.evaluate((e) =>
          Math.round(e.getBoundingClientRect().width),
        ),
        width,
      );
    assert.equal(await panel.getAttribute("data-aztec-panel"), "wallet");
    assert.equal(
      await panel.locator(".aztec-cash-wallet > strong").innerText(),
      "100,000.00",
    );
    assert.equal(await panel.locator(".aztec-menu-shortcuts").count(), 0);
    await p.keyboard.press("Escape");
    await button(p, "เมนูเกม").click();
    assert.equal(await panel.getAttribute("data-aztec-panel"), "menu");
    await button(p, "ตารางจ่าย").click();
    assert.equal(await panel.locator(".aztec-paycard").count(), 11);
    await button(p, "กฎ").click();
    await panel
      .locator(".aztec-dialog-body")
      .evaluate((e) => (e.scrollTop = 160));
    const scroll = await panel
      .locator(".aztec-dialog-body")
      .evaluate((e) => e.scrollTop);
    await button(p, "ออก").click();
    await p.getByRole("alertdialog").waitFor();
    assert.equal(await panel.getAttribute("data-aztec-panel"), "rules");
    assert.equal(
      await panel.locator(".aztec-dialog-content").evaluate((e) => e.inert),
      true,
    );
    assert.equal(
      await p.evaluate(() => document.activeElement.textContent),
      "ยกเลิก",
    );
    await p.screenshot({ path: `.arena/aztec-interactions/exit-${width}.png` });
    await p.keyboard.press("Escape");
    assert.equal(await p.getByRole("alertdialog").count(), 0);
    assert.equal(await panel.evaluate((e) => e.open), true);
    await p.waitForFunction(
      () => document.activeElement?.textContent === "ออก",
    );
    assert.equal(
      await panel.locator(".aztec-dialog-body").evaluate((e) => e.scrollTop),
      scroll,
    );
    await button(p, "ประวัติ").click();
    assert.equal(await panel.locator(".aztec-history-row").count(), 1);
    assert.match(
      await panel.locator(".aztec-history-totals").innerText(),
      /12.00.*8.00/s,
    );
    await p.getByRole("tab", { name: "7 วันที่ผ่านมา", exact: true }).click();
    assert.equal(await panel.locator(".aztec-history-row").count(), 2);
    await p.getByRole("tab", { name: "กำหนดเอง", exact: true }).click();
    await p.getByLabel("จากวันที่", { exact: true }).fill(yesterday);
    await p.getByLabel("ถึงวันที่", { exact: true }).fill(yesterday);
    assert.equal(await panel.locator(".aztec-history-row").count(), 1);
    assert.match(
      await panel.locator(".aztec-history-row").innerText(),
      /-12.00/,
    );
    await p.getByLabel("จากวันที่", { exact: true }).fill(today);
    await panel.getByRole("alert").waitFor();
    assert.equal(await panel.locator(".aztec-history-row").count(), 0);
    await p.keyboard.press("Escape");
    await button(p, "ตั้งค่าเดิมพันทดลอง").click();
    await button(p, "เดิมพันสูงสุด").click();
    assert.equal(
      await panel.locator("[data-aztec-draft]").innerText(),
      "180.00",
    );
    await p.keyboard.press("Escape");
    assert.equal(await p.locator("[data-aztec-bet]").innerText(), "12.00");
    await button(p, "ตั้งค่าเดิมพันทดลอง").click();
    const total = p.getByRole("listbox", { name: "จำนวนเดิมพัน", exact: true });
    await total.focus();
    await p.keyboard.press("End");
    assert.equal(
      await panel.locator("[data-aztec-draft]").innerText(),
      "180.00",
    );
    await button(p, "ยืนยัน").click();
    assert.equal(await p.locator("[data-aztec-bet]").innerText(), "180.00");
    await button(p, "ตั้งค่าเดิมพันทดลอง").click();
    await p.getByRole("listbox", { name: "ระดับเดิมพัน", exact: true }).focus();
    await p.keyboard.press("Home");
    await button(p, "ยืนยัน").click();
    assert.equal(await p.locator("[data-aztec-bet]").innerText(), "18.00");
    await button(p, "เมนูเกม").click();
    await button(p, "หมุนอัตโนมัติ").click();
    assert.equal(await panel.getAttribute("data-aztec-panel"), "auto");
    assert.equal(await panel.locator(".aztec-auto-options button").count(), 5);
    await button(p, "30").click();
    assert.equal(await button(p, "30").getAttribute("aria-pressed"), "true");
    await p.screenshot({ path: `.arena/aztec-interactions/auto-${width}.png` });
    await p.keyboard.press("Escape");
    await button(p, "กลับหน้าเกม").click();
    await p.getByRole("alertdialog").waitFor();
    await button(p, "ยกเลิก").click();
    assert.ok(p.url().endsWith("/games/aztec"));
    assert.equal(
      await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
    );
    console.log(
      `Wallet/menu, draft/confirm/keyboard, scroll/nav/exit, Bangkok history, auto chooser: ${width}x${height} OK`,
    );
    await p.close();
  }
  const p = await create(390, 844);
  await p.evaluate(() => {
    let n = 2;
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
  });
  await button(p, "เมนูเกม").click();
  await button(p, "หมุนอัตโนมัติ").click();
  await button(p, "เริ่ม").click();
  await p.waitForFunction(
    (key) => JSON.parse(localStorage.getItem(key)).records.length > 2,
    key,
  );
  await button(p, "หยุดหมุนอัตโนมัติ").click();
  await p.waitForFunction(
    () => !document.querySelector(".aztec-spin").disabled,
  );
  const rounds = await p.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)).records.length,
    key,
  );
  await p.waitForTimeout(1400);
  assert.equal(
    await p.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)).records.length,
      key,
    ),
    rounds,
  );
  console.log(
    "Autoplay counts down and stop does not cancel or repeat a committed round OK",
  );
  await button(p, "เมนูเกม").click();
  await button(p, "หมุนอัตโนมัติ").click();
  await button(p, "เริ่ม").click();
  await p.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await p.waitForTimeout(750);
  assert.equal(await button(p, "หยุดหมุนอัตโนมัติ").count(), 0);
  await p.close();
  const empty = await create(390, 844, 0);
  await button(empty, "เมนูเกม").click();
  await button(empty, "หมุนอัตโนมัติ").click();
  await button(empty, "เริ่ม").click();
  await empty.waitForTimeout(850);
  assert.equal(await button(empty, "หยุดหมุนอัตโนมัติ").count(), 0);
  assert.equal(
    await empty.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)).records.length,
      key,
    ),
    2,
  );
  await empty.close();
  console.log("Hidden page and insufficient credits stop queued autoplay OK");
  const leave = await create(390, 844);
  await button(leave, "เมนูเกม").click();
  await button(leave, "กฎ").click();
  await button(leave, "ออก").click();
  await leave
    .getByRole("alertdialog")
    .getByRole("button", { name: "ออก", exact: true })
    .click();
  await leave.waitForURL(base + "/games");
  await leave.close();
  assert.deepEqual(errors, []);
  assert.deepEqual(writes, []);
  console.log(
    "Confirmed exit navigates; no page errors or demo settlement writes. Interaction suite passed.",
  );
} finally {
  await browser.close();
}
