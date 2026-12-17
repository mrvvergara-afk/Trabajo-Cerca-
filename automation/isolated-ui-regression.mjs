// Single-browser read-only regression. Block every external request and write.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
const APP='trabajo-cerca-qa-replica-aislada-oc7adn',VERSION='1797501620415';
const HOST='https://'+APP+'.v2.appdeploy.ai/';
const API='https://api-v2.appdeploy.ai/app/'+APP;
if(process.env.ISOLATED_APP_ID!==APP||process.env.CANDIDATE_VERSION!==VERSION)throw Error('wrong candidate');
const report={app:APP,deployment:VERSION,runId:process.env.GITHUB_RUN_ID,commit:process.env.GITHUB_SHA,checks:[],errors:[],blockedWrites:0};
let browser,context;
async function record(name,fn){try{await fn();report.checks.push({name,passed:true});}catch(e){report.checks.push({name,passed:false,error:String(e)});throw e;}}
try{
 const fixture=await fetch(API+'/api/lab/fixture',{redirect:'error',signal:AbortSignal.timeout(15000)}).then(r=>r.json());assert(fixture.synthetic&&fixture.ready&&fixture.count===250);
 browser=await chromium.launch({headless:true});
 context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 let failPage=false,delayFullApp=false;
 const graph=await fetch(HOST+'qa-bundle-report.json',{redirect:'error',signal:AbortSignal.timeout(15000)}).then(r=>r.json());
 const fullApp=graph.find(chunk=>chunk.modules.includes('App.tsx'));assert(fullApp,'Full App chunk not found');
 await context.route('**/*',async route=>{
  const r=route.request(),u=new URL(r.url()),allowed=u.origin===new URL(HOST).origin||
   (u.origin==='https://api-v2.appdeploy.ai'&&u.pathname.startsWith('/app/'+APP+'/'));
  if(!allowed||!['GET','HEAD','OPTIONS'].includes(r.method())){if(!['GET','HEAD','OPTIONS'].includes(r.method()))report.blockedWrites++;return route.abort();}
  if(failPage&&u.pathname.endsWith('/api/listings')&&u.searchParams.has('cursor'))return route.abort('failed');
  if(delayFullApp&&u.origin===new URL(HOST).origin&&u.pathname.endsWith('/'+fullApp.fileName))await new Promise(r=>setTimeout(r,3500));
  return route.continue();
 });
 const page=await context.newPage();page.on('pageerror',e=>report.errors.push(String(e)));
 const counter=page.locator('.tcFeedStatusCompact');
 const card=page.locator('.neoJobsGrid article');
 const menu=async()=>{await page.locator('.tcSiteMenu summary').first().click();};
 const heading=async(name)=>page.getByRole('heading',{name,exact:true}).waitFor({state:'visible',timeout:10000});
 const close=async(name='Cerrar')=>page.getByRole('dialog').getByRole('button',{name,exact:true}).click();
 const full=async()=>counter.filter({hasText:/216\s+ofertas disponibles/}).waitFor({state:'visible',timeout:30000});
 await record('genuine first offer detail before full application loads',async()=>{
  delayFullApp=true;await page.goto(HOST,{waitUntil:'commit'});
  const early=page.locator('#tc-startup.tcEarlyActive .neoJobsGrid article').first();
  await early.waitFor({state:'visible',timeout:12000});
  const id=await early.getAttribute('data-offer-id');assert(id?.startsWith('tc-lab-fixture-'));
  const item=await fetch(API+'/api/listings/'+id,{redirect:'error',signal:AbortSignal.timeout(10000)}).then(r=>r.json());assert.equal(item.item.id,id);
  const hasEvidence=[item.item.verificationMethod,item.item.verificationReason,item.item.evidence,...(item.item.evidenceSources||[])].some(x=>typeof x==='string'&&x.trim());
  const hasDate=[item.item.lastVerifiedAt,item.item.externalVerifiedAt,item.item.verifiedAt].some(x=>typeof x==='string'&&Number.isFinite(Date.parse(x))&&Date.parse(x)<=Date.now());
  const expectedLabel=hasEvidence&&hasDate&&item.item.verified&&!item.item.review?'Verificada':'Vigencia por confirmar';
  assert.equal(await early.locator('.tcEarlyBadge').innerText(),expectedLabel,'Early card must preserve evidence policy');
  assert.match(await page.locator('#tc-startup').innerText(),/LABORATORIO AISLADO/);
  await early.getByRole('button',{name:/^Ver oferta:/}).click();
  const dialog=page.locator('dialog.tcEarlyDetail');await dialog.waitFor({state:'visible'});
  const text=await dialog.innerText();assert(text.includes(item.item.workLocation));assert(text.includes('Publicación original:'));
  delayFullApp=false;
  await page.locator('#root .tcFeedStatusCompact').filter({hasText:/216\s+ofertas disponibles/}).waitFor({state:'attached',timeout:30000});
  assert(await dialog.isVisible(),'Early detail must survive full-app handoff');
  await dialog.getByRole('button',{name:'Cerrar detalle',exact:true}).click();
  await page.locator('#tc-startup').waitFor({state:'detached',timeout:15000});await full();
  await page.evaluate(()=>{localStorage.clear();sessionStorage.clear();});
 });
 await record('automatic catalogue and pagination',async()=>{
  await page.goto(HOST,{waitUntil:'domcontentloaded'});await full();await page.getByRole('button',{name:'Siguiente página',exact:true}).click();
  await page.locator('.tcResultsPagination').filter({hasText:/Página 2 de/}).waitFor({state:'visible'});
 });
 await record('open genuine detail',async()=>{await card.first().getByRole('button',{name:/^Ver oferta:/}).click();await page.getByRole('button',{name:'Cerrar detalle',exact:true}).waitFor();await page.getByRole('button',{name:'Cerrar detalle',exact:true}).click();});
 await record('territorial filter and return',async()=>{
  const select=page.getByLabel('Seleccionar comuna',{exact:true}).first();
  await select.selectOption('Angol');await counter.filter({hasText:/18\s+ofertas disponibles/}).waitFor();
  await select.selectOption('Todas');await full();
 });
 await record('publication form loads without submitting',async()=>{
  await page.getByRole('button',{name:'Publicar gratis en Trabajo Cerca',exact:true}).click();
  await page.getByRole('button',{name:/Busco trabajo/}).click();await heading('Ofrezco mi trabajo');const input=page.getByRole('dialog').locator('input[type=text],input:not([type])').first();await input.fill('PRUEBA BORRADOR NO PUBLICAR');assert.equal(await input.inputValue(),'PRUEBA BORRADOR NO PUBLICAR');page.once('dialog',d=>d.accept());await close();await page.getByRole('dialog').waitFor({state:'hidden'});
 });
 await record('advertising form loads without submitting',async()=>{
  await menu();await page.getByRole('button',{name:'Promocionar mi negocio',exact:true}).click();await heading('Solicita publicidad para tu negocio');page.once('dialog',d=>d.accept());await close();await page.getByRole('dialog').waitFor({state:'hidden'});
 });
 await record('activity and notification settings without enabling',async()=>{
  await menu();await page.getByRole('button',{name:'Configurar avisos',exact:true}).click();await heading('Novedades');
  await page.getByRole('button',{name:'Notificaciones automáticas (opcional)',exact:true}).click();await heading('Notificaciones automáticas');await close('Cerrar avisos');
 });
 await record('failed continuation retains visible offers and retry restores full inventory',async()=>{
  // A fresh context is necessary to avoid a saved complete local snapshot.
  await page.evaluate(()=>{localStorage.clear();sessionStorage.clear();});
  failPage=true;await page.reload({waitUntil:'domcontentloaded'});await card.first().waitFor({state:'visible'});
  const retry=page.getByRole('button',{name:'Reintentar catálogo completo',exact:true});
  await retry.waitFor({state:'visible',timeout:25000});assert(await card.count()>0);
  failPage=false;await retry.click();await full();
 });
 assert.equal(report.errors.length,0,'Uncaught browser errors');
}catch(e){report.errors.push(String(e));process.exitCode=1;}
finally{if(context)await context.close();if(browser)await browser.close();writeFileSync('isolated-ui-regression.json',JSON.stringify(report,null,2));console.log('UI_REGRESSION '+JSON.stringify(report));}
