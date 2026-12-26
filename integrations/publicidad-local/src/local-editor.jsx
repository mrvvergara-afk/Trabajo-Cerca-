import React,{useState,useRef,useId,useLayoutEffect} from 'react';
import {api} from '@appdeploy/client';
import {analyticsId} from './public-panel-support';
import {COMMERCIAL_PLACES as places,COMMERCIAL_LOCALITY_PARENT as parents} from '../shared/commercial-policy';
import {clean,privateData,phone,schedule,web,presented,days,slots,pages,frame} from '../shared/local-ad.js';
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
    const image=new Image();
    image.src=url;
    try{await image.decode()}catch{
      // Some mobile WebViews cannot decode a temporary blob URL.
      image.src=await new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result);
        reader.onerror=()=>reject(Error('No se pudo leer el archivo. Elige otra foto.'));
        reader.readAsDataURL(file);
      });
      try{await image.decode()}catch{throw Error('No se pudo abrir la foto. Intenta con JPG o PNG.')}
    }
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
const tips={
 businessName:'Escribe el nombre que tus clientes reconocen en el letrero de tu negocio.',
 category:'Indica a qué te dedicas. Por ejemplo, frutería, ferretería o transporte.',
 headline:'Es la frase junto a tu foto. Cuenta en una línea qué ofreces o qué te distingue. Máximo 120 caracteres.',
 detail:'Explica qué ofreces y cómo hacer un pedido. Este texto se ve al pulsar Ver detalle.',
 products:'Enumera tus principales productos o servicios separados por comas.',
 commune:'Elige la comuna donde está tu negocio, aunque atiendas otras comunas.',
 locality:'Elige la localidad dentro de tu comuna. Para Mininco, selecciona primero Collipulli.',
 sector:'Si tu localidad no está en la lista, escribe tu barrio, sector o referencia rural.',
 address:'Escribe solo una dirección que quieras mostrar públicamente en el detalle.',
 communes:'Una comuna incluye sus localidades. Si eliges solo Mininco, el aviso no se extenderá al resto de Collipulli.',
 hours:'Puedes informar solo días, definir apertura y cierre por día o elegir atención con cita. Para repetir un horario, completa un día y marca los demás. Pulsa Copiar horario. Usa Añadir tramo si cierras al mediodía.',
 manager:'Persona con quien coordinaremos la revisión. Este nombre se mantiene privado.',
 email:'Usa un correo que revises con frecuencia. No aparecerá en la publicidad.',
 contact:'Este teléfono es privado. Para celulares chilenos escribe 9 y ocho cifras.',
 whatsapp:'En Chile escribe 9 y ocho cifras, con o sin +56. Para otros países empieza con + y el código de país. Verifica el número y autoriza su publicación.',
 tel:'Teléfono público para llamadas. Incluye el código de área si es fijo. Puedes dejarlo vacío.',
 site:'Pega la dirección completa de tu sitio o perfil, empezando por https://. Usa el campo WhatsApp para ese contacto.',
 logo:'Usa el símbolo de tu marca. Se verá completo y separado de las fotos.',
 photo:'Elige una foto horizontal de tu negocio o producto. La primera será la portada. Puedes moverla, ajustar el encuadre o reemplazarla.',
 placements:'Búsqueda aparece junto al buscador. Listado aparece entre resultados. Destacado y formularios usan espacios específicos.',
 pages:'Selecciona las secciones donde quieres mostrar tu publicidad. Inicio incluye las ofertas de trabajo.',
 preview:'Abre Ver detalle para revisar tu anuncio completo. Los datos de gestión son privados.'
};
function Help({name,label}){
 const [open,set]=useState(false),id=useId();
 return <><button type="button" className="tcxHint" aria-label={'Ayuda sobre '+label} aria-expanded={open} aria-controls={id} onClick={()=>set(!open)}>?</button>
 <span className="tcxTip" id={id} hidden={!open}>{tips[name]}</span></>;
}
function Caption({name,children}){
 return <div className="tcxCaption"><b>{children}</b><Help name={name} label={children}/></div>;
}
const stages=['Tu negocio','Contacto y fotos','Revisa y envía'];
function Hours({value,change}){
  const week=value.week?.length?value.week:blank();
  function validDay(ranges){
    try{schedule({mode:'weekly',week:[ranges,...blank().slice(1)]});return true}catch{return false}
  }
  const empty=ranges=>ranges.length===1&&!ranges[0][0]&&!ranges[0][1];
  const source=week.findIndex(validDay);
  const targets=days.filter((_,i)=>empty(week[i]));
  const update=(i,ranges)=>change({mode:'weekly',week:week.map((a,j)=>i===j?ranges:a)});
  return <><div className="tcxCaption"><label>Modalidad<select name="hours" value={value.mode} onChange={e=>change({mode:e.target.value,week,selected:value.selected||[]})}>
    <option value="none">Sin informar</option><option value="days">Solo días, sin horas confirmadas</option><option value="weekly">Días y horas</option>
    <option value="appointment">Atención con cita previa</option><option value="variable">Horario variable</option>
  </select></label><Help name="hours" label="horario"/></div>
  {value.mode==='days'&&<div className="tcxOptions">{days.map((day,i)=><label key={day} className="tcxCheck">
    <input type="checkbox" checked={value.selected.includes(i)} onChange={e=>change({...value,selected:e.target.checked?[...value.selected,i]:value.selected.filter(x=>x!==i)})}/>{day}
  </label>)}</div>}
  {value.mode==='weekly'&&source>=0&&targets.length>0&&<button type="button" className="tcxCopyHours"
    onClick={()=>change({mode:'weekly',week:week.map(day=>empty(day)?week[source].map(pair=>[...pair]):day)})}>
    Copiar horario de {days[source].toLowerCase()} a los días marcados sin horas ({targets.length})
  </button>}
  {value.mode==='weekly'&&days.map((day,i)=><div key={day}>
    <label className="tcxCheck"><input type="checkbox" checked={!!week[i].length} onChange={e=>update(i,e.target.checked?[['','']]:[])}/>{day}</label>
    {week[i].length>0&&!validDay(week[i])&&<small className="tcxTimeNote">{empty(week[i])?'Indica apertura y cierre o copia el horario de otro día.':'Completa los tramos en orden, sin superponer horas.'}</small>}
    {week[i].map((pair,j)=><div className="tcxRow" key={j}>
      {['Apertura','Cierre'].map((name,k)=><label key={name}>{name}<input type="time" name={'hour-'+i+'-'+j+'-'+k} aria-label={name+' '+day+' tramo '+(j+1)} value={pair[k]}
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
      <div className="tcxCaption"><label>{title}{m?' · Reemplazar':''}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={async e=>{
        const file=e.target.files?.[0];e.target.value='';if(!file)return;
        working(true);
        try{save(await optimize(file));error('')}catch(ex){error(ex.message)}finally{working(false)}
      }}/></label><Help name={logo?'logo':'photo'} label={title}/></div>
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
  const [step,move]=useState(0),form=useRef(null);
  const submissionData=admin?d:{...d,detail:d.detail?.trim()||d.headline};
  function locationChange(commune,locality){
    const target=locality||commune;
    const auto=!admin&&!d.customCoverage;
    update({commune,locality,...(auto?{communes:target?[target]:[]}:{} )});
  }
  const number=phone(d.whatsapp,true),hasNumber=!!d.whatsapp?.trim();
  const waError=!hasNumber?'':!number?'En Chile escribe 9 y ocho cifras. Para otro país, usa + y su código.':!d.authorized?'Marca la autorización para mostrar este WhatsApp o borra el número.':'';
  useLayoutEffect(()=>{
    if(admin)return;
    const dialog=form.current?.closest('dialog');
    if(dialog)dialog.scrollTop=0;
    form.current?.querySelector('.tcxStep')?.focus({preventScroll:true});
  },[step,admin]);
  function go(n){move(n);error('')}
  function problem(name,msg){
    error(msg);
    const target=form.current?.querySelector('[name="'+name+'"]');
    if(target){const group=target.closest("details");if(group)group.open=true;target.focus({preventScroll:true});target.scrollIntoView({block:'center'})}
  }
  function advance(){
    if(step===0){
      for(const [key,label] of Object.entries({businessName:'nombre comercial',category:'rubro',headline:'mensaje principal'})){
        if(!d[key]?.trim())return problem(key,'Completa el campo de '+label+'.');
      }
      if(!d.commune)return problem('commune','Selecciona la comuna del negocio.');
      if(!d.communes.length)return problem('communes','Elige al menos una zona para mostrar el anuncio.');
      try{schedule(d.hours)}catch(e){
        const day=days.findIndex(name=>e.message.includes(name));
        const inputs=day<0?[]:[...form.current.querySelectorAll('[name^="hour-'+day+'-"]')];
        return problem((inputs.find(i=>!i.value)||inputs[0])?.name||'hours',e.message);
      }
    }
    if(step===1){
      if(!d.manager?.trim())return problem('manager','Indica el nombre del responsable.');
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email?.trim()||''))return problem('email','Revisa el correo de gestión.');
      if(!phone(d.contact))return problem('contact','Revisa el teléfono privado de gestión.');
      if(waError)return problem(number?'authorized':'whatsapp',waError);
      if(d.tel?.trim()&&!phone(d.tel))return problem('tel','Revisa el teléfono para llamadas o déjalo vacío.');
      if(d.site?.trim()&&!web(d.site))return problem('site','Usa un enlace https:// distinto de WhatsApp.');
      try{clean(submissionData,places,parents);privateData(d)}catch(e){error(e.message);return}
    }
    go(step+1);
  }
  const field=(key,title,max,type='text')=>{
    const props={name:key,value:d[key]??'',maxLength:max,onChange:e=>{
      const value=e.target.value;
      update({[key]:value,...(key==='whatsapp'&&(!number||number!==phone(value,true))?{authorized:false}:{})});
    }};
    return <div className="tcxField"><div className="tcxCaption"><label htmlFor={'tcx-'+key}>{title}</label>
      <Help name={key} label={title}/></div>
      {type==='area'?<textarea id={'tcx-'+key} rows={2} {...props}/>:<input id={'tcx-'+key} type={type} placeholder={key==='whatsapp'?'9 XXXX XXXX':undefined} {...props}/>}</div>;
  };
  function options(key,values){
    return <div className="tcxOptions">{values.map(v=><label className="tcxCheck" key={v}>
      <input type="checkbox" name={key} checked={d[key].includes(v)} onChange={e=>{
        const add=e.target.checked;
        const toggle=(list,item)=>add?[...new Set([...list,item])]:list.filter(z=>z!==item);
        const next=toggle(d[key],v);
        if(key==='communes')update({customCoverage:true,communes:v==='Todas'&&add?['Todas']:next.filter(x=>x!=='Todas')});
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
        const restored=JSON.parse(stored);
        const target=restored.locality||restored.commune;
        const different=restored.communes?.length!==1||restored.communes[0]!==target;
        const slotsOK=restored.placements?.length&&restored.pages?.length;
        set({...restored,customCoverage:restored.customCoverage??different,
          ...(!slotsOK?{pages:['home'],placements:['search']}:{})});
        confirm(false);go(0);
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
      const submission=action==='correct'?{}:{...clean(submissionData,places,parents),...(!campaign?privateData(d):{}),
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
  const optional=(label,content)=>admin?content:<details className="tcxExtra">
    <summary>{label}</summary><div>{content}</div></details>;
  const block=(title,content)=>{
    const id=Number(title[0]);
    if(!admin&&[0,0,0,0,1,1,-1,2][id-1]!==step)return null;
    return <fieldset key={id} disabled={busy}>{admin&&<legend>{title}</legend>}{content}</fieldset>;
  };
  return <Modal title={admin?'Revisión publicitaria':'Publicita con nosotros'} close={()=>{if(!busy)onClose()}}>
    <form noValidate ref={form} className={admin?"tcxFields":"tcxFields tcxSimple"} onSubmit={e=>e.preventDefault()}>
      {lead&&<details><summary>Solicitud original y datos privados</summary>
        <Original lead={lead}/>
      </details>}
      {!admin&&<>
        <div className="tcxProgress"><div className="tcxStep" tabIndex={-1} aria-live="polite">Paso {step+1} de 3 · {stages[step]}</div>
        <progress max="3" value={step+1} aria-label="Avance de la solicitud"/></div>
        <details className="tcxDraft"><summary>Borradores</summary><small>El borrador incluye datos privados y fotos. Guárdalo solo en un dispositivo propio.</small>
        <div className="tcxRow"><button disabled={busy} type="button" onClick={()=>draft('restore')}>Recuperar borrador</button>
        <button type="button" disabled={busy} onClick={()=>draft('clear')}>Eliminar borrador local</button></div>
        <button type="button" disabled={busy} onClick={()=>draft('save')}>Guardar borrador local</button></details>
        <input hidden aria-hidden="true" autoComplete="off" tabIndex={-1} value={d.website||''} onChange={e=>update({website:e.target.value})}/></>}
      {block('1. Datos del negocio',<>{field('businessName','Nombre comercial',120)}{field('category','Rubro o categoría',80)}</>)}
      {block('2. Mensaje y descripción',<>{field('headline','Mensaje del anuncio',120,'area')}
        {optional('Descripción y productos',<>{field('detail','Descripción ampliada',300,'area')}{field('products','Productos o servicios',450,'area')}</>)}</>)}
      {block('3. Ubicación y segmentación',<>
        <div className="tcxLocation"><div className="tcxCaption"><label>Comuna<select name="commune" value={d.commune} onChange={e=>locationChange(e.target.value,'')}>
          <option value="">Selecciona comuna</option>{base.map(x=><option key={x}>{x}</option>)}</select></label><Help name="commune" label="Comuna del negocio"/></div>
        {(admin||places.some(x=>parents[x]===d.commune))&&<div className="tcxCaption"><label>Localidad<select name="locality" value={d.locality} onChange={e=>locationChange(d.commune,e.target.value)}>
          <option value="">Sin especificar</option>{places.filter(x=>parents[x]===d.commune).map(x=><option key={x}>{x}</option>)}</select></label><Help name="locality" label="Localidad"/></div>}</div>
        {optional('Dirección y cobertura',<>
        {field('sector','Otro sector · opcional',90)}{field('address','Dirección comercial · opcional',160)}
        <Caption name="communes">Dónde mostrar el anuncio</Caption><small>Esta selección es independiente de la dirección del negocio.</small>
        {options('communes',[...places,'Todas'])}
        {!admin&&d.customCoverage&&<button type="button" onClick={()=>update({customCoverage:false,communes:d.commune?[d.locality||d.commune]:[]})}>Usar la zona del negocio</button>}
        </>)}
        {!admin&&d.commune&&<small className="tcxZone">Se mostrará en {d.communes.map(v=>captions[v]||v).join(', ')||'una zona por elegir'}</small>}
      </>)}
      {block('4. Días y horarios',optional(d.hours.mode==='none'?'Agregar horario':'Editar horario',<>{d.legacyHours&&<small>Horario anterior para transcribir: {d.legacyHours}</small>}<Hours value={d.hours} change={hours=>update({hours,legacyHours:''})}/></>))}
      {block('5. Contactos',<>
        {!campaign&&<><b>Datos privados de contacto</b>{field('manager','Nombre del responsable',90)}
          {field('email','Correo de gestión',160,'email')}{field('contact','Teléfono de gestión',30,'tel')}</>}
        <b>Contacto público opcional</b>
        {field('whatsapp','WhatsApp comercial',28,'tel')}
        {hasNumber&&<div className="tcxWa">{number&&<><small>WhatsApp que se mostrará</small><strong>+{number}</strong>
        <label className="tcxCheck"><input type="checkbox" name="authorized" checked={!!d.authorized} onChange={e=>update({authorized:e.target.checked})}/>Autorizo publicar este WhatsApp</label></>}
        {waError&&<small aria-live="polite">{waError}</small>}
        <button type="button" onClick={()=>update({whatsapp:'',authorized:false})}>Continuar sin WhatsApp</button></div>}
        {optional('Teléfono público y sitio web',<>{field('tel','Teléfono comercial',28,'tel')}{field('site','Sitio o enlace HTTPS',500,'url')}</>)}
      </>)}
      {block('6. Fotografías y logotipo',optional('Fotos y logotipo'+(d.photos.length||d.logo?' ('+(d.photos.length+Number(!!d.logo))+')':''),<Media {...{d,update,working,error}}/>))}
      {block('7. Configuración de campaña',<><Caption name="placements">Espacios</Caption>{options('placements',slots)}<Caption name="pages">Secciones</Caption>{options('pages',pages)}
        {admin&&<><label>Prioridad (0–100)<input type="number" min="0" max="100" value={d.priority} onChange={e=>update({priority:+e.target.value})}/></label>
          <label>Formato<select value={d.format} onChange={e=>update({format:e.target.value})}><option value="compact">Compacto</option><option value="featured">Destacado</option></select></label></>}
        {campaign&&<p>{campaign.status} · {campaign.startAt} – {campaign.endAt}</p>}</>)}
      {block('8. Vista previa y aprobación',<>
        <Caption name="preview">Revisa tu anuncio</Caption>
        <LocalCard data={submissionData}/>
        {!admin&&<small>Zona del anuncio · {d.communes.map(v=>captions[v]||v).join(', ')}</small>}
        {!admin&&<><label className="tcxCheck"><input type="checkbox" checked={!!d.consent} onChange={e=>update({consent:e.target.checked})}/>Acepto el aviso de privacidad y el contacto para gestionar la solicitud.</label>
          <label className="tcxCheck"><input type="checkbox" checked={!!d.advertisingConsent} onChange={e=>update({advertisingConsent:e.target.checked})}/>Represento al negocio y autorizo su publicidad sin cobros.</label>
          </>}
        {lead&&<><button disabled={!!reason.trim()} type="button" onClick={()=>submit('save')}>Guardar revisión sin publicar</button>
          <label>Correcciones requeridas<textarea maxLength={600} value={reason} onChange={e=>{confirm(false);explain(e.target.value)}}/></label>
          <small>Vacía el motivo cuando se resuelva. Registra la solicitud y comunícala al responsable por el canal privado. No se envían mensajes automáticos.</small>
          {d.email&&<a href={'mailto:'+encodeURIComponent(d.email)+'?body='+encodeURIComponent(reason)}>Preparar correo</a>}
          <button type="button" onClick={()=>submit('correct')}>Registrar solicitud de correcciones</button></>}
        <label className="tcxCheck"><input type="checkbox" checked={confirmed} onChange={e=>confirm(e.target.checked)}/>He revisado el detalle, los datos públicos y las imágenes.</label>
        <button className="tcxSubmit" type="button" disabled={!confirmed||!!reason.trim()||(!admin&&(!d.consent||!d.advertisingConsent))}
          onClick={()=>submit(lead?'approve':'send')}>{lead?'Aprobar y activar promoción':campaign?'Aprobar cambios y guardar':'Enviar solicitud'}</button>
      </>)}
      {!admin&&<div className="tcxNav">
        {step>0&&<button disabled={busy} type="button" onClick={()=>go(step-1)}>Atrás</button>}
        {step<2&&<button className="tcxSubmit" disabled={busy} type="button" onClick={advance}>{step===1?'Revisar anuncio':'Siguiente'}</button>}
      </div>}
      <div role="alert">{busy?'Procesando…':message}</div>
    </form>
  </Modal>;
}
