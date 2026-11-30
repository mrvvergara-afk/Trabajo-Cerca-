import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {test} from 'node:test';
import {memoryDatabase} from './memory-appdeploy.mjs';

const baseline=new URL('../../../snapshots/1795575572924/backend/',import.meta.url);
const evaluateDependencies=new Set(['./public-source-verifier','./public-source-adapters']);
const mocks={
 '@appdeploy/sdk':`
  export const db=new Proxy({}, {get:(_,key)=>globalThis.reviewTest.db[key]});
  export const isAppDatabaseError=error=>Boolean(error?.code);`,
 './public-source-http':`
  export const fetchPublicPage=(...args)=>globalThis.reviewTest.fetchPublicPage(...args);`,
 './public-feed':`
  export const currentPublicFeedManifest=()=>globalThis.reviewTest.currentPublicFeedManifest();
  export const registerPublicFeedChange=(...args)=>globalThis.reviewTest.registerPublicFeedChange(...args);`,
 './radar-review-queue':`
  export const ADMIN_VERIFICATION_QUEUE='radar_admin_verification_queue';
  export const reviewPublicationReader=()=>globalThis.reviewTest.reviewPublicationReader();
  export const stageAdminReviewVerification=()=>{throw Error('fixture has no migration');};`,
};
const hook=registerHooks({resolve(specifier,context,next){
 if(Object.hasOwn(mocks,specifier)){
  return {url:'data:text/javascript,'+encodeURIComponent(mocks[specifier]),shortCircuit:true};
 }
 if(context.parentURL?.endsWith('.ts')&&specifier.startsWith('.')&&!specifier.endsWith('.ts')){
  if(context.parentURL.includes('/staging/appdeploy/backend/')&&evaluateDependencies.has(specifier))
   return next(new URL(specifier+'.ts',baseline).href,context);
  return next(specifier+'.ts',context);
 }
 return next(specifier,context);
}});
const {processAdminReviewBatch}=await import('./radar-admin-verification.ts');
const previous=await import(new URL('radar-admin-verification.ts',baseline));
test.after(()=>{hook.deregister();delete globalThis.reviewTest;});

const slot='2026-11-30T12:05:00.000Z';
const originDate='2026-11-25T14:00:00.000Z';
const offerUrl=(n)=>`https://www.chiletrabajos.cl/trabajo/400000${n}`;
const idFor=n=>'tc_'+String(n).padStart(22,'0');
const jobFor=n=>'tcq_'+idFor(n).slice(3);
const queue='radar_admin_verification_queue';
const scheduled=(scheduledTime=slot)=>({scheduledTime,project:item=>item});

async function fixture(t,{offers=8,inventory=600,publicDuplicate=false,internalDuplicate=false,missingPage=false,waiting=0}={}){
 t.mock.timers.enable({apis:['Date'],now:Date.parse(slot)+20_000});
 const {db}=memoryDatabase();
 const reads={source:0,leaves:0,changes:[]};
 const get=db.get.bind(db);
 db.get=(table,...args)=>{
  if(table==='public_feed_versions')reads.leaves++;
  return get(table,...args);
 };
 const pages=Array.from({length:12},(_,n)=>({id:'page'+n,keys:['other:'+n],identities:[]}));
 const title=n=>'Técnico especialidad '+n;
 globalThis.reviewTest={
  db,
  currentPublicFeedManifest:async()=>({manifest:{pages}}),
  registerPublicFeedChange:async(_,id)=>reads.changes.push(id),
  reviewPublicationReader:()=>async()=>({published:false}),
  async fetchPublicPage(url){
   reads.source++;
   const n=Number(url.split('400000').at(-1));
   const posting={'@type':'JobPosting',url,title:title(n),hiringOrganization:{name:'Empresa de prueba'},
    jobLocation:{address:{addressLocality:'Angol',addressCountry:'CL'}},description:'Lugar de trabajo: comuna de Angol.',
    datePosted:originDate,validThrough:'2026-12-09T17:00:00.000Z'};
   const raw=`<p>Oferta laboral</p><a href="${url}">Postular</a><script type="application/ld+json">${JSON.stringify(posting)}</script>`;
   return {url,raw,status:200};
  },
 };
 const ids=Array.from({length:offers},(_,i)=>idFor(i+1));
 for(const [i,id] of ids.entries()){
  const jobId=jobFor(i+1),url=offerUrl(i+1);
  const awaitingFeed=i<waiting;
  await db.tx.add('radar_review_inbox',[{id,kind:'review_candidate',status:'queued_for_verification',url,territories:['Angol'],
   ...(awaitingFeed?{motorState:'verified_awaiting_feed'}:{})}]);
  await db.tx.add('radar_jobs',[{id:jobId,kind:'job_offer',url,active:true,review:!awaitingFeed,verified:awaitingFeed,title:title(i+1),
   company:'Empresa de prueba',workCommunes:['Angol'],sourcePublishedAt:originDate,discoveredBy:'admin-review-inbox-v1'}]);
 }
 await db.tx.add(queue,ids.map(id=>({id})));
 if(inventory)await db.tx.add('radar_jobs',Array.from({length:inventory},(_,i)=>({id:'other'+i,kind:'job_offer',
  ...(internalDuplicate&&i===inventory-1?{url:offerUrl(1)}:{})})));
 const rows=pages.filter((_,n)=>!missingPage||n!==11).map(page=>({id:page.id,entries:
  publicDuplicate&&page.id==='page11'?[{source:'radar_jobs',sourceId:'published',
   item:{kind:'job_offer',title:title(1),company:'Empresa de prueba',workCommunes:['Angol']}}]:[]}));
 await db.tx.add('public_feed_versions',rows);
 await db.tx.add('radar_admin_verification_control',[{id:'current',revision:'initial',pendingIds:[],migrationComplete:true}]);
 return {db,reads};
}

test('eight eligible offers complete in a single cycle and share the public reads',async t=>{
 const before=await fixture(t);
 const old=await previous.processAdminReviewBatch(scheduled());
 assert.equal(old.processed,4);
 assert.equal(old.verified,0);
 t.mock.timers.reset();
 const {db,reads}=await fixture(t);
 const result=await processAdminReviewBatch(scheduled());
 const [review]=await db.get('radar_review_inbox',[idFor(1)]);
 assert.equal(result.verified,8,review.blockReason);
 assert.equal(reads.source,8);
 assert.equal(reads.leaves,3);
 assert.equal(reads.changes.length,8);
 const [item]=await db.get('radar_jobs',[jobFor(8)]);
 assert.equal(item.sourceValidThrough,'2026-12-09T17:00:00.000Z');
 assert.equal(item.verified,true);
});

test('a queue of 24 eligible offers drains in three cycles across queue pages',async t=>{
 const {db,reads}=await fixture(t,{offers:24});
 const verified=[];
 for(let cycle=0;cycle<3;cycle++){
  const time=Date.parse(slot)+cycle*15*60_000;
  t.mock.timers.setTime(time+20_000);
  const report=await processAdminReviewBatch(scheduled(new Date(time).toISOString()));
  verified.push(report.verified);
 }
 assert.deepEqual(verified,[8,8,8]);
 assert.equal(reads.source,24);
 assert.equal(new Set(reads.changes).size,24);
 const [last]=await db.get('radar_jobs',[jobFor(24)]);
 assert.equal(last.verified,true);
});

test('still detects duplicates in the final page of either inventory',async t=>{
 for(const options of [{publicDuplicate:true},{internalDuplicate:true}]){
  const {db}=await fixture(t,{offers:1,...options});
  const result=await processAdminReviewBatch(scheduled());
  assert.equal(result.duplicate,1);
  const [job]=await db.get('radar_jobs',[jobFor(1)]);
  assert.equal(job.active,false);
  t.mock.timers.reset();
 }
});

test('incomplete scans resume at the next scheduled time',async t=>{
 const {db}=await fixture(t,{offers:1,inventory:901});
 const first=await processAdminReviewBatch(scheduled());
 assert.equal(first.pending,1);
 const [row]=await db.get('radar_review_inbox',[idFor(1)]);
 const nextSlot='2026-11-30T12:20:00.000Z';
 assert.equal(row.nextCheckAt,nextSlot,row.blockReason);
 assert.equal(row.duplicateScan.processed,800);
 t.mock.timers.setTime(Date.parse(nextSlot)+1000);
 const second=await processAdminReviewBatch(scheduled(nextSlot));
 assert.equal(second.verified,1);
});

test('a missing catalog page keeps the offer pending and no change is sent',async t=>{
 const {reads}=await fixture(t,{offers:1,missingPage:true});
 const result=await processAdminReviewBatch(scheduled());
 assert.equal(result.pending,1);
 assert.equal(result.verified,0);
 assert.deepEqual(reads.changes,[]);
});

test('offers waiting for projection leave every source check available for pending work',async t=>{
 const {reads}=await fixture(t,{offers:16,waiting:8});
 const result=await processAdminReviewBatch(scheduled());
 assert.equal(result.waitingForFeed,8);
 assert.equal(result.verified,8);
 assert.equal(reads.source,8);
});
