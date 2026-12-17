// Production, ONE browser context at a time, read only; no auth, POST, fixture or load test.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {performance} from 'node:perf_hooks';
import {chromium} from 'playwright';
const APP='trabajo-cerca-laboratorio-3ojgro';
const HOST='https://'+APP+'.v2.appdeploy.ai/';
const API='https://api-v2.appdeploy.ai/app/'+APP;
if(process.env.EXPLICIT_READONLY_SMOKE!=='yes')throw Error('Read-only authorization missing');
const report={app:APP,observedSnapshotAtStart:'1797513852723',runId:process.env.GITHUB_RUN_ID,executedAt:new Date().toISOString(),samples:[],maxConcurrentContexts:1,network:{latencyMs:75,downloadBps:2000000,uploadBps:750000,cpuRate:4},coldCache:true,serviceWorkers:'blocked',targetMs:1500,errors:[]};
const save=()=>writeFileSync('official-mobile-cold-evidence.json',JSON.stringify(report,null,2));
let browser;
try{
 browser=await chromium.launch({headless:true});
 for(let i=0;i<20;i++){
  const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,serviceWorkers:'block'});
  const page=await context.newPage();const errors=[],apiErrors=[],scripts=new Map(),tasks=[];
  let first=null,early=false,collecting=true,requests=0,blockedWrites=0;
  try{
   await context.route('**/*',route=>{
    const r=route.request(),u=new URL(r.url());
    const allowed=u.origin===new URL(HOST).origin||(u.origin==='https://api-v2.appdeploy.ai'&&u.pathname.startsWith('/app/'+APP+'/api/'));
    if(!['GET','HEAD','OPTIONS'].includes(r.method())){blockedWrites++;return route.abort();}
    if(!allowed)return route.abort();
    return route.continue();
   });
   const cdp=await context.newCDPSession(page);
   await cdp.send('Network.enable');await cdp.send('Network.setCacheDisabled',{cacheDisabled:true});
   await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:75,downloadThroughput:2000000/8,uploadThroughput:750000/8});
   await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
   page.on('pageerror',e=>errors.push(String(e)));
   page.on('response',r=>{
    const url=r.url();
    if(url.startsWith(API+'/api/listings')){requests++;if(r.status()>=400)apiErrors.push(r.status());}
    if(!collecting||r.request().resourceType()!=='script'||!url.startsWith(HOST)||scripts.has(url))return;
    scripts.set(url,null);tasks.push(r.body().then(b=>scripts.set(url,gzipSync(b).length)).catch(e=>errors.push('script body: '+e.message)));
   });
   const start=performance.now();
   await page.goto(HOST,{waitUntil:'commit',timeout:15000});
   const card=page.locator('.neoJobsGrid article').first();
   const button=card.getByRole('button',{name:/^Ver oferta:/});
   await button.waitFor({state:'visible',timeout:15000});assert(await button.isEnabled());
   first=performance.now()-start;
   early=await card.evaluate(e=>!!e.closest('#tc-startup.tcEarlyActive')).catch(()=>false);
   collecting=false;await Promise.allSettled(tasks);
  }catch(e){errors.push(String(e));}
  finally{
   collecting=false;const sizes=[...scripts.values()];const sample={n:i+1,firstUsableOfferMs:first,early,initialJsGzipBytes:sizes.length&&sizes.every(Number.isInteger)?sizes.reduce((a,b)=>a+b,0):null,requests,blockedWrites,errors,apiErrors};
   report.samples.push(sample);console.log('OFFICIAL_MOBILE_SAMPLE '+JSON.stringify(sample));
   await context.close();save();
  }
  if(errors.length||apiErrors.length){report.errors.push('Stopped at first failing sample; no retry or load escalation');break;}
  await new Promise(r=>setTimeout(r,1200));
 }
 const times=report.samples.map(x=>x.firstUsableOfferMs).filter(Number.isFinite).sort((a,b)=>a-b);
 const sizes=report.samples.map(x=>x.initialJsGzipBytes).filter(Number.isFinite);
 report.summary={samples:times.length,p95FirstUsableOfferMs:times.length===20?times[Math.ceil(times.length*.95)-1]:null,maxInitialJsGzipBytes:sizes.length===20?Math.max(...sizes):null,earlySamples:report.samples.filter(x=>x.early).length,failedSamples:report.samples.filter(x=>x.errors.length||x.apiErrors.length||x.firstUsableOfferMs===null).length,blockedWrites:report.samples.reduce((n,x)=>n+x.blockedWrites,0)};
 report.pass=times.length===20&&report.summary.p95FirstUsableOfferMs<1500&&report.summary.maxInitialJsGzipBytes!==null&&report.summary.maxInitialJsGzipBytes<150000&&report.summary.failedSamples===0;
}catch(e){report.errors.push(String(e));}
finally{if(browser)await browser.close();save();}
console.log('OFFICIAL_MOBILE_SUMMARY '+JSON.stringify({summary:report.summary,pass:report.pass,errors:report.errors}));
if(!report.pass)process.exitCode=1;
