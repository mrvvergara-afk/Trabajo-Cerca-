import React,{useState} from 'react';
import {api} from '@appdeploy/client';
import {analyticsId} from './public-panel-support';
import {COMMERCIAL_PLACES as places,COMMERCIAL_LOCALITY_PARENT as parents} from '../shared/commercial-policy';
import {clean,privateData,presented,days,slots,pages,frame} from '../shared/local-ad.js';
import {LocalCard,Modal} from './local-card';

const draftKey='tc.local-ad.draft.1';
const base=places.filter(x=>!parents[x]);
const captions={search:'Búsqueda',listing:'Listado',featured:'Destacado',form:'Espacio en formulario',home:'Inicio',people:'Personas',needs:'Necesidades',services:'Servicios',forms:'Formularios',Todas:'Toda la zona'};
const blank=()=>Array.from({length:7},()=>[]);
function hydrate(x,lead){
  const add=m=>m&&({...m,src:lead.mediaUrls?.[m.path]});
  return {...x,photos:x.photos.map(add),logo:add(x.logo)};
}
function start(lead,campaign,initial){
  const place=lead?.commune||initial;
  const x={commune:parents[place]|| (base.includes(place)?place:''),locality:parents[place]?place:'',
    communes:places.includes(place)?[place]:[],hours:{mode:'none',week:blank()},pages:['home'],
    placements:['search'],priority:0,format:'compact',photos:[],logo:null};
  if(campaign){
    const shown=presented(campaign);
    const link=/^https:\/\/wa\.me\/(569\d{8})$/.exec(campaign.url||'');
    if(link&&!shown.whatsapp)shown.whatsapp='+'+link[1];
    const placements=campaign.placements?.length?campaign.placements:x.placements;
    const selected=(campaign.pages||x.pages).filter(p=>p!=='forms');
    if(placements.includes('form'))selected.push('forms');
    return {...x,...shown,communes:campaign.communes,placements,pages:selected,
      priority:campaign.priority??0,format:campaign.format||'compact'};
  }
  if(!lead)return x;
  if(lead.review||lead.original)return hydrate(lead.review||lead.original,lead);
  return {...x,businessName:lead.businessName,category:lead.category,contact:lead.contact,
    headline:lead.note?.match(/\[Texto: ([^\]]+)/)?.[1]||'',
    photos:(lead.imagePaths||[]).map(path=>({path,src:lead.mediaUrls?.[path]}))};
}
async function optimize(file){
  if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>8*1024*1024)throw Error('Selecciona JPG, PNG o WebP de hasta 8 MB.');
  const url=URL.createObjectURL(file);
  try{
    const image=new Image();image.src=url;await image.decode();
    if(image.naturalWidth*image.naturalHeight>36000000)throw Error('La imagen excede 36 megapíxeles.');
    const canvas=document.createElement('canvas');
    for(const edge of [1440,1152,960,800,640,512]){
      const ratio=Math.min(1,edge/Math.max(image.naturalWidth,image.naturalHeight));
      canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio));
      canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio));
      const ctx=canvas.getContext('2d');
      ctx.imageSmoothingQuality='high';
      ctx.drawImage(image,0,0,canvas.width,canvas.height);
      let src=canvas.toDataURL('image/webp',.86);
      if(!src.startsWith('data:image/webp;')){
        ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(image,0,0,canvas.width,canvas.height);
        src=canvas.toDataURL('image/jpeg',.86);
      }
      if(src.length<148000)return {src,...frame()};
    }
    throw Error('La imagen es demasiado grande.');
  }finally{URL.revokeObjectURL(url)}
}
function Hours({value,change}){
  const week=value.week?.length?value.week:blank();
  const update=(i,ranges)=>change({mode:'weekly',week:week.map((a,j)=>i===j?ranges:a)});
  return <><label>Modalidad<select value={value.mode} onChange={e=>change({mode:e.target.value,week,selected:value.selected||[]})}>
    <option value="none">Sin informar</option><option value="days">Solo días, sin horas confirmadas</option><option value="weekly">Días y horas</option>
    <option value="appointment">Atención con cita previa</option><option value="variable">Horario variable</option>
  </select></label>
  {value.mode==='days'&&<div className="tcxOptions">{days.map((day,i)=><label key={day} className="tcxCheck">
    <input type="checkbox" checked={value.selected.includes(i)} onChange={e=>change({...value,selected:e.target.checked?[...value.selected,i]:value.selected.filter(x=>x!==i)})}/>{day}
  </label>)}</div>}
  {value.mode==='weekly'&&days.map((day,i)=><div key={day}>
    <label className="tcxCheck"><input type="checkbox" checked={!!week[i].length} onChange={e=>update(i,e.target.checked?[['','']]:[])}/>{day}</label>
    {week[i].map((pair,j)=><div className="tcxRow" key={j}>
      {['Apertura','Cierre'].map((name,k)=><label key={name}>{name}<input type="time" value={pair[k]}
        onChange={e=>update(i,week[i].map((a,b)=>b!==j?a:a.map((v,c)=>c===k?e.target.value:v)))}/></label>)}
      <button type="button" onClick={()=>update(i,week[i].filter((_,n)=>n!==j))}>Quitar tramo</button>
    </div>)}
    {!!week[i].length&&week[i].length<3&&<button type="button" onClick={()=>update(i,[...week[i],['','']])}>Añadir tramo</button>}
  </div>)}</>;
}
function Media({d,update,working,error}){
  function entry(m,i){
    const logo=i===-1,photos=[...d.photos];
    const save=value=>{
      if(logo)return update({logo:value});
      if(value)photos[i]=value;else photos.splice(i,1);
      update({photos});
    };
    const title=logo?'Logotipo':i===0?'Foto principal':'Foto adicional '+i;
    return <div className="tcxAsset" key={i}>
      <label>{title}{m?' · Reemplazar':''}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={async e=>{
        const file=e.target.files?.[0];e.target.value='';if(!file)return;
        working(true);
        try{save(await optimize(file));error('')}catch(ex){error(ex.message)}finally{working(false)}
      }}/></label>
      {m&&<>
        {m.src?<img alt={title} src={m.src} style={{objectFit:logo?'contain':frame(m).fit,objectPosition:frame(m).x+'% '+frame(m).y+'%'}}/>:<span>No se recuperó esta imagen. Reemplázala o quítala.</span>}
        {!logo&&<><label className="tcxCheck"><input type="checkbox" checked={m.fit==='cover'} onChange={e=>save({...m,fit:e.target.checked?'cover':'contain'})}/>Rellenar con recorte</label>
          {m.fit==='cover'&&['x','y'].map(k=><label key={k}>{k==='x'?'Posición horizontal':'Posición vertical'}<input type="range" value={frame(m)[k]} onChange={e=>save({...m,[k]:+e.target.value})}/></label>)}
          {i>0&&<button type="button" onClick={()=>{[photos[i-1],photos[i]]=[photos[i],photos[i-1]];update({photos})}}>Mover antes</button>}
        </>}
        <button type="button" onClick={()=>save(null)}>Quitar {title}</button>
      </>}
    </div>;
  }
  return <><small>La primera foto es la portada. Puedes agregar cuatro más. Comprueba que las marcas se lean completas.</small>
    {entry(d.logo,-1)}{d.photos.map(entry)}{d.photos.length<5&&entry(null,d.photos.length)}</>;
}
function Original({lead}){
  const x=lead.original;
  if(!x)return <p>{lead.businessName} · {lead.category} · {lead.commune} · {lead.presence} · {lead.contact} · {lead.note}</p>;
  return <><LocalCard data={hydrate(x,lead)}/><p>{x.manager} · {x.email} · {x.contact}</p>
    <p>{x.communes.join(', ')} · {[...x.placements,...x.pages].map(v=>captions[v]).join(', ')}</p></>;
}
export function LocalLauncher(props){
  const [open,set]=useState(false);
  if(props.lead&&(props.lead.trialCampaignId||props.lead.trialState==='active'||props.lead.status==='rejected'))
    return <details><summary>Consultar solicitud original</summary><Original lead={props.lead}/></details>;
  return <><button className="tcxLaunch" type="button" onClick={()=>set(true)}>{props.lead?'Revisar solicitud':props.campaign?'Editar anuncio y ubicaciones':'Crear campaña'}</button>
    {open&&<LocalEditor {...props} onClose={()=>set(false)} onSaved={()=>{set(false);props.reload()}}/>}</>;
}
export function LocalEditor({lead,campaign,initialCommune,attribution,onSaved,onClose,reload}){
  const [d,set]=useState(()=>start(lead,campaign,initialCommune));
  const [busy,working]=useState(false),[message,error]=useState('');
  const [confirmed,confirm]=useState(false),[reason,explain]=useState(lead?.correction||'');
  const [version,revise]=useState(lead?.reviewRevision??campaign?.updatedAt??null);
  const [status,statusTo]=useState(lead?.status||campaign?.status);
  const admin=!!(lead||campaign);
  const update=patch=>{confirm(false);error('');set(old=>({...old,...patch}))};
  const field=(key,title,max,type='text')=>{
    const props={value:d[key]??'',maxLength:max,onChange:e=>update({[key]:e.target.value,...(key==='whatsapp'?{authorized:false}:{})})};
    return <label>{title}{type==='area'?<textarea rows={3} {...props}/>:<input type={type} {...props}/>}</label>;
  };
  function options(key,values){
    return <div className="tcxOptions">{values.map(v=><label className="tcxCheck" key={v}>
      <input type="checkbox" checked={d[key].includes(v)} onChange={e=>{
        const add=e.target.checked;
        const toggle=(list,item)=>add?[...new Set([...list,item])]:list.filter(z=>z!==item);
        const next=toggle(d[key],v);
        if(key==='communes')update({communes:v==='Todas'&&add?['Todas']:next.filter(x=>x!=='Todas')});
        else if(v==='form'||v==='forms')update({pages:toggle(d.pages,'forms'),placements:toggle(d.placements,'form')});
        else update({[key]:next});
      }}/>{captions[v]||v}</label>)}</div>;
  }
  function draft(action){
    try{
      if(action==='save')localStorage.setItem(draftKey,JSON.stringify(d));
      if(action==='restore'){
        const stored=localStorage.getItem(draftKey);
        if(!stored)throw Error();
        set(JSON.parse(stored));confirm(false);
      }
      if(action==='clear')localStorage.removeItem(draftKey);
      error(action==='restore'?'Borrador recuperado.':action==='clear'?'Borrador eliminado.':'Borrador guardado en este dispositivo.');
    }catch{error('No se pudo acceder al borrador. Tus cambios siguen en pantalla.')}
  }
  async function submit(action){
    working(true);error('');
    try{
      if(action!=='correct'&&d.legacyHours)throw Error('Transcribe el horario anterior o selecciona otra modalidad antes de guardar.');
      if(action==='correct'&&!reason.trim())throw Error('Indica qué información debe corregirse.');
      const pack=m=>m?.path?{path:m.path,...frame(m)}:m;
      const submission=action==='correct'?{}:{...clean(d,places,parents),...(!campaign?privateData(d):{}),
        photos:d.photos.map(pack),logo:pack(d.logo)};
      if(action!=='correct'){
        for(const m of [...d.photos,d.logo].filter(Boolean)){
          if(!m.src)throw Error('Falta una imagen. Recarga o reemplázala.');
          const img=new Image();img.src=m.src;await img.decode();
        }
      }
      if(!admin){
        const {businessName,category,commune,contact,placements,headline}=submission;
        const r=await api.post('/api/growth/advertiser-leads',{submission,businessName,category,commune,contact,
          headlineRequested:headline,placementsRequested:placements,clientToken:analyticsId(),houseAttribution:attribution,
          consent:d.consent===true,advertisingConsent:d.advertisingConsent===true,website:d.website||''});
        if(!r.data?.id)throw Error('Sin confirmación. Comprueba la solicitud antes de repetir.');
        try{localStorage.removeItem(draftKey)}catch{}
      }else{
        const r=await api.put('/api/admin/marketing/'+(campaign?'campaigns/details':'trials'),
          {id:(lead||campaign).id,submission,version,status,correction:action==='correct'?reason:''});
        if(!r.data?.confirmed)throw Error('Guardado sin confirmar. Recarga antes de repetir.');
        revise(r.data.revision);statusTo('in_review');
        if(action==='approve'){
          const activation=await api.post('/api/admin/marketing/trial',{leadId:lead.id,reviewRevision:r.data.revision,
            headline:submission.headline,detail:submission.detail});
          if(!activation.data?.id||!activation.data?.confirmed)throw Error('Verifica la activación en Campañas antes de repetir.');
        }
      }
      onSaved(d);
    }catch(ex){error(ex.message||'No se pudo confirmar. Conservamos el formulario.')}finally{working(false)}
  }
  const block=(title,content)=><fieldset disabled={busy}><legend>{title}</legend>{content}</fieldset>;
  return <Modal title={admin?'Revisión publicitaria':'Publicita con nosotros'} close={()=>{if(!busy)onClose()}}>
    <form className="tcxFields" onSubmit={e=>e.preventDefault()}>
      {lead&&<details><summary>Solicitud original y datos privados</summary>
        <Original lead={lead}/>
      </details>}
      {!admin&&<><small>El borrador incluye datos privados y fotos. Guárdalo solo en un dispositivo propio.</small>
        <div className="tcxRow"><button disabled={busy} type="button" onClick={()=>draft('restore')}>Recuperar borrador</button>
        <button type="button" disabled={busy} onClick={()=>draft('clear')}>Eliminar borrador local</button></div>
        <input hidden aria-hidden="true" autoComplete="off" tabIndex={-1} value={d.website||''} onChange={e=>update({website:e.target.value})}/></>}
      {block('1. Datos del negocio',<>{field('businessName','Nombre comercial',120)}{field('category','Rubro o categoría',80)}</>)}
      {block('2. Mensaje y descripción',<>{field('headline','Mensaje principal para la tarjeta',120,'area')}
        {field('detail','Descripción ampliada para Ver detalle',300,'area')}{field('products','Productos o servicios destacados · opcional',450,'area')}</>)}
      {block('3. Ubicación y segmentación',<>
        <label>Comuna del negocio<select value={d.commune} onChange={e=>update({commune:e.target.value,locality:''})}>
          <option value="">Selecciona comuna</option>{base.map(x=><option key={x}>{x}</option>)}</select></label>
        <label>Localidad<select value={d.locality} onChange={e=>update({locality:e.target.value})}>
          <option value="">Sin especificar</option>{places.filter(x=>parents[x]===d.commune).map(x=><option key={x}>{x}</option>)}</select></label>
        {field('sector','Otro sector · opcional',90)}{field('address','Dirección comercial · opcional',160)}
        <b>Dónde mostrar el anuncio</b><small>Esta selección es independiente de la dirección del negocio.</small>
        {options('communes',[...places,'Todas'])}
      </>)}
      {block('4. Días y horarios',<>{d.legacyHours&&<small>Horario anterior para transcribir: {d.legacyHours}</small>}<Hours value={d.hours} change={hours=>update({hours,legacyHours:''})}/></>)}
      {block('5. Contactos',<>
        {!campaign&&<><b>Privados · solo para gestionar la solicitud</b>{field('manager','Nombre del responsable',90)}
          {field('email','Correo de gestión',160,'email')}{field('contact','Teléfono de gestión',30,'tel')}</>}
        <b>Públicos · opcionales</b>{field('whatsapp','WhatsApp comercial con código de país',28,'tel')}
        <label className="tcxCheck"><input type="checkbox" checked={!!d.authorized} onChange={e=>update({authorized:e.target.checked})}/>Autorización expresa para publicar este WhatsApp</label>
        {field('tel','Teléfono comercial',28,'tel')}{field('site','Sitio o enlace HTTPS',500,'url')}
      </>)}
      {block('6. Fotografías y logotipo',<Media {...{d,update,working,error}}/>)}
      {block('7. Configuración de campaña',<><b>Espacios</b>{options('placements',slots)}<b>Secciones</b>{options('pages',pages)}
        {admin&&<><label>Prioridad (0–100)<input type="number" min="0" max="100" value={d.priority} onChange={e=>update({priority:+e.target.value})}/></label>
          <label>Formato<select value={d.format} onChange={e=>update({format:e.target.value})}><option value="compact">Compacto</option><option value="featured">Destacado</option></select></label></>}
        {campaign&&<p>{campaign.status} · {campaign.startAt} – {campaign.endAt}</p>}</>)}
      {block('8. Vista previa y aprobación',<>
        <LocalCard data={d}/>
        {!admin&&<><label className="tcxCheck"><input type="checkbox" checked={!!d.consent} onChange={e=>update({consent:e.target.checked})}/>Acepto el aviso de privacidad y el contacto para gestionar la solicitud.</label>
          <label className="tcxCheck"><input type="checkbox" checked={!!d.advertisingConsent} onChange={e=>update({advertisingConsent:e.target.checked})}/>Represento al negocio y autorizo su publicidad sin cobros.</label>
          <button type="button" onClick={()=>draft('save')}>Guardar borrador local</button></>}
        {lead&&<><button disabled={!!reason.trim()} type="button" onClick={()=>submit('save')}>Guardar revisión sin publicar</button>
          <label>Correcciones requeridas<textarea maxLength={600} value={reason} onChange={e=>{confirm(false);explain(e.target.value)}}/></label>
          <small>Vacía el motivo cuando se resuelva. Registra la solicitud y comunícala al responsable por el canal privado. No se envían mensajes automáticos.</small>
          {d.email&&<a href={'mailto:'+encodeURIComponent(d.email)+'?body='+encodeURIComponent(reason)}>Preparar correo</a>}
          <button type="button" onClick={()=>submit('correct')}>Registrar solicitud de correcciones</button></>}
        <label className="tcxCheck"><input type="checkbox" checked={confirmed} onChange={e=>confirm(e.target.checked)}/>He revisado el detalle, los datos públicos y las imágenes.</label>
        <button className="tcxSubmit" type="button" disabled={!confirmed||!!reason.trim()||(!admin&&(!d.consent||!d.advertisingConsent))}
          onClick={()=>submit(lead?'approve':'send')}>{lead?'Aprobar y activar promoción':campaign?'Aprobar cambios y guardar':'Enviar solicitud'}</button>
      </>)}
      <div role="alert">{busy?'Procesando…':message}</div>
    </form>
  </Modal>;
}
