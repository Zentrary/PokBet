// Demo and number-checker UI only; all Supabase requests are mocked.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const base=process.env.TEST_BASE_URL ?? 'http://localhost:3000';
let browser;
before(async()=>{browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,args:['--no-sandbox']})});
after(async()=>{await browser?.close()});
for(const width of [320,390,1280]) test(`lottery result checker and picker at ${width}px`,{timeout:40000},async()=>{
  const context=await browser.newContext({viewport:{width,height:900}});
  const draw={key:'2026-12-06-d1',draw_date:'2026-12-06',slot:'d1',draws_at:'2026-12-06T05:00:00Z',numbers:['1','2','3','4','5','6'],status:'drawn',created_at:'2026-12-06T00:00:00Z',updated_at:'2026-12-06T05:00:00Z'};
  const next={...draw,key:'2026-12-07-d1',draw_date:'2026-12-07',draws_at:'2099-12-07T05:00:00Z',numbers:null,status:'open'};
  await context.route('https://example.supabase.co/**',route=>{
    const path=new URL(route.request().url()).pathname; let data=[];
    if(path.endsWith('/tcg_lottery_next_key')) data=next.key;
    else if(path.endsWith('/tcg_lottery_ensure_draw')) data=next;
    else if(path.endsWith('/tcg_lottery_public_config')) data={enabled:true,price:80,close_minutes:10,draws_per_day:4,tiers:[6000000,200000,80000,40000,20000,2000,2000]};
    else if(path.endsWith('/tcg_lottery_draws')) data=[draw];
    return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(data)});
  });
  const page=await context.newPage(); const errors=[]; page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`${base}/lottery`,{waitUntil:'domcontentloaded'});
  const input=page.getByRole('textbox',{name:/เลขที่ต้องการตรวจ|Number to check/}); await input.waitFor();
  await input.fill('123456'); await page.getByText(/ตรงเกณฑ์รางวัลที่หนึ่ง|Matches First prize/).waitFor();
  await input.fill('000000'); await page.getByText(/ไม่ตรงเกณฑ์รางวัลในงวดนี้|No prize match/).waitFor();
  await page.getByRole('button',{name:/เลือกเลขเอง|My digits/}).click();
  await page.getByRole('button',{name:/สุ่มเลขให้ฉัน|Randomize digits/}).click();
  const cells=page.getByRole('textbox',{name:/กรอกเลข 6 ตัว|Enter 6 digits/});
  assert.equal(await cells.count(),6);
  for(let i=0;i<6;i++) assert.match(await cells.nth(i).inputValue(),/^\d$/);
  await page.getByRole('button',{name:/ล้างเลข|Clear/}).click();
  for(let i=0;i<6;i++) assert.equal(await cells.nth(i).inputValue(),'');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow');
  assert.deepEqual(errors,[]); await context.close();
});

test('missing configuration blocks real purchase instead of showing defaults as authoritative', {timeout:40000}, async()=>{
  const context=await browser.newContext({viewport:{width:1280,height:900}}); const uid='b13f0c77-cc42-4cab-b7a4-682377d5626f';
  await context.addInitScript(uid=>{const payload=btoa(JSON.stringify({sub:uid,exp:Math.floor(Date.now()/1000)+3600})).replace(/=/g,'');localStorage.setItem('sb-example-auth-token',JSON.stringify({access_token:`e30.${payload}.sig`,refresh_token:'mock-refresh',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',user:{id:uid,aud:'authenticated',role:'authenticated'}}));},uid);
  let purchaseRequests=0;
  await context.route('https://example.supabase.co/**',route=>{
    const path=new URL(route.request().url()).pathname; let data=[]; let status=200;
    if(path.endsWith('/tcg_profiles')) data={id:uid,username:'test',role:'customer',status:'active',age:25,locale:'th'};
    else if(path.endsWith('/tcg_wallets')) data={balance_points:1000};
    else if(path.includes('tcg_session_claim')||path.includes('tcg_session_ping')) data={ok:true};
    else if(path.endsWith('/tcg_lottery_next_key')) data='2026-12-07-d1';
    else if(path.endsWith('/tcg_lottery_ensure_draw')) data={key:'2026-12-07-d1',draw_date:'2026-12-07',slot:'d1',draws_at:'2099-12-07T05:00:00Z',numbers:null,status:'open',created_at:'2026-12-06T00:00:00Z',updated_at:'2026-12-06T00:00:00Z'};
    else if(path.endsWith('/tcg_lottery_public_config')) {status=503; data={message:'unavailable',code:'PGRST003'};}
    else if(path.endsWith('/tcg_lottery_buy')) purchaseRequests++;
    return route.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(data)});
  });
  const page=await context.newPage(); await page.goto(`${base}/lottery`);
  await page.getByText(/โหลดการตั้งค่าหวยไม่สำเร็จ|Could not verify lottery settings/).first().waitFor();
  const buy=page.getByRole('button',{name:/ซื้อสลาก.*80|Buy a slip.*80/}).first();
  assert.equal(await buy.isDisabled(),true); assert.equal(purchaseRequests,0); await context.close();
});
