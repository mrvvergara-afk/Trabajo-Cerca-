// Single-user, read-only production smoke test. Never submits forms, logs in, or follows external links.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
const APP='trabajo-cerca-laboratorio-3ojgro';
const HOST='https://'+APP+'.v2.appdeploy.ai/';
const API='https://api-v2.appdeploy.ai/app/'+APP;
if(process.env.EXPLICIT_READONLY_SMOKE!=='yes')throw Error('Read-only smoke not authorized');
const report={deployment:'1797503842191',previousDeployment:'1797460347255',baselinePublicRows:235,executedAt:new Date().toISOString(),checks:{},errors:[]};
const primary=['Angol','Collipulli','Ercilla','Lumaco','Los Sauces','Purén','Renaico','Traiguén','Victoria','Mulchén','Negrete','Nacimiento'];
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
const local=new Set(primary.map(norm));
const aliases=new Map([['mininco','collipulli'],['villa mininco','collipulli'],['coihue','negrete'],['coigue','negrete'],['capitan pastene','lumaco']]);
let browser,context;
try {
 browser=await chromium.launch({headless:true});
 context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,serviceWorkers:'block'});
 await context.route('**/*',route=>{
   const r=route.request(),u=new URL(r.url());
   const allowed=u.origin===new URL(HOST).origin || (u.origin==='https://api-v2.appdeploy.ai'&&u.pathname.startsWith('/app/'+APP+'/'));
   if(!allowed||!['GET','HEAD','OPTIONS'].includes(r.method()))return route.abort();
   return route.continue();
 });
 const page=await context.newPage(),requests=[],responses=[],tasks=[];
 const started=performance.now();
 page.on('pageerror',e=>report.errors.push(String(e)));
 page.on('response',r=>{
   const u=new URL(r.url());
   if(u.origin!=='https://api-v2.appdeploy.ai'||u.pathname!=='/app/'+APP+'/api/listings')return;
   requests.push({status:r.status(),cursor:u.searchParams.get('cursor')});
   if(r.ok())tasks.push(r.json().then(data=>responses.push({cursor:u.searchParams.get('cursor'),data})).catch(e=>report.errors.push(String(e))));
 });
 await page.goto(HOST,{waitUntil:'commit',timeout:20000});
 const firstButton=page.locator('.neoJobsGrid article').first().getByRole('button',{name:/^Ver oferta:/});
 await firstButton.waitFor({state:'visible',timeout:20000});assert(await firstButton.isEnabled());
 report.firstUsableOfferMs=performance.now()-started;
 await firstButton.click();await page.getByRole('button',{name:'Cerrar detalle',exact:true}).waitFor({timeout:10000});await page.getByRole('button',{name:'Cerrar detalle',exact:true}).click();
 const status=page.locator('.tcFeedStatusCompact');
 await status.filter({hasText:/ofertas disponibles/}).waitFor({state:'visible',timeout:40000});
 await Promise.allSettled(tasks);
 const display=await status.innerText();
 const count=Number(display.match(/(\d+)\s+ofertas disponibles/)?.[1]);
 assert(count>15,'Catalogue still partial');
 const first=responses.find(r=>!r.cursor&&!r.data.degraded&&!r.data.totalsProvisional);
 assert(first,'First authoritative page absent');
 const pages=[first.data];let cursor=first.data.nextCursor;
 const seen=new Set();
 while(cursor){
   assert(!seen.has(cursor),'Cyclic cursor');seen.add(cursor);
   const p=responses.find(r=>r.cursor===cursor&&!r.data.degraded&&!r.data.totalsProvisional);
   assert(p,'Missing authoritative continuation page');pages.push(p.data);cursor=p.data.nextCursor;
 }
 const rows=pages.flatMap(p=>p.items),ids=new Set(rows.map(r=>r.id));
 assert(rows.length>15&&rows.length===ids.size,'Catalogue empty or duplicated');
 assert(rows.every(r=>!r.synthetic&&!String(r.id).startsWith('tc-lab-fixture-')),'Synthetic data leaked');
 const localRows=rows.filter(r=>r.kind==='job_offer'&&(r.workCommunes?.length?r.workCommunes:[r.workLocation]).some(c=>local.has(aliases.get(norm(c))||norm(c))));
 const verified=rows.filter(r=>r.kind==='job_offer'&&r.verified&&!r.review);
 const dates=verified.filter(r=>r.sourcePublishedAt).length;
 const scopeCounts=Object.fromEntries(primary.map(c=>[c,localRows.filter(r=>(r.workCommunes?.length?r.workCommunes:[r.workLocation]).some(t=>(aliases.get(norm(t))||norm(t))===norm(c))).length]));
 report.checks={completeHome:true,display,publicRows:rows.length,uniqueRows:ids.size,verifiedOffers:verified.length,originalPublicationDatesPresent:dates,localRowsBeforeFinalWorksiteRule:localRows.length,displayedLocalOffers:count,pages:pages.length,scopeCounts,syntheticRows:0,requestCount:requests.length,apiStatusCodes:requests.map(r=>r.status)};
 assert(count<=localRows.length,'Displayed count exceeds catalogue scope');
 const next=page.getByRole('button',{name:'Siguiente página',exact:true});assert(await next.isEnabled());await next.click();
 await page.locator('.tcResultsPagination').filter({hasText:/Página 2 de/}).waitFor({state:'visible',timeout:5000});
 report.checks.pagination=true;
 const manifest=await fetch(HOST+'manifest.webmanifest',{redirect:'error'}).then(r=>r.json());assert.equal(manifest.display,'standalone');assert.equal(manifest.name,'Trabajo Cerca');report.checks.productionManifest=true;
 const auth=await fetch(API+'/api/admin/session',{redirect:'error'});assert([401,403].includes(auth.status));report.checks.unauthenticatedAdminDenied=true;
 assert(report.errors.length===0,'Browser runtime error');
 assert(requests.every(r=>r.status===200),'Public API error');
}catch(e){report.errors.push(String(e));process.exitCode=1;}
finally{if(context)await context.close();if(browser)await browser.close();writeFileSync('catalogue-live-smoke.json',JSON.stringify(report,null,2));console.log('CATALOGUE_LIVE_SMOKE '+JSON.stringify(report));}
