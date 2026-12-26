import {clean,phone,privateData,publish,presented,lines,frame,schedule,web} from './shared/local-ad.js';

// Datos sintéticos exclusivos de validación. No se escribe ni se llama ningún endpoint.
const places=['Angol','Collipulli','Mininco'], parents={Mininco:'Collipulli'};
const raw={businessName:'Frutero Mininco',category:'Frutería',headline:'Mensaje de prueba del anunciante',detail:'Descripción para pruebas',
  commune:'Collipulli',locality:'Mininco',communes:['Mininco'],pages:['home'],placements:['search'],format:'compact',priority:0,
  manager:'GESTIÓN PRIVADA',email:'gestion@example.invalid',contact:'+56 9 1234 5678',whatsapp:'+56 9 8765 4321',authorized:true,
  hours:{mode:'weekly',week:Array.from({length:7},(_,i)=>i===6?[]:[['09:00','19:00']])}};
let n=0;
function ok(test,name){if(!test)throw Error(name);n++}
const validate=delta=>clean({...raw,...delta},places,parents);
function fails(delta,name){let rejected=false;try{validate(delta)}catch{rejected=true}ok(rejected,name)}
const contact=privateData(raw),d=validate({});
const photos=Array.from({length:5},(_,i)=>({path:'photo-'+i,fit:i?'contain':'cover',x:35,y:72}));
const campaign=publish({...d,...contact,photos,logo:{path:'logo'}},'test');
const view=presented(campaign);
ok(!JSON.stringify(campaign).includes('GESTIÓN')&&!JSON.stringify(campaign).includes('gestion@')&&!JSON.stringify(campaign).includes('12345678'),'no filtra gestión');
ok(!('manager' in d)&&!('contact' in d)&&!('email' in d),'proyección pública');
ok(lines(view.hours)[0]==='Lunes a sábado · 09:00–19:00','semana');
ok(view.businessName===raw.businessName&&view.headline===raw.headline&&view.detail===raw.detail,'textos');
ok(view.photos.length===5&&view.photos.every((x,i)=>x.path===photos[i].path),'orden de fotos');
ok(view.photos[0].x===35&&view.photos[0].fit==='cover'&&view.logo.path==='logo','encuadre independiente');
ok(view.locality==='Mininco'&&campaign.communes.join()==='Mininco'&&view.commune==='Collipulli','cobertura local');
ok(phone(view.whatsapp,true)==='56987654321','WhatsApp');
ok(phone('+34 612 345 678',true)==='34612345678','internacional');
ok(!phone('222',true)&&!phone('+56 2 1234 5678',true)&&!phone('56900000000',true),'número incorrecto');
ok(!validate({whatsapp:'',authorized:false}).whatsapp,'no reutiliza contacto privado');
ok(!presented({url:'https://wa.me/56912345678'}).whatsapp,'WhatsApp heredado sin autorización');
ok(!lines(schedule()).length,'no inventa horarios');
ok(lines(schedule({mode:'appointment'}))[0]==='Atención con cita previa','cita');
ok(lines(schedule({mode:'variable'}))[0]==='Horario variable','variable');
ok(lines(schedule({mode:'weekly',week:[[['08:00','12:00'],['14:00','18:00']],[],[],[],[],[],[]]}))[0].includes(' / '),'dos tramos');
ok(frame({x:-5,y:108}).x===0&&frame({y:108}).y===100&&frame({}).fit==='contain','límites');
const second=presented(publish({...validate({businessName:'Ferretería Mininco'}),photos:[],logo:{path:'marca'}},'test'));
ok(second.photos.length===0&&second.logo.path==='marca'&&second.businessName==='Ferretería Mininco','logo solo');
fails({authorized:false},'sin permiso');
fails({commune:'Angol'},'localidad incorrecta');
fails({commune:'Mininco'},'localidad no es comuna');
fails({communes:[]},'falta alcance');
fails({communes:['Todas','Angol']},'alcance incompatible');
fails({headline:' '},'texto vacío');
fails({pages:['forms']},'espacio incorrecto');
fails({priority:101},'prioridad');
fails({hours:{mode:'weekly',week:[[['08:00','13:00'],['12:00','18:00']],[],[],[],[],[],[]]}},'solapamiento');
fails({hours:{mode:'weekly',week:[[['25:00','26:00']],[],[],[],[],[],[]]}},'hora');
const onlyDays=validate({hours:{mode:'days',selected:[5,4,3,2,1,0]}});
const fromCampaign=presented(publish({...onlyDays,photos:[]},'test')).hours;
ok(lines(fromCampaign,true)[0]==='Lun a Sáb','pie según boceto');
ok(lines(fromCampaign)[0]==='Lunes a sábado','detalle sin inventar horas');
ok(lines(schedule({mode:'days',selected:[0,2,3,6]}),true)[0]==='Lun, Mié a Jue, Dom','días discontinuos');
fails({hours:{mode:'days',selected:[]}},'sin días elegidos');
fails({hours:{mode:'days',selected:[1,1]}},'días duplicados');
fails({hours:{mode:'days',selected:[7]}},'día inválido');
for(const number of ['09 8765 4321','0056 9 8765 4321','+56 9 8765‑4321','+56 (0)9 8765 4321','56987654321','9 8765 4321']){
  ok(validate({whatsapp:number}).whatsapp==='+56987654321','formato chileno '+number);
}
ok(!validate({whatsapp:'   ',authorized:false}).whatsapp,'WhatsApp vacío');
fails({whatsapp:'12345678',authorized:true},'número móvil incompleto');
ok(validate({whatsapp:'+56911111111',authorized:true}).whatsapp==='+56911111111','móvil de cifras repetidas autorizado');
fails({whatsapp:'+56911111111',authorized:false},'no se presume autorización');
ok(lines({mode:'weekly',week:[[['08:30','21:30']],[['','']],[],[],[],[],[]]}).length===0,'sin tramos vacíos en la ficha');
if(typeof URL!=='undefined'){
  ok(web('https://example.org')==='https://example.org/','sitio seguro');
  for(const site of ['javascript:alert(1)','https://wa.me/123','https://api.whatsapp.com/send','https://foo:bar@example.org'])fails({site},'sitio inseguro');
}
console.log(n+' comprobaciones de datos aprobadas');
