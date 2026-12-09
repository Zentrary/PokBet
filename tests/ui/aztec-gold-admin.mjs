/** Mocked auth, config and wallet only; NEVER writes to a live database. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";
const base = process.env.TEST_BASE_URL ?? "http://localhost:3004";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname));
const defaults = JSON.parse(
  execFileSync(
    process.execPath,
    [
      "--import",
      "tsx",
      "--input-type=module",
      "-e",
      'import { DEFAULT_OPERATOR } from "./src/lib/slot/operator-config.ts"; console.log(JSON.stringify(DEFAULT_OPERATOR));',
    ],
    { encoding: "utf8" },
  ),
);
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
const b64 = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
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
const browser = await chromium.launch({
  executablePath: process.env.BROWSER_EXECUTABLE_PATH,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const errors = [];
try {
  for (const width of [390, 1280]) {
    const context = await browser.newContext({
      viewport: { width, height: 950 },
    });
    let config = structuredClone(defaults),
      saved = null;
    await context.routeWebSocket("**/realtime/**", (ws) => ws.close());
    await context.addInitScript(
      ({ key, session }) => localStorage.setItem(key, JSON.stringify(session)),
      { key: `sb-${project}-auth-token`, session },
    );
    await context.route("**/auth/v1/**", (r) => r.fulfill({ json: { user } }));
    await context.route("**/rest/v1/**", (r) => {
      const path = new URL(r.request().url()).pathname;
      if (path.endsWith("/rpc/tcg_admin_aztec_gold_config")) {
        saved = r.request().postDataJSON();
        config = {
          revision: config.revision + 1,
          enabled: saved.p_enabled,
          settings: saved.p_settings,
        };
        return r.fulfill({ json: config });
      }
      const json = path.includes("tcg_economy_report")
        ? {
            packs: 0,
            hot_packs: [],
            over_packs: [],
            over_90_names: [],
            cheapest: 0,
            card_max_buyback: 0,
          }
        : path.endsWith("/tcg_profiles")
          ? { ...user, role: "admin", status: "active", age: 25, locale: "th" }
          : path.endsWith("/tcg_wallets")
            ? { balance_points: 1000 }
            : path.endsWith("/tcg_aztec_gold_config")
              ? config
              : path.endsWith("/tcg_aztec_gold_config_audit")
                ? []
                : path.includes("tcg_session_")
                  ? { ok: true }
                  : [];
      return r.fulfill({ json });
    });
    const p = await context.newPage();
    p.on("pageerror", (e) => {
      errors.push(e.message);
      console.log("PAGEERROR", e.message);
    });
    await p.goto(base + "/admin/games");
    await p
      .locator('a[href="/admin/games/aztec-gold"]')
      .click()
      .catch(async (e) => {
        console.log(await p.locator("body").innerText());
        throw e;
      });
    const form = p.getByRole("form", { name: "Aztec Gold settings" });
    await form.locator("input[type=number]").first().waitFor();
    const minimum = form.getByLabel(/เดิมพันต่ำสุด|Minimum bet/);
    await minimum.fill("2");
    // Keep step/range valid. Saving increments revision and must display review warning.
    await form
      .getByRole("button", {
        name: /บันทึกการตั้งค่า Aztec Gold|Save Aztec Gold settings/,
      })
      .click();
    await form
      .getByRole("status")
      .filter({ hasText: /revision 2/ })
      .waitFor();
    assert.equal(saved.p_settings.minBet, 2);
    assert.equal(saved.p_revision, 1);
    assert.equal(saved.p_enabled, false);
    for (const summary of await form.locator("summary").all())
      await summary.click();
    assert.equal(await form.locator("input[type=checkbox]").count(), 72);
    await form.getByLabel("A 5 pay", { exact: true }).fill("99");
    await form.getByLabel("A weight", { exact: true }).fill("9");
    await form
      .getByRole("button", {
        name: /บันทึกการตั้งค่า Aztec Gold|Save Aztec Gold settings/,
      })
      .click();
    await form
      .getByRole("status")
      .filter({ hasText: /revision 3/ })
      .waitFor();
    assert.equal(saved.p_settings.rules.tuning.paytable.A[2], 99);
    assert.equal(saved.p_settings.rules.tuning.weights[4], 9);
    assert.equal(
      await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
    );
    await context.close();
    console.log(
      `PASS admin discovery, save, revision invalidation, 70 switches, paytable and weights at ${width}px`,
    );
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
