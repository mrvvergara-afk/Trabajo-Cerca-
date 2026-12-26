import {readFileSync,writeFileSync,cpSync,existsSync,lstatSync,realpathSync,mkdirSync} from 'node:fs';
import {join,resolve,basename,sep,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const targets=["src/public-action-panels.tsx","src/house-admin.tsx","src/commercial-overview.tsx","src/territorial-sections.tsx","src/advertising-surfaces.tsx","backend/index.ts","backend/commercial-editor.ts","backend/house-marketing.ts"];
const files=["shared/local-ad.js","shared/local-ad.d.ts","backend/local-ad.ts","src/local-card.jsx","src/local-card.d.ts","src/local-editor.jsx","src/local-editor.d.ts","src/local-ad.css"];

function patch(p,s){
  const only=(a,b)=>{
    if(s.split(a).length!==2)throw Error('Revisar versión: '+p+' '+a.slice(0,45));
    s=s.replace(a,()=>b);
  };
  const add=(a,b)=>only(a,b+'\n'+a);
  const cut=(first,last,replacement='')=>{
    const start=s.indexOf(first),end=s.indexOf(last,start+first.length);
    if(start<0||end<0)throw Error('Bloque no localizado en '+p);
    only(s.slice(start,end),replacement);
  };
  const use=(name,file)=>{s="import {"+name+"} from './"+file+"';\n"+s};
  if(p==='src/public-action-panels.tsx'){
    const i=s.indexOf('export function AdvertiserPanel('),j=s.indexOf('}) {',i);
    if(i<0||j<0)throw Error(p);
    cut(s.slice(i,j+4),'export function AlertsPanel(',s.slice(i,j+4)+
      "\n  return <LocalEditor initialCommune={initialCommune} onClose={onClose} attribution={houseSubmissionAttribution(attribution)} onSaved={(data:any)=>{completeHouseGoal('advertiser');track('tc_advertiser_interest_submitted',{commune:data.commune});onSent();onClose()}}/>;\n}\n\n");
    use('LocalEditor','local-editor');
  }else if(p==='src/house-admin.tsx'){
    cut('  const [trial,setTrial]', '  useEffect(');
    cut('  const [imageStoragePath,setImageStoragePath]', '  const current=campaigns.find');
    cut('  async function activate(){',"  return <section className='tcHouseAdmin'");
    cut('      {trial.leadId&&<form','      </form>}');
    only('      </form>}','');
    add("      <header><div><span className='overline'>BANDEJA COMERCIAL","      <LocalLauncher reload={()=>loadTrials()}/>");
    only("<button disabled={busy||a.advertisingConsent!==true} onClick={()=>prepareTrial(a)}>Crear campaña automáticamente</button>","<LocalLauncher lead={a} reload={()=>loadTrials()}/>");
    only("<button className='tcCommercialReject' disabled={busy} onClick={()=>void reviewLead(a.id,'deleted')}>Eliminar solicitud</button>","");
    add("        {!a.trialCampaignId&&a.trialState!=='active'&&<div", "        {(a.trialCampaignId||a.trialState==='active'||a.status==='rejected')&&<LocalLauncher lead={a} reload={()=>loadTrials()}/>}");
    only("objectFit:'cover',borderRadius:8","objectFit:'contain',borderRadius:8");
    use('LocalLauncher','local-editor');
  }else if(p==='src/commercial-overview.tsx'){
    cut('  const [draft,setDraft]', '  async function load(');
    cut('  function edit(row:Campaign)', '  async function status(row:Campaign');
    cut('  const editingRow=campaigns.find', "  return <section className='tcCommercialOverview'");
    cut('    {draft&&<section ref={editorRef}', '  </section>;\n}');
    cut("            <button type='button' className='tcEditorPrimary' onClick={()=>edit(row)}>",' Editar anuncio y ubicaciones</button>');
    only(' Editar anuncio y ubicaciones</button>',"            <LocalLauncher campaign={row} reload={()=>load()}/>");
    use('LocalLauncher','local-editor');
  }else if(p==='src/territorial-sections.tsx'){
    cut('  const url = safeSponsorUrl(eligible','  function commercialEvent');
    add("  return <section ref={element} className='tcLocalAdvertising tcCommercialCard tcEditorialAdLayout'",
      "  if(eligible&&!loading)return <section ref={element} aria-label='Publicidad local'><LocalCard ad={eligible} key={eligible.id} onAction={()=>commercialEvent('click')}><ListingReport id={eligible.id} target='advertising'/></LocalCard></section>;");
    cut("{eligible && !loading ? <div className='tcShowcaseBody'>"," : <div className='tcAdContent'>");
    only(" : <div className='tcAdContent'>","<div className='tcAdContent'>");
    only("Anunciar aquí <ArrowRight aria-hidden='true'/></button></div>}","Anunciar aquí <ArrowRight aria-hidden='true'/></button></div>");
    use('LocalCard','local-card');
  }else if(p==='src/advertising-surfaces.tsx'){
    add("  return <aside ref={node} className='tcFormEditorialAd'",
      "  if(Boolean(commercial))return <aside ref={node} data-house-context={context} data-ad-type='COMMERCIAL'><LocalCard key={commercial?.id} ad={commercial} onAction={trackClick}/></aside>;");
    use('LocalCard','local-card');
  }else if(p==='backend/index.ts'){
    add('    const photos=Array.isArray(input.photos)?input.photos:[];',
      "    let localAd={};if(input.submission){try{localAd=await intake(input)}catch{return error('Revisa datos comerciales e imágenes.',400)}}");
    only('[{...record, imagePaths, advertisingConsent:true','[{...record, imagePaths,...localAd, advertisingConsent:true');
    use('intake','local-ad');
  }else if(p==='backend/commercial-editor.ts'){
    only('  const input=ctx.body as Details;', "  if((ctx.body as any)?.submission){const result=await review(ctx,true);invalidateCommercialInventory();return result;}\n  const input=ctx.body as Details;");
    only("  if(!current)return error('No se encontró la campaña.',404);","  if(!current)return error('No se encontró la campaña.',404);\n  if((current as any).local)return error('Recarga el editor de publicidad.',409);");
    use('review','local-ad');
  }else if(p==='backend/house-marketing.ts'){
    only('const ad={id:row.id,businessName:',"const ad={id:row.id,local:(row as any).local,publicWhatsAppApproved:(row as any).publicWhatsAppApproved===true,...(row.logo?.approved?{logo:{storagePath:row.logo.storagePath,approved:true}}:{}),businessName:");
    only('ad.image?.approved?ad.image.storagePath:null,','ad.logo?.approved?ad.logo.storagePath:null,ad.image?.approved?ad.image.storagePath:null,');
    only('const publishedCommercial=chosenCommercial.map(ad=>({...ad,','const publishedCommercial=chosenCommercial.map(ad=>({...ad,...(ad.logo?.approved?{logoUrl:media.preferred(ad.logo.storagePath),logoFallbackUrl:media.original(ad.logo.storagePath)}:{}),');
    only('row.image?.approved?row.image.storagePath:null,','row.logo?.approved?row.logo.storagePath:null,row.image?.approved?row.image.storagePath:null,');
    add('    imageUrl:row.image?.approved?', '    logoUrl:row.logo?.approved?urls.find(u=>u.path===row.logo?.storagePath)?.url:undefined,');
    only('const paths=[...new Set(rows.flatMap(row=>row.imagePaths||[]))];',
      'const forRow=(row:any):string[]=>[...(row.imagePaths||[]),...assetPaths(row.original),...assetPaths(row.review)];const paths=[...new Set(rows.flatMap(forRow))];');
    only('rows.map(row=>({...row,imageUrls:', 'rows.map(row=>({...row,mediaUrls:Object.fromEntries(forRow(row).map(path=>[path,urls.find(u=>u.path===path)?.url])),imageUrls:');
    add('  const input=ctx.body as {id?:string;status?:string};','  if((ctx.body as any)?.submission)return review(ctx);');
    add("  if(lead.advertisingConsent!==true)return error(",
      "  if((lead.original||lead.review)&&(!lead.review||lead.correction||lead.reviewRevision!==(input as any).reviewRevision))return error('Guarda y confirma la última revisión.',409);");
    only('const key=digest(businessIdentity(lead.businessName));','const key=digest(businessIdentity(lead.review?.businessName||lead.businessName));');
    only('===businessIdentity(lead.businessName));','===businessIdentity(lead.review?.businessName||lead.businessName));');
    only("priority:0,placements,pages,createdAt:startAt};","priority:0,placements,pages,createdAt:startAt,...(lead.review?publish(lead.review,startAt):{})};");
    only('if:{trialCampaignId:undefined,status:lead.status}', 'if:{trialCampaignId:undefined,status:lead.status,reviewRevision:lead.reviewRevision}');
    only('confirmed.communes.includes(lead.commune)','confirmed.communes.includes(lead.review?.communes?.[0]||lead.commune)');
    only('confirmed:true,place:lead.commune,placements:', 'confirmed:true,place:lead.review?.communes?.[0]||lead.commune,placements:');
    use('review,paths as assetPaths','local-ad');
    s="import {publish} from '../shared/local-ad.js';\n"+s;
  }else throw Error(p);
  if(p==='src/commercial-overview.tsx'){
    cut('type Draft = {','const PAGES:');
    cut('function toDraft(row:Campaign)','export function CommercialOverview()');
  }
  if(p.startsWith('src/')){
    const unused={
      'src/public-action-panels.tsx':['FormEvent','Megaphone','COMMERCIAL_PLACES','prepareImage'],
      'src/commercial-overview.tsx':['prepareAdImage','useRef','ArrowRight','Check','ImagePlus','Pencil','Save','X'],
      'src/territorial-sections.tsx':['Clock3','safeSponsorUrl','AdImage','CommercialSlides','persistentBusinessLogo'],
      'src/advertising-surfaces.tsx':['Megaphone']
    };
    s=s.replace(/^import \{([^}\n]+)\} from (.+);$/gm,(line,fields,module)=>{
      const keep=fields.split(',').filter(x=>!unused[p]?.includes(x.trim().split(' ').pop()));
      return keep.length===fields.split(',').length?line:keep.length?'import {'+keep.join(',')+'} from '+module+';':'';
    });
  }
  return s;
}

const [input,output]=process.argv.slice(2);
if(!input||!output)throw Error('Uso: node install.mjs exportacion-privada directorio-nuevo');
const src=realpathSync(input),dest=resolve(output);
if(existsSync(dest)||dest===src||dest.startsWith(src+sep)||realpathSync(dirname(dest)).startsWith(src+sep)||realpathSync(dirname(dest))===src)
  throw Error('Se necesita una carpeta hermana nueva, sin archivos.');
const read=p=>readFileSync(p,'utf8').replace(/\r\n/g,'\n');
const updates=targets.map(p=>[p,patch(p,read(join(src,p)))]);
for(const p of files){
  if(existsSync(join(src,p)))throw Error('Ya existe '+p);
  updates.push([p,read(fileURLToPath(new URL('./'+p,import.meta.url)))]);
}
mkdirSync(dest,{mode:0o700});
cpSync(src,dest,{recursive:true,filter:path=>{
  if(path===src)return true;
  if(['.git','.env','node_modules','dist','.npmrc'].includes(basename(path))||basename(path).startsWith('.env.'))return false;
  if(lstatSync(path).isSymbolicLink())throw Error('No se copian enlaces simbólicos: '+path);
  return true;
}});
for(const [p,content] of updates)writeFileSync(join(dest,p),content);
console.log('Copia de trabajo preparada. No se ha desplegado nada.',updates.map(([p])=>p));
