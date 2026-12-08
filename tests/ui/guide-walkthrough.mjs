/** Local-only UI regression. Every Supabase/Auth/Storage request is mocked. */
import assert from "node:assert/strict";
import { gameGuide } from "../../src/lib/game-guide.ts";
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
try {
 for(const width of [320,1280]) {
  const {page,context}=await fixture(width,width<500);
  for(const entry of gameGuide) {
   await page.goto(base+'/account/game-guide/'+entry.id);
   const tour=page.locator('[data-guide-walkthrough]');await tour.waitFor();
   await page.getByRole('heading',{name:'Visual control walkthrough',exact:true}).waitFor();
   const imgs=tour.locator('img');assert.ok(await imgs.count()>=3,entry.id);
   assert.ok(await imgs.evaluateAll(els=>els.every(el=>el.getAttribute('alt').length>5)));
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`${entry.id} overflow ${width}`);
   if(['aztec','dice','lottery','lootbox','tome'].includes(entry.id)){
    await tour.getByRole('button').first().click();
    const dialog=page.getByRole('dialog');await dialog.waitFor();
    await dialog.locator('img').evaluate(async el=>{if(!el.complete)await new Promise((resolve,reject)=>{el.onload=resolve;el.onerror=reject});});
    assert.equal(await dialog.locator('img').evaluate(el=>el.naturalWidth>0),true);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`Modal overflow: ${entry.id}`);
    await dialog.getByRole('button',{name:'close',exact:true}).click();
   }
  }
  await context.close();console.log(`PASS 39 illustrated guides and image zoom: ${width}px`);
 }
 assert.deepEqual(errors,[]);console.log('PASS no page errors');
}finally{await browser.close();}
