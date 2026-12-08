/** Build annotated, cropped WebP assets from local-only capture fixtures.
 * Raw captures stay in .arena; only the small published images are tracked. */
import sharp from 'sharp';
import {readFileSync, mkdirSync, writeFileSync} from 'node:fs';
import {gameGuideVisuals} from '../../src/lib/game-guide-visuals.ts';
const inventory=JSON.parse(readFileSync('.arena/guide-raw/inventory.json','utf8'));
const dimensions={};
for(const [id,steps] of Object.entries(gameGuideVisuals)){
 const source=`.arena/guide-raw/${id}.png`;
 const {width:W,height:H}=await sharp(source).metadata();
 dimensions[id]=[];mkdirSync(`public/guides/${id}`,{recursive:true});
 for(const [i,step] of steps.entries()){
  const controls=inventory[id].filter(a=>a.rect.width>0&&a.rect.height>0&&a.rect.y>65);
  let target;
  if(step.anchor==='@stage'){
   target=controls.find(a=>a.tag==='DIV')?.rect;
   if(!target)target=id==='aztec'?{x:294,y:200,width:512,height:480}:id==='solara'?{x:335,y:180,width:430,height:520}:id==='upgrade'?{x:380,y:195,width:340,height:510}:{x:24,y:190,width:675,height:490};
  }else if(step.anchor==='@input')target=controls.filter(a=>a.tag==='INPUT').at(-1)?.rect;
  else if(step.anchor==='@open')target=controls.find(a=>(a.label||a.text).startsWith('Open box'))?.rect;
  else target=(controls.find(a=>(a.label||a.text)===step.anchor)||controls.find(a=>(a.label||a.text).includes(step.anchor)))?.rect;
  if(!target)throw Error(`${id}: missing actual control ${step.anchor}`);
  const width=Math.min(W,Math.max(560,Math.ceil(target.width+110)));
  const height=Math.min(H,Math.max(300,Math.ceil(target.height+120)));
  const left=Math.max(0,Math.min(W-width,Math.floor(target.x+target.width/2-width/2)));
  const top=Math.max(65,Math.min(H-height,Math.floor(target.y+target.height/2-height/2)));
  const x=Math.max(4,target.x-left-4),y=Math.max(30,target.y-top-4);
  const w=Math.min(width-x-5,target.width+8),h=Math.min(height-y-5,target.height+8);
  const bx=Math.max(24,Math.min(width-24,x+10)),by=Math.max(24,y-13);
  const svg=Buffer.from(`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="none" stroke="#ffca58" stroke-width="4"/><path d="M${bx},${by+20} L${bx},${y+8}" stroke="#ffca58" stroke-width="4"/><circle cx="${bx}" cy="${by}" r="21" fill="#ffca58" stroke="#241c0d" stroke-width="2"/><text x="${bx}" y="${by+7}" font-family="sans-serif" font-size="22" font-weight="bold" text-anchor="middle" fill="#17120a">${i+1}</text></svg>`);
  await sharp(source).extract({left,top,width,height}).composite([{input:svg}]).webp({quality:82}).toFile(`public/guides/${id}/step-${i+1}.webp`);
  dimensions[id].push({width,height});
 }
 console.log(`${id}: ${steps.length} annotated controls`);
}
writeFileSync('src/lib/game-guide-image-sizes.json',JSON.stringify(dimensions,null,2)+'\n');
