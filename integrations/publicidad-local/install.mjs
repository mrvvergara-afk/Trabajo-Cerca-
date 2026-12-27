import {readFileSync,writeFileSync,cpSync,existsSync,lstatSync,realpathSync,mkdirSync} from 'node:fs';
import {join,resolve,basename,sep,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const targets=["src/public-ad-allocation.ts","src/public-action-panels.tsx","src/house-admin.tsx","src/commercial-overview.tsx","src/territorial-sections.tsx","src/advertising-surfaces.tsx","backend/index.ts","backend/commercial-editor.ts","backend/house-marketing.ts"];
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
  if(p==='src/public-ad-allocation.ts'){
    only("  // Institutional placements rotate automatically, never replacing paid campaigns.\n  // Hidden tabs and user accessibility preferences are respected.\n  const [rotation, setRotation] = useState(0);\n  // Rotación comercial moderada; se detiene en segundo plano y respeta movimiento reducido.\n  useEffect(()=>{\n    if(!enabled||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;\n    const timer=window.setInterval(()=>{\n      if(document.visibilityState==='visible')setRotation(value=>value+1);\n    },12000);\n    return()=>window.clearInterval(timer);\n  },[enabled]);\n",
         "  const [rotation,setRotation]=useState(0);\n  // Each placement reports whether its visible gallery still needs time.\n  const [galleryLocks]=useState(()=>new Set<symbol>());\n  useEffect(()=>{\n    if(!enabled)return;\n    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');\n    let timer:number;\n    const advance=()=>{\n      if(document.hidden||reduced.matches)return;\n      if(galleryLocks.size){timer=window.setTimeout(advance,250);return}\n      setRotation(value=>value+1);\n    };\n    const restart=()=>{\n      window.clearTimeout(timer);\n      if(!document.hidden&&!reduced.matches)timer=window.setTimeout(advance,12000);\n    };\n    restart();\n    document.addEventListener('visibilitychange',restart);\n    reduced.addEventListener?.('change',restart);\n    return ()=>{\n      window.clearTimeout(timer);\n      document.removeEventListener('visibilitychange',restart);\n      reduced.removeEventListener?.('change',restart);\n    };\n  },[enabled,rotation,catalogueKey,category,houseContext,galleryLocks]);\n");
    only("  const selections = useMemo(\n    () =>\n      allocateAdvertising({\n        house: activeCatalog?.house ?? [],\n        commercial: activeCatalog?.commercial ?? [],\n        complete: activeCatalog?.complete === true,\n        place,\n        category,\n        page,\n        houseContext,\n        now,\n        turn: turn + rotation,\n        seen: seen.current,\n        completed,\n        slots: slotsKey.split('|') as Slot[],\n      }),\n    [\n      activeCatalog,\n      place,\n      category,\n      page,\n      houseContext,\n      now,\n      turn,\n      rotation,\n      completed,\n      slotsKey,\n    ]\n  );\n",
         "  const selections = useMemo(\n    () => {\n      const input = {\n        house: activeCatalog?.house ?? [],\n        commercial: activeCatalog?.commercial ?? [],\n        complete: activeCatalog?.complete === true,\n        place,\n        category,\n        page,\n        houseContext,\n        now,\n        turn: turn + rotation,\n        seen: seen.current,\n        completed,\n        slots: slotsKey.split('|') as Slot[],\n      };\n      const selected = allocateAdvertising(input);\n      for (const choice of Object.values(selected)) {\n        if (choice?.type === 'COMMERCIAL') {\n          choice.campaign = Object.assign({},choice.campaign,{galleryLocks,rotation});\n        }\n      }\n      if (!enabled || !input.complete || input.commercial.length < 2 ||\n          window.matchMedia('(prefers-reduced-motion: reduce)').matches) return selected;\n      const upcoming = allocateAdvertising({...input,turn:input.turn+1,now:Date.now()+12000});\n      for (const slot of input.slots) {\n        const current = selected[slot], next = upcoming[slot];\n        if (current?.type !== 'COMMERCIAL' || next?.type !== 'COMMERCIAL' ||\n            current.campaign.id === next.campaign.id) continue;\n        const nextCover = next.campaign.imageUrl || next.campaign.logoUrl;\n        if (nextCover) current.campaign = Object.assign({},current.campaign,{nextCover,nextLogo:next.campaign.logoUrl});\n      }\n      return selected;\n    },\n    [\n      enabled,\n      galleryLocks,\n      activeCatalog,\n      place,\n      category,\n      page,\n      houseContext,\n      now,\n      turn,\n      rotation,\n      completed,\n      slotsKey,\n    ]\n  );\n");
  }else if(p==='src/public-action-panels.tsx'){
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
    only('data-has-gallery={hasGallery}', 'data-has-gallery={false}');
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
const suite='tests/tests.json';
const tests=JSON.parse(read(join(src,suite)));
const changes={"18":{"name":"Flujo de revisión comercial autorizado","viewport":"desktop","covers":["GET /api/admin/marketing/commercial","GET /api/admin/marketing/trials","PUT /api/admin/marketing/trials","POST /api/admin/marketing/trial","POST /api/admin/marketing/notifications"],"description":"Comprueba bandeja comercial, estados y accesos a configuración sin activar campañas reales durante la prueba.","steps":["Acceder como administrador autorizado","Abrir el panel en otra pestaña, seleccionar Solicitudes y consultar los anunciantes","Abrir Revisar solicitud y cerrar sin activar","Abrir Preparar aprobación y cancelar antes de enviar","Consultar la configuración comercial y comprobar que no devuelve error de lectura"],"expected":"Los registros se ven y pueden prepararse para aprobación; la configuración se consulta sin HTTP 409 y no hay activación involuntaria."},"19":{"name":"Solicitud, revisión y aprobación con contactos separados","viewport":"mobile","covers":["POST /api/growth/advertiser-leads","GET y PUT /api/admin/marketing/trials","POST /api/admin/marketing/trial","GET /api/growth/advertising","WhatsApp comercial opcional y consentimiento por número","Ayudas y borradores plegables"],"description":"Solo con datos de prueba y almacenamiento aislado. En producción limitar a comprobación visual sin enviar ni guardar.","steps":["Abrir Publicita con nosotros. Comprobar Borradores cerrado y ayuda. Solo en aislamiento recorrer tres pasos con nombre, categoría, mensaje, comuna y contactos privados. Revisar sin descripción adicional. Repetir abriendo Descripción y productos, Agregar horario y Fotos y logotipo.","Solo en aislamiento, introducir contacto privado y un móvil de prueba. Verificar que el formato local 09 y el internacional +56 se normalizan igual. Distinguir el aviso de número incompleto de la falta de autorización. Cambiar solo espacios conserva el permiso. Cambiar de número lo retira.","Comprobar que Continuar sin WhatsApp permite seguir sin mostrar número. Volver y probar con autorización, foto y vista previa. Guardar y recuperar borrador. Solo en aislamiento, aceptar los consentimientos y enviar.","Solo en aislamiento con administrador autorizado, revisar la solicitud, corregir el mensaje, guardar revisión, volver a abrir, revisar vista previa y aprobar.","En el entorno aislado comprobar la ficha en el territorio elegido y confirmar que no se ha duplicado.","Solo en aislamiento, probar un móvil con ocho cifras finales iguales y autorización individual. Seleccionar varios días y completar únicamente el primero. Comprobar que la validación indica el día vacío y que Copiar horario respeta los días ya completos. Revisar el encabezado con logo y foto simultáneos."],"expected":"Los datos públicos coinciden con la revisión. El teléfono privado no genera un WhatsApp y el logotipo no se recorta."},"22":{"name":"Editor comercial modifica ubicaciones sin alterar la vigencia","viewport":"desktop","covers":["editor de campaña privada","PUT /api/admin/marketing/campaigns/details","segmentación por comuna y sección","segmentación de espacios","persistencia al refrescar","vigencia original","PUT /api/admin/marketing/campaigns/details"],"description":"El administrador puede modificar una campaña ya activada y recuperar el cambio persistido.","steps":["Usar exclusivamente una campaña de prueba aislada para escrituras. No editar datos oficiales.","Acceder al panel privado y abrir Publicidad y campañas","En una campaña existente pulsar Editar anuncio y ubicaciones","Seleccionar dos comunas, una sección adicional y los espacios disponibles","Guardar cambios y volver a consultar la campaña","Confirmar que los cambios permanecen y la fecha de vigencia es la misma"],"expected":"Los contenidos y ubicaciones elegidos persisten sin cambiar la duración de la campaña ni activar cobros."},"23":{"name":"Vista previa comercial y tarjeta móvil compacta","viewport":"mobile","covers":["vista previa sin publicar","diseño comercial responsive","tarjeta comercial con imagen y CTA","comuna Mininco Collipulli","Espacios y secciones solo en administración. Vista previa pública en el tercer paso."],"description":"Confirma la composición visual en 390 px y las opciones de edición sin publicar cambios.","steps":["Abrir Administración en pantalla de 390 px y pulsar Editar anuncio y ubicaciones","Alternar entre formato destacado y compacto comprobando la vista previa","Cerrar la edición y abrir el catálogo de la comuna Mininco","Examinar el anuncio publicado y su botón comercial","Verificar que el formulario público ofrece tres pasos sin opciones técnicas de espacios y secciones. Abrir ayudas y revisar anuncio sin enviar."],"expected":"La tarjeta no desborda la pantalla, mantiene imagen y texto legibles; cancelar no cambia la campaña pública."},"40":{"name":"Publicidad comercial: logo fijo y fotos completas","viewport":"mobile","covers":["campaña comercial","logo fijo","galería de fotografías","publicidad identificada"],"description":"Una campaña comercial con logo y dos imágenes debe preservar identidad y mostrar fotos sin recortes.","steps":["Abrir un anuncio comercial con logo y fotos adicionales aprobadas","Comprobar que nombre y logo quedan visibles al cambiar la lámina","Cambiar entre fotografías mediante puntos discretos y gesto táctil","Verificar que la rotulación Publicidad local permanece y las imágenes no se cortan","Comparar las tarjetas con solo logotipo y con fotos. Ambas deben tener curva y hoja. Al cambiar de fotografía la altura se conserva, también en Ver detalle."],"expected":"Galería fluida, logo sin recorte, sin numeración técnica ni imagen institucional de sustitución indebida."}};
if(tests.length!==76)throw Error('Verifica pruebas de la versión de origen');
for(const [i,t] of Object.entries(changes))tests[Number(i)]=t;
updates.push([suite,JSON.stringify(tests,null,2)+'\n']);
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
