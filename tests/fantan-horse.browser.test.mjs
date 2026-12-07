// Start dev server with placeholder Supabase env before running. Network is intercepted;
// these tests do not access real accounts or exercise a real wallet.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const base = process.env.TEST_BASE_URL ?? 'http://localhost:3000';
let browser;
before(async () => { browser = await chromium.launch({headless:true, executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined, args:['--no-sandbox','--enable-unsafe-swiftshader']}); });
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
      const stakeInput = page.getByRole('textbox',{name:/จำนวนเดิมพัน|Stake amount/});
      await stakeInput.fill('0'); assert.equal(await button.isDisabled(), true);
      await stakeInput.fill('10001'); assert.equal(await button.isDisabled(), true);
      await stakeInput.fill('100');
      await button.click();
      const status=page.getByRole('status');
      await status.getByText(/ผลรอบล่าสุด|Latest result/).waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no horizontal overflow');
      const balance = Number(await page.evaluate(() => localStorage.getItem('pokbet_demo_points')));
      assert.ok([9900, game === 'fantan' ? 10280 : 10470].includes(balance), `unexpected demo balance ${balance}`);
      if (game === 'fantan') assert.ok(await page.locator('[aria-label="ภาพจำลองการนับลูกปัด"] span.rounded-full, [aria-label="Simulated bead counting"] span.rounded-full').count() >= 1);
      else assert.equal(await page.locator('[aria-label="ภาพการแข่งขันม้าจำลอง"], [aria-label="Simulated horse race"]').count(), 1);
      assert.deepEqual(errors, []);
      await context.close();
    });
  }
}

for (const game of ['fantan','horseracing']) {
  test(`${game} shows the sequence before the result`, {timeout:25000}, async () => {
    const context = await browser.newContext({viewport:{width:390,height:844}, reducedMotion:'no-preference'});
    await context.addInitScript(() => { localStorage.setItem('pokbet_play_mode','demo'); localStorage.setItem('pokbet_demo_points','10000'); });
    await context.route('https://example.supabase.co/**', route => route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(new URL(route.request().url()).pathname.includes('tcg_new_games_config') ? {fantan_enabled:false,horse_enabled:false,min_stake:10,max_stake:100000,fantan_max_stake:10000,horse_max_stake:10000} : [])}));
    const page = await context.newPage(); await page.goto(`${base}/games/${game}`);
    const play=page.getByRole('button',{name:/เล่นเดโม่|Play demo/}).first();
    await play.waitFor(); await page.waitForFunction(() => [...document.querySelectorAll('button')].some(b=>/เล่นเดโม่|Play demo/.test(b.textContent) && !b.disabled));
    await play.click();
    const status=page.getByRole('status');
    await status.getByText(/กำลังนับลูกปัด|Counting beads|กำลังแข่งขัน|Race in progress/).waitFor();
    assert.equal(await status.getByText(/ผลรอบล่าสุด|Latest result/).count(),0);
    assert.equal(await page.locator('[title^="ยอดเดโม่"], [title^="Demo balance"]').count(), 0, "demo balance is hidden during reveal");
    assert.equal(await page.getByRole('button', {name:/เติม .*เดโม่|Refill .*demo points/}).count(), 0, "refill is unavailable during reveal");
    if (game === 'fantan') {
      await page.locator('.fan-cup').waitFor();
      await page.getByText(/นับออกทีละ 4|Removing groups of four/).waitFor();
    } else await page.locator('[aria-label="ภาพการแข่งขันม้าจำลอง"], [aria-label="Simulated horse race"]').waitFor();
    await status.getByText(/ผลรอบล่าสุด|Latest result/).waitFor({timeout:13000});
    await context.close();
  });
}


test('horse 3D scene loads its model under the site CSP', {timeout:30000}, async () => {
  const context = await browser.newContext({viewport:{width:1280,height:800}});
  await context.addInitScript(() => { localStorage.setItem('pokbet_play_mode','demo'); });
  await context.route('https://example.supabase.co/**', route => route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(new URL(route.request().url()).pathname.includes('tcg_new_games_config') ? {fantan_enabled:false,horse_enabled:false,min_stake:10,max_stake:100000,fantan_max_stake:10000,horse_max_stake:10000} : [])}));
  const page = await context.newPage(); const errors=[];
  page.on('console', msg => { if (msg.type() === 'error' && /content security policy|GLTFLoader/i.test(msg.text())) errors.push(msg.text()); });
  await page.goto(`${base}/games/horseracing`);
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some(b=>/เล่นเดโม่|Play demo/.test(b.textContent) && !b.disabled));
  await page.getByRole('button',{name:/เล่นเดโม่|Play demo/}).first().click();
  await page.locator('[data-ready="true"] canvas').waitFor({timeout:15000});
  assert.deepEqual(errors, []);
  await context.close();
});

test('horse race gives an accessible fallback without WebGL', {timeout:30000}, async () => {
  const context = await browser.newContext({viewport:{width:390,height:844}});
  await context.addInitScript(() => { localStorage.setItem('pokbet_play_mode','demo'); const get=HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext=function(type,...args) { if (String(type).startsWith('webgl')) return null; return get.call(this,type,...args); }; });
  await context.route('https://example.supabase.co/**', route => route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(new URL(route.request().url()).pathname.includes('tcg_new_games_config') ? {fantan_enabled:false,horse_enabled:false,min_stake:10,max_stake:100000,fantan_max_stake:10000,horse_max_stake:10000} : [])}));
  const page = await context.newPage(); await page.goto(`${base}/games/horseracing`);
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some(b=>/เล่นเดโม่|Play demo/.test(b.textContent) && !b.disabled));
  await page.getByRole('button',{name:/เล่นเดโม่|Play demo/}).first().click();
  await page.getByText(/อุปกรณ์นี้ไม่รองรับภาพแข่ง 3 มิติ|3D race unavailable/).waitFor({timeout:15000});
  await page.getByRole('status').getByText(/ผลรอบล่าสุด|Latest result/).waitFor({timeout:15000});
  await context.close();
});

test('authenticated retry survives an ambiguous response and page reload', {timeout:45000}, async () => {
  const context = await browser.newContext({viewport:{width:1280,height:900}, reducedMotion:'reduce'});
  const uid='9e787161-3840-4d72-a73e-c511717e7c00';
  await context.addInitScript((uid) => {
    localStorage.setItem('pokbet_play_mode','real');
    const payload=btoa(JSON.stringify({sub:uid, exp:Math.floor(Date.now()/1000)+3600})).replace(/=/g,'');
    localStorage.setItem('sb-example-auth-token',JSON.stringify({access_token:`e30.${payload}.sig`,refresh_token:'mock-refresh',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',user:{id:uid,aud:'authenticated',role:'authenticated',email:'test@example.invalid'}}));
  },uid);
  const requests=[];
  await context.route('https://example.supabase.co/**', async route => {
    const url=new URL(route.request().url()), path=url.pathname; let data=[]; let status=200;
    if (path.endsWith('/tcg_profiles')) data={id:uid,username:'testplayer',role:'customer',status:'active',age:25,locale:'th'};
    else if (path.endsWith('/tcg_wallets')) data={balance_points:1000};
    else if (path.includes('tcg_session_claim') || path.includes('tcg_session_ping')) data={ok:true};
    else if (path.includes('tcg_new_games_config')) data={fantan_enabled:true,horse_enabled:true,min_stake:1,max_stake:10000,fantan_max_stake:10000,horse_max_stake:10000};
    else if (path.includes('tcg_new_games_play')) {
      requests.push(JSON.parse(route.request().postData()));
      if(requests.length===1) {status=503; data={code:'PGRST003',message:'response unavailable'};}
      else data={result:1,beads:37,stake_value:100,payout_points:380,balance:1280,replayed:true};
    }
    await route.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(data)});
  });
  const page=await context.newPage(); await page.goto(`${base}/games/fantan`);
  assert.equal(await page.getByRole('checkbox').count(),0);
  const button=page.getByRole('button',{name:/ยืนยันเดิมพัน|Place bet/}).first();
  await button.waitFor(); await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>/ยืนยันเดิมพัน|Place bet/.test(b.textContent)&&!b.disabled));
  await button.click(); await page.getByText(/ยังยืนยันผลไม่ได้|Result not confirmed/).waitFor();
  const pending=await page.evaluate(uid=>localStorage.getItem(`pokbet-pending-v2:${uid}:fantan_v2`),uid);
  assert.ok(pending); await page.reload();
  const retry=page.getByRole('button',{name:/ตรวจสอบรายการเดิม|Retry pending round/}).first();
  await retry.waitFor(); await retry.click();
  await page.getByRole('status').getByText(/ผลรอบล่าสุด|Latest result/).waitFor();
  assert.equal(requests.length,2); assert.deepEqual(requests[0],requests[1]); assert.equal(requests[0].p_legal_confirmed,false);
  assert.equal(await page.evaluate(uid=>localStorage.getItem(`pokbet-pending-v2:${uid}:fantan_v2`),uid),null);
  await context.close();
});

test('mobile play switch stays legible and fan tan title follows language', {timeout:40000}, async()=>{
  const context=await browser.newContext({viewport:{width:320,height:700}}); const uid='9e787161-3840-4d72-a73e-c511717e7c00';
  await context.addInitScript(uid=>{localStorage.setItem('pokbet_play_mode','real');localStorage.setItem('tcg_lang','th');const payload=btoa(JSON.stringify({sub:uid,exp:Math.floor(Date.now()/1000)+3600})).replace(/=/g,''); localStorage.setItem('sb-example-auth-token',JSON.stringify({access_token:`e30.${payload}.sig`,refresh_token:'mock-refresh',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',user:{id:uid,aud:'authenticated',role:'authenticated'}}));},uid);
  await context.route('https://example.supabase.co/**',route=>{const path=new URL(route.request().url()).pathname;let data=[];if(path.endsWith('/tcg_profiles')) data={id:uid,username:'test',role:'customer',status:'active',age:25,locale:'th'}; else if(path.endsWith('/tcg_wallets')) data={balance_points:1000}; else if(path.includes('tcg_session_')) data={ok:true}; else if(path.includes('tcg_new_games_config')) data={fantan_enabled:true,horse_enabled:true,min_stake:1,max_stake:10000,fantan_max_stake:10000,horse_max_stake:10000}; return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(data)});});
  const page=await context.newPage(); await page.goto(`${base}/games/fantan`);
  await page.getByRole('heading',{name:'ฟานถัน',exact:true}).waitFor();
  const tabs=page.getByRole('tablist',{name:'ประเภทการเล่น'}); await tabs.waitFor();
  for(const tab of await tabs.getByRole('tab').all()) { const box=await tab.boundingBox(); const height=await tab.evaluate(e=>parseFloat(getComputedStyle(e).lineHeight)); assert.ok(box.height < height*2+8,'tab text should not wrap'); }
  await tabs.getByRole('tab',{name:'เดโม่'}).click(); assert.equal(await tabs.getByRole('tab',{name:'เดโม่'}).getAttribute('aria-selected'),'true');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1));
  await page.getByRole('button',{name:'en',exact:true}).click(); await page.getByRole('heading',{name:'Fan Tan',exact:true}).waitFor();
  assert.equal(await page.getByRole('checkbox').count(),0); await page.goto(`${base}/games/horseracing`); assert.equal(await page.getByRole('checkbox').count(),0);
  await context.close();
});
