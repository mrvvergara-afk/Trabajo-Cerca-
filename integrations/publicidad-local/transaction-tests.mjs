import {readFileSync} from 'node:fs';
import * as model from './shared/local-ad.js';
const source=readFileSync(new URL('backend/local-ad.ts',import.meta.url),'utf8');
const js=source.replace(/^import .*$/gm,'').replace(/export /g,'')
  .replace(/:string\[\]|:RouterContext|:boolean|:any|\bas any\b|<string,any>|<any>/g,'');
const places=['Collipulli','Mininco'],parents={Mininco:'Collipulli'};
const rows={},audit=[],storage={read:async paths=>paths.map(path=>path==='missing'?null:{content:'test'})};
let id=0;
const db={
  get:async table=>[rows[table]],
  tx:{update:(table,[op])=>({table,op}),add:(_table,[op])=>op},
  async transact([{table,op},entry]){
    if(!Object.entries(op.if).every(([k,v])=>rows[table][k]===v))throw Error('conflict');
    Object.assign(rows[table],op.record);audit.push(entry);
  }
};
const service=Function('db','storage','places','parents','randomUUID','error','json','model',
  'const {clean,frame,privateData,publish}=model;\n'+js+'\nreturn {review,intake}')(
  db,storage,places,parents,()=>String(++id),(message,status)=>({message,status}),value=>value,model);
const user={userId:'isolated'};
const submission={businessName:'Ferretería Mininco',category:'Ferretería',headline:'Texto de prueba',
  detail:'Descripción de prueba',commune:'Collipulli',locality:'Mininco',communes:['Mininco'],
  pages:['home'],placements:['search'],priority:100,format:'featured',photos:[],
  email:'gestion@example.invalid',contact:'+56912345678',manager:'Privado'};
const intake=x=>service.intake({...submission,submission:{...submission,...x}});
let count=0;
function check(ok,label){if(!ok)throw Error(label);count++}
const lead=rows.growth_advertiser_leads={...await intake({}),status:'new',advertisingConsent:true};
check(lead.original.priority===0&&lead.original.format==='compact','no escalada de prioridad');
for(const invalid of [{photos:[{path:'private'}]},{photos:Array(6).fill({})},{logo:{path:'foreign'}}]){
  let failed=false;try{await intake(invalid)}catch{failed=true}check(failed,'rechazo de medios');
}
const body={id:'test',version:null,status:'new',submission};
check((await service.review({body})).status===400,'sin identidad');
const edited={...submission,headline:'Mensaje aprobado'};
const review=await service.review({user,body:{...body,submission:edited}});
check(review.confirmed&&lead.review.headline===edited.headline&&lead.original.headline===submission.headline,'original y revisión');
check((await service.review({user,body})).status===409,'revisión obsoleta');
const correction=await service.review({user,body:{...body,version:review.revision,status:'in_review',correction:'Confirmar horario'}});
check(correction.confirmed&&lead.correction==='Confirmar horario','corrección');
lead.trialCampaignId='test';
check((await service.review({user,body:{...body,status:'in_review',version:correction.revision}})).status===409,'evita doble aprobación');
const ad=rows.growth_campaigns={...model.publish(lead.review,'test'),status:'active',image:{approved:true,storagePath:'missing'}};
const edit=photos=>service.review({user,body:{...body,status:'active',submission:{...edited,photos}}},true);
check((await edit([{path:'missing'}])).status===400,'medio no recuperable');
check((await edit([{path:'other'}])).status===400,'otra campaña');
ad.image.storagePath='existing';
check((await edit([{path:'existing'}])).confirmed&&ad.image.storagePath==='existing','reutilización autorizada');
check(!JSON.stringify(ad).includes('gestion@')&&!JSON.stringify(audit).includes('Privado'),'privacidad');
check(audit.length===3,'auditoría solo de escrituras aceptadas');
console.log(count+' comprobaciones aisladas con dobles de almacenamiento y base de datos');
