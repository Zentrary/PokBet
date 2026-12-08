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
    const json = url.includes("tcg_profiles")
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
        : new URL(url).pathname.endsWith("/tcg_aztec_config")
          ? config
          : url.includes("tcg_session_check")
            ? { ok: true }
            : [];
    return r.fulfill({ json });
  });
  return p;
}
async function enter(p, game = "aztec") {
  await p.goto(base + "/games/" + game);
  if (game === "aztec")
    await p
      .getByRole("button", { name: "เริ่มทดลองเล่น", exact: true })
      .click();
  await p
    .locator(`[data-${game}-renderer]:not([data-${game}-renderer="loading"])`)
    .waitFor({ timeout: 30000 });
}
try {
  for (const [w, h] of [
    [390, 844],
    [1440, 900],
    [844, 390],
  ]) {
    const p = await pageFor(w, h);
    await enter(p);
    await p.getByRole("button", { name: "เต็มหน้าจอ", exact: true }).click();
    await p.locator(".aztec-root.game-expanded").waitFor();
    const bounds = await p.locator(".aztec-root").boundingBox();
    assert.ok(
      Math.abs(bounds.width - w) < 2 &&
        Math.abs(bounds.height - h) < 2 &&
        bounds.x === 0 &&
        bounds.y === 0,
    );
    const machine = await p.locator(".aztec-machine").boundingBox();
    assert.ok(
      machine.y >= 0 && machine.y + machine.height <= h + 2,
      "Cabinet fits viewport",
    );
    const spin = await p.locator(".aztec-spin").boundingBox();
    assert.ok(
      spin.y >= 0 && spin.y + spin.height <= h,
      "Spin stays in fullscreen viewport",
    );
    await p.screenshot({ path: `.arena/aztec-wallet-qa/fullscreen-${w}.png` });
    await p
      .getByRole("button", { name: "ออกจากเต็มหน้าจอ", exact: true })
      .click();
    await p.waitForFunction(
      () =>
        !document
          .querySelector(".aztec-root")
          .classList.contains("game-expanded"),
    );
    await p.getByRole("button", { name: "เต็มหน้าจอ", exact: true }).click();
    await p.keyboard.press("Escape");
    await p.waitForFunction(
      () =>
        !document
          .querySelector(".aztec-root")
          .classList.contains("game-expanded"),
    );
    await p.close();
    console.log(`Viewport fallback / exit / Escape: ${w}×${h} OK`);
  }
  // Native Chrome path in addition to the denied-API path above.
  const native = await pageFor(1440, 900, false, false);
  await enter(native);
  await native.getByRole("button", { name: "เต็มหน้าจอ", exact: true }).click();
  await native.waitForFunction(() => !!document.fullscreenElement);
  await native
    .getByRole("button", { name: "ออกจากเต็มหน้าจอ", exact: true })
    .click();
  await native.waitForFunction(() => !document.fullscreenElement);
  await native.close();
  console.log("Native Fullscreen API enter/exit OK");

  const p = await pageFor(390, 844, true);
  let calls = [];
  await p.route("**/api/games/aztec", async (r) => {
    const input = r.request().postDataJSON();
    calls.push(input);
    if (calls.length === 1) return r.abort("failed"); // response lost; keep same pending key through reload
    assert.deepEqual(input, calls[0]);
    return r.fulfill({
      json: {
        id: "mock-round",
        at: new Date().toISOString(),
        bet: 12,
        payout: 0,
        balance: 988,
        config,
        outcome: {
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
        },
      },
    });
  });
  await enter(p);
  await p
    .getByRole("button", { name: "เลือกโหมดกระเป๋า", exact: true })
    .click();
  await p.getByRole("button", { name: "SITE WALLET", exact: true }).click();
  await p.locator(".aztec-wallet-consent input").check();
  assert.ok((await p.locator(".aztec-wallet").innerText()).includes("NOT RTP"));
  await p.getByRole("button", { name: "ปิดหน้าต่าง", exact: true }).click();
  const demoBefore = await p.evaluate(() =>
    localStorage.getItem("tcg_aztec_independent_demo_v1"),
  );
  await p
    .getByRole("button", { name: "หมุนด้วยกระเป๋าเว็บ", exact: true })
    .click();
  await p
    .getByRole("alert")
    .filter({ hasText: "RESULT_UNKNOWN_RETRY" })
    .waitFor();
  assert.equal(calls.length, 1);
  await p.reload();
  await p.getByRole("button", { name: "เริ่มทดลองเล่น", exact: true }).click();
  const retry = p.getByRole("button", {
    name: "หมุนด้วยกระเป๋าเว็บ",
    exact: true,
  });
  await retry.waitFor();
  await p
    .locator('[data-aztec-renderer]:not([data-aztec-renderer="loading"])')
    .waitFor({ timeout: 30000 });
  await retry.click();
  await p.waitForFunction(
    () =>
      document.querySelector("[data-aztec-phase]").dataset.aztecPhase ===
      "settled",
  );
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0], calls[1]);
  assert.deepEqual(Object.keys(calls[1]).sort(), [
    "bet",
    "idem",
    "legal",
    "revision",
  ]);
  assert.equal(
    await p.evaluate(() =>
      localStorage.getItem(
        "aztec_pending_" + "00000000-0000-4000-8000-000000000001",
      ),
    ),
    null,
  );
  assert.equal(
    await p.evaluate(() =>
      localStorage.getItem("tcg_aztec_independent_demo_v1"),
    ),
    demoBefore,
  );
  await p.screenshot({ path: ".arena/aztec-wallet-qa/recovered-wallet.png" });
  await p.close();
  console.log(
    "Mocked wallet consent, network failure, reload recovery / identical key, demo isolation OK",
  );
  config.enabled = false;
  const disabled = await pageFor(390, 844, true);
  let disabledRequests = 0;
  await disabled.route("**/api/games/aztec", (r) => {
    disabledRequests++;
    return r.abort();
  });
  await enter(disabled);
  await disabled
    .getByRole("button", { name: "เลือกโหมดกระเป๋า", exact: true })
    .click();
  await disabled
    .getByRole("button", { name: "SITE WALLET", exact: true })
    .click();
  await disabled.locator(".aztec-wallet-consent input").check();
  await disabled
    .getByRole("button", { name: "ปิดหน้าต่าง", exact: true })
    .click();
  assert.equal(
    await disabled
      .getByRole("button", { name: "หมุนด้วยกระเป๋าเว็บ", exact: true })
      .isDisabled(),
    true,
  );
  assert.equal(disabledRequests, 0);
  await disabled.close();
  config.enabled = true;
  console.log("Disabled config fails closed without submitting a stake OK");

  const changed = await pageFor(390, 844, true);
  await changed.route("**/api/games/aztec", (r) => {
    config.revision = 2;
    return r.fulfill({ status: 409, json: { error: "CONFIG_CHANGED" } });
  });
  await enter(changed);
  await changed
    .getByRole("button", { name: "เลือกโหมดกระเป๋า", exact: true })
    .click();
  await changed
    .getByRole("button", { name: "SITE WALLET", exact: true })
    .click();
  await changed.locator(".aztec-wallet-consent input").check();
  await changed
    .getByRole("button", { name: "ปิดหน้าต่าง", exact: true })
    .click();
  await changed
    .getByRole("button", { name: "หมุนด้วยกระเป๋าเว็บ", exact: true })
    .click();
  await changed
    .getByRole("alert")
    .filter({ hasText: "CONFIG_CHANGED" })
    .waitFor();
  assert.equal(
    await changed
      .getByRole("button", { name: "หมุนด้วยกระเป๋าเว็บ", exact: true })
      .isDisabled(),
    true,
  );
  await changed
    .getByRole("button", { name: "เลือกโหมดกระเป๋า", exact: true })
    .click();
  assert.equal(
    await changed.locator(".aztec-wallet-consent input").isChecked(),
    false,
  );
  await changed.close();
  config.revision = 1;
  console.log("Changed odds revision requires fresh wallet consent OK");

  const adminPage = await pageFor(1024, 900, true, true, true);
  let saved = null;
  await adminPage.route("**/rest/v1/rpc/tcg_admin_aztec_config", (r) => {
    saved = r.request().postDataJSON();
    Object.assign(config, {
      revision: 2,
      payout_percent: saved.p_payout_percent,
    });
    return r.fulfill({ json: config });
  });
  adminPage.on("dialog", (d) => d.accept());
  await adminPage.goto(base + "/admin/games/aztec");
  const scale = adminPage.getByLabel(/สเกลตารางจ่าย/);
  await scale.fill("80");
  await adminPage
    .getByRole("button", { name: "บันทึกค่าและประวัติ", exact: true })
    .click();
  await adminPage
    .getByRole("status")
    .filter({ hasText: "บันทึกแล้ว" })
    .waitFor();
  assert.equal(saved.p_payout_percent, 80);
  assert.equal(saved.p_revision, 1);
  assert.ok(!("p_uid" in saved));
  await adminPage.close();
  console.log("Admin dedicated settings page and atomic revisioned save OK");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
