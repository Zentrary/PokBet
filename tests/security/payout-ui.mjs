/** Local-only UI regression. Every Supabase/Auth/Storage request is mocked. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const base = process.env.TEST_BASE_URL ?? "http://localhost:3004";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname));
const env = readFileSync(".env.local", "utf8");
const project = new URL(
  env.match(/^NEXT_PUBLIC_SUPABASE_URL=["']?([^\s"']+)/m)[1],
).hostname.split(".")[0];
const uid = "00000000-0000-4000-8000-000000000003";
const user = {
  id: uid,
  aud: "authenticated",
  role: "authenticated",
  email: "fixture@example.invalid",
  app_metadata: {},
  user_metadata: {},
  created_at: new Date().toISOString(),
};
const b64 = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const token = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: uid, exp: Math.floor(Date.now() / 1000) + 3600, aud: "authenticated", role: "authenticated" })}.fixture`;
const session = {
  access_token: token,
  refresh_token: "fixture",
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
async function fixture(width = 1280, height = 900) {
  const context = await browser.newContext({
    viewport: { width, height },
    reducedMotion: "reduce",
  });
  await context.routeWebSocket("**/realtime/**", (ws) => ws.close());
  await context.addInitScript(
    ({ key, session }) => {
      localStorage.setItem(key, JSON.stringify(session));
      localStorage.setItem("tcg_lang", "en");
    },
    { key: `sb-${project}-auth-token`, session },
  );
  const row = {
    id: "10000000-0000-4000-8000-000000000001",
    user_id: "00000000-0000-4000-8000-000000000001",
    ref_code: "FIXTURE-WD",
    username_snapshot: "customer",
    points_spent: 100,
    amount_thb: 100,
    fee_thb: 0,
    receive_thb: 100,
    bank_name: "Fixture Bank",
    account_no: "1234567890",
    account_name: "Fixture Customer",
    status: "pending",
    slip_path: null,
    admin_note: null,
    reject_reason: null,
    created_at: new Date().toISOString(),
    processing_by: null,
    processing_at: null,
    transfer_reference: null,
  };
  const calls = [];
  await context.route("**/*", async (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (url.origin === new URL(base).origin) return route.continue();
    if (url.pathname.startsWith("/auth/v1/"))
      return route.fulfill({ json: user });
    if (url.pathname.startsWith("/storage/v1/")) {
      calls.push({ name: "storage", path: url.pathname });
      return route.fulfill({
        json: url.pathname.includes("/sign/")
          ? { signedURL: "/object/sign/slips/fixture?token=fake" }
          : { Key: "fixture" },
      });
    }
    if (!url.pathname.startsWith("/rest/v1/")) return route.abort();
    const name = url.pathname.split("/").at(-1);
    const args = req.postDataJSON();
    if (url.pathname.includes("/rpc/")) {
      calls.push({ name, args });
      if (name === "tcg_admin_claim_withdrawal") {
        row.status = "processing";
        row.processing_by = uid;
        return route.fulfill({
          json: { ok: true, status: "processing", already_claimed: false },
        });
      }
      if (name === "tcg_admin_complete_withdrawal") {
        assert.equal(args.p_id, row.id);
        assert.ok(args.p_slip_path.startsWith(`withdrawals/${row.id}/`));
        assert.equal(args.p_transfer_reference, "BANK-REF-123456");
        row.status = "paid";
        return route.fulfill({ json: { ok: true, status: "paid" } });
      }
      return route.fulfill({
        json:
          name === "tcg_session_claim"
            ? { status: "ok" }
            : name === "tcg_session_ping"
              ? { ok: true }
              : name === "tcg_admin_withdrawal_stats"
                ? {
                    pending: row.status === "pending" ? 1 : 0,
                    processing: row.status === "processing" ? 1 : 0,
                  }
                : {},
      });
    }
    if (name === "tcg_profiles") {
      const p = {
        ...user,
        username: "staff",
        display_name: "Staff",
        role: "staff",
        status: "active",
        age: 25,
        locale: "en",
      };
      return route.fulfill({
        json:
          url.searchParams.has("id") &&
          url.searchParams.get("id").startsWith("in.")
            ? [p]
            : p,
      });
    }
    if (name === "tcg_wallets")
      return route.fulfill({ json: { balance_points: 1000 } });
    if (name === "tcg_withdrawals") {
      if (url.searchParams.has("id")) return route.fulfill({ json: row });
      const filter = url.searchParams.get("status");
      return route.fulfill({
        json: !filter || filter === `eq.${row.status}` ? [row] : [],
      });
    }
    return route.fulfill({ json: [] });
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  return { context, page, row, calls };
}
try {
  for (const width of [1280, 390]) {
    const { context, page, calls } = await fixture(
      width,
      width === 390 ? 844 : 900,
    );
    await page.goto(`${base}/admin/withdrawals`);
    await page
      .getByRole("button", { name: "Claim payout", exact: true })
      .waitFor({ timeout: 60000 });
    assert.equal(
      await page
        .getByRole("button", { name: "Mark paid", exact: true })
        .count(),
      0,
    );
    await page
      .getByRole("button", { name: "Claim payout", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Claim and lock", exact: true })
      .click();
    const dialog = page.getByRole("dialog", {
      name: "Withdrawal",
      exact: true,
    });
    await dialog
      .getByLabel("Bank transfer reference (6–128 characters)")
      .waitFor();
    const confirm = dialog.getByRole("button", {
      name: "Confirm payout",
      exact: true,
    });
    assert.equal(await confirm.isDisabled(), true);
    await dialog
      .locator('input[type="file"]')
      .setInputFiles({
        name: "fixture.jpg",
        mimeType: "image/jpeg",
        buffer: Buffer.from([255, 216, 255, 217]),
      });
    await dialog.getByText("attached", { exact: true }).waitFor();
    assert.equal(await confirm.isDisabled(), true);
    await dialog
      .getByLabel("Bank transfer reference (6–128 characters)")
      .fill("BANK-REF-123456");
    await confirm.click();
    await page
      .getByRole("dialog", { name: "Confirm the money was sent?", exact: true })
      .getByRole("button", { name: "Confirm payout", exact: true })
      .click();
    await page.waitForFunction(
      () => !document.querySelector('[role="dialog"][aria-label="Withdrawal"]'),
    );
    assert.equal(
      calls.filter((c) => c.name === "tcg_admin_complete_withdrawal").length,
      1,
    );
    assert.equal(
      calls.filter((c) => c.name === "tcg_admin_pay_withdrawal").length,
      0,
    );
    await page.goto(`${base}/login`);
    assert.equal(await page.locator('input[type="email"]').count(), 1);
    assert.equal(calls.filter((c) => c.name === "tcg_resolve_email").length, 0);
    await context.close();
    console.log(
      `PASS payout claim → upload → reference → complete; email-only login; viewport ${width}`,
    );
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
