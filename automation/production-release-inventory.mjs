import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {writeFileSync} from 'node:fs';
const API='https://api-v2.appdeploy.ai/app/trabajo-cerca-laboratorio-3ojgro';
const stage=process.env.RELEASE_STAGE;
if(!['before','after'].includes(stage)||process.env.EXPLICIT_READONLY_SMOKE!=='yes')throw Error('Read-only production verification required');
const report={stage,deployment:process.env.DEPLOYMENT_VERSION,runId:process.env.GITHUB_RUN_ID,errors:[]};
async function get(path){const r=await fetch(API+path,{redirect:'error',signal:AbortSignal.timeout(15000)});assert.equal(r.status,200);return r.json();}
async function read(compact){
  let cursor=null,rows=[],requests=0,manifest=null,seen=new Set(),total;
  do{
    const d=await get('/api/listings?limit=40'+(compact?'&view=compact-v1':'')+(cursor?'&cursor='+encodeURIComponent(cursor):''));
    requests++;
    assert(Array.isArray(d.items)&&!d.degraded&&!d.feedRebuilding&&!d.totalsProvisional,'Non-authoritative public response');
    if(total===undefined)total=d.totalItems;assert.equal(d.totalItems,total);
    rows.push(...d.items);cursor=d.nextCursor||null;
    if(cursor){assert(!seen.has(cursor),'Repeated cursor');seen.add(cursor);const m=/^(?:v2|tc1):([A-Za-z0-9_-]+):/.exec(cursor);if(m){if(manifest)assert.equal(m[1],manifest);manifest=m[1];}}
    assert(requests<=60,'Bound exceeded');
  }while(cursor);
  assert(rows.length>15&&new Set(rows.map(r=>r.id)).size===rows.length,'Unexpected empty or duplicate records');
  assert(rows.every(r=>!r.synthetic&&!String(r.id).startsWith('tc-lab-fixture-')),'Synthetic record found');
  const identity=rows.map(r=>({id:r.id,originalDate:r.sourcePublishedAt??null})).sort((a,b)=>a.id.localeCompare(b.id));
  return {rows,identity,manifest,requests,total,digest:createHash('sha256').update(JSON.stringify(identity)).digest('hex')};
}
try{
 const a=await read(false);report.default={rows:a.rows.length,manifest:a.manifest,requests:a.requests,digest:a.digest,identities:a.identity};
 if(stage==='after'){
  const b=await read(true);report.compact={rows:b.rows.length,manifest:b.manifest,requests:b.requests,digest:b.digest};
  assert.equal(a.manifest,b.manifest,'Manifest changed during comparison; repeat rather than compare different catalogues');
  assert.deepEqual(a.rows,b.rows,'Public records differ between compact and legacy view');
  report.exactEquivalence=true;
 }
 const auth=await fetch(API+'/api/admin/session',{redirect:'error',signal:AbortSignal.timeout(10000)});assert([401,403].includes(auth.status));report.adminDenied=true;
}catch(e){report.errors.push(String(e));process.exitCode=1;}
finally{writeFileSync('production-release-inventory.json',JSON.stringify(report,null,2));console.log('PRODUCTION_RELEASE_INVENTORY '+JSON.stringify({...report,default:report.default?{...report.default,identities:undefined}:undefined}));}
