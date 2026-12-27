// node carousel.mjs copia-local foto1.webp foto2.webp foto3.webp [baseline]
import {createRequire} from 'node:module';
import {resolve,join} from 'node:path';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const [root,...args]=process.argv.slice(2),baseline=args[3]==='baseline';
const require=createRequire(join(resolve(root),'package.json'));
const {createServer}=await import(pathToFileURL(require.resolve('vite')));
const {chromium,webkit}=require('playwright');
const media=args.slice(0,3).map(p=>readFileSync(p));
const server=await createServer({root:resolve(root),server:{host:'127.0.0.1',hmr:false},plugins:[{
 name:'gallery-test',
 configureServer(s){s.middlewares.use('/gallery.html',async (_,res)=>{
 res.setHeader('Content-Type','text/html;charset=utf-8');
 res.end(await s.transformIndexHtml('/gallery.html',`<div id="root"></div><script type="module">
 import React from 'react';import {createRoot} from 'react-dom/client';
 import {LocalCard} from '/src/local-card.jsx';import '/src/index.css';
 const root=createRoot(document.querySelector('#root'));
 const draw=n=>root.render(Array.from({length:n},(_,i)=>React.createElement('section',{key:i,style:{minHeight:'100vh'}},
 React.createElement(LocalCard,{data:{businessName:'Ensayo '+i,commune:'Ercilla',headline:'Ensayo',photos:[0,1,2,3,4].map(j=>({src:'https://test.appdeploy.ai/'+i+'-'+j,fit:j===1?'contain':'cover'}))}}))));
 draw(Number(location.search.slice(1)));
 </script>`))
 })}}]});
await server.listen();
const origin=server.resolvedUrls.local[0];
try{for(const engine of [chromium,webkit]){
 const browser=await engine.launch(engine===webkit?{executablePath:engine.executablePath()}:{});
 try{
 const page=await browser.newPage({viewport:{width:390,height:760},reducedMotion:'reduce'});
 page.setDefaultTimeout(6000);
 const requests=[],errors=[];
 page.on('pageerror',e=>{console.log(e.message);errors.push(e.message)});
 await page.route('**/*',async r=>{
  const u=r.request().url();
  if(u.startsWith(origin))return r.continue();
  if(!u.startsWith('https://test.appdeploy.ai/'))return r.abort();
  const key=u.split('/').pop(),j=Number(key.split('-')[1]);requests.push(key);
  if(j===3)return r.fulfill({status:404});
  await new Promise(ok=>setTimeout(ok,j===1?950:35));
  await r.fulfill({contentType:'image/webp',body:media[j%3]});
 });
 await page.goto(origin+'gallery.html?40',{waitUntil:'domcontentloaded'});
 const gallery=page.locator('.tcxGallery').first();
 const click=n=>gallery.getByRole('button',{name:'Fotografía '+n}).click();
 const visible=()=>gallery.evaluate(g=>[...g.querySelectorAll('img')].filter(i=>i.complete&&i.naturalWidth&&Number(getComputedStyle(i.parentElement).opacity)>.95&&Number(getComputedStyle(i).opacity)>.95).map(i=>i.src.split('/').pop()));
 await page.waitForFunction(()=>document.querySelector('.tcxGallery img')?.naturalWidth);
 await page.waitForTimeout(180);
 const initial=requests.length;
 await click(2);await page.waitForTimeout(130);
 const during=await visible();
 console.log(engine.name(),{initial,during});
 if(baseline)continue;
 assert(initial<=2);assert.deepEqual(during,['0-0']);
 await click(3);await page.waitForTimeout(1100);assert.deepEqual(await visible(),['0-2']);
 await click(4);await page.waitForTimeout(250);assert.deepEqual(await visible(),['0-2']);
 await click(2);await page.waitForTimeout(1100);assert.deepEqual(await visible(),['0-1']);
 await page.getByText('Ver detalle',{exact:true}).first().click();
 const detail=page.locator('.tcxLarge');
 await detail.locator('img').first().waitFor();
 await detail.getByRole('button',{name:'Fotografía 3'}).click();
 await page.waitForFunction(()=>document.querySelector('.tcxLarge img:not([aria-hidden=true])')?.src.endsWith('0-2'));
 await page.getByText('Cerrar',{exact:true}).click();
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.mouse.move(0,0);
 await gallery.getByRole('button',{name:'Reanudar'}).click();
 await page.mouse.move(0,0);
 await page.waitForFunction(()=>document.querySelector('.tcxGallery img:not([aria-hidden=true])')?.src.endsWith('0-2'),null,{timeout:10500});
 await page.waitForTimeout(400);
 assert.deepEqual(await visible(),['0-2']);
 assert(requests.every(k=>k.startsWith('0-')));
 assert.deepEqual(errors,[]);
 requests.length=0;
 await page.goto(origin+'gallery.html?40',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.querySelector('.tcxGallery .shown img')?.naturalWidth);
 await page.waitForTimeout(250);
 assert.deepEqual(requests.sort(),['0-0','0-1']);
 console.log(engine.name(),'OK con movimiento',requests.length);
 }finally{await browser.close()}
}}finally{await server.close()}
