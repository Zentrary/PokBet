/** Presentation + client recovery test. ALL auth/wallet traffic is mocked. Never stakes live funds. */
import assert from "node:assert/strict";
import { readFileSync, mkdirSync } from "node:fs";
import { chromium } from "playwright";
const base = process.env.TEST_BASE_URL ?? "http://localhost:3001";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname));
const env = readFileSync(".env.local", "utf8");
const project = new URL(
  env.match(/^NEXT_PUBLIC_SUPABASE_URL=["']?([^\s"']+)/m)[1],
).hostname.split(".")[0];
const uid = "00000000-0000-4000-8000-000000000001";
const user = {
  id: uid,
  aud: "authenticated",
  role: "authenticated",
  email: "mock@example.test",
  app_metadata: {},
  user_metadata: {},
  created_at: new Date().toISOString(),
};
const b64 = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const token =
  b64({ alg: "HS256", typ: "JWT" }) +
  "." +
  b64({
    sub: uid,
    exp: Math.floor(Date.now() / 1000) + 3600,
    aud: "authenticated",
    role: "authenticated",
  }) +
  ".mock";
const session = {
  access_token: token,
  refresh_token: "mock-refresh",
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  expires_in: 3600,
  token_type: "bearer",
  user,
};
const config = {
  revision: 1,
  enabled: true,
  max_stake: 180,
  payout_percent: 100,
  scatter_weight: 2.4,
  gold_chance: 0.055,
};
const solaraConfig = {
  revision: 1,
  enabled: true,
  max_stake: 500,
  payout_percent: 100,
  scatter_weight: 1.3,
  wild_weight: 2,
};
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
mkdirSync(".arena/aztec-wallet-qa", { recursive: true });
async function pageFor(
  width,
  height,
  logged = false,
  fallback = true,
  admin = false,
) {
  const p = await browser.newPage({
    viewport: { width, height },
    reducedMotion: "no-preference",
    deviceScaleFactor: Number(process.env.SLOT_TEST_DPR ?? 1),
    hasTouch: process.env.SLOT_TEST_TOUCH === "1",
    isMobile: process.env.SLOT_TEST_TOUCH === "1" && width < 600,
  });
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("https://fonts.googleapis.com/**", (r) => r.abort());
  await p.route("https://fonts.gstatic.com/**", (r) => r.abort());
  await p.addInitScript(
    ({ key, session, logged, fallback }) => {
      // Exercise iPhone / denied-iframe fallback deterministically.
      if (fallback)
        Element.prototype.requestFullscreen = () =>
          Promise.reject(new Error("unsupported"));
      if (logged) localStorage.setItem(key, JSON.stringify(session));
    },
    { key: `sb-${project}-auth-token`, session, logged, fallback },
  );
  await p.route("**/auth/v1/**", (r) => r.fulfill({ json: { user } }));
  await p.route("**/rest/v1/**", (r) => {
    const url = r.request().url();
    const json = url.includes("tcg_economy_report")
      ? {
          packs: 0,
          hot_packs: [],
          over_packs: [],
          over_90_names: [],
          cheapest: 0,
          priciest: 0,
          card_max_buyback: 0,
        }
      : url.includes("tcg_profiles")
        ? {
            ...user,
            username: "mock",
            display_name: "Mock",
            role: admin ? "admin" : "customer",
            status: "active",
            age: 25,
            locale: "th",
          }
        : url.includes("tcg_wallets")
          ? { balance_points: 1000 }
          : new URL(url).pathname.endsWith("/tcg_solara_config")
            ? solaraConfig
            : new URL(url).pathname.endsWith("/tcg_aztec_config")
              ? config
              : url.includes("tcg_session_check")
                ? { ok: true }
                : [];
    return r.fulfill({ json });
  });
  return p;
}
const renderer = (game) =>
  game === "aztec"
    ? '[data-aztec-renderer]:not([data-aztec-renderer="loading"])'
    : '[data-renderer]:not([data-renderer="loading"])';
const spin = (p, game) =>
  p.locator(game === "aztec" ? ".aztec-spin" : ".solara-spin");
const activateSpin = (p, game) =>
  process.env.SLOT_TEST_TOUCH === "1"
    ? spin(p, game).tap()
    : spin(p, game).click();
async function enter(p, game = "aztec", paid = false) {
  await p.goto(base + "/games/" + game);
  await p
    .getByRole("heading", { name: "เลือกบัญชีก่อนเข้าเกม", exact: true })
    .waitFor();
  await p.getByRole("button", { name: paid ? /^บัญชีจริง/ : /^บัญชีทดลอง/ }).click();
  await p.locator(renderer(game)).waitFor({ timeout: 30000 });
  assert.equal(
    await p.locator('input[type="checkbox"]').count(),
    0,
    "No duplicate in-game consent checkbox",
  );
}
function outcome(game) {
  if (game === "solara")
    return {
      pay: 0,
      awardedFreeSpins: 0,
      capped: false,
      spins: [
        {
          pay: 0,
          freeSpins: 0,
          scatters: 0,
          capped: false,
          steps: [
            {
              grid: Array.from({ length: 5 }, () => ["A", "K", "Q", "J"]),
              wins: [],
              cells: [],
              multiplier: 1,
              pay: 0,
            },
          ],
        },
      ],
    };
  return {
    pay: 0,
    freeSpins: 0,
    capped: false,
    spins: [
      {
        pay: 0,
        freeSpins: 0,
        steps: [
          {
            board: {
              columns: Array.from({ length: 6 }, (_, i) =>
                Array.from({ length: 5 }, (_, j) => ({
                  id: i * 5 + j + 1,
                  symbol: "A",
                  height: 1,
                  gold: false,
                })),
              ),
              top: [null, null, null, null, null, null],
            },
            wins: [],
            removed: [],
            transformed: [],
            multiplier: 1,
            pay: 0,
          },
        ],
      },
    ],
  };
}
const report = [];
async function sampleClicks(p, game) {
  await p.evaluate((game) => {
    window.__audioOpens = 0;
    const Audio = window.AudioContext;
    if (Audio)
      window.AudioContext = class extends Audio {
        constructor(...args) {
          super(...args);
          window.__audioOpens++;
        }
      };
    const canvas = document.querySelector("canvas"),
      button = document.querySelector(
        game === "aztec" ? ".aztec-spin" : ".solara-spin",
      );
    const sample = document.createElement("canvas");
    sample.width = sample.height = 24;
    const ctx = sample.getContext("2d", { willReadFrequently: true });
    const capture = () => {
      ctx.drawImage(
        canvas,
        canvas.width * 0.015,
        canvas.height * (game === "aztec" ? 0.2 : 0.025),
        canvas.width * 0.13,
        canvas.height * 0.12,
        0,
        0,
        24,
        24,
      );
      return ctx.getImageData(0, 0, 24, 24).data;
    };
    button.addEventListener(
      "click",
      () => {
        if (button.disabled) return;
        const before = capture().slice(),
          at = performance.now();
        window.__startTest = {
          at,
          first: null,
          samples: 0,
        };
        const check = () => {
          const now = capture();
          let changed = 0;
          for (let i = 0; i < now.length; i += 4)
            if (
              Math.abs(now[i] - before[i]) +
                Math.abs(now[i + 1] - before[i + 1]) +
                Math.abs(now[i + 2] - before[i + 2]) >
              45
            )
              changed++;
          window.__startTest.samples++;
          if (changed > 24 && window.__startTest.first === null) {
            window.__startTest.first = performance.now() - at;
          }
          if (performance.now() - at < 1500) requestAnimationFrame(check);
        };
        requestAnimationFrame(check);
      },
      { capture: true },
    );
  }, game);
}
async function settled(p, game) {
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
    { timeout: 30000 },
  );
}
async function checkMotion(p, game, label) {
  await p.waitForTimeout(1600);
  const result = await p.evaluate(() => window.__startTest);
  report.push({ game, label, ...result });
  assert.equal(
    await p.evaluate(() => window.__audioOpens),
    0,
    "Muted spins must not open an audio device",
  );
  if (!process.env.LATENCY_BASELINE)
    assert.ok(
      result.first !== null && result.first < (game === "aztec" ? 200 : 650),
      `${game}/${label} visible reel movement must precede delayed response: ${JSON.stringify(result)}`,
    );
}
try {
  for (const game of (process.env.SLOT_TEST_GAMES ?? "aztec,solara").split(
    ",",
  )) {
    for (const [width, turbo] of [
      [390, false],
      [390, true],
      [1440, false],
    ]) {
      const p = await pageFor(width, 844, true);
      // Test-only framebuffer preservation permits pixel evidence, not just a busy flag/phase.
      await p.addInitScript(() => {
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, options) {
          return original.call(
            this,
            type,
            /^webgl/.test(type)
              ? { ...options, preserveDrawingBuffer: true }
              : options,
          );
        };
      });
      let release,
        seen = 0;
      await p.route(`**/api/games/${game}`, async (r) => {
        seen++;
        await new Promise((resolve) => (release = resolve));
        await r.fulfill({
          json: {
            id: `latency-${game}`,
            at: new Date().toISOString(),
            bet: game === "aztec" ? 12 : 50,
            payout: 0,
            balance: game === "aztec" ? 988 : 950,
            config: game === "aztec" ? config : solaraConfig,
            outcome: outcome(game),
          },
        });
      });
      await enter(p, game, true);
      if (turbo) await p.getByRole("button", { name: /หมุนเร็ว/ }).click();
      await sampleClicks(p, game);
      await activateSpin(p, game);
      await checkMotion(
        p,
        game,
        `wallet-${width}-${turbo ? "turbo" : "normal"}`,
      );
      assert.equal(seen, 1);
      assert.equal(await spin(p, game).isDisabled(), true);
      assert.equal(
        await p
          .locator(
            game === "aztec" ? "[data-aztec-credits]" : "[data-solara-credits]",
          )
          .innerText(),
        "1,000.00",
        "No fake wallet result/balance before server ack",
      );
      release();
      await settled(p, game);
      assert.equal(seen, 1);
      await p.close();
    }
    const p = await pageFor(390, 844, false);
    await p.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, options) {
        return original.call(
          this,
          type,
          /^webgl/.test(type)
            ? { ...options, preserveDrawingBuffer: true }
            : options,
        );
      };
    });
    let paidCalls = 0;
    await p.route(`**/api/games/${game}`, (r) => {
      paidCalls++;
      return r.abort();
    });
    await enter(p, game);
    await sampleClicks(p, game);
    for (let round = 0; round < 2; round++) {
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
      await activateSpin(p, game);
      await checkMotion(p, game, `demo-${round === 0 ? "cold" : "repeat"}`);
      await settled(p, game);
    }
    assert.equal(paidCalls, 0);
    await p.close();
    const failure = await pageFor(390, 844, true);
    let releaseFailure,
      requests = [];
    await failure.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, options) {
        return original.call(
          this,
          type,
          /^webgl/.test(type)
            ? { ...options, preserveDrawingBuffer: true }
            : options,
        );
      };
    });
    await failure.route(`**/api/games/${game}`, async (r) => {
      requests.push(r.request().postDataJSON());
      await new Promise((resolve) => (releaseFailure = resolve));
      if (requests.length === 1) return r.abort("failed");
      await r.fulfill({
        json: {
          id: `recovered-${game}`,
          at: new Date().toISOString(),
          bet: game === "aztec" ? 12 : 50,
          payout: 0,
          balance: game === "aztec" ? 988 : 950,
          config: game === "aztec" ? config : solaraConfig,
          outcome: outcome(game),
        },
      });
    });
    await enter(failure, game, true);
    await sampleClicks(failure, game);
    await activateSpin(failure, game);
    await checkMotion(failure, game, "lost-response");
    releaseFailure();
    await failure
      .getByRole("alert")
      .filter({ hasText: "RESULT_UNKNOWN_RETRY" })
      .waitFor();
    await failure.waitForFunction(
      (game) =>
        document.querySelector(
          game === "aztec" ? ".aztec-spin" : ".solara-spin",
        )?.disabled === false,
      game,
    );
    assert.equal(
      await failure
        .locator(
          game === "aztec" ? "[data-aztec-credits]" : "[data-solara-credits]",
        )
        .innerText(),
      "1,000.00",
    );
    await activateSpin(failure, game);
    await checkMotion(failure, game, "same-key-retry");
    assert.deepEqual(requests[1], requests[0]);
    releaseFailure();
    await settled(failure, game);
    assert.equal(requests.length, 2);
    await failure.close();
  }
  console.log(JSON.stringify(report, null, 2));
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
