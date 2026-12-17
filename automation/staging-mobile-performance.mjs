// Execute from the isolated candidate workspace with Playwright installed.
// No production requests, no redirects to production, no writes or real notifications.
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
const id=process.env.ISOLATED_APP_ID||'';
if(!/^[a-z0-9]+(?:-[a-z0-9]+)*-[a-z0-9]{5,6}$/.test(id)||id==='trabajo-cerca-laboratorio-3ojgro'||
 process.env.ISOLATED_LOAD_APPROVED!=='yes'||process.env.SYNTHETIC_DATA_CONFIRMED!=='yes')throw Error('Isolated synthetic app and explicit approval required');
const target='https://'+id+'.v2.appdeploy.ai/';
const apiPrefix='/app/'+id+'/';
if(process.env.STAGING_FRONTEND_URL!==target||!process.env.CANDIDATE_VERSION||!/^[a-f0-9]{40}$/.test(process.env.CANDIDATE_COMMIT||''))throw Error('Exact isolated target and candidate identity required');
const browser=await chromium.launch({headless:true});
const samples=[];
try {
 for(let i=0;i<20;i++){
  const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,serviceWorkers:'block'});
  const page=await context.newPage();
  await context.route('**/*',route=>{
   const req=route.request(),u=new URL(req.url());
   const ok=u.origin===new URL(target).origin || (u.origin==='https://api-v2.appdeploy.ai'&&u.pathname.startsWith(apiPrefix));
   if(!ok||!['GET','HEAD','OPTIONS'].includes(req.method()))return route.abort();
   return route.continue();
  });
  const cdp=await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled',{cacheDisabled:true});
  await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:75,downloadThroughput:2000000/8,uploadThroughput:750000/8});
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
  const errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  let apiFailed=false;
  page.on('response',r=>{if(r.url().startsWith('https://api-v2.appdeploy.ai'+apiPrefix+'api/listings')&&r.status()>=400)apiFailed=true;});
  const start=performance.now();
  try{
   await page.goto(target,{waitUntil:'commit',timeout:15000});
   const offer=page.locator('.neoJobsGrid article').filter({has:page.getByRole('button',{name:/^Ver oferta:/})}).first();
   await offer.waitFor({state:'visible',timeout:15000});
   const button=offer.getByRole('button',{name:/^Ver oferta:/});
   await button.waitFor({state:'visible',timeout:15000});
   if(!await button.isEnabled())throw Error('Offer not usable');
   const elapsed=performance.now()-start;
   samples.push({sample:i+1,firstOfferMs:elapsed,errors,apiFailed});
  }catch(e){samples.push({sample:i+1,firstOfferMs:null,errors:[...errors,String(e)],apiFailed});}
  finally{await context.close();}
 }
}finally{await browser.close();}
const times=samples.map(s=>s.firstOfferMs).filter(Number.isFinite).sort((a,b)=>a-b);
const p95=times.length===20?times[Math.ceil(times.length*.95)-1]:null;
const result={candidate:{commit:process.env.CANDIDATE_COMMIT,deployment:process.env.CANDIDATE_VERSION},target,
 executedAt:new Date().toISOString(),syntheticDataset:true,networkProfile:{name:'mobile-4g-throttled',latencyMs:75,downloadBps:2000000,uploadBps:750000,cpuRate:4},
 samples,p95FirstOfferMs:p95,failedSamples:samples.filter(s=>s.firstOfferMs===null||s.errors.length||s.apiFailed).length};
writeFileSync('mobile-performance-raw.json',JSON.stringify(result,null,2));
console.log(JSON.stringify(result,null,2));
if(p95===null||p95>=1500||result.failedSamples)process.exitCode=1;
