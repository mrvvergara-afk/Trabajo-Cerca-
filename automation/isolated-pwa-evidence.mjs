// Isolated PWA browser registration and cache test, plus local SW push-handler contract.
// No actual login, subscription, push send, external navigation or server mutation.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {chromium} from 'playwright';
const APP='trabajo-cerca-qa-replica-aislada-oc7adn',VERSION='1797479468991';
const HOST='https://'+APP+'.v2.appdeploy.ai/';
const API='https://api-v2.appdeploy.ai/app/'+APP;
if(process.env.ISOLATED_APP_ID!==APP||process.env.CANDIDATE_VERSION!==VERSION)throw Error('wrong candidate');
const report={app:APP,deployment:VERSION,checks:{},errors:[],limitations:['No signed-in administrator or genuine push delivery; isolated write-protected environment.','Browser SW/manifest test, not installation on physical Android/iOS.']};
let browser,context;
async function get(url){const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(12000)});assert(r.ok,url+' '+r.status);return r;}
try{
 const fixture=await (await get(API+'/api/lab/fixture')).json();assert(fixture.synthetic&&fixture.ready&&fixture.count===250);
 const manifest=await (await get(HOST+'manifest.webmanifest')).json();
 assert.equal(manifest.display,'standalone');assert.equal(new URL(manifest.start_url,HOST).origin,new URL(HOST).origin);
 for(const size of ['192x192','512x512']){const icon=manifest.icons.find(i=>i.sizes===size&&i.type==='image/png');assert(icon);const u=new URL(icon.src,HOST);assert.equal(u.origin,new URL(HOST).origin);const r=await get(u.href);assert.match(r.headers.get('content-type')||'',/image\/png/);}
 report.checks.manifestAndIcons=true;
 const handlers={},notifications=[],messages=[],opened=[];
 const self={location:new URL(HOST),registration:{scope:HOST,showNotification:async(t,o)=>notifications.push({t,o})},clients:{matchAll:async()=>[],openWindow:async(u)=>opened.push(u)},addEventListener:(type,fn)=>handlers[type]=fn};
 runInNewContext(await (await get(HOST+'sw.js')).text(),{self,URL,console});
 let task;
 handlers.push({data:{json:()=>({notification:{title:'PRUEBA LOCAL'},data:{url:'https://example.invalid/'},messageId:'synthetic-test'})},waitUntil:p=>task=p});await task;
 assert.equal(notifications.length,1);assert.equal(notifications[0].o.data.url,HOST);assert.equal(notifications[0].o.tag,'tc-push-synthetic-test');
 handlers.notificationclick({notification:{close(){},data:{url:HOST+'?avisos=synthetic-test'}},waitUntil:p=>task=p});await task;
 assert.equal(opened[0],HOST+'?avisos=synthetic-test');report.checks.simulatedPushAndSafeClick=true;
 browser=await chromium.launch({headless:true});
 context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'allow'});
 await context.route('**/*',route=>{const r=route.request(),u=new URL(r.url());const allowed=u.origin===new URL(HOST).origin||(u.origin==='https://api-v2.appdeploy.ai'&&u.pathname.startsWith('/app/'+APP+'/'));if(!allowed||!['GET','HEAD','OPTIONS'].includes(r.method()))return route.abort();return route.continue();});
 const page=await context.newPage();page.on('pageerror',e=>report.errors.push(String(e)));
 await page.goto(HOST,{waitUntil:'load'});await page.locator('.tcFeedStatusCompact').filter({hasText:/216\s+ofertas disponibles/}).waitFor({timeout:30000});
 await page.evaluate(()=>Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('SW timeout')),25000))]));
 await page.waitForFunction(async()=>{const keys=await caches.keys();return keys.some(k=>k.startsWith('trabajo-cerca-shell-')||k.startsWith('trabajo-cerca-lab-shell-'));},{},{timeout:25000});
 report.checks.serviceWorkerRegistered=true;
 await page.reload({waitUntil:'domcontentloaded'});await page.locator('.tcFeedStatusCompact').filter({hasText:/216\s+ofertas disponibles/}).waitFor({timeout:30000});
 report.checks.onlineReload=true;
 const auth=await fetch(API+'/api/admin/session',{redirect:'error',signal:AbortSignal.timeout(10000)});assert([401,403,404].includes(auth.status));report.checks.unauthenticatedAdminDenied=true;
 assert.equal(report.errors.length,0);
}catch(e){report.errors.push(String(e));process.exitCode=1;}
finally{if(context)await context.close();if(browser)await browser.close();writeFileSync('isolated-pwa-evidence.json',JSON.stringify(report,null,2));console.log('PWA_EVIDENCE '+JSON.stringify(report));}
