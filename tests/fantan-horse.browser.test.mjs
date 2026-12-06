// Start dev server with placeholder Supabase env before running. Network is intercepted;
// these tests do not access real accounts or exercise a real wallet.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const base = process.env.TEST_BASE_URL ?? 'http://localhost:3000';
let browser;
before(async () => { browser = await chromium.launch({headless:true, executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined, args:['--no-sandbox']}); });
after(async () => { await browser?.close(); });
for (const viewport of [{width:320,height:700},{width:390,height:844},{width:1280,height:800}]) {
  for (const game of ['fantan','horseracing']) {
    test(`${game} demo works at ${viewport.width}px`, {timeout:45000}, async () => {
      const context = await browser.newContext({viewport, reducedMotion:'reduce'});
      await context.addInitScript(() => { localStorage.setItem('pokbet_play_mode','demo'); localStorage.setItem('pokbet_demo_points','10000'); });
      await context.route('https://example.supabase.co/**', async route => {
        const p = new URL(route.request().url()).pathname;
        const data = p.includes('tcg_new_games_config') ? {fantan_enabled:false,horse_enabled:false,min_stake:10,max_stake:100000,fantan_max_stake:10000,horse_max_stake:10000} : [];
        await route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(data)});
      });
      const page = await context.newPage();
      const errors=[]; page.on('pageerror', e=>errors.push(e.message));
      await page.goto(`${base}/games/${game}`,{waitUntil:'domcontentloaded'});
      const button=page.getByRole('button',{name:/เล่นเดโม่|Play demo/});
      await button.waitFor({state:'visible'});
      await page.waitForFunction(() => [...document.querySelectorAll('button')].some(b => /เล่นเดโม่|Play demo/.test(b.textContent) && !b.disabled));
      const stakeInput = page.locator(`input[id='${game === 'fantan' ? 'fantan' : 'horse'}-stake']`);
      await stakeInput.fill('0'); assert.equal(await button.isDisabled(), true);
      await stakeInput.fill('10001'); assert.equal(await button.isDisabled(), true);
      await stakeInput.fill('100');
      await button.click();
      const status=page.getByRole('status');
      await status.getByText(/ผลรอบล่าสุด|Latest result/).waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no horizontal overflow');
      const balance = Number(await page.evaluate(() => localStorage.getItem('pokbet_demo_points')));
      assert.ok([9900, game === 'fantan' ? 10280 : 10470].includes(balance), `unexpected demo balance ${balance}`);
      if (game === 'fantan') assert.ok(await page.locator('.fantan-reveal span.rounded-full').count() >= 36);
      else { assert.equal(await page.locator('.horse-finish').count(),6); assert.equal(await page.locator('.horse-finish').first().evaluate(el => getComputedStyle(el).animationName), 'none'); }
      assert.deepEqual(errors, []);
      await context.close();
    });
  }
}
