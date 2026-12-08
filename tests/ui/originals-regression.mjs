/**
 * Isolated UI regression. Never writes to a live database: all browser Supabase
 * calls are intercepted. Run against a local dev server with placeholder env:
 *   # NEXT_PUBLIC_SUPABASE_URL=https://preview.supabase.co (placeholder)
 *   npm run dev -- --hostname 0.0.0.0
 *   node tests/ui/originals-regression.mjs
 * Install a Playwright browser first, or supply BROWSER_EXECUTABLE_PATH.
 */
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const baseURL = process.env.TEST_BASE_URL ?? 'http://localhost:3000';
assert.ok(['localhost', '127.0.0.1'].includes(new URL(baseURL).hostname), 'Use a local test server');
const browser = await chromium.launch({
  executablePath: process.env.BROWSER_EXECUTABLE_PATH || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const games = ['drill', 'moles', 'dragontower', 'snakes', 'slide', 'darts', 'bars', 'packs', 'rps', 'tome'];
const box = { id: 'ui-test-box', slug: 'ui-test-box', name: 'Test box', name_th: 'กล่องทดสอบ', name_en: 'Test box', description: '', image_url: '', price_points: 250, is_active: true, sort_order: 1 };
const profile = { id: 'ui-test-admin', role: 'admin', username: 'ui-test-admin', status: 'active', age: 30 };
const errors = [];

async function newPage(width = 390, admin = false) {
  const context = await browser.newContext({ viewport: { width, height: 1000 } });
  await context.addInitScript(({ admin, profile }) => {
    localStorage.setItem('pokbet_play_mode', 'demo');
    if (admin) localStorage.setItem('sb-preview-auth-token', JSON.stringify({ access_token: `${btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${btoa(JSON.stringify({ sub: profile.id, exp: Math.floor(Date.now() / 1000) + 3600 }))}.test-signature`, refresh_token: 'ui-test-only', expires_at: Math.floor(Date.now() / 1000) + 3600, expires_in: 3600, token_type: 'bearer', user: profile }));
  }, { admin, profile });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/rest/v1/**', route => {
    const url = new URL(route.request().url());
    let data = [];
    if (url.pathname.includes('/rpc/')) {
      data = url.pathname.endsWith('tcg_new_originals_config') ? {} : { ok: true };
      if (url.pathname.endsWith('tcg_economy_report')) data = { packs: 0, hot_packs: [], over_packs: [], over_90_names: [], cheapest: 0, priciest: 0, card_max_buyback: 0 };
      assert.ok(!/tcg_(drill|moles|dragontower|snakes|slide|darts|bars|packs|rps|tome)_(play|start|pick|cashout)/.test(url.pathname), 'Demo must not call settlement RPCs');
    } else if (url.pathname.endsWith('tcg_loot_boxes')) {
      data = url.searchParams.has('id') ? box : [box];
    } else if (url.pathname.endsWith('tcg_loot_items')) {
      data = [{ box_id: box.id, rarity: 'rare', value_points: 3000, weight: 1 }];
    } else if (url.pathname.endsWith('tcg_profiles')) data = admin ? profile : null;
    else if (url.pathname.endsWith('tcg_wallets')) data = { balance_points: 10000 };
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
  });
  await page.route('**/auth/v1/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(profile) }));
  return page;
}
async function go(page, path) {
  await page.goto(`${baseURL}${path}`);
}
async function noOverflow(page) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `Overflow at ${page.url()}`);
}
async function close(page) { await page.context().close(); }

try {
  if (!process.env.TEST_ADMIN_ONLY) {
  for (const width of [320, 390, 768, 1024, 1440]) {
    const page = await newPage(width);
    for (const game of games) {
      await go(page, `/games/${game}`);
      await page.locator('[data-game-controls] button:not([disabled])').first().waitFor();
      await noOverflow(page);
      const layout = await page.locator('[data-game-stage]').evaluate(el => {
        const rect = el.getBoundingClientRect();
        return { height: rect.height, content: el.firstElementChild.getBoundingClientRect().height };
      });
      assert.ok(layout.height - layout.content < 3, `${game}: stretched stage`);
    }
    await close(page);
    console.log(`10 boards: ${width}px OK`);
  }

  for (const outcome of ['cashout', 'win', 'loss']) {
    const page = await newPage();
    await go(page, '/games/moles');
    await page.locator('[data-hole-state="mole"]').first().waitFor();
    // Set determinism AFTER hydration. Never replace React's initialization RNG.
    await page.evaluate(() => { Math.random = () => 0.01; });
    await page.getByRole('button', { name: 'เริ่ม', exact: true }).click();
    await page.waitForTimeout(2400);
    assert.equal(await page.locator('[data-hole-state="mole"]').count(), 0);
    if (outcome === 'loss') await page.locator('[data-hole-state]').nth(0).click();
    else {
      await page.locator('[data-hole-state]').nth(1).click();
      if (outcome === 'cashout') await page.getByRole('button', { name: /^เก็บ ×/ }).click();
      else {
        await page.locator('[data-hole-state]').nth(2).click();
        await page.locator('[data-hole-state]').nth(3).click();
      }
    }
    await page.getByRole('status').waitFor();
    await page.waitForTimeout(1500);
    const states = () => page.locator('[data-hole-state]').evaluateAll(els => els.map(e => e.dataset.holeState));
    const settled = await states();
    await page.waitForTimeout(4500);
    assert.deepEqual(await states(), settled, `Ambient moles restarted after ${outcome}`);
    await close(page);
    console.log(`Moles ${outcome}: stable`);
  }

  const page = await newPage(1440);
  await go(page, '/games');
  const nav = await page.locator('header nav a').allTextContents();
  assert.deepEqual(nav.filter(Boolean), ['หน้าแรก', 'ซองการ์ด', 'เกม', 'กล่องสุ่ม', 'หวย', 'เปิดล่าสุด', 'กระดานผู้นำ']);
  assert.equal(await page.locator('main a[href="/lootbox"]').count(), 0);
  await page.locator('header nav a[href="/lottery"]').click();
  await page.waitForURL('**/lottery');
  await page.setViewportSize({ width: 390, height: 1000 });
  await go(page, '/games');
  await page.getByRole('button', { name: 'menu', exact: true }).click();
  const mobileLottery = page.locator('#mobile-drawer a[href="/lottery"]');
  await mobileLottery.waitFor({ state: 'visible' });
  assert.equal(await mobileLottery.innerText(), 'หวย');
  await mobileLottery.click();
  await page.waitForURL('**/lottery');
  await page.locator('#mobile-drawer').waitFor({ state: 'hidden' });
  await noOverflow(page);
  await go(page, '/lootbox');
  await page.getByRole('heading', { name: 'กล่องทดสอบ' }).waitFor();
  const text = await page.locator('main').innerText();
  for (const removed of ['เลือกกล่องที่อยากเปิด', 'กล่องที่ขาย', 'เริ่มต้นที่', 'รวมไอเทม', 'สุ่มบนเซิร์ฟเวอร์', 'เก็บหรือขายคืน', 'ระดับไอเทม']) assert.ok(!text.includes(removed));
  const prize = page.getByText('สูงสุด 3,000', { exact: true });
  await prize.waitFor();
  assert.equal(await prize.locator('svg').count(), 0);
  await close(page);

  }
  const admin = await newPage(1440, true);
  await go(admin, '/admin/games');
  await admin.getByRole('heading', { name: 'จัดการเกม', exact: true }).waitFor();
  assert.equal(await admin.locator('main h2').filter({ hasText: 'กล่องสุ่ม' }).count(), 0);
  await admin.locator('aside a[href="/admin/lootbox"]').click();
  await admin.getByRole('heading', { name: 'กล่องสุ่ม', exact: true }).waitFor();
  await admin.getByRole('link', { name: 'สร้างกล่องใหม่', exact: true }).click();
  await admin.getByRole('heading', { name: 'สร้างกล่องสุ่มใหม่', exact: true }).waitFor();
  for (const suffix of ['', '/new', '/ui-test-box']) {
    await go(admin, `/admin/games/lootbox${suffix}`);
    await admin.waitForURL(`**/admin/lootbox${suffix}`);
    if (suffix === "/ui-test-box") await admin.getByRole("heading", { name: "กล่องทดสอบ", exact: true }).waitFor();
  }
  await admin.setViewportSize({ width: 390, height: 900 });
  await go(admin, '/admin/lootbox');
  await admin.getByRole('heading', { name: 'กล่องสุ่ม', exact: true }).waitFor();
  await noOverflow(admin);
  await close(admin);
  assert.deepEqual(errors, []);
  console.log('Navigation, lootbox cleanup, admin entry/create/legacy links: OK');
} finally {
  await browser.close();
}
