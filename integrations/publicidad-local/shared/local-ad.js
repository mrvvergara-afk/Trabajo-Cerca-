// All inputs cross this boundary before persistence. Never spread a lead into public inventory.
export const days = ['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'];
export const slots = ['search','listing','featured','form'];
export const pages = ['home','people','needs','services','forms'];
export function phone(value, whatsapp=false) {
  const raw=String(value||'').trim();
  if(!/^\+?[\d\s().-]+$/.test(raw))return '';
  let n=raw.replace(/\D/g,'');
  if(!raw.startsWith('+')&&n.length===9)n='56'+n;
  if(/^([0-9])\1+$/.test(n))return '';
  if(n.startsWith('56'))return (whatsapp?/^569(?!([0-9])\1{7}$)\d{8}$/:/^56[2-9]\d{8}$/).test(n)?n:'';
  return raw.startsWith('+')&&/^[1-9]\d{7,14}$/.test(n)?n:'';
}
export function web(value){
  if(!value)return '';
  try {
    const u=new URL(value);
    if(u.protocol!=='https:'||u.username||u.password||!u.hostname.includes('.')||/(^|\.)(wa\.me|whatsapp\.com|whatsapp\.net)\.?$/i.test(u.hostname))return '';
    return u.href;
  } catch {return '';}
}
function assert(ok,message){if(!ok)throw Error(message)}
function str(raw,n,what,required=false){
  assert(raw==null||typeof raw==='string',what);
  const v=(raw||'').trim();
  assert(v.length<=n&&(!required||v.length),what);
  return v;
}
function choices(a,allowed){
  assert(Array.isArray(a)&&a.length>0&&a.length<=allowed.length&&new Set(a).size===a.length&&a.every(x=>allowed.includes(x)),'Revisa las opciones seleccionadas');
  return [...a];
}
export function schedule(raw){
  const mode=raw?.mode||'none';
  if(mode==='days'){
    const selected=choices(raw.selected,[0,1,2,3,4,5,6]).sort((a,b)=>a-b);
    return {mode,selected};
  }
  assert(['none','appointment','variable','weekly'].includes(mode),'Modalidad de atención inválida');
  if(mode!=='weekly')return {mode,week:[]};
  assert(Array.isArray(raw.week)&&raw.week.length===7,'Revisa la semana');
  const week=raw.week.map((ranges,i)=>{
    assert(Array.isArray(ranges)&&ranges.length<=3,days[i]);
    let last='';
    return ranges.map(pair=>{
      assert(Array.isArray(pair)&&pair.length===2&&pair.every(x=>typeof x==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(x))&&pair[0]<pair[1]&&pair[0]>=last,'Revisa los intervalos del día '+days[i]);
      last=pair[1];return [...pair];
    });
  });
  assert(week.some(a=>a.length),'Selecciona al menos un día');
  return {mode,week};
}
export function lines(raw,compact=false){
  if(raw?.mode==='days'){
    const names=compact?['Lun','Mar','Mié','Jue','Vie','Sáb','Dom']:days;
    const groups=[];
    for(let i=0;i<7;i++){
      if(!raw.selected.includes(i))continue;
      let j=i;
      while(j<6&&raw.selected.includes(j+1))j++;
      groups.push(names[i]+(j===i?'':' a '+(compact?names[j]:names[j].toLowerCase())));
      i=j;
    }
    return groups.length?[groups.join(', ')]:[];
  }
  if(raw?.mode==='variable')return ['Horario variable'];
  if(raw?.mode==='appointment')return ['Atención con cita previa'];
  if(raw?.mode!=='weekly')return [];
  const list=[];
  for(let i=0;i<7;){
    const times=raw.week[i].map(x=>x.join('–')).join(' / ');
    let j=i;
    while(j<6&&times===raw.week[j+1].map(x=>x.join('–')).join(' / '))j++;
    if(times)list.push(days[i]+(j>i?' a '+days[j].toLowerCase():'')+' · '+times);
    i=j+1;
  }
  return list;
}
export function privateData(x){
  const manager=str(x.manager,90,'Nombre del responsable',true);
  const email=str(x.email,160,'Correo de gestión',true);
  const contact=phone(x.contact);
  assert(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)&&contact,'Revisa el correo y teléfono de gestión');
  return {manager,email,contact:'+'+contact};
}
export function clean(raw,places,parents){
  const businessName=str(raw.businessName,120,'Nombre comercial',true);
  const category=str(raw.category,80,'Rubro',true);
  const headline=str(raw.headline,120,'Mensaje principal',true);
  const detail=str(raw.detail,300,'Descripción ampliada',true);
  const products=str(raw.products,450,'Productos o servicios');
  const commune=str(raw.commune,60,'Comuna',true);
  const locality=str(raw.locality,60,'Localidad');
  const sector=str(raw.sector,90,'Sector');
  const address=str(raw.address,160,'Dirección');
  assert(places.includes(commune)&&!parents[commune]&&(!locality||parents[locality]===commune),'La localidad no corresponde a la comuna');
  const communes=choices(raw.communes,[...places,'Todas']);
  assert(!communes.includes('Todas')||communes.length===1,'Toda la zona excluye otras opciones');
  const placements=choices(raw.placements,slots);
  const selectedPages=choices(raw.pages,pages);
  assert(selectedPages.includes('forms')===placements.includes('form'),'Formularios debe coincidir con su espacio');
  const wa=phone(raw.whatsapp,true),tel=phone(raw.tel),site=web(raw.site);
  assert(!raw.whatsapp||(wa&&raw.authorized===true),'Revisa el WhatsApp y su autorización');
  assert(!raw.tel||tel,'Teléfono público inválido');
  assert(!raw.site||(site&&site.length<=500),'Usa un enlace comercial HTTPS distinto de WhatsApp');
  assert(Number.isInteger(raw.priority)&&raw.priority>=0&&raw.priority<=100,'Prioridad de 0 a 100');
  assert(['compact','featured'].includes(raw.format),'Formato inválido');
  return {businessName,category,headline,detail,products,commune,locality,sector,address,communes,placements,pages:selectedPages,
    priority:raw.priority,format:raw.format,whatsapp:wa?'+'+wa:'',authorized:Boolean(wa),tel:tel?'+'+tel:'',site,hours:schedule(raw.hours)};
}
export function frame(m){
  const axis=v=>Number.isFinite(v)?Math.max(0,Math.min(100,v)):50;
  return {fit:m?.fit==='cover'?'cover':'contain',x:axis(m?.x),y:axis(m?.y)};
}
export function publish(d,at){
  const {businessName,category,headline,detail,communes,pages,placements,priority,format,site}=d;
  const {commune,locality,sector,address,hours,products,whatsapp,authorized,tel}=d;
  const media=m=>m?{storagePath:m.path,approved:true,reviewedAt:at}:null;
  return {businessName,category,headline,detail,communes,pages,placements,priority,format,url:site||null,ctaLabel:'Ver detalle',
    local:{commune,locality,sector,address,hours,products,whatsapp,authorized,tel,frames:d.photos.map(frame)},
    image:media(d.photos[0]),logo:media(d.logo),
    slides:d.photos.slice(1).map((m,i)=>({id:'slide_local_photo_'+i,kind:'image',title:businessName,body:headline,image:media(m)}))};
}
export function presented(ad){
  const extra=ad.local||{};
  const media=[{imageUrl:ad.imageUrl,imageFallbackUrl:ad.imageFallbackUrl,image:ad.image},...(ad.slides||[]).filter(s=>s.kind==='image')];
  const old=(ad.slides||[]).find(s=>s.kind==='hours'&&s.title&&s.body&&!/confirmar/i.test(s.title+' '+s.body));
  const legacy=/^https:\/\/wa\.me\/(569\d{8})$/.exec(ad.url||'');
  const products=(ad.slides||[]).filter(s=>s.kind==='products').map(s=>[s.title,s.body].filter(Boolean).join(' · ')).join('\n');
  return {products,...extra,businessName:ad.businessName,category:ad.category,headline:ad.headline,detail:ad.detail,
    site:web(ad.url),whatsapp:extra.authorized?extra.whatsapp:legacy&&ad.publicWhatsAppApproved===true?'+'+legacy[1]:'',
    authorized:extra.authorized===true||Boolean(legacy&&ad.publicWhatsAppApproved===true),
    legacyHours:!extra.hours&&old?old.title+' · '+old.body:'',
    photos:media.map((s,i)=>({src:s.imageUrl,fallback:s.imageFallbackUrl,path:s.image?.storagePath,...frame(extra.frames?.[i])})).filter(m=>m.src||m.path),
    logo:ad.logoUrl||ad.logo?.storagePath?{src:ad.logoUrl,fallback:ad.logoFallbackUrl,path:ad.logo?.storagePath}:null};
}
