import { db } from '@appdeploy/sdk';
import { createHash } from 'node:crypto';
import { freePublicSourceStatus, publicDocumentUrl, saveVerifiedPublicOffer } from './free-public-sources';
import { safePublicUrl, publicSourceAdapter } from './public-source-adapters';
import { fetchPublicPage } from './public-source-http';
import { evaluatePublicJob } from './public-source-verifier';
import { bcCheckLimit } from './recheck-policy';
import { currentPublicFeedManifest } from './public-feed';

type JobResult={id:string;url:string;checkedAt:string;firstReason:string;decision:string;reason:string;published:boolean;attempts?:number;receipt?:{table:string;id:string};publishedAt?:string;manifestId?:string};
const TABLE='fast_bc_html_decisions_v1';
const STATUS='fast_bc_html_status_v1';
const CURSOR='fast_bc_html_recovery_cursor_v1';
const OUTBOX='fast_bc_a_outbox_v1';
type Handoff={id:string;items:Array<{url:string;status:string;reason:string}>};
const closedReasons=new Set(['source_removed','closed_notice','expired_deadline']);
// The retry budget throttles each URL; exhaustion must never become a false terminal rejection.
export function bcRetryDue(row:{decision:string;reason:string;attempts?:number;checkedAt:string}, now:number){
 if(row.decision==='queued')return true;
 if(row.decision==='archived_insufficient_evidence' && closedReasons.has(row.reason))return false;
 if(!['archived_insufficient_evidence','pending_evidence','blocked_source','blocked_verification_storage'].includes(row.decision))return false;
 const base=row.decision==='blocked_verification_storage'?15:row.decision==='blocked_source'?120:60;
 const attempts=Math.max(1,Math.min(8,Math.trunc(Number(row.attempts)||1)));
 const delay=Math.min(1440,base*2**(attempts-1))*60000;
 const checked=Date.parse(row.checkedAt);
 return !Number.isFinite(checked)||now-checked>=delay;
}
const key=(url:string)=>createHash('sha256').update('fast-bc-html:'+url).digest('hex').slice(0,48);
const targetPlaces=new Set(['angol','collipulli','mininco','ercilla','lumaco','los-sauces','puren','renaico','traiguen','victoria','mulchen','negrete','coihue','coigue','nacimiento']);
const nonTargetCities=new Set(['valdivia','chillan','constitucion','santiago','concepcion','temuco','osorno','talca','puerto-montt','san-jose-de-la-mariquina']);
const indexPaths=/\/(?:search|trabaje-con-nosotros|empleos|ofertas-laborales|bolsa-de-empleo)\/?$/i;
function genericSourceIndex(url:string){try{const u=new URL(url);return indexPaths.test(u.pathname) && !u.searchParams.has('id') && !u.searchParams.has('jobId') && !u.searchParams.has('oferta');}catch{return false;}}
// Only the location prefix on Arauco's individual-job URLs is used as a triage hint.
// A non-target prefix is NOT a rejection: the job may describe a different worksite.
function locationHint(url:string){
 try{
  const u=new URL(url);
  if(u.hostname!=='jobs.arauco.com')return 'unknown';
  const slug=decodeURIComponent(u.pathname.split('/')[3]||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  if([...targetPlaces].some(city=>slug.startsWith(city+'-')))return 'target';
  if([...nonTargetCities].some(city=>slug.startsWith(city+'-')))return 'outside_hint';
  return 'unknown'; // Unrecognized city is not proof of out-of-territory work.
 }catch{return 'unknown';}
}

export async function runFastBCHtml(){
 const started=Date.now();
 const source=await freePublicSourceStatus();
 const reviewed=Array.isArray(source.summary?.reviewed)?source.summary.reviewed as Array<{url?:string;status?:string;reason?:string}>:[];
 // Persist live A findings before processing; do not replay frozen historical queues.
 const seenUrls=new Set<string>();
 const recheckRows=Array.isArray(source.recheckWork)?source.recheckWork as Array<{url?:string}>:[];
 // Explicitly due rechecks receive the first slots in the bounded queue.
 const handoffPage=await db.list<Handoff>(OUTBOX,{limit:4});
 if(handoffPage.items.some(row=>!row.id||!Array.isArray(row.items)||row.items.length>10||row.items.some(item=>typeof item.url!=='string')))throw Error('bc_invalid_handoff');
 const reviewedWithRechecks=[...recheckRows.map(row=>({...row,status:'pending',reason:'revalidation_due'})),...handoffPage.items.flatMap(row=>row.items),...reviewed];
 const fresh=reviewedWithRechecks.filter(row=>{
  if(!['pending','review_ready'].includes(String(row.status)) || typeof row.url!=='string' || publicDocumentUrl(row.url))return false;
  const url=safePublicUrl(row.url);
  if(!url || seenUrls.has(url))return false;
  seenUrls.add(url);
  return true;
 });
 // Seed durable, chosen-ID records before network verification; A may advance its checkpoint.
 const valid=fresh.flatMap(row=>{
   const url=safePublicUrl(row.url||'');
   return url && publicSourceAdapter(url) && !genericSourceIndex(url)?[{id:key(url),url,reason:row.reason||''}]:[];
 });
 const known=valid.length?await db.get<JobResult>(TABLE,valid.map(row=>row.id),{consistent:true}):[];
 const seeds=valid.filter((_,i)=>!known[i]).map(row=>({id:row.id,url:row.url,firstReason:row.reason,checkedAt:'',decision:'queued',reason:row.reason,published:false,attempts:0}));
 if(seeds.length){
   const created=await db.tx.add(TABLE,seeds);
   // A chosen-ID collision is acceptable only after a consistent read proves
   // the row exists. Never acknowledge a handoff if its durable seed is unknown.
   const unresolved=seeds.filter((_,index)=>!created[index]);
   if(unresolved.length){
     const saved=await db.get<JobResult>(TABLE,unresolved.map(row=>row.id),{consistent:true});
     if(saved.some((row,index)=>!row||row.url!==unresolved[index].url))throw Error('bc_seed_unconfirmed');
   }
 }
 if(known.some((row,index)=>row&&row.url!==valid[index].url))throw Error('bc_seed_identity_conflict');
 if(handoffPage.items.length){
   const acknowledged=await db.delete(OUTBOX,handoffPage.items.map(row=>row.id));
   if(acknowledged.length!==handoffPage.items.length||acknowledged.some(ok=>!ok))throw Error('bc_handoff_ack_incomplete');
 }
 // Recovery is bounded and resumes its physical page on the next cron.
 const [cursor]=await db.get<{id:string;nextToken?:string}>(CURSOR,['current'],{consistent:true});
 const page=await db.list<JobResult>(TABLE,{limit:60,...(cursor?.nextToken?{nextToken:cursor.nextToken}:{})});
 const recover=page.items.filter(row=>row.decision==='stored_pending_public_feed'||bcRetryDue(row,Date.now()));
 const merged=new Map<string,{url:string;status:string;reason:string}>();
 for(const row of recover)merged.set(row.url,{url:row.url,status:'pending',reason:row.firstReason});
 for(const row of valid)merged.set(row.url,{url:row.url,status:'pending',reason:row.reason});
 const todo=[...merged.values()];
 // Prioritize local evidence, but a slug alone is never sufficient to exclude an offer.
 todo.sort((a,b)=>{
  const outside=Number(locationHint(a.url||'')==='outside_hint')-Number(locationHint(b.url||'')==='outside_hint');
  if(outside!==0)return outside;
  return Number(b.reason==='revalidation_due')-Number(a.reason==='revalidation_due');
 });
 let checked=0,verified=0,archived=0,blocked=0,already=0,legacyRecovered=0,deferredOutside=0,deferredIndex=0,storedForFeed=0,storageFailures=0,visibleConfirmed=0,budgetDeferred=0;
 const snapshot=await currentPublicFeedManifest();
 const visibleKeys=new Set(snapshot?.manifest.pages.flatMap(page=>page.keys)||[]);
 const outcomes:Array<{url:string;decision:string;reason:string}>=[];
 // Walk the entire bounded first-pass result so early already-seen rows cannot starve later ones.
 const checkLimit=bcCheckLimit(todo.length,24);
 for(const row of todo){
  if(checked>=checkLimit || Date.now()-started>=25000){budgetDeferred++;continue;}
  const url=safePublicUrl(row.url || '');
  if(!url || !publicSourceAdapter(url))continue;
  if(genericSourceIndex(url)){deferredIndex++;continue;}
  // Outside hints are sorted last, never permanently discarded.
  const id=key(url);
  const [prior]=await db.get<JobResult>(TABLE,[id],{consistent:true});
  if(prior?.decision==='stored_pending_public_feed'){
   // Receipt identity is taken from the successful write, never from a candidate count.
   // Legacy deterministic IDs are confirmed only if the exact reference is in the public manifest.
   const adapter=publicSourceAdapter(url);
   const identity=adapter&&adapter.family!=='aggregator'?createHash('sha256').update(adapter.identityUrl).digest('hex'):null;
   const receipt=prior.receipt||(identity?{table:'radar_external_'+identity.slice(0,32),id:'free-'+identity.slice(0,40)}:null);
   if(receipt && snapshot && visibleKeys.has(receipt.table+':'+receipt.id)){
     const [ok]=await db.tx.update(TABLE,[{id,record:{...prior,receipt,decision:'visible_confirmed',published:true,publishedAt:new Date().toISOString(),manifestId:snapshot.manifestId},if:{decision:prior.decision,checkedAt:prior.checkedAt}}]);
     if(ok)visibleConfirmed++;else storageFailures++;
   }else already++;
   continue;
  }
  if(prior&&!bcRetryDue(prior,Date.now())){already++;continue;}
  if(prior?.decision==='archived_insufficient_evidence')legacyRecovered++;
  checked++;
  const page=await fetchPublicPage(url,url);
  const result=page.error?{status:'pending',reason:page.error}:
    evaluatePublicJob(url,page.raw,page.url,page.status,Date.now());
  let decision='pending_evidence',reason=String(result.reason || 'unresolved').slice(0,120),published=false;
  let receipt:JobResult['receipt'];
  if(result.status==='verified'){
   try{const saved=await saveVerifiedPublicOffer(result,Date.now());receipt={table:saved.table,id:saved.id};decision='stored_pending_public_feed';published=false;verified++;storedForFeed++;}
   catch(error){decision='blocked_verification_storage';reason=String(error).slice(0,110);blocked++;storageFailures++;}
  }else if(page.error || [0,401,403,429,500,502,503].includes(page.status)){
   decision='blocked_source';blocked++;
  }else if(result.status==='rejected' && ['source_removed','closed_notice','expired_deadline'].includes(result.reason)){
   decision='confirmed_closed';archived++;
  }
  const record={id,url,firstReason:prior?.firstReason || row.reason || '',checkedAt:new Date().toISOString(),decision,reason,published,attempts:(prior?.attempts||0)+1,...(receipt?{receipt}:{})};
  const [stored]=prior ? await db.tx.update(TABLE,[{id,record,if:{decision:prior.decision,checkedAt:prior.checkedAt}}]) : await db.tx.add(TABLE,[record]);
  if(!stored){storageFailures++;console.warn('FAST_B_C_DECISION_WRITE_FAILED '+JSON.stringify({url,decision}));} // Never count failed writes as successful deduplication.
  outcomes.push({url,decision,reason});
 }
 const cursorRecord={id:'current',nextToken:page.nextToken||null};
 const [cursorSaved]=cursor?await db.tx.update(CURSOR,[{id:'current',record:cursorRecord,if:{nextToken:cursor.nextToken}}]):await db.tx.add(CURSOR,[cursorRecord]);
 if(!cursorSaved)throw Error('bc_recovery_cursor_write_unconfirmed');
 const summary={checkedAt:new Date().toISOString(),aCheckedAt:source.checkedAt,found:todo.length,checked,verified,archived,blocked,already,legacyRecovered,deferredOutside,deferredIndex,storedForFeed,storageFailures,visibleConfirmed,budgetDeferred,handoffAcknowledged:handoffPage.items.length,handoffHasMore:Boolean(handoffPage.nextToken),outcomes};
 // Avoid a status write on idle five-minute cron cycles; keep last meaningful result.
 if(checked===0 && storageFailures===0 && visibleConfirmed===0 && budgetDeferred===0){
  console.warn('FAST_B_C_HTML_IDLE '+JSON.stringify({found:todo.length,already,deferredOutside,deferredIndex}));
  return summary;
 }
 const [old]=await db.get<{id:string}>(STATUS,['current'],{consistent:true});
 const [statusSaved]=old?await db.tx.update(STATUS,[{id:'current',record:{id:'current',...summary}}]):await db.tx.add(STATUS,[{id:'current',...summary}]);
 if(!statusSaved)throw Error('bc_status_write_unconfirmed');
 console.warn('FAST_B_C_HTML '+JSON.stringify(summary).slice(0,3600));
 return summary;
}
