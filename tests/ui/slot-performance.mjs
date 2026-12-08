/** Local software-GPU diagnostic, not a physical-device FPS guarantee. */
import assert from "node:assert/strict";
import { writeFile, mkdir } from "node:fs/promises";
import { chromium } from "playwright";
const base = process.env.TEST_BASE_URL ?? "http://localhost:3001";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname));
const browser = await chromium.launch({
  executablePath: process.env.BROWSER_EXECUTABLE_PATH,
  args: [
    "--no-sandbox",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
  ],
});
const report = [];
try {
  for (const game of ["aztec", "solara"]) {
    const p = await browser.newPage({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 3,
      reducedMotion: "no-preference",
    });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.route("https://fonts.googleapis.com/**", (r) => r.abort());
    await p.route("https://fonts.gstatic.com/**", (r) => r.abort());
    await p.route("**/rest/v1/**", (r) => r.fulfill({ json: [] }));
    await p.route("**/auth/v1/**", (r) => r.fulfill({ json: null }));
    await p.goto(base + "/games/" + game);
    await p.getByRole("button", { name: /^บัญชีทดลอง/ }).click();
    await p
      .locator(
        game === "aztec"
          ? '[data-aztec-renderer="webgl"]'
          : '[data-renderer="webgl"]',
      )
      .waitFor({ timeout: 30000 });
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
      window.__samples = [];
      window.__long = [];
      let last = performance.now();
      const loop = (now) => {
        window.__samples.push(now - last);
        last = now;
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
      new PerformanceObserver((list) =>
        window.__long.push(...list.getEntries().map((e) => e.duration)),
      ).observe({ type: "longtask", buffered: false });
    });
    const spin = p.locator(game === "aztec" ? ".aztec-spin" : ".solara-spin");
    for (const mode of ["normal", "turbo"]) {
      if (mode === "turbo")
        await p.getByRole("button", { name: /หมุนเร็ว/ }).click();
      await p.evaluate(() => {
        window.__samples = [];
        window.__long = [];
      });
      const start = Date.now();
      await spin.click();
      await p.waitForFunction(
        (game) =>
          document
            .querySelector(
              game === "aztec" ? "[data-aztec-phase]" : "[data-solara-phase]",
            )
            ?.getAttribute(
              game === "aztec" ? "data-aztec-phase" : "data-solara-phase",
            ) === "settled",
        game,
        { timeout: 90000 },
      );
      const data = await p.evaluate(() => {
        const a = window.__samples.slice(1).sort((a, b) => a - b),
          c = document.querySelector("canvas");
        return {
          canvas: [c.width, c.height],
          css: [Math.round(c.clientWidth), Math.round(c.clientHeight)],
          frames: a.length,
          p50: a[Math.floor(a.length * 0.5)],
          p95: a[Math.floor(a.length * 0.95)],
          over33: a.filter((x) => x > 33.4).length,
          longTasks: window.__long.length,
          maxLongTask: Math.max(0, ...window.__long),
        };
      });
      assert.deepEqual(errors, []);
      report.push({ game, mode, durationMs: Date.now() - start, ...data });
      assert.ok(
        data.canvas[0] <= data.css[0] * 2 + 2,
        "Bounded phone canvas pixel budget",
      );
    }
    await p.close();
  }
  await mkdir(".arena", { recursive: true });
  const path = process.env.PERF_REPORT ?? ".arena/slots-performance.json";
  await writeFile(path, JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
}
