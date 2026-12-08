/** Local, fully intercepted UI capture. Run: node --import tsx tests/ui/capture-guide-assets.mjs */
import assert from 'node:assert/strict';
import {gameGuide} from '../../src/lib/game-guide.ts';
import {chromium} from 'playwright';
import {writeFileSync,mkdirSync,readFileSync} from 'node:fs';
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE_PATH || undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
const context=await browser.newContext({viewport:{width:1100,height:1000},reducedMotion:'reduce'});
await context.addInitScript(()=>{localStorage.setItem('tcg_lang','en');localStorage.setItem('pokbet_play_mode','demo');localStorage.setItem('tcg_sound','0');});
await context.routeWebSocket('**/realtime/**',ws=>ws.close());
const draw={key:'2026-12-08-d3',draw_date:'2026-12-08',slot:'d3',draws_at:new Date(Date.now()+10800000).toISOString(),numbers:null,status:'open'};
await context.route('**/*',async route=>{const url=new URL(route.request().url());if(url.origin==='http://localhost:3004')return route.continue();if(url.pathname.startsWith('/rest/v1/')){let data=[];const name=url.pathname.split('/').at(-1);assert.ok(!/(?:_play|_spin|_buy|_upgrade_cards|_request_shipping)$/.test(name),'Capture must not make paid requests');if(url.pathname.includes('/rpc/')){data={...defaults,enabled:true,adult_confirmed:true,max_chance:50};if(name==='tcg_lottery_next_key')data=draw.key;if(name==='tcg_lottery_ensure_draw')data=draw;if(name==='tcg_lottery_public_config')data={...defaults,enabled:true,adult_confirmed:true,max_chance:50};if(name==='tcg_lottery_recent_winners')data=[];}if(name==='tcg_cards')data=[card];if(name==='tcg_loot_items')data=[{id:'guide-item',box_id:'guide-box',name:'Demo reward',rarity:'rare',weight:100,value_points:100,image_url:'/card-back.jpg'}];if(name==='tcg_rarity_tiers')data=[{code:'rare',name_th:'หายาก',name_en:'Rare',color:'#60a5fa'}];if(name==='tcg_aztec_config'||name==='tcg_solara_config')data={revision:1,enabled:true,max_stake:500,payout_percent:100,scatter_weight:2.4,wild_weight:2,gold_chance:0.055};if(name==='tcg_loot_boxes')data=[{id:'guide-box',slug:'guide-box',name:'Demo box',name_en:'Demo box',name_th:'กล่องตัวอย่าง',price_points:250,image_url:'/games/lootbox.jpg',is_active:true}];if(name==='tcg_loot_boxes' && url.searchParams.has('slug'))data=data[0];return route.fulfill({json:data});}if(url.pathname.startsWith('/auth/v1/'))return route.fulfill({json:null});return route.abort();});
const entries=gameGuide.map(({id,href})=>({id,href:id==='lootbox'?'/games/lootbox/guide-box':href}));
const defaults=JSON.parse(readFileSync('tests/fixtures/guide-config.json','utf8'));
const card={id:'guide-card',name:'Demo card',image_small:'/card-back.jpg',image_large:'/card-back.jpg',buyback_points:100,buyback_points_snapshot:100,rarity_tier:'rare',is_active:true};
mkdirSync('.arena/guide-raw',{recursive:true});
const inventory={};
for(const e of entries){
 const page=await context.newPage();
 try {await page.goto('http://localhost:3004'+e.href,{waitUntil:'networkidle',timeout:90000});await page.waitForTimeout(1600);
 // Enter only the locally simulated slot mode, never any paid action.
 if(['aztec','solara'].includes(e.id)){
   await page.getByRole('button',{name:/^Demo account/}).click();
   if(e.id==='aztec'){const start=page.locator('.aztec-enter');if(await start.count())await start.click();else{const b=page.getByRole('button',{name:/Enter temple|Enter game|Start adventure/i});if(await b.count())await b.first().click();}}
   await page.waitForTimeout(1400);
 }
 await page.addStyleTag({content:'nextjs-portal { display: none !important; }'});

 inventory[e.id]=await page.locator('button,input,select,[data-game-stage]').evaluateAll(els=>els.map(el=>({tag:el.tagName,text:(el.innerText||'').trim().slice(0,100),label:el.getAttribute('aria-label'),type:el.getAttribute('type'),class:el.className,rect:((r)=>({x:r.x,y:r.y+scrollY,width:r.width,height:r.height}))(el.getBoundingClientRect())})).filter(e=>e.text||e.label||e.tag==='INPUT'||e.tag==='SELECT'));
 await page.screenshot({path:'.arena/guide-raw/'+e.id+'.png',fullPage:true});console.log(e.id,'OK');
 }catch(err){console.log(e.id,'ERROR',err.message)}finally{await page.close();}
}
writeFileSync('.arena/guide-raw/inventory.json',JSON.stringify(inventory,null,2));await browser.close();
