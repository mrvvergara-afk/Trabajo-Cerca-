import {db} from '@appdeploy/sdk';
import {createHash} from 'node:crypto';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
import * as pdfjsWorker from 'pdfjs-dist/legacy/build/pdf.worker.mjs';
(globalThis as any).pdfjsWorker = pdfjsWorker;
import {checkPublicRobots} from './public-robots';
import {publicPublisher,safePublicUrl} from './public-source-adapters';
import {freePublicSourceStatus} from './free-public-sources';
import {extractBDocument} from './motor-b-document';

type Row=Record<string,unknown>;
const documentRecoveryCursor='fast_bc_document_recovery_cursor_v1';
const isImage=(url:string)=>/\.(?:png|jpe?g|webp)(?:[?#]|$)/i.test(url);
export function documentRetryDue(row:{stage?:unknown;reason?:unknown;scannedAt?:unknown},now:number){
 if(row.stage!=='blocked' && row.stage!=='needs_ocr')return false;
 const reason=String(row.reason||'');
 if(/robots_disallowed|invalid_pdf_header|not_pdf|pdf_byte_limit_6mb|document_byte_limit/.test(reason))return false;
 const last=Date.parse(String(row.scannedAt||''));
 return !Number.isFinite(last)||now-last>=6*3600000;
}
const fold=(v:string)=>v.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const locales=['Angol','Collipulli','Ercilla','Renaico','Mininco','Nacimiento','Negrete','Mulchén','Los Sauces','Purén','Traiguén','Lumaco','Victoria'];
export async function shadowPdfBatch() {
  const status=await freePublicSourceStatus();
  const [done]=await db.get<{resolved?:Record<string,unknown>}>('fast_bc_state_v2',['current'],{consistent:true});
  const resolved=(done?.resolved || {}) as Record<string,{reason?:string}>;
  // The live queue and durable recovery page are distinct. A can acknowledge
  // a document without losing a failed read or claiming it was published.
  const live=status.documentWork.items.filter(x=>x.kind==='document');
  const [recoveryCursor]=await db.get<{nextToken?:string}>(documentRecoveryCursor,['current'],{consistent:true});
  const recoveryPage=await db.list<Row>('fast_bc_documents_v1',{limit:40,...(recoveryCursor?.nextToken?{nextToken:recoveryCursor.nextToken}:{})});
  const recovery=recoveryPage.items.filter(row=>documentRetryDue(row,Date.now())).flatMap(row=>{
    const url=typeof row.url==='string'?safePublicUrl(row.url):null;
    const publisher=typeof row.publisherPage==='string'?safePublicUrl(row.publisherPage):null;
    if(!url||!publisher||publicPublisher(url)?.group!==publicPublisher(publisher)?.group)return [];
    return [{url,source:String(row.source||''),publisher_page:publisher,kind:'document'}];
  });
  const unique=new Map([...live,...recovery].map(item=>[item.url,item]));
  const recoveryUrls=new Set(recovery.map(item=>item.url));
  const docs=[...unique.values()].filter(x=>
    (/\.pdf(?:[?#]|$)/i.test(x.url)||/\/index\.php\/component\/phocadownload\/category\/1-concursos(?:\?|$)/i.test(x.url)||isImage(x.url)) &&
    (!resolved[x.url]||resolved[x.url]?.reason==='pdf_byte_limit'||recoveryUrls.has(x.url)));
  const pdfs=docs.filter(item=>!isImage(item.url));
  const images=docs.filter(item=>isImage(item.url));
  const cursor=(await db.list<Row>('fast_bc_pdf_cursor_v1',{limit:1})).items[0];
  const start=Number(cursor?.position||0)%Math.max(1,pdfs.length);
  // Reserve at most one slot for local image OCR and never invoke paid AI.
  const selected=[...images.slice(0,1),...pdfs.slice(start).concat(pdfs.slice(0,start)).slice(0,images.length?3:4)];
  const newlySelected=selected.filter(item=>!isImage(item.url)).length;
  const outcomes:Row[]=[];
  await Promise.all(selected.map(async source => {
    const url=safePublicUrl(source.url);
    if(!url || !publicPublisher(url) || !url.startsWith('https:'))return;
    const id='pdf-'+createHash('sha256').update(url).digest('hex').slice(0,42);
    let item:Row={id,url,source:source.source,publisherPage:source.publisher_page,scannedAt:new Date().toISOString(),stage:'blocked',reason:'unreadable'};
    try{
      const policy=await checkPublicRobots(url);
      if(!policy.allowed){item.reason=policy.error||'robots_disallowed';}
      else {
        const response=await fetch(url,{headers:{accept:isImage(url)?'image/png,image/jpeg,image/webp':'application/pdf','user-agent':'TrabajoCercaPublic/1.0'},redirect:'manual',signal:AbortSignal.timeout(12000)});
        if(response.status!==200) item.reason='HTTP '+response.status;
        else if(!(isImage(url)?/^image\/(?:png|jpeg|webp)(?:;|$)/i:/application\/pdf|octet-stream/i).test(response.headers.get('content-type')||''))item.reason=isImage(url)?'unsupported_image_mime':'not_pdf';
        else {
          const reader=response.body?.getReader();
          if(!reader)throw Error('document_body_missing');
          const chunks:Uint8Array[]=[];let size=0;
          try{for(;;){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>(isImage(url)?2000000:6000000))throw Error(isImage(url)?'document_byte_limit':'pdf_byte_limit_6mb');chunks.push(part.value);}}
          finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
          const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
          if(isImage(url)){
            const document=await extractBDocument(url,bytes,response.headers.get('content-type')||'');
            const text=document.text;
            const work=locales.filter(place=>fold(text).includes(fold(place)));
            const hiring=/concurso p[uú]blico|llamado a concurso|se requiere|oferta laboral|convocatoria laboral|se busca|vacante/i.test(text);
            const closed=/postulaciones cerradas|concurso finalizado|proceso cerrado/i.test(text);
            const jobs=[...new Set([...text.matchAll(/(?:cargo|puesto|vacante)\s*[:\-]\s*([^.;\n]{6,100})/gi)].slice(0,8).map(x=>x[1].trim()))];
            // OCR text is evidence, not an approval. No closure or publication is inferred solely from OCR.
            item={...item,stage:document.status==='extracted'?(hiring&&jobs.length&&!closed?'recoverable':'needs_review'):'needs_ocr',
              reason:document.reason||(closed?'ocr_possible_closure_requires_confirmation':'ocr_evidence_needs_verification'),
              textLength:text.length,workCommunes:work,jobTitles:jobs,sha256:document.sha256,textExcerpt:text.slice(0,550),publicEligible:false};
          }
          else if(bytes.byteLength>6000000)item.reason='pdf_byte_limit_6mb';
          else if(String.fromCharCode(...bytes.slice(0,5))!=='%PDF-')item.reason='invalid_pdf_header';
          else {
            const task=getDocument({data:bytes,useSystemFonts:false,disableFontFace:true,isEvalSupported:false});
            const document=await task.promise;
            const pages=Math.min(document.numPages,6);
            let text='';
            for(let pageNo=1;pageNo<=pages;pageNo++){
              const page=await document.getPage(pageNo);
              const extracted=await page.getTextContent();
              text+=' '+extracted.items.map(x=>('str' in x?String(x.str):'')).join(' ');
              if(text.length>16000)break;
            }
            await document.destroy();
            const work=locales.filter(place=>fold(text).includes(fold(place)));
            const hiring=/concurso p[uú]blico|llamado a concurso|se requiere|oferta laboral|convocatoria laboral|se busca|vacante/i.test(text);
            const closed=/postulaciones cerradas|concurso finalizado|proceso cerrado/i.test(text);
            const jobs=[...new Set([...text.matchAll(/(?:cargo|puesto|vacante)\s*[:\-]\s*([^.;\n]{6,100})/gi)].slice(0,8).map(x=>x[1].trim()))];
            item={...item,stage:closed?'closed':hiring&&jobs.length>0?'recoverable':'needs_review',
              reason:closed?'explicit_closure':hiring?'pdf_text_extracted':'no_job_text_evidence',
              pageCount:document.numPages,textLength:text.length,workCommunes:work,jobTitles:jobs,
              sha256:createHash('sha256').update(bytes).digest('hex'),textExcerpt:text.slice(0,550),publicEligible:false};
          }
        }
      }
    }catch(error){item.reason=error instanceof Error?error.message.slice(0,140):'pdf_read_failed';}
    const [old]=await db.get<Row>('fast_bc_documents_v1',[id],{consistent:true});
    if(old){const [ok]=await db.update('fast_bc_documents_v1',[{id,record:item}]);if(!ok)throw Error('fast_bc_document_update_failed');}
    else{const [created]=await db.tx.add('fast_bc_documents_v1',[item]);if(!created)throw Error('fast_bc_document_create_failed');}
    outcomes.push({url,stage:item.stage,reason:item.reason,jobTitles:item.jobTitles,workCommunes:item.workCommunes});
  }));
  const next={position:(start+newlySelected)%Math.max(1,pdfs.length),updatedAt:new Date().toISOString()};
  if(cursor)await db.update('fast_bc_pdf_cursor_v1',[{id:cursor.id,record:next}]);
  else await db.add('fast_bc_pdf_cursor_v1',[next]);
  const recoveryRecord={id:'current',nextToken:recoveryPage.nextToken||null};
  if(recoveryCursor)await db.tx.update(documentRecoveryCursor,[{id:'current',record:recoveryRecord,if:{nextToken:recoveryCursor.nextToken}}]);
  else await db.tx.add(documentRecoveryCursor,[recoveryRecord]);
  console.warn('SHADOW_PDF_READER '+JSON.stringify({totalDocuments:docs.length,processed:outcomes.length,outcomes}).slice(0,12000));
  return {totalDocuments:docs.length,processed:outcomes.length,outcomes,rawDocumentInputs:live.length,eligibleDocumentInputs:docs.length,imageInputs:live.filter(x=>isImage(x.url)).length,recoveryScanned:recoveryPage.items.length,recoveryDue:recovery.length,imageProcessed:outcomes.filter(x=>isImage(String(x.url||''))).length};
}
