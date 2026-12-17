// Single-user, read-only production smoke test. Never submits forms, logs in, or follows external links.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
const APP='trabajo-cerca-laboratorio-3ojgro';
const HOST='https://'+APP+'.v2.appdeploy.ai/';
const API='https://api-v2.appdeploy.ai/app/'+APP;
if(process.env.EXPLICIT_READONLY_SMOKE!=='yes')throw Error('Read-only smoke not authorized');
const report={deployment:'1797504882070',previousDeployment:'1797503842191',baselinePublicRows:235,executedAt:new Date().toISOString(),checks:{},errors:[]};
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
 report.singleSamplePerformance={targetMs:1500,firstUsableOfferMs:report.firstUsableOfferMs,withinTarget:report.firstUsableOfferMs<1500,certifiesP95:false};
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
 // Report provenance gaps from the exact pages already read; no extra network,
 // writes, guessed dates, or replacement with ingestion/verification timestamps.
 const dateEvidenceIssues=verified.flatMap(r=>{
   const value=typeof r.sourcePublishedAt==='string'?r.sourcePublishedAt.trim():'';
   const dateMs=value?Date.parse(value):NaN;
   const reason=!value?'missing_original_publication_date':!Number.isFinite(dateMs)?'unparseable_original_publication_date':dateMs>Date.now()+86400000?'future_original_publication_date':null;
   return reason?[{id:r.id,source:r.source||null,sourcePublishedAt:value||null,reason}]:[];
 });
 report.dateProvenance={verifiedOffers:verified.length,originalDatesPresent:dates,issues:dateEvidenceIssues,allOriginalDatesUsable:dateEvidenceIssues.length===0,policy:'Do not infer publication date from ingestion or verification. Review source evidence independently.'};
 const scopeCounts=Object.fromEntries(primary.map(c=>[c,localRows.filter(r=>(r.workCommunes?.length?r.workCommunes:[r.workLocation]).some(t=>(aliases.get(norm(t))||norm(t))===norm(c))).length]));
 report.checks={completeHome:true,display,publicRows:rows.length,uniqueRows:ids.size,verifiedOffers:verified.length,originalPublicationDatesPresent:dates,localRowsBeforeFinalWorksiteRule:localRows.length,displayedLocalOffers:count,pages:pages.length,scopeCounts,syntheticRows:0,requestCount:requests.length,apiStatusCodes:requests.map(r=>r.status)};
 assert(count<=localRows.length,'Displayed count exceeds catalogue scope');
 const next=page.getByRole('button',{name:'Siguiente página',exact:true});assert(await next.isEnabled());await next.click();
 await page.locator('.tcResultsPagination').filter({hasText:/Página 2 de/}).waitFor({state:'visible',timeout:5000});
 report.checks.pagination=true;
 report.checks.cityLayout=[];
 const grid=page.locator('.tcStitchCities .tcExploreCities').first();
 await page.locator('.tcStitchCities').scrollIntoViewIfNeeded();
 await grid.waitFor({state:'visible',timeout:15000});
 for(const width of [320,360,390,430,768,1024]){
   await page.setViewportSize({width,height:844});
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   const layout=await grid.evaluate(el=>Array.from(el.querySelectorAll(':scope > button')).map(button=>{
     const text=button.querySelector(':scope > span'),arrow=button.querySelector(':scope > svg:last-child'),title=text.querySelector('strong');
     const b=button.getBoundingClientRect(),t=text.getBoundingClientRect(),a=arrow.getBoundingClientRect();
     return {name:title.textContent,button:{x:b.x,y:b.y,w:b.width,h:b.height},gap:a.left-t.right,arrowInside:a.left>=b.left&&a.right<=b.right+1&&a.top>=b.top&&a.bottom<=b.bottom+1,textInside:t.left>=b.left&&t.right<=b.right+1,textWidth:t.width,arrowWidth:a.width};
   }));
   assert.equal(layout.length,2);
   assert(layout.every(r=>r.arrowInside&&r.textInside&&r.gap>=-1&&r.textWidth>=70&&r.arrowWidth>0),'Overlapping city card at '+width+' '+JSON.stringify(layout));
   if(width>=360&&width<=800)assert(Math.abs(layout[0].button.y-layout[1].button.y)<=2,'City cards must share row at '+width);
   if(width===320)assert(layout[1].button.y>=layout[0].button.y+layout[0].button.h,'Narrow city layout must stack');
   report.checks.cityLayout.push({width,layout});
 }
 await page.setViewportSize({width:390,height:844});
 await grid.getByRole('button',{name:/Los Ángeles/}).click();
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(b=>b.textContent.includes('Volver a mi zona local'))||document.querySelector('.tcExploreCities button[aria-pressed="true"]')?.textContent.includes('Los Ángeles'),{},{timeout:10000});
 report.checks.cityNavigation=true;
 const manifest=await fetch(HOST+'manifest.webmanifest',{redirect:'error'}).then(r=>r.json());assert.equal(manifest.display,'standalone');assert.equal(manifest.name,'Trabajo Cerca');report.checks.productionManifest=true;
 const auth=await fetch(API+'/api/admin/session',{redirect:'error'});assert([401,403].includes(auth.status));report.checks.unauthenticatedAdminDenied=true;
 assert(report.errors.length===0,'Browser runtime error');
 assert(requests.every(r=>r.status===200),'Public API error');
}catch(e){report.errors.push(String(e));process.exitCode=1;}
finally{if(context)await context.close();if(browser)await browser.close();writeFileSync('catalogue-live-smoke.json',JSON.stringify(report,null,2));console.log('CATALOGUE_LIVE_SMOKE '+JSON.stringify(report));}
