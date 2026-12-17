// Isolated, read-only, rate-bounded capacity acceptance. No live app traffic.
// 100 independent virtual sessions, not 100 simultaneous HTTP requests.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
const APP='trabajo-cerca-qa-replica-aislada-oc7adn', VERSION='1797501620415';
const BASE='https://api-v2.appdeploy.ai/app/'+APP;
if(process.env.ISOLATED_APP_ID!==APP||process.env.CANDIDATE_VERSION!==VERSION||
   process.env.SYNTHETIC_DATA_CONFIRMED!=='yes'||process.env.ISOLATED_LOAD_APPROVED!=='yes')
  throw Error('Explicit isolated candidate authorization required');
const MAX_REQUESTS=2400, INTERVAL_MS=125, HOLD_MS=300000, TIMEOUT_MS=8000;
const report={app:APP,deployment:VERSION,sourceSnapshot:'1797451646316',syntheticDataset:true,
  commit:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,startedAt:new Date().toISOString(),
  bounds:{maxRequests:MAX_REQUESTS,maxRequestsPerSecond:8,requestTimeoutMs:TIMEOUT_MS,holdMs:HOLD_MS},
  stages:[],samples:[],errors:[],checks:{},peakInFlight:0,peakActiveSessions:0};
const save=()=>writeFileSync('isolated-capacity-raw.json',JSON.stringify(report));
const delay=ms=>new Promise(r=>setTimeout(r,Math.max(0,ms)));
let stop=false,deadline=Infinity,active=0,inFlight=0,issued=0,slot=0,firstFailure=null,plateauStart=0;
let baseline=null;
function fail(err){if(!firstFailure){firstFailure=String(err);report.errors.push(firstFailure);console.log('CAPACITY_STOP '+firstFailure);}stop=true;}
function percentile(a,p){const b=[...a].sort((x,y)=>x-y);return b.length?b[Math.ceil(b.length*p)-1]:null;}
async function get(path,kind,session=0,stage='preflight'){
  if(stop||performance.now()>=deadline)throw Error('Test stopped');
  if(!/^\/api\/listings(?:\/identities|\/[A-Za-z0-9_-]{1,128})?(?:\?.*)?$/.test(path)||path.includes('://')||path.includes('..'))throw Error('Disallowed route');
  if(issued>=MAX_REQUESTS){fail('Request budget exhausted');throw Error('Budget exhausted');}
  // Allocate globally spaced slots. No burst, no retries, no redirect.
  const queued=performance.now(),at=Math.max(slot,queued);slot=at+INTERVAL_MS;
  await delay(at-queued);
  if(stop||performance.now()>=deadline)throw Error('Test stopped');
  if(issued>=MAX_REQUESTS){fail('Request budget exhausted');throw Error('Budget exhausted');}
  const start=performance.now();issued++;inFlight++;report.peakInFlight=Math.max(report.peakInFlight,inFlight);
  const sample={session,stage,kind,startMs:start,queueMs:start-queued,activeSessions:active};
  try{
    const res=await fetch(BASE+path,{method:'GET',redirect:'error',signal:AbortSignal.timeout(TIMEOUT_MS)});
    sample.status=res.status;
    assert.equal(res.status,200,'HTTP '+res.status);
    const d=await res.json();
    if(kind==='detail'){
      assert(d.item?.id&&d.item.synthetic===true&&d.item.id.startsWith('tc-lab-fixture-'),'Invalid synthetic detail');
    }else{
      assert(Array.isArray(d.items)&&d.items.length>0,'Unexpected empty catalogue');
      assert(!d.degraded&&!d.feedRebuilding&&!d.totalsProvisional&&!d.provisional,'Degraded or provisional catalogue');
      assert.equal(d.totalItems,250,'Catalogue total changed');
      assert(d.items.every(x=>typeof x.id==='string'&&x.id.startsWith('tc-lab-fixture-')),'Nonfixture data');
      if(kind!=='identities')assert(d.items.every(x=>x.synthetic===true&&x.verified===true&&x.review===false&&x.sourcePublishedAt),'Unverified fixture row');
    }
    sample.ok=true;return d;
  }catch(e){sample.ok=false;sample.error=String(e);sample.timeout=e.name==='TimeoutError'||e.name==='AbortError';fail(e);throw e;}
  finally{sample.durationMs=performance.now()-start;sample.finishMs=performance.now();report.samples.push(sample);inFlight--;}
}
async function complete(session=0,stage='preflight'){
  let path='/api/listings?limit=40&view=compact-v1',seen=new Set(),rows=[];
  for(let i=0;i<20;i++){
    const d=await get(path,'catalogue',session,stage);rows.push(...d.items);
    if(!d.nextCursor){const ids=new Set(rows.map(x=>x.id));assert.equal(rows.length,250);assert.equal(ids.size,250);return rows;}
    assert(!seen.has(d.nextCursor),'Repeated cursor');seen.add(d.nextCursor);
    path='/api/listings?limit=40&view=compact-v1&cursor='+encodeURIComponent(d.nextCursor);
  }
  throw Error('Incomplete catalogue');
}
const phase=()=>plateauStart?'hold':'ramp';
const sessions=[];
async function user(id){
  active++;report.peakActiveSessions=Math.max(report.peakActiveSessions,active);
  let ownRequests=0;
  try{
    const rows=await complete(id,phase());
    assert.deepEqual(new Set(rows.map(x=>x.id)),baseline,'Session catalogue mismatch');
    report.checks.completedInitialSessions=(report.checks.completedInitialSessions||0)+1;
    while(!stop&&performance.now()<deadline){
      // Deterministic staggered reading time, with a mix of details and catalogue revisits.
      await delay(Math.min(28000+(id*137+ownRequests*419)%13000,deadline-performance.now()));
      if(stop||performance.now()>=deadline)break;
      if((id+ownRequests)%4===0){
        const d=await get('/api/listings?limit=40&view=compact-v1','catalogue',id,phase());
        if(d.nextCursor&&(id+ownRequests)%8===0)await get('/api/listings?limit=40&view=compact-v1&cursor='+encodeURIComponent(d.nextCursor),'catalogue',id,phase());
      }else{
        const row=rows[(id*7+ownRequests*13)%rows.length];
        const d=await get('/api/listings/'+encodeURIComponent(row.id),'detail',id,phase());
        assert.equal(d.item.id,row.id,'Wrong detail identity');
      }
      ownRequests++;
    }
  }catch(e){if(!stop&&performance.now()<deadline)fail(e);}
  finally{active--;}
}
async function ramp(target,pauseMs){
  while(sessions.length<target&&!stop){
    sessions.push(user(sessions.length+1));
    await delay(700);
  }
  if(!stop)await delay(pauseMs);
  const s={target,active,issued,peakInFlight:report.peakInFlight,elapsedMs:performance.now()-origin};
  report.stages.push(s);console.log('CAPACITY_STAGE '+JSON.stringify(s));save();
  if(!stop&&active!==target)fail('Unexpected inactive sessions');
}
const origin=performance.now();
try{
  const rows=await complete();
  baseline=new Set(rows.map(x=>x.id));
  const locations=new Set(rows.flatMap(x=>x.workCommunes||[]));
  assert.equal(locations.size,14);
  report.checks.preflight={rows:rows.length,unique:baseline.size,communes:[...locations]};
  await ramp(5,5000);
  await ramp(25,5000);
  await ramp(50,5000);
  await ramp(100,0);
  if(!stop){
    plateauStart=performance.now();deadline=plateauStart+HOLD_MS;
    report.holdStartedAt=new Date().toISOString();
    for(let i=0;i<10&&!stop;i++){
      await delay(Math.min(30000,deadline-performance.now()));
      const elapsed=performance.now()-plateauStart;
      if(active!==100&&elapsed<HOLD_MS-1000){fail('100 sessions not sustained');break;}
      const hold=report.samples.filter(s=>s.startMs>=plateauStart&&s.stage==='hold');
      const beat={elapsedMs:Math.round(elapsed),active,issued,holdSamples:hold.length,p95Ms:percentile(hold.map(s=>s.durationMs),.95),peakInFlight:report.peakInFlight};
      console.log('CAPACITY_HEARTBEAT '+JSON.stringify(beat));save();
    }
    report.holdCompletedMs=Math.min(HOLD_MS,performance.now()-plateauStart);
  }
  await Promise.allSettled(sessions);
  if(!stop){
    deadline=Infinity;
    const rows=await complete(0,'postflight');
    assert.deepEqual(new Set(rows.map(x=>x.id)),baseline,'Postflight inventory changed');
    report.checks.postflight={rows:rows.length,identitiesUnchanged:true};
  }
}catch(e){fail(e);await Promise.allSettled(sessions);}
finally{
  const hold=report.samples.filter(s=>s.stage==='hold'&&s.startMs>=plateauStart);
  const errors=report.samples.filter(s=>!s.ok),times=hold.map(s=>s.durationMs);
  const perUser=new Set(hold.filter(s=>s.ok).map(s=>s.session));
  report.metrics={requests:issued,holdRequests:hold.length,holdSessionsWithTraffic:perUser.size,
    p50Ms:percentile(times,.5),p95Ms:percentile(times,.95),p99Ms:percentile(times,.99),
    maxMs:times.length?Math.max(...times):null,p95ClientQueueMs:percentile(hold.map(s=>s.queueMs),.95),
    failed:errors.length,timeouts:errors.filter(s=>s.timeout).length,
    unexpectedEmpty:errors.filter(s=>/empty catalogue/i.test(s.error||'')).length,
    statusCounts:Object.fromEntries([...new Set(report.samples.map(s=>String(s.status??'network')))].map(k=>[k,report.samples.filter(s=>String(s.status??'network')===k).length]))};
  report.acceptance=Boolean(!stop&&report.holdCompletedMs>=HOLD_MS&&report.peakActiveSessions===100&&
    report.checks.completedInitialSessions===100&&perUser.size===100&&report.checks.postflight?.identitiesUnchanged&&
    report.metrics.failed===0&&report.metrics.p95Ms!==null&&report.metrics.p95Ms<800);
  report.finishedAt=new Date().toISOString();save();
  console.log('CAPACITY_SUMMARY '+JSON.stringify({...report,samples:undefined}));
  if(!report.acceptance)process.exitCode=1;
}
