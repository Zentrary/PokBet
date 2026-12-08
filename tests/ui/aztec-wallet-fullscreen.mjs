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
    reducedMotion: "reduce",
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
try {
  if (!process.env.TEST_ADMIN_ONLY) {
    for (const game of ["aztec", "solara"]) {
      for (const [w, h] of [
        [390, 844],
        [1440, 900],
        [844, 390],
      ]) {
        const p = await pageFor(w, h);
        await enter(p, game);
        await p.getByRole("button", { name: "เต็มหน้าจอ", exact: true }).click();
        const root = p.locator(game === "aztec" ? ".aztec-root" : ".solara");
        await p
          .locator(
            (game === "aztec" ? ".aztec-root" : ".solara") + ".game-expanded",
          )
          .waitFor();
        const rect = await root.boundingBox();
        assert.equal(rect.x, 0);
        assert.equal(rect.y, 0);
        assert.ok(
          Math.abs(rect.width - w) < 2 && Math.abs(rect.height - h) < 2,
        );
        await p.waitForFunction(() => {
          const c = document.querySelector("canvas");
          if (!c) return false;
          const host = c.parentElement.getBoundingClientRect(),
            rect = c.getBoundingClientRect();
          return (
            Math.abs(rect.width - host.width) < 2 &&
            Math.abs(rect.height - host.height) < 2
          );
        });
        await p.screenshot({
          path: `.arena/aztec-wallet-qa/${game}-fullscreen-${w}.png`,
        });
        await p
          .getByRole("button", { name: "ออกจากเต็มหน้าจอ", exact: true })
          .click();
        await p.getByRole("button", { name: "เต็มหน้าจอ", exact: true }).click();
        await p.keyboard.press("Escape");
        await p.waitForFunction(
          (selector) =>
            !document
              .querySelector(selector)
              .classList.contains("game-expanded"),
          game === "aztec" ? ".aztec-root" : ".solara",
        );
        await p.close();
        console.log(`${game} entry popup + viewport fullscreen ${w}×${h} OK`);
      }
      const p = await pageFor(390, 844, true),
        calls = [];
      const bet = game === "aztec" ? 12 : 50;
      await p.route(`**/api/games/${game}`, (r) => {
        const input = r.request().postDataJSON();
        calls.push(input);
        if (calls.length === 1) return r.abort("failed");
        assert.deepEqual(input, calls[0]);
        return r.fulfill({
          json: {
            id: `mock-${game}`,
            at: new Date().toISOString(),
            bet,
            payout: 0,
            balance: 1000 - bet,
            config: game === "aztec" ? config : solaraConfig,
            outcome: outcome(game),
          },
        });
      });
      await enter(p, game, true);
      if (game === "aztec") {
        await p
          .getByRole("button", { name: "ตั้งค่าเดิมพันกระเป๋าเว็บ", exact: true })
          .click();
        const totals = await p
          .getByRole("listbox", { name: "จำนวนเดิมพัน", exact: true })
          .getByRole("option")
          .allTextContents();
        assert.ok(
          totals.length > 0 &&
            totals.every(
              (n) =>
                Number.isInteger(Number(n)) && Number(n) <= config.max_stake,
            ),
        );
        await p.getByRole("button", { name: "เดิมพันสูงสุด", exact: true }).click();
        assert.equal(
          await p.locator("[data-aztec-draft]").innerText(),
          config.max_stake.toFixed(2),
        );
        await p.keyboard.press("Escape");
        assert.equal(await p.locator("[data-aztec-bet]").innerText(), "12.00");
        await p.getByRole("button", { name: "เมนูเกม", exact: true }).click();
        assert.equal(
          await p
            .getByRole("button", { name: "หมุนอัตโนมัติ", exact: true })
            .isDisabled(),
          true,
        );
        await p.keyboard.press("Escape");
        assert.equal(
          calls.length,
          0,
          "Opening wallet controls never settles a round",
        );
      }
      const key =
        game === "aztec"
          ? "tcg_aztec_independent_demo_v1"
          : "tcg_solara_demo_v1";
      const before = await p.evaluate((k) => localStorage.getItem(k), key);
      await spin(p, game).click();
      await p
        .getByRole("alert")
        .filter({ hasText: "RESULT_UNKNOWN_RETRY" })
        .waitFor();
      await p.reload();
      await p.locator(renderer(game)).waitFor({ timeout: 30000 });
      assert.equal(
        await p
          .getByRole("heading", { name: "เลือกบัญชีก่อนเข้าเกม", exact: true })
          .isVisible(),
        false,
        "Pending round recovers without a new entry decision",
      );
      await spin(p, game).click();
      await p.waitForFunction(
        (g) =>
          document
            .querySelector(`[data-${g}-phase]`)
            .getAttribute(`data-${g}-phase`) === "settled",
        game,
      );
      assert.equal(calls.length, 2);
      assert.deepEqual(calls[0], calls[1]);
      assert.deepEqual(Object.keys(calls[1]).sort(), [
        "bet",
        "idem",
        "revision",
      ]);
      assert.equal(
        await p.evaluate(
          (k) => localStorage.getItem(k),
          `${game}_pending_${uid}`,
        ),
        null,
      );
      assert.equal(
        await p.evaluate((k) => localStorage.getItem(k), key),
        before,
      );
      assert.equal(
        await p
          .getByRole("button", { name: "SITE WALLET", exact: true })
          .count(),
        0,
        "No in-game mode switch",
      );
      await p.screenshot({
        path: `.arena/aztec-wallet-qa/${game}-recovered.png`,
      });
      await p.close();
      console.log(
        `${game}: real entry without checkbox, same-key reload recovery and demo isolation OK`,
      );
    }
    const native = await pageFor(1440, 900, false, false);
    await enter(native);
    await native.getByRole("button", { name: "เต็มหน้าจอ", exact: true }).click();
    await native.waitForFunction(() => !!document.fullscreenElement);
    await native
      .getByRole("button", { name: "ออกจากเต็มหน้าจอ", exact: true })
      .click();
    await native.waitForFunction(() => !document.fullscreenElement);
    await native.close();
    for (const game of ["aztec", "solara"]) {
      const cfg = game === "aztec" ? config : solaraConfig;
      cfg.enabled = false;
      const p = await pageFor(390, 844, true);
      let requests = 0;
      await p.route(`**/api/games/${game}`, (r) => {
        requests++;
        return r.abort();
      });
      await p.goto(base + "/games/" + game);
      await p
        .getByRole("heading", { name: "เลือกบัญชีก่อนเข้าเกม", exact: true })
        .waitFor();
      assert.equal(
        await p.getByRole("button", { name: /^บัญชีจริง/ }).isDisabled(),
        true,
      );
      await p.getByRole("button", { name: /^บัญชีทดลอง/ }).click();
      assert.equal(requests, 0);
      await p.close();
      cfg.enabled = true;
    }
    console.log("Native fullscreen and disabled-wallet fail-closed entry OK");
  }
  // Mobile menu is reachable after scrolling, opens left drawer and navigates without horizontal tabs.
  for (const width of [390, 1440]) {
    const p = await pageFor(width, 900, true, true, true);
    await p.goto(base + "/admin/games");
    await p.getByRole("heading", { name: "จัดการเกม", exact: true }).waitFor();
    assert.equal(
      await p.locator("[data-admin-game-cover] span[class*=left-]").count(),
      0,
      "Removed duplicate cover-title badges",
    );
    if (width === 390) {
      await p.evaluate(() => scrollTo(0, 2000));
      await p
        .getByRole("button", { name: "เปิดเมนูหลังบ้าน", exact: true })
        .click();
      const menu = p.locator("#admin-mobile-nav");
      await menu.screenshot({
        path: ".arena/aztec-wallet-qa/admin-left-drawer.png",
      });
      await menu.getByRole("link", { name: "จัดการเกม", exact: true }).click();
      assert.equal(await menu.isVisible(), false);
    } else {
      assert.equal(
        await p.locator('aside nav[aria-label="เมนูหลังบ้าน"]').isVisible(),
        true,
      );
    }
    assert.equal(
      await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
    );
    await p.screenshot({
      path: `.arena/aztec-wallet-qa/admin-${width}.png`,
      fullPage: false,
    });
    await p.close();
  }
  console.log(
    "Admin mobile drawer / desktop sidebar / no duplicate image titles OK",
  );
  for (const game of ["aztec", "solara"]) {
    const p = await pageFor(390, 844, true, true, true);
    let saved = null;
    await p.route(`**/rest/v1/rpc/tcg_admin_${game}_config`, (r) => {
      saved = r.request().postDataJSON();
      return r.fulfill({ json: game === "aztec" ? config : solaraConfig });
    });
    await p.goto(base + "/admin/games/" + game);
    await p.getByLabel(/สเกลตารางจ่าย/).fill("80");
    await p.getByRole("button", { name: /^บันทึก/ }).click();
    await p
      .getByRole("dialog", { name: "บันทึกการตั้งค่า?", exact: true })
      .getByRole("button", { name: "ยืนยันบันทึก", exact: true })
      .click();
    await p.getByRole("status").filter({ hasText: "บันทึกแล้ว" }).waitFor();
    assert.equal(saved.p_payout_percent, 80);
    assert.equal(saved.p_revision, 1);
    assert.equal(
      game === "aztec" ? saved.p_gold_chance : saved.p_wild_weight,
      game === "aztec" ? 0.055 : 2,
    );
    await p.close();
  }
  console.log("Both slot admin settings use bounded, atomic audited saves OK");
  const missing = await pageFor(390, 844, true, true, true);
  let broken = true;
  await missing.route("**/rest/v1/tcg_solara_config?**", (r) =>
    r.fulfill(
      broken
        ? { status: 404, json: { code: "PGRST205", message: "missing table" } }
        : { json: solaraConfig },
    ),
  );
  await missing.goto(base + "/admin/games/solara");
  await missing.getByRole("status").filter({ hasText: "PGRST205" }).waitFor();
  broken = false;
  await missing
    .getByRole("button", { name: "โหลดการตั้งค่าใหม่", exact: true })
    .click();
  await missing.getByLabel(/สเกลตารางจ่าย/).waitFor();
  await missing.close();
  console.log("Missing-schema diagnosis and configuration retry OK");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
