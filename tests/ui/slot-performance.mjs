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
  for (const game of (process.env.PERF_GAMES ?? "aztec,solara").split(",")) {
    const p = await browser.newPage({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 3,
      reducedMotion: "no-preference",
    });
    await p.addInitScript(() => {
      const stats = {
        draws: [],
        drawCount: 0,
        uploads: 0,
        creates: 0,
        at: 0,
        firstDraw: null,
      };
      window.__gpuProfile = stats;
      for (const GL of [WebGLRenderingContext, WebGL2RenderingContext]) {
        for (const method of ["drawElements", "drawArrays"]) {
          const original = GL.prototype[method];
          GL.prototype[method] = function (...args) {
            stats.drawCount++;
            if (stats.at && stats.firstDraw === null)
              stats.firstDraw = performance.now() - stats.at;
            return original.apply(this, args);
          };
        }
        for (const [method, counter] of [
          ["texImage2D", "uploads"],
          ["texSubImage2D", "uploads"],
          ["createTexture", "creates"],
        ]) {
          const original = GL.prototype[method];
          GL.prototype[method] = function (...args) {
            stats[counter]++;
            return original.apply(this, args);
          };
        }
      }
      const sample = () => {
        if (stats.drawCount) stats.draws.push(stats.drawCount);
        stats.drawCount = 0;
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
      document.addEventListener(
        "click",
        (e) => {
          if (e.target.closest?.(".aztec-spin,.solara-spin")) {
            Object.assign(stats, {
              draws: [],
              drawCount: 0,
              uploads: 0,
              creates: 0,
              at: performance.now(),
              firstDraw: null,
            });
          }
        },
        true,
      );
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
      window.__phaseSamples = {};
      window.__long = [];
      let last = performance.now();
      const loop = (now) => {
        window.__samples.push(now - last);
        const phase =
          document
            .querySelector("[data-aztec-phase],[data-solara-phase]")
            ?.getAttribute("data-aztec-phase") ??
          document
            .querySelector("[data-solara-phase]")
            ?.getAttribute("data-solara-phase");
        (window.__phaseSamples[phase] ??= []).push(now - last);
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
        window.__phaseSamples = {};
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
          phases: Object.fromEntries(
            Object.entries(window.__phaseSamples).map(([phase, values]) => {
              const sorted = values.slice(1).sort((a, b) => a - b);
              return [
                phase,
                {
                  frames: sorted.length,
                  p50: sorted[Math.floor(sorted.length * 0.5)],
                  p95: sorted[Math.floor(sorted.length * 0.95)],
                },
              ];
            }),
          ),
          p50: a[Math.floor(a.length * 0.5)],
          p95: a[Math.floor(a.length * 0.95)],
          over33: a.filter((x) => x > 33.4).length,
          longTasks: window.__long.length,
          maxLongTask: Math.max(0, ...window.__long),
          drawFrames: window.__gpuProfile.draws.length,
          maxDrawCalls: Math.max(0, ...window.__gpuProfile.draws),
          firstDrawMs: window.__gpuProfile.firstDraw,
          textureUploads: window.__gpuProfile.uploads,
          createdTextures: window.__gpuProfile.creates,
        };
      });
      assert.deepEqual(errors, []);
      report.push({ game, mode, durationMs: Date.now() - start, ...data });
      if (!process.env.PERF_BASELINE) {
        assert.ok(
          data.maxDrawCalls <= 4,
          `${game} draw-call budget per RAF bucket`,
        );
        assert.equal(
          data.createdTextures,
          0,
          "No texture allocation during gameplay",
        );
        assert.equal(
          data.textureUploads,
          0,
          "No texture upload during gameplay",
        );
      }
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
  // Opt-in device/runner acceptance gate. Persist evidence BEFORE failing; a
  // resource-budget pass must never be reported as proof of frame-time smoothness.
  if (process.env.PERF_MAX_P95_MS) {
    const budget = Number(process.env.PERF_MAX_P95_MS);
    assert.ok(Number.isFinite(budget) && budget > 0, "Valid frame-time budget");
    for (const row of report)
      assert.ok(
        row.frames >= 20 && row.p95 <= budget,
        `${row.game}/${row.mode}: p95=${row.p95}ms, samples=${row.frames}, budget=${budget}ms`,
      );
  }
} finally {
  await browser.close();
}
