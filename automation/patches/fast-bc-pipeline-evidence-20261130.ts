import { db } from '@appdeploy/sdk';
import {createHash,randomUUID} from 'node:crypto';
import { shadowPdfBatch } from './shadow-pdf';
import { runFastBCHtml } from './fast-bc-html';
import { pruneResolved } from './recheck-policy';

/**
 * Dedicated fast B/C third-pass processor. Reads ONLY live Motor A documentWork.
 * It never calls legacy B/C crawlers or queues, and cannot auto-publish an
 * unverifiable PDF. The verified A/D direct route remains untouched.
 */
type Decision={state:'closed'|'not_job'|'needs_source_evidence'|'blocked';reason:string;checkedAt:string};
type Progress={id:string;resolved:Record<string,Decision>;lastRunAt?:string;runId?:string;lastBatch?:Record<string,unknown>};
const STATE='fast_bc_state_v2';
const nonJob= /subsidio electrico|beneficios? estudiantiles|feria|puesto de venta|becas?|decreto municipal/i;
const jobDocumentName=/bases[-_ ].*cargo|bases[-_ ]jefatura|bases[-_ ]profesional|cargo[-_ ].*auxiliar|jefe[-_ ]tecnic|tecnico[-_ ]extensionista|concurso|postul|oferta[-_ ]laboral|operari/i;
// Extraction failures and missing evidence are nonterminal; a filename is not proof
// that an otherwise unreadable document is unrelated to employment.
export function classifyBCDocument(stage:string,reason:string,url:string,titles:string[]):Decision['state']{
 if(stage==='closed' && reason==='explicit_closure')return 'closed';
 if(stage==='blocked'||stage==='needs_ocr')return 'blocked';
 if(stage==='recoverable'||stage==='needs_review'||reason==='no_job_text_evidence'||titles.length>0||jobDocumentName.test(url))return 'needs_source_evidence';
 return stage==='not_job'&&nonJob.test(url)?'not_job':'needs_source_evidence';
}
const LEASE_TABLE='fast_bc_execution_lease_v1';
type Lease={id:string;token:string|null;until:number};
export function bcLeaseAvailable(lease:Lease|null,now:number){return !lease||!lease.token||lease.until<=now;}
export async function runFastBCPipeline(){
  const now=Date.now(),token=randomUUID();
  const [old]=await db.get<Lease>(LEASE_TABLE,['current'],{consistent:true});
  if(!bcLeaseAvailable(old,now))return {state:'skipped_active_lease',scanned:null,remainingPdf:null};
  const lease={id:'current',token,until:now+5*60*1000};
  const [claimed]=old?await db.tx.update(LEASE_TABLE,[{id:'current',record:lease,if:{token:old.token,until:old.until}}]):await db.tx.add(LEASE_TABLE,[lease]);
  if(!claimed)return {state:'skipped_lease_conflict',scanned:null,remainingPdf:null};
  try{return await runFastBCPipelineUnlocked();}
  finally{
    try{
      const [released]=await db.tx.update(LEASE_TABLE,[{id:'current',record:{id:'current',token:null,until:0},if:{token}}]);
      if(!released)console.warn('FAST_B_C_LEASE_RELEASE_UNCONFIRMED');
    }catch(error){console.warn('FAST_B_C_LEASE_RELEASE_ERROR '+String(error).slice(0,100));}
  }
}
async function runFastBCPipelineUnlocked(){
  // PDF extraction and short HTML second-chance review run independently.
  const runId=randomUUID(),startedAt=new Date().toISOString();
  const [pdfOutcome,htmlOutcome]=await Promise.allSettled([shadowPdfBatch(),runFastBCHtml()]);
  const finishedAt=new Date().toISOString();
  const stageInputs=[{engine:'B',kind:'pdf',outcome:pdfOutcome},{engine:'C',kind:'html',outcome:htmlOutcome}] as const;
  // Durable, separate stage receipts; do not mark output as committed until
  // the producer's own checkpoint has been written successfully.
  const stageReceipts=stageInputs.map(({engine,kind,outcome})=>{
    const success=outcome.status==='fulfilled';
    const data=success?outcome.value:null;
    const processed=success?(kind==='pdf'?Number((data as {processed?:number}).processed||0):Number((data as {checked?:number}).checked||0)):null;
    const output=success?JSON.stringify(data):'';
    return {id:runId+'-'+engine,runId,attempt:1,engine,stage:kind,
      startedAt,finishedAt,status:success?(kind==='html'&&Number((data as {storageFailures?:number}).storageFailures||0)>0?'partial':'completed'):'failed',processed,
      outputHash:success?createHash('sha256').update(output).digest('hex'):null,
      error:success?null:String(outcome.reason).slice(0,160),
      // Count only known terminal stage decisions; never infer published.
      ...(success&&kind==='pdf'?{inputCount:Number((data as {totalDocuments?:number}).totalDocuments||0),
        outcomes:(data as {outcomes?:unknown[]}).outcomes?.length??null,
        rawDocumentInputs:(data as {rawDocumentInputs?:number|null}).rawDocumentInputs??null,
        eligibleDocumentInputs:(data as {eligibleDocumentInputs?:number}).eligibleDocumentInputs??null,
        imageInputs:(data as {imageInputs?:number}).imageInputs??null,
        recoveryScanned:(data as {recoveryScanned?:number}).recoveryScanned??null,
        recoveryDue:(data as {recoveryDue?:number}).recoveryDue??null,
        imageProcessed:(data as {imageProcessed?:number}).imageProcessed??null}:{}),
      ...(success&&kind==='html'?{inputCount:Number((data as {found?:number}).found||0),
        verified:Number((data as {verified?:number}).verified||0),
        blocked:Number((data as {blocked?:number}).blocked||0),
        already:Number((data as {already?:number}).already||0),
        deferredOutside:Number((data as {deferredOutside?:number}).deferredOutside||0),
        deferredIndex:Number((data as {deferredIndex?:number}).deferredIndex||0),
        unsupported:(data as {unsupported?:number}).unsupported??null,
        budgetDeferred:(data as {budgetDeferred?:number}).budgetDeferred??null,
        archived:Number((data as {archived?:number}).archived||0),
        storedForFeed:Number((data as {storedForFeed?:number}).storedForFeed||0),
        storageFailures:Number((data as {storageFailures?:number}).storageFailures||0),
        visibleConfirmed:(data as {visibleConfirmed?:number}).visibleConfirmed??null}:{})};
  });
  const written=await db.tx.add('bc_stage_execution_receipts_v1',stageReceipts);
  if(written.length!==2||written.some(x=>!x))throw Error('bc_stage_receipts_write_failed');
  if(pdfOutcome.status==='rejected'&&htmlOutcome.status==='rejected')throw Error('bc_stage_failed_receipts_saved');
  const result=pdfOutcome.status==='fulfilled'?pdfOutcome.value:{processed:0,totalDocuments:null,outcomes:[]};
  const html=htmlOutcome.status==='fulfilled'?htmlOutcome.value:{found:null,checked:null,verified:null,archived:null,blocked:null,storageFailures:null,visibleConfirmed:null,budgetDeferred:null,handoffAcknowledged:null};
  const partial=pdfOutcome.status==='rejected'||htmlOutcome.status==='rejected'||Number(html.storageFailures||0)>0;
  // No new PDF decisions or HTML work: reuse the checkpoint instead of
  // migrating old rows and writing the same status on every cron invocation.
  if(!partial && result.processed===0 && !result.outcomes.length && html.checked===0 && html.storageFailures===0 && html.visibleConfirmed===0 && html.budgetDeferred===0 && html.handoffAcknowledged===0){
    const [previous]=await db.get<Progress>(STATE,['current'],{consistent:true});
    if(previous?.lastBatch){
      console.warn('MOTOR_B_C_FAST_IDLE '+JSON.stringify({remainingPdf:result.totalDocuments}));
      return {scanned:0,remainingPdf:result.totalDocuments,decisions:{closed:0,not_job:0,needs_source_evidence:0,blocked:0},completedTotal:Object.keys(previous.resolved||{}).length,html:{found:html.found,checked:0,verified:0,archived:0,blocked:0},idle:true};
    }
  }
  const [existing]=await db.get<Progress>(STATE,['current'],{consistent:true});
  const legacy=(await db.list<Progress>('fast_bc_state_v1',{limit:40})).items;
  const migrated:Record<string,Decision>={};
  for(const row of legacy){for(const [url,decision] of Object.entries(row.resolved || {})){
    const previous=migrated[url];
    if(!previous || Date.parse(decision.checkedAt)>Date.parse(previous.checkedAt))migrated[url]=decision;
  }}
  const resolved:Record<string,Decision>={...migrated,...(existing?.resolved || {})};
  const counted={closed:0,not_job:0,needs_source_evidence:0,blocked:0};
  const now=new Date().toISOString();
  for(const item of result.outcomes){
    const url=String(item.url || '');
    if(!url)continue;
    const stage=String(item.stage || '');
    if(stage==='retry')continue;
    const titles=Array.isArray(item.jobTitles)?item.jobTitles.map(String):[];
    const reason=String(item.reason || 'without_evidence').slice(0,110);
    // Only explicit closures/non-employment decisions are terminal. Keep all other evidence.
    const state=classifyBCDocument(stage,reason,url,titles);
    resolved[url]={state,reason,checkedAt:now};
    counted[state]++;
  }
  // A single bounded checkpoint allows A to acknowledge completed documents.
  // No old A/B/C tables are reopened or deleted.
  // Keep unresolved cases until they receive a terminal decision. Dropping
  // them merely because the map is large makes them reappear as new work.
  const pruned=pruneResolved(resolved,1000);
  const record={id:'current',resolved:pruned,lastRunAt:now,runId,
    lastBatch:{scanned:result.processed,remainingPdf:result.totalDocuments===null?null:Math.max(0,result.totalDocuments-result.processed),
      decisions:counted,partial,completedTotal:Object.keys(pruned).length,html:{found:html.found,checked:html.checked,verified:html.verified,archived:html.archived,blocked:html.blocked,visibleConfirmed:html.visibleConfirmed,storageFailures:html.storageFailures,budgetDeferred:html.budgetDeferred,handoffAcknowledged:html.handoffAcknowledged}}};
  if(existing){const [ok]=await db.tx.update(STATE,[{id:'current',record,...(existing.runId?{if:{runId:existing.runId}}:{})}]);if(!ok)throw Error('fast_bc_checkpoint_update_failed');}
  else{const [id]=await db.tx.add(STATE,[record]);if(!id)throw Error('fast_bc_checkpoint_create_failed');}
  console.warn('MOTOR_B_C_FAST '+JSON.stringify(record.lastBatch));
  return record.lastBatch;
}
