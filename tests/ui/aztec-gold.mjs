import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
const base = process.env.TEST_BASE_URL ?? "http://localhost:3004";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname));
const browser = await chromium.launch({
  executablePath: process.env.BROWSER_EXECUTABLE_PATH,
  args: [
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
  ],
});
const errors = [];
mkdirSync(".arena/aztec-gold", { recursive: true });
try {
  for (const width of [320, 390, 1280]) {
    const context = await browser.newContext({
      viewport: { width, height: 950 },
      reducedMotion: "reduce",
    });
    await context.routeWebSocket("**/realtime/**", (ws) => ws.close());
    await context.route("**/*", (r) => {
      if (new URL(r.request().url()).origin === new URL(base).origin)
        return r.continue();
      return r.fulfill({ json: [] });
    });
    const p = await context.newPage();
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(base + "/games");
    const entry = p.getByRole("link", { name: "Aztec Gold", exact: true });
    assert.equal(await entry.count(), 1, "Aztec Gold must be discoverable in the lobby");
    await entry.scrollIntoViewIfNeeded();
    assert.match(await entry.innerText(), /ทดลองเล่น|DEMO ONLY/);
    assert.equal(await entry.getAttribute("href"), "/games/aztec-gold");
    await entry.click();

    await p.getByRole("heading", { name: "AZTEC GOLD" }).waitFor();
    await p.locator("[data-slot-status=idle]").waitFor();
    await p.getByRole("button", { name: /^SPIN/ }).click();
    await p
      .locator('[data-slot-seq="1"][data-slot-status=idle]')
      .waitFor({ timeout: 30000 });
    assert.equal(
      await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
      `overflow ${width}`,
    );
    await p.getByRole("button", { name: "Refill / reset demo" }).click();
    await p.getByRole("button", { name: /DEMO LABORATORY/ }).click();
    await p.getByLabel("Feature showcase", { exact: true }).selectOption("52");
    await p.getByRole("button", { name: /^SPIN/ }).click();
    const modal = p.getByRole("dialog", { name: "pick bonus" });
    await modal.waitFor({ timeout: 30000 });
    for (const i of [1, 2, 3]) {
      await modal
        .getByRole("button", { name: `Pick tablet ${i}`, exact: true })
        .click();
      await p.waitForTimeout(100);
    }
    await modal.waitFor({ state: "hidden" });
    await p
      .getByRole("button", { name: "Features, rules & paytable", exact: true })
      .click();
    await p.getByLabel("Search slot features").fill("Jackpot");
    assert.equal(await p.locator(".ag-feature-list label").count(), 3);
    await p.getByLabel("Search slot features").fill("");
    assert.equal(await p.locator(".ag-feature-list label").count(), 70);
    await p
      .getByRole("dialog")
      .getByRole("button", { name: "close", exact: true })
      .click();
    await p.getByRole("button", { name: "Refill / reset demo" }).click();
    await p.waitForTimeout(800);
    await p.screenshot({
      path: `.arena/aztec-gold/${width}.png`,
      fullPage: true,
    });
    assert.equal(
      await p.locator("canvas").count(),
      5,
      "Five Pixi reel canvases",
    );
    await context.close();
    console.log(
      `PASS actual server demo spin, interactive pick bonus, 70 features and Pixi: ${width}px`,
    );
  }
  const fallback = await browser.newContext({
    viewport: { width: 390, height: 950 },
    reducedMotion: "reduce",
  });
  await fallback.routeWebSocket("**/realtime/**", (ws) => ws.close());
  await fallback.route("**/*", (r) =>
    new URL(r.request().url()).origin === new URL(base).origin
      ? r.continue()
      : r.fulfill({ json: [] }),
  );
  await fallback.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      if (String(type).includes("webgl") || type === "webgpu") return null;
      return getContext.call(this, type, ...args);
    };
  });
  const page = await fallback.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base + "/games/aztec-gold");
  await page.locator(".ag-glyphs").first().waitFor();
  let dropped = false,
    confirmed;
  await page.route("**/api/games/aztec-gold", async (route) => {
    if (route.request().method() === "POST" && !dropped) {
      dropped = true;
      confirmed = await (await route.fetch()).json();
      return route.abort("failed");
    }
    return route.continue();
  });
  await page.getByRole("button", { name: /^SPIN/ }).click();
  await page
    .getByRole("button", { name: /Retry unconfirmed request/ })
    .waitFor();
  await page.reload();
  await page.getByRole("button", { name: /Retry unconfirmed request/ }).click();
  await page
    .locator('[data-slot-seq="1"][data-slot-status=idle]')
    .waitFor({ timeout: 30000 });
  assert.equal(confirmed.state.seq, 1);
  assert.equal(await page.locator(".ag-glyphs").count(), 5);
  assert.equal(
    await page.evaluate(() =>
      sessionStorage.getItem("pokbet.aztec-gold.pending.v1"),
    ),
    null,
  );
  assert.equal(await page.locator(".ag-error").count(), 0);
  await fallback.close();
  console.log("PASS WebGL text fallback and lost-response retry after reload");
  const api = await browser.newContext();
  const request = {
    action: "spin",
    bet: 10,
    demo: true,
    requestId: crypto.randomUUID(),
    config: {
      mode: "lines",
      variant: "STANDARD",
      volatility: "high",
      hitFrequency: 25,
      enabled: [],
      force: 70,
      ante: false,
    },
  };
  const first = await api.request.post(base + "/api/games/aztec-gold", {
    data: request,
  });
  assert.equal(first.status(), 200);
  const a = await first.json();
  assert.equal(a.payout, 250000);
  assert.equal(a.state.balance, 259990);
  const replay = await api.request.post(base + "/api/games/aztec-gold", {
    data: request,
  });
  assert.deepEqual(
    await replay.json(),
    a,
    "First request without a token must be idempotent",
  );
  const changed = await api.request.post(base + "/api/games/aztec-gold", {
    data: { ...request, bet: 20 },
  });
  assert.equal(changed.status(), 400);
  const tamper = await api.request.post(base + "/api/games/aztec-gold", {
    data: {
      ...request,
      requestId: crypto.randomUUID(),
      token: a.token.slice(0, -5) + "abcde",
    },
  });
  assert.equal(tamper.status(), 400);
  const paid = await api.request.post(base + "/api/games/aztec-gold", {
    data: { ...request, requestId: crypto.randomUUID(), demo: false },
  });
  assert.equal(paid.status(), 403);
  console.log(
    "PASS request replay, payload conflict, signed-state tampering and real-play gate",
  );
  await api.close();
  assert.deepEqual(errors, []);
  console.log("PASS no browser page errors");
} finally {
  await browser.close();
}
