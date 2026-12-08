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
const errors=[];
async function fixture(width, mobile=false) {
 const context=await browser.newContext({viewport:{width,height:900},isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce'});
 await context.addInitScript(({key,session})=>{localStorage.setItem(key,JSON.stringify(session));localStorage.setItem('tcg_lang','en');localStorage.setItem('tcg_sound','0');}, {key:`sb-${project}-auth-token`,session});
 await context.routeWebSocket('**/realtime/**',ws=>ws.close());
 const upcoming={key:'2026-12-09-d3',slot:'d3',status:'open',draws_at:new Date(Date.now()+7200000).toISOString(),numbers:null};
 const previous={key:'2026-12-08-d3',slot:'d3',status:'drawn',draws_at:new Date(Date.now()-7200000).toISOString(),numbers:['1','2','3','4','5','6']};
 const tickets=Array.from({length:140},(_,i)=>({id:`fixture-ticket-${i}`,user_id:uid,draw_key:i<70?upcoming.key:previous.key,numbers:String(100000+i).split(''),price_points:80,status:i<70?'active':'settled',payout_points:i===139?100:0,wins:i===139?{tier:'first'}:null,created_at:new Date(Date.now()-i*1000).toISOString(),tcg_lottery_draws:{draws_at:i<70?upcoming.draws_at:previous.draws_at}}));
 await context.route('**/*',async route=>{
  const url=new URL(route.request().url());if(url.origin===new URL(base).origin)return route.continue();
  const name=url.pathname.split('/').at(-1);
  if(url.pathname.startsWith('/auth/v1/'))return route.fulfill({json:user});
  if(!url.pathname.startsWith('/rest/v1/'))return route.abort();
  let json=[];
  if(name==='tcg_profiles')json={...user,username:'fixture',role:'admin',status:'active',age:25,locale:'en'};
  if(name==='tcg_wallets')json={balance_points:1000};
  if(name==='tcg_settings')json=[{key:'shipping_enabled',value:'0'}];
  if(name==='tcg_aztec_config'||name==='tcg_solara_config')json={revision:1,enabled:true,max_stake:500,payout_percent:100,scatter_weight:2.4,wild_weight:2,gold_chance:.055};
  if(name==='tcg_lottery_tickets')json=tickets;
  if(name==='tcg_lottery_draws')json=[previous];
  if(url.pathname.includes('/rpc/')){
   assert.ok(!/(_play|_buy|_spin|_upgrade_cards|_request_shipping)$/.test(name),`No money mutations: ${name}`);
   json={};
   if(name==='tcg_session_claim')json={status:'ok'};
   if(name==='tcg_lottery_next_key')json=upcoming.key;
   if(name==='tcg_lottery_ensure_draw')json=upcoming;
   if(name==='tcg_lottery_public_config')json={lottery_enabled:'1'};
   if(name==='tcg_lottery_recent_winners')json=[];
  }
  return route.fulfill({json,headers:{'content-range':'0-0/0'}});
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));return {page,context};
}
try{
 for(const width of [320,390,768,1280]){
  const {page,context}=await fixture(width,width<500);
  await page.goto(base+'/lottery');await page.getByRole('tab',{name:/My slips/}).click();
  const pending=page.getByRole('navigation',{name:'Pending ticket pages'});
  await pending.waitFor();
  assert.equal(await pending.locator('..').locator('li').count(),12);
  const before=await page.locator('main').innerText().catch(()=>page.locator('body').innerText());
  await pending.getByRole('button',{name:'2',exact:true}).click();
  assert.equal(await pending.getByRole('button',{name:'2',exact:true}).getAttribute('aria-current'),'page');
  assert.ok((await page.locator('body').innerText())!==before);
  const latest=page.getByRole('navigation',{name:'Latest result pages'});await latest.waitFor();
  assert.equal(await latest.locator('..').locator('li').count(),12);
  await page.getByRole('button',{name:/Ticket history \(/}).click();
  const history=page.getByRole('navigation',{name:'Ticket history pages'});await history.waitFor();
  await history.getByRole('button',{name:'6',exact:true}).click();
  const search=page.getByRole('searchbox');await search.fill('100139');
  await page.waitForTimeout(150);assert.equal(await history.count(),0);
  assert.ok((await page.locator('body').innerText()).includes('1 matching slips'));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.goto(base+'/account/history');await page.locator('input[type=date]').first().waitFor();
  assert.equal(await page.locator('input[type=date]').count(),2);
  for(const date of await page.locator('input[type=date]').all()){
   await date.fill('2026-12-08');
   assert.equal(await date.evaluate(el=>{const r=el.getBoundingClientRect(),p=el.closest('label').getBoundingClientRect();return r.left>=p.left-1&&r.right<=p.right+1&&r.right<=innerWidth;}),true,`Date overflow at ${width}`);
  }
  await page.goto(base+'/account/game-guide');
  await page.getByRole('heading',{level:1}).waitFor();
  await page.getByRole('link',{name:'Read the guide',exact:true}).first().waitFor();
  assert.equal(await page.locator('article').count(),39);
  assert.equal(await page.locator('article').first().getByRole('link',{name:/Read the guide/}).count(),1);
  assert.equal(await page.locator('[data-guide-hero] span.rounded-full').count(),0);
  for(const game of ['aztec','solara']){
   await page.goto(base+'/games/'+game);await page.getByRole('button',{name:/^Demo account/}).click();
   await page.locator(game==='aztec'?'.aztec-spin':'.solara-spin').waitFor({state:'visible',timeout:30000});
   await page.getByRole('button',{name:'sound',exact:true}).waitFor({state:'hidden'});
   assert.equal(await page.getByRole('button',{name:'sound',exact:true}).count(),0);
   assert.equal(await page.getByRole('button',{name:/^(Mute|Unmute)$/}).count(),1);
   assert.equal(await page.getByRole('button',{name:/^(Fullscreen|Exit fullscreen|Expand game|Shrink game)$/}).count(),1);
   await page.getByRole('button',{name:'Unmute',exact:true}).click();
   assert.equal(await page.evaluate(()=>localStorage.getItem('tcg_sound')),'1');
   await page.getByRole('button',{name:'Mute',exact:true}).click();
   assert.equal(await page.evaluate(()=>localStorage.getItem('tcg_sound')),'0');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  }
  await context.close();console.log(`PASS pagination, dates, guide CTA and slot controls: ${width}px`);
 }
 assert.deepEqual(errors,[]);console.log('PASS no browser page errors; all external requests mocked');
}finally{await browser.close();}
