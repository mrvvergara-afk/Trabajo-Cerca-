// Public UI only. Missing private dependencies are test doubles with no network access.
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {strict as assert} from 'node:assert';
import {build,preview} from 'vite';
import {chromium,webkit} from 'playwright';
import {Resvg} from '@resvg/resvg-js';
import {assemble} from './ensamblar.mjs';
const input=JSON.parse(readFileSync('cambios.json','utf8'));
const root=mkdtempSync(resolve('control-'));
const put=(p,txt)=>{mkdirSync(dirname(join(root,p)),{recursive:true});writeFileSync(join(root,p),txt)};
const read=p=>readFileSync(join('..',p),'utf8');
const batch=assemble({changes:input.changes.filter(c=>c.path==='src/local-card.jsx'),tests:{}},read);
put('src/local-card.jsx',batch['src/local-card.jsx']);
for(const path of ['src/local-ad.css','shared/local-ad.js'])put(path,read(path));
for(const path of ['src/pro-house-campaign.tsx','src/pro-house-campaign.css','src/respectful-carousel.ts'])put(path,input.changes.find(c=>c.path===path).to);
const names=['advertisers','professionals','explore','inclusion','employers','local-business'];
const goals=['advertiser','professional','explore','professional','employer','advertiser'];
const rows=names.map((name,i)=>{
 const file='house-'+name+'-photo-v2-640.webp';
 put('public/'+file,readFileSync(join(process.argv[2],file)));
 return {id:'house-'+name,goal:goals[i],creatives:[{id:'a',title:'Base',message:'Base',mobileMessage:'Base',button:'Base',imageUrl:'/'+file}]};
});
put('shared/house-ads.ts','export const HOUSE_DEFAULTS='+JSON.stringify(rows));
put('shared/ad-images.ts',"export const safeAdImage=s=>s?.startsWith('/house-')?s:undefined");
put('src/house-creative-presentation.ts','export const presentHouseCreative=(_,v)=>v');
put('src/house-autonomy.tsx',"export const InstitutionalPhoto=()=>null;export const useInstitutionalRelease=()=>({visualMode:'mixed'})");
put('src/decoded-image.tsx',`import {useState} from 'react';
export function DecodedImage({fallbackSrc,...props}){
 const [state,set]=useState('loading');
 return <img {...props} data-image-state={state} onLoad={async e=>{await e.currentTarget.decode();set('ready')}} onError={()=>set('error')}/>;
}`);
put('public/brand/trabajo-cerca-oficial.svg',readFileSync('emblema-publico.svg'));
put('index.html','<!doctype html><html lang="es"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{background:#f7faf5;margin:0;font-family:Arial,sans-serif}button{font:inherit}</style><main></main><script type="module" src="/app.tsx"></script></html>');
const code=start=>input.changes.find(c=>c.path==='src/advertising-surfaces.tsx'&&c.start===start).to;
put('app.tsx',`import {render} from 'preact';import {useState,useRef} from 'react';
import {ProCampaignContent} from './src/pro-house-campaign';
import {LocalCard} from './src/local-card';
import {HOUSE_DEFAULTS} from './shared/house-ads';
const all=HOUSE_DEFAULTS.map(campaign=>({type:'HOUSE_AD',campaign,creative:campaign.creatives[0]}));
const sendHouseEvent=(data,event)=>window.last=[event,data.campaignId,data.creativeId];
import {useRespectfulCarousel} from './src/respectful-carousel';
function Inline({selection,place,slot,contextual,onGoal}){
 ${code(34)}
 const adNode=useRef(null);
 ${code(54)}
function launch(mode){
 const first=all[0];
 const simple={...first,creative:{...first.creative,title:'Edición propia',imageDisabled:true}};
 const options=mode==='custom'?[simple]:all;
 const sel={...options[0],options};
 const place='Mininco';
 render(mode==='form'?<aside data-placement="form" className="tcOwnSpot"><ProCampaignContent house={first} place={place}/></aside>:
 mode==='commercial'?<LocalCard data={{businessName:'Supermercado Aquí',headline:'Mensaje',hours:{mode:'none'}}}/>:
 <Inline key={mode} slot="search" selection={sel} onGoal={(g,a)=>window.dest=[g,a.campaignId,a.creativeId]} place={place}/>,document.querySelector('main'));
}
window.launch=launch;launch('multi');`);
mkdirSync('capturas',{recursive:true});
const mask=readFileSync('emblema-publico.svg','utf8');
for(const width of [192,512]){
 const out=new Resvg(mask,{fitTo:{mode:'width',value:width}}).render();
 assert.equal(out.width,width);assert.equal(out.height,width);
 const px=out.pixels;
 for(let y=0;y<width;y++)for(let x=0;x<width;x++){
   if(Math.hypot(x+.5-width/2,y+.5-width/2)<width*.4)continue;
   const i=(y*width+x)*4;
   assert.deepEqual([...px.slice(i,i+4)],[248,250,245,255]);
 }
 writeFileSync('capturas/icon-'+width+'.png',out.asPng());
 if(width===192)console.log('ICON_IMG '+out.asPng().toString('base64'));
}
const cfg={root,configFile:false,resolve:{alias:[{find:/^react-dom$/,replacement:'preact/compat'},{find:/^react$/,replacement:'preact/compat'},{find:/^react\/jsx-runtime$/,replacement:'preact/jsx-runtime'}],dedupe:['preact']},oxc:{jsx:{runtime:'automatic',importSource:'preact'}}};
await build(cfg);
const server=await preview({...cfg,preview:{host:'127.0.0.1',port:4178,strictPort:true}});
try{
for(const engine of [chromium,webkit]){
 const browser=await engine.launch();
 try{
 const page=await browser.newPage({reducedMotion:'reduce'});
 const errors=[];page.on('pageerror',e=>console.error('Page error',e.message));
 page.on('pageerror',e=>errors.push(e.message));
 const pinned='https://raw.githubusercontent.com/mrvvergara-afk/Trabajo-Cerca-/c445112b9cdb78adfce9d8065e32411c4f412c4b/integrations/appdeploy/house-ads/public/resources/';
 const allowed=new Set(rows.map(r=>pinned+r.creatives[0].imageUrl.slice(1)));
 await page.route('**/*',route=>{
   const url=route.request().url();
   if(url.startsWith('http://127.0.0.1:4178/')||allowed.has(url))return route.continue();
   return route.abort();
 });
 await page.goto('http://127.0.0.1:4178');
 for(const width of [320,360,390,430,768,1280]){
  await page.setViewportSize({width,height:960});
  for(let i=0;i<rows.length;i++){
   await page.locator('[aria-pressed]').nth(i).click();
   const card=page.locator('article');
   await card.locator('img[data-image-state="ready"]').waitFor({timeout:5000});
   assert.ok((await card.locator('img').getAttribute('src')).includes('house-'+names[i]+'-photo'));
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth || [...document.querySelectorAll('h3,p,.tcxBand,.tcxFoot,button')].some(n=>n.scrollWidth>n.clientWidth+1)),false,'overflow '+width+' '+i);
   await card.locator('.tcxButtons button').click();
   assert.deepEqual(await page.evaluate(()=>[window.dest,window.last]),[[goals[i],rows[i].id,'a'],['click',rows[i].id,'a']]);
   if(i===0||width===390){
     const shot=await card.screenshot({type:'jpeg',quality:82,path:'capturas/'+engine.name()+'-'+width+'-'+names[i]+'.jpg'});
     if(engine===chromium&&i===0&&[320,390,768].includes(width))console.log('PROOF_'+width+' '+shot.toString('base64'));
   }
  }
  console.log(engine.name(),width,'6/6');
 }
 assert.equal(await page.locator('.tcxPause,.tcxPlay').count(),0);
 await page.setViewportSize({width:390,height:870});
 await page.mouse.move(0,0);
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.evaluate(()=>launch('automatic'));
 await page.locator('.tcxPause').waitFor({timeout:5000});
 await page.locator('article img[data-image-state="ready"]').waitFor();
 await page.waitForTimeout(260);
 const controls=await page.locator('article').screenshot({path:'capturas/'+engine.name()+'-auto.jpg',type:'jpeg',quality:87});
 if(engine===chromium)console.log('PROOF_AUTO '+controls.toString('base64'));
 assert.equal(await page.locator('.tcxPause').evaluate(el=>getComputedStyle(el).borderLeftColor===getComputedStyle(el).color),true);
 await page.getByLabel('Pausar rotación').click();
 await page.mouse.move(0,0);
 await page.waitForTimeout(5200);
 assert.equal(await page.locator('aside').getAttribute('data-campaign'),rows[0].id);
 await page.getByLabel('Reanudar rotación').click();
 await page.mouse.move(0,0);
 await page.locator('aside[data-campaign="house-professionals"]').waitFor({timeout:8000});
 await page.emulateMedia({reducedMotion:'reduce'});
 console.log(engine.name(),'pause and resume OK');
 const originals=await page.evaluate(async urls=>Promise.all(urls.map(async url=>{
   const img=new Image();img.referrerPolicy='no-referrer';img.src=url;
   try{await Promise.race([img.decode(),new Promise((_,reject)=>setTimeout(reject,12000))]);return img.naturalWidth===640&&img.naturalHeight===427}
   catch{return false}
 })),[...allowed]);
 console.log(engine.name(),'direct photos',originals);
 assert.ok(originals.every(Boolean),'Fallo al decodificar fotografías del origen fijado');
 await page.evaluate(()=>launch('custom'));
 assert.equal(await page.locator('h3').innerText(),'Edición propia');
 assert.equal(await page.locator('article img').count(),0);
 await page.evaluate(()=>launch('form'));
 assert.equal(await page.locator('article button').count(),0);
 await page.evaluate(()=>launch('commercial'));
 await page.getByText('Ver detalle').click();
 await page.locator('dialog').waitFor();
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
}
}finally{server.httpServer.close()}
