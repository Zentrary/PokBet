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
try {
 for(const width of [390,1280]){
  const {page,context}=await fixture(width,width<500);
  const mutations=[];
  await page.route('**/rest/v1/tcg_v_vault?**',r=>r.fulfill({json:[{id:'fixture-vault',card_id:'fixture-card',card_name:'Fixture card',image_small:'/card-back.jpg',status:'in_vault',rarity_tier:'rare',tier_name_en:'Rare',buyback_points_snapshot:100,acquired_at:new Date().toISOString()}]}));
  await page.route('**/rest/v1/rpc/tcg_shipping_available',r=>r.fulfill({json:false}));
  await page.route('**/rest/v1/rpc/tcg_request_shipping',r=>{mutations.push('shipping');return r.fulfill({status:400,json:{message:'SHIPPING_UNAVAILABLE'}})});
  await page.goto(base+'/account/vault');await page.getByRole('button',{name:'Select all',exact:true}).click();
  await page.getByRole('button',{name:'Request shipping',exact:true}).click();
  await page.getByRole('status').filter({hasText:'Physical delivery is currently unavailable.'}).first().waitFor();
  assert.deepEqual(mutations,[],'Disabled shipping must stop before address submission');
  assert.equal(await page.getByRole('dialog').count(),0);
  await page.route('**/rest/v1/rpc/tcg_admin_upsert_setting',r=>{
   const args=r.request().postDataJSON();assert.deepEqual(args,{p_key:'shipping_enabled',p_value:'1'});mutations.push('toggle');return r.fulfill({json:{ok:true}});
  });
  await page.goto(base+'/admin/shipping');await page.getByRole('button',{name:'Disabled',exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Disabled',exact:true}).getAttribute('aria-pressed'),'true');
  await page.getByRole('button',{name:'Enabled',exact:true}).click();
  await page.getByRole('button',{name:/^Save/}).click();
  const confirm=page.getByRole('dialog');await confirm.waitFor();
  await confirm.getByRole('button',{name:'Save changes',exact:true}).click();
  await page.waitForTimeout(100);
  assert.deepEqual(mutations,['toggle']);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await context.close();console.log(`PASS shipping unavailable notice and admin toggle: ${width}px`);
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close();}
