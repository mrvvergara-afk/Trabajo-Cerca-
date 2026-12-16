// k6 acceptance workload: isolated synthetic-data AppDeploy app only.
// No redirects, no production reads/writes, no real notifications.
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter } from 'k6/metrics';
const LIVE='trabajo-cerca-laboratorio-3ojgro';
const id=__ENV.ISOLATED_APP_ID||'';
if(!/^[a-z0-9]+(?:-[a-z0-9]+)*-[a-z0-9]{5,6}$/.test(id)||id===LIVE||
   __ENV.ISOLATED_LOAD_APPROVED!=='yes'||__ENV.SYNTHETIC_DATA_CONFIRMED!=='yes')
  throw Error('Explicit isolated app identity, synthetic data and load permission required');
const BASE='https://api-v2.appdeploy.ai/app/'+id;
if(__ENV.STAGING_API_URL!==BASE)throw Error('Exact isolated API URL required');
const failures=new Counter('acceptance_failures');
const empty=new Counter('unexpected_empty_catalog');
const timeouts=new Counter('acceptance_timeouts');
export const options={
  scenarios:{acceptance:{executor:'constant-vus',vus:100,duration:'5m',gracefulStop:'30s'}},
  thresholds:{http_req_failed:['rate==0'],checks:['rate==1'],acceptance_failures:['count==0'],
    unexpected_empty_catalog:['count==0'],acceptance_timeouts:['count==0'],http_req_duration:['p(95)<800']},
  maxRedirects:0,discardResponseBodies:false,
};
const params={redirects:0,timeout:'10s',tags:{scenario:'catalog'}};
function inspect(res,kind){
 let d;try{d=res.json();}catch{}
 const ok=res.status===200&&d&&(
   kind==='catalog'?Array.isArray(d.items)&&d.items.length>0&&d.totalVerifiedJobOffers>0&&
     d.degraded!==true&&d.feedRebuilding!==true&&d.totalsProvisional!==true:
   kind==='identities'?d.provisional===false:
   kind==='detail'?Boolean(d.item&&d.item.id):true);
 const timed=Number(res.error_code)===1050||/timeout|deadline/i.test(res.error||'');
 timeouts.add(timed?1:0);
 empty.add(kind==='catalog'&&(!d||!Array.isArray(d.items)||!d.items.length)?1:0);
 failures.add(ok?0:1);check(res,{'valid isolated response':()=>Boolean(ok)});
 return ok?d:null;
}
export default function(){
 const first=inspect(http.get(BASE+'/api/listings?limit=40',params),'catalog');
 if(first){
   if(first.nextCursor&&Math.random()<0.35)
     inspect(http.get(BASE+'/api/listings?limit=40&cursor='+encodeURIComponent(first.nextCursor),params),'catalog');
   const item=first.items.find(x=>x.kind==='job_offer'&&/^[A-Za-z0-9_-]{1,128}$/.test(x.id||''));
   if(item&&Math.random()<0.45)
     inspect(http.get(BASE+'/api/listings/'+encodeURIComponent(item.id),params),'detail');
 }
 if(Math.random()<0.1)inspect(http.get(BASE+'/api/listings/identities',params),'identities');
 sleep(1);
}
export function handleSummary(data){
 return {'stdout':JSON.stringify(data,null,2),'k6-acceptance-raw.json':JSON.stringify(data,null,2)};
}
