// Read-only acceptance probe plus one bounded synthetic fixture initialization.
// No requests to the operational app, no external campaigns or real users.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {chromium} from 'playwright';
const APP='trabajo-cerca-qa-replica-aislada-oc7adn';
const SNAPSHOT='1797513521700';
const LIVE='trabajo-cerca-laboratorio-3ojgro';
const HOST='https://'+APP+'.v2.appdeploy.ai/';
const API='https://api-v2.appdeploy.ai/app/'+APP;
const COMMUNES=['Angol','Collipulli','Ercilla','Lumaco','Los Sauces','Purén','Renaico','Traiguén','Victoria','Mulchén','Negrete','Nacimiento','Temuco','Los Ángeles'];
if(process.env.ISOLATED_APP_ID!==APP||process.env.CANDIDATE_VERSION!==SNAPSHOT||
   process.env.SYNTHETIC_DATA_CONFIRMED!=='yes'||APP===LIVE)throw Error('Exact isolated candidate required');
const report={sourceSnapshot:'1797451646316',isolatedApp:APP,deployment:SNAPSHOT,
  runnerCommit:process.env.GITHUB_SHA||null,runId:process.env.GITHUB_RUN_ID||null,
  executedAt:new Date().toISOString(),syntheticDataset:true,checks:{},samples:[],errors:[]};
const save=()=>writeFileSync('qa-replica-evidence.json',JSON.stringify(report,null,2));
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function request(path,options={}){
  if(!path.startsWith('/api/')||path.includes('://')||path.includes('..'))throw Error('Unexpected path');
  const response=await fetch(API+path,{...options,redirect:'error',signal:AbortSignal.timeout(15000)});
  return response;
}
async function json(path){const r=await request(path);if(!r.ok)throw Error('HTTP '+r.status+' '+path);return r.json();}
async function catalogue(path,identities=false,observations=[]){
  const records=[],cursors=new Set();let cursor=null,total=null;
  for(let n=0;n<12;n++){
    const data=await json(path+(cursor?'&cursor='+encodeURIComponent(cursor):''));
    assert(Array.isArray(data.items)&&data.items.length>0,'Nonempty catalogue page');
    assert(data.degraded!==true&&data.feedRebuilding!==true&&data.totalsProvisional!==true&&data.provisional!==true,'Complete public response');
    if(total===null)total=data.totalItems;assert.equal(data.totalItems,total);
    observations.push({rows:data.items.length,bytes:Buffer.byteLength(JSON.stringify(data)),cursor:data.nextCursor||null});
    records.push(...data.items);
    cursor=data.nextCursor;
    if(!cursor){assert.equal(records.length,total);assert.equal(records.length,250);return records;}
    assert(!cursors.has(cursor),'Repeated cursor');cursors.add(cursor);
  }
  throw Error('Pagination exceeded bound');
}
let browser;
try{
  const init=await json('/api/lab/fixture');
  assert(init.synthetic===true&&init.ready===true&&init.count===250,'Fixture not ready');
  report.fixture=init;report.checks.fixtureReady=true;
  const defaultPages=[],compactPages=[];
  const rows=await catalogue('/api/listings?limit=40&fresh=1',false,defaultPages);
  const compact=await catalogue('/api/listings?limit=40&view=compact-v1',false,compactPages);
  assert.deepEqual(compact,rows,'Compact path must preserve all original records, in order');
  assert.equal(compactPages[0].rows,12,'Initial compact window');
  assert(compactPages.length<defaultPages.length,'Grouped window must reduce requests');
  report.checks.compactWindow={rows:compact.length,recordsUnchanged:true,defaultRequests:defaultPages.length,compactRequests:compactPages.length,firstRows:compactPages[0].rows,defaultFirstBytes:defaultPages[0].bytes,compactFirstBytes:compactPages[0].bytes};
  const ids=new Set(rows.map(x=>x.id));
  assert.equal(ids.size,250);assert(rows.every(x=>x.synthetic===true&&x.verified===true&&x.review===false&&x.id.startsWith('tc-lab-fixture-')&&x.sourcePublishedAt));
  const actual=new Set(rows.flatMap(x=>x.workCommunes||[]));assert(COMMUNES.every(x=>actual.has(x)));
  report.checks.catalogue={rows:rows.length,duplicates:rows.length-ids.size,communes:[...actual],originalDates:rows.filter(x=>Boolean(x.sourcePublishedAt)).length};
  const identity=await catalogue('/api/listings/identities?limit=40',true);
  assert.deepEqual(new Set(identity.map(x=>x.id)),ids);
  report.checks.identityReconciliation=true;
  const detail=await json('/api/listings/'+rows[0].id);assert.equal(detail.item.id,rows[0].id);
  report.checks.detail=true;
  for(const [path,method] of [['/api/admin/session','GET'],['/api/notifications/test','POST'],['/api/listings','POST']]){
    const r=await request(path,{method,...(method==='POST'?{headers:{'content-type':'application/json'},body:'{}'}:{})});
    assert([401,403,404,405].includes(r.status),'Write or admin unexpectedly exposed: '+path+' '+r.status);
  }
  report.checks.writesAndAdminDenied=true;
  const again=await json('/api/lab/fixture');assert.equal(again.manifestId,init.manifestId);
  report.checks.idempotentFixture=true;
  const bundleResponse=await fetch(HOST+'qa-bundle-report.json',{redirect:'error',signal:AbortSignal.timeout(15000)});
  assert(bundleResponse.ok,'Build graph report unavailable');
  const bundleText=await bundleResponse.text();
  report.bundleGraphSHA256=createHash('sha256').update(bundleText).digest('hex');
  const bundle=JSON.parse(bundleText);assert(Array.isArray(bundle)&&bundle.length>0);
  report.bundleGraph=bundle;
  save();
  browser=await chromium.launch({headless:true});
  for(let i=0;i<20;i++){
    const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,serviceWorkers:'block'});
    const page=await context.newPage();
    await context.route('**/*',route=>{
      const r=route.request(),u=new URL(r.url());
      const allowed=u.origin===new URL(HOST).origin||
         (u.origin==='https://api-v2.appdeploy.ai'&&u.pathname.startsWith('/app/'+APP+'/'));
      if(!allowed||!['GET','HEAD','OPTIONS'].includes(r.method()))return route.abort();
      return route.continue();
    });
    const cdp=await context.newCDPSession(page);
    await cdp.send('Network.enable');await cdp.send('Network.setCacheDisabled',{cacheDisabled:true});
    await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:75,downloadThroughput:2000000/8,uploadThroughput:750000/8});
    await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
    const scripts=new Map(),tasks=[],errors=[],apiErrors=[];
    let collecting=true;
    page.on('pageerror',e=>errors.push(String(e)));
    page.on('response',r=>{
      const url=r.url();if(url.startsWith(API+'/api/listings')&&r.status()>=400)apiErrors.push(r.status());
      if(!collecting||r.request().resourceType()!=='script'||!url.startsWith(HOST))return;
      if(scripts.has(url))return;scripts.set(url,null);
      tasks.push(r.body().then(body=>scripts.set(url,{bytes:body.length,gzipBytes:gzipSync(body).length})).catch(e=>errors.push('Script body: '+e.message)));
    });
    const start=performance.now();
    let firstOfferMs=null,firstOfferPath=null;
    try{
      await page.goto(HOST,{waitUntil:'commit',timeout:15000});
      const offer=page.locator('.neoJobsGrid article').filter({hasText:'PRUEBA'}).first();
      await offer.waitFor({state:'visible',timeout:15000});
      const button=offer.getByRole('button',{name:/^Ver oferta:/});
      await button.waitFor({state:'visible',timeout:15000});
      assert(await button.isEnabled(),'Offer not usable');
      firstOfferMs=performance.now()-start;
      firstOfferPath=await offer.evaluate(el=>el.closest('#tc-startup.tcEarlyActive')?'genuine-early-view':'full-app').catch(()=> 'handoff');
    }catch(e){errors.push(String(e));}
    collecting=false;await Promise.allSettled(tasks);
    // Verify completion without any click, filter change or manual pagination request.
    if(i===0){
      const expected=rows.filter(x=>(x.workCommunes||[]).some(t=>COMMUNES.slice(0,12).includes(t))).length;
      const started=performance.now();
      try{
        await page.locator('.tcFeedStatusCompact').filter({hasText:new RegExp('\\b'+expected+'\\s+ofertas disponibles')}).waitFor({state:'visible',timeout:25000});
        const next=page.getByRole('button',{name:'Siguiente página',exact:true});assert(await next.isEnabled());
        await next.click();
        const second=page.locator('.tcResultsPagination');await second.filter({hasText:/Página 2 de/}).waitFor({state:'visible',timeout:5000});
        report.checks.automaticHomeCatalogue={expected,completed:true,elapsedAfterFirstMs:performance.now()-started,pagination:true};
      }catch(e){report.checks.automaticHomeCatalogue={expected,completed:false,error:String(e)};errors.push('Automatic catalogue: '+e.message);}
    }
    const timing=await page.evaluate(()=>({marks:performance.getEntriesByType('mark').map(x=>({name:x.name,startTime:x.startTime})),navigation:performance.getEntriesByType('navigation').map(x=>x.toJSON()),resources:performance.getEntriesByType('resource').filter(x=>x.name.includes('/assets/')||x.name.includes('/api/listings')).map(x=>({name:x.name,startTime:x.startTime,responseEnd:x.responseEnd,transferSize:x.transferSize,duration:x.duration}))})).catch(()=>null);
    const js=[...scripts].map(([url,sizes])=>({url,...(sizes||{})}));
    report.samples.push({sample:i+1,firstOfferMs,firstOfferPath,jsGzipBytes:js.every(x=>Number.isInteger(x.gzipBytes))?js.reduce((n,x)=>n+x.gzipBytes,0):null,js,errors,apiErrors,timing});
    console.log('QA_MOBILE_SAMPLE '+JSON.stringify({sample:i+1,firstOfferMs,jsGzipBytes:report.samples.at(-1).jsGzipBytes,errors:errors.length,apiErrors:apiErrors.length}));
    await context.close();save();
  }
  const times=report.samples.map(x=>x.firstOfferMs).filter(Number.isFinite).sort((a,b)=>a-b);
  const sizes=report.samples.map(x=>x.jsGzipBytes).filter(Number.isFinite);
  report.mobile={earlyViewSamples:report.samples.filter(x=>x.firstOfferPath==='genuine-early-view').length,samples:times.length,networkProfile:{latencyMs:75,downloadBps:2000000,uploadBps:750000,cpuRate:4},coldCache:true,
    p95FirstOfferMs:times.length===20?times[Math.ceil(times.length*.95)-1]:null,
    maxInitialJsGzipBytes:sizes.length===20?Math.max(...sizes):null,
    failedSamples:report.samples.filter(x=>x.firstOfferMs===null||x.errors.length||x.apiErrors.length).length};
  const requestedNames=new Set(report.samples.flatMap(s=>s.js.map(j=>new URL(j.url).pathname.split('/').pop())));
  const adminFiles=/^(operations-panel|administrator-panel|admin-panel|admin-dashboard|admin-route)\.(tsx?|jsx?)$/;
  report.checks.adminExcluded= !bundleModulesFromSamples();
  function bundleModulesFromSamples(){return report.bundleGraph.some(c=>requestedNames.has(c.fileName.split('/').pop())&&c.modules.some(m=>adminFiles.test(m)));}
  report.checks.mobileThreshold=report.mobile.p95FirstOfferMs!==null&&report.mobile.p95FirstOfferMs<1500&&report.mobile.failedSamples===0;
  report.checks.networkBundleThreshold=report.mobile.maxInitialJsGzipBytes!==null&&report.mobile.maxInitialJsGzipBytes<150000;
}catch(e){report.errors.push(String(e));process.exitCode=1;}
finally{if(browser)await browser.close();save();}
console.log('QA_REPLICA_SUMMARY '+JSON.stringify({checks:report.checks,mobile:report.mobile,errors:report.errors}));
if(!report.checks.mobileThreshold||!report.checks.networkBundleThreshold||!report.checks.adminExcluded||!report.checks.automaticHomeCatalogue?.completed)process.exitCode=1;
