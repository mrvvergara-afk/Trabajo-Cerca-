import {db,storage,error,json,type RouterContext} from '@appdeploy/sdk';
import {createHash,randomUUID} from 'node:crypto';
import {COMMERCIAL_PLACES as places,COMMERCIAL_LOCALITY_PARENT as parents} from '../shared/commercial-policy';
import {clean,frame,privateData,publish} from '../shared/local-ad.js';

const leads='growth_advertiser_leads', ads='growth_campaigns';
export function paths(d:any):string[]{
  return [...(d?.photos||[]),d?.logo].map(m=>m?.path).filter(Boolean);
}
function campaignPaths(c:any){
  return [c.image,c.logo,...(c.slides||[]).map((s:any)=>s.image)]
    .filter(m=>m?.approved).map(m=>m.storagePath);
}
async function materialize(x:any,allowed:string[],management:boolean){
  const core=clean(x,places,parents);
  const contact=management?privateData(x):{};
  if(!Array.isArray(x.photos)||x.photos.length>5)throw Error('Máximo cinco fotografías');
  let size=0;
  const writes=new Map<string,any>();
  function asset(m:any){
    if(m?.path&&typeof m.path==='string'&&allowed.includes(m.path)&&!m.src)
      return {path:m.path,...frame(m)};
    if(typeof m?.src!=='string'||m.src.length>173500)throw Error('Imagen inválida');
    const hit=/^data:image\/(jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(m.src);
    if(!hit)throw Error('Formato de imagen inválido');
    const [,type,content]=hit, b=Buffer.from(content,'base64');
    size+=content.length;
    if(size>900000||b.length>130000||b.length<16||b.toString('base64')!==content||
      (type==='jpeg'?b.readUInt16BE(0)!==0xffd8||b.readUInt16BE(b.length-2)!==0xffd9:
       b.toString('ascii',0,4)!=='RIFF'||b.toString('ascii',8,12)!=='WEBP'||b.readUInt32LE(4)!==b.length-8))
      throw Error('Archivo dañado o demasiado grande');
    const path='house-creatives/'+createHash('sha256').update(b).digest('hex')+(type==='jpeg'?'.jpg':'.webp');
    writes.set(path,{path,content,contentType:'image/'+type});
    return {path,...frame(m)};
  }
  const photos=x.photos.map(asset);
  const logo=x.logo?asset(x.logo):null;
  const result={...core,...contact,photos,logo};
  const all=paths(result);
  if(new Set(all).size!==all.length)throw Error('Imagen repetida');
  if(writes.size){
    const saved=await storage.write([...writes.values()]);
    if(saved.length!==writes.size||saved.some(v=>!v))throw Error('Error de almacenamiento');
  }
  if(all.length){
    const items=await storage.read(all);
    if(items.length!==all.length||items.some(item=>!item?.content))throw Error('No se pudo recuperar una imagen');
  }
  return result;
}
export async function intake(input:any){
  const x=input.submission;
  if(input.photos?.length||x.businessName!==input.businessName||x.category!==input.category||
     x.commune!==input.commune||x.contact!==input.contact)throw Error('Solicitud inconsistente');
  const original=await materialize({...x,priority:0,format:'compact'},[],true);
  return {original,imagePaths:original.photos.map((m:any)=>m.path),note:''};
}
export async function review(ctx:RouterContext,campaign=false){
  const input=ctx.body as any;
  const table=campaign?ads:leads;
  if(!ctx.user?.userId||!input?.id||typeof input.id!=='string'||input.id.length>150)return error('Revisa la sesión y el identificador.',400);
  const [row]=await db.get<any>(table,[input.id],{consistent:true});
  if(!row)return error('Registro inexistente',404);
  const field=campaign?'updatedAt':'reviewRevision';
  if((row[field]??null)!==input.version||row.status!==input.status)return error('Actualiza la vista antes de continuar.',409);
  if(!campaign&&(row.trialCampaignId||row.advertisingConsent!==true||!['new','in_review'].includes(row.status)))return error('Solicitud no editable',409);
  const revision=randomUUID(),now=new Date().toISOString();
  const correction=String(input.correction||'').trim().slice(0,600);
  let patch:any;
  if(!campaign&&correction){
    patch={correction,reviewRevision:revision,status:'in_review'};
  }else{
    const allowed=campaign?campaignPaths(row):[...(row.imagePaths||[]),...paths(row.original),...paths(row.review)];
    let draft;
    try{draft=await materialize(input.submission,allowed,!campaign)}
    catch{return error('Revisa campos, autorización y fotografías.',400)}
    patch=campaign?{...publish(draft,now),updatedAt:now,updatedBy:ctx.user.userId,mediaRevision:revision}:
      {review:draft,status:'in_review',reviewRevision:revision,correction:''};
  }
  const condition=campaign?{status:row.status,updatedAt:row.updatedAt}:
    {status:row.status,reviewRevision:row.reviewRevision,trialCampaignId:undefined};
  try{
    await db.transact([
      db.tx.update(table,[{id:input.id,record:patch,if:condition}],{patch:true}),
      db.tx.add('growth_commercial_audit',[{id:revision,target:input.id,action:campaign?'edit_local':correction?'request_changes':'review_local',actor:ctx.user.userId,createdAt:now}])
    ]);
  }catch{return error('Escritura sin confirmar. Vuelve a consultar antes de repetir.',409)}
  const [saved]=await db.get<any>(table,[input.id],{consistent:true});
  if(saved?.[campaign?'mediaRevision':'reviewRevision']!==revision)return error('Revisa la última versión guardada.',409);
  return json({revision,confirmed:true});
}
