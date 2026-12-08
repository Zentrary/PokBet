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
mkdirSync(".arena/slot-admin-design", { recursive: true });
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
const button = (p, name) => p.getByRole("button", { name, exact: true });
try {
  for (const width of [320, 390, 1440]) {
    const reference = await pageFor(width, 900, true, true, true);
    await reference.goto(base + "/admin/games/dice");
    await reference.locator('input[type="number"]').first().waitFor();
    const inputStyle = await reference
      .locator('input[type="number"]')
      .first()
      .evaluate((e) => ({
        radius: getComputedStyle(e).borderRadius,
        height: getComputedStyle(e).height,
        background: getComputedStyle(e).backgroundColor,
      }));
    await reference.screenshot({
      path: `.arena/slot-admin-design/dice-${width}.png`,
      fullPage: true,
    });
    let plainSaved = null;
    await reference.route("**/rest/v1/rpc/tcg_admin_upsert_setting", (r) => {
      plainSaved = r.request().postDataJSON();
      return r.fulfill({ json: { ok: true } });
    });
    await reference.locator('input[type="number"]').first().fill("4");
    await reference.getByRole("button", { name: /^บันทึก/ }).click();
    await reference
      .getByRole("dialog", { name: "บันทึกการตั้งค่า?", exact: true })
      .getByRole("button", { name: "ยืนยันบันทึก", exact: true })
      .click();
    await reference.waitForFunction(() =>
      [...document.querySelectorAll("button")].some(
        (e) => e.textContent.trim() === "บันทึก" && e.disabled,
      ),
    );
    assert.deepEqual(plainSaved, { p_key: "dice_edge_percent", p_value: 4 });
    await reference.close();
    for (const game of ["aztec", "solara"]) {
      const p = await pageFor(width, 900, true, true, true);
      let current = { ...(game === "aztec" ? config : solaraConfig) },
        calls = [],
        fail = false;
      await p.route(`**/rest/v1/tcg_${game}_config?**`, (r) =>
        r.fulfill({ json: current }),
      );
      await p.route(`**/rest/v1/tcg_${game}_config_audit?**`, (r) =>
        r.fulfill({
          json: [
            {
              created_at: new Date().toISOString(),
              actor_id: uid,
              after_config: current,
            },
          ],
        }),
      );
      await p.route(`**/rest/v1/rpc/tcg_admin_${game}_config`, async (r) => {
        const v = r.request().postDataJSON();
        calls.push(v);
        if (fail)
          return r.fulfill({
            status: 409,
            json: { code: "P0001", message: "CONFIG_REVISION_CHANGED" },
          });
        await new Promise((resolve) => setTimeout(resolve, 250));
        assert.equal(v.p_revision, current.revision);
        current = {
          revision: current.revision + 1,
          enabled: v.p_enabled,
          max_stake: v.p_max_stake,
          payout_percent: v.p_payout_percent,
          scatter_weight: v.p_scatter_weight,
          ...(game === "aztec"
            ? { gold_chance: v.p_gold_chance }
            : { wild_weight: v.p_wild_weight }),
        };
        return r.fulfill({ json: current });
      });
      await p.goto(base + "/admin/games/" + game);
      const scale = p.getByLabel(/สเกลตารางจ่าย/);
      await scale.waitFor();
      if (width === 390) {
        await p.getByRole("button", { name: /^en$/i }).click();
        await p.getByLabel(/Paytable scale/).waitFor();
        await p.screenshot({
          path: `.arena/slot-admin-design/${game}-390-en.png`,
          fullPage: true,
        });
        await p.getByRole("button", { name: /^th$/i }).click();
      }
      assert.deepEqual(
        await scale.evaluate((e) => ({
          radius: getComputedStyle(e).borderRadius,
          height: getComputedStyle(e).height,
          background: getComputedStyle(e).backgroundColor,
        })),
        inputStyle,
      );
      assert.equal(
        await p.locator('[data-slot-settings] input[type="checkbox"]').count(),
        0,
      );
      assert.equal(
        await button(p, "เปิดเกม").getAttribute("aria-pressed"),
        "true",
      );
      const save = p.getByRole("button", { name: /^บันทึก/ });
      assert.equal(await save.isDisabled(), true);
      await scale.fill("80");
      await button(p, "ยกเลิก").click();
      assert.equal(await scale.inputValue(), "100");
      assert.equal(calls.length, 0);
      await scale.fill("");
      await save.click();
      await p.getByText("ค่าอยู่นอกช่วงที่อนุญาต", { exact: true }).waitFor();
      assert.equal(calls.length, 0);
      await scale.fill("80");
      await save.click();
      const confirm = p.getByRole("dialog", {
        name: "บันทึกการตั้งค่า?",
        exact: true,
      });
      await confirm.waitFor();
      assert.match(await confirm.innerText(), /100.*80/s);
      await confirm.getByRole("button", { name: "ยกเลิก", exact: true }).click();
      assert.equal(calls.length, 0);
      assert.equal(await scale.inputValue(), "80");
      await p
        .locator("[data-slot-settings]")
        .screenshot({ path: `.arena/slot-admin-design/${game}-${width}.png` });
      await save.click();
      await confirm
        .getByRole("button", { name: "ยืนยันบันทึก", exact: true })
        .click();
      await p.getByRole("status").filter({ hasText: "บันทึกแล้ว" }).waitFor();
      assert.equal(calls.length, 1);
      assert.equal(current.payout_percent, 80);
      assert.equal(current.revision, 2);
      await button(p, "ปิดเกม").click();
      assert.equal(
        await button(p, "ปิดเกม").getAttribute("aria-pressed"),
        "true",
      );
      await save.click();
      await confirm
        .getByRole("button", { name: "ยืนยันบันทึก", exact: true })
        .click();
      await p.waitForFunction(
        () =>
          document.querySelector(
            '[data-slot-settings] button[aria-pressed="true"]',
          )?.textContent === "ปิดเกม",
      );
      await p.waitForTimeout(400);
      assert.equal(calls.at(-1).p_revision, 2);
      assert.equal(current.enabled, false);
      fail = true;
      await scale.fill("75");
      await save.click();
      await confirm
        .getByRole("button", { name: "ยืนยันบันทึก", exact: true })
        .click();
      await p
        .getByRole("status")
        .filter({ hasText: "CONFIG_REVISION_CHANGED" })
        .waitFor();
      assert.equal(await scale.inputValue(), "75");
      assert.equal(await save.isEnabled(), true);
      await button(p, "โหลดค่าล่าสุด").click();
      await p
        .getByRole("dialog", { name: "โหลดค่าล่าสุด?", exact: true })
        .getByRole("button", { name: "ยืนยัน", exact: true })
        .click();
      await p.waitForFunction(
        () =>
          document.querySelector(
            '[data-slot-settings] input[type="number"][max="100"]',
          )?.value === "80",
      );
      assert.equal(
        await p.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
      );
      await p
        .locator("summary")
        .filter({ hasText: "ประวัติการเปลี่ยนค่าล่าสุด" })
        .click();
      await p.getByText(uid, { exact: true }).waitFor();
      await p.close();
      console.log(
        `${game} ${width}px: matches shared fields, cancel/validation/confirm, audited versioned saves, conflict retains draft and reload OK`,
      );
    }
  }
  assert.deepEqual(errors, []);
  console.log(
    "Slot admin design regression passed. Screenshots: .arena/slot-admin-design/",
  );
} finally {
  await browser.close();
}
