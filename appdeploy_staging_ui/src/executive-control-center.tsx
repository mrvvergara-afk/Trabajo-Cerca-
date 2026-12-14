import {CoreMetrics} from './core-v2-metrics';
const readCoreMetrics=async (path:string)=>(await api.get(path)).data;
import {useEffect,useState} from 'react';
import {api} from '@appdeploy/client';
import {cityCounts,executiveKpis,knownCount,type AdminSnapshot,type Telemetry} from './executive-metrics';
import {ActivityChart,SourceDonut,TerritoryBars,EnginesTable,ExecutiveStatusBar} from './executive-charts';
import './executive-control-center.css';

type TerritoryResult={
 readOnly?:boolean;checkedAt?:string;feedComplete?:boolean;
 sourceAuditComplete?:boolean;communes?:unknown[];
};
function isRecord(value:unknown):value is Record<string,unknown>{
 return value!==null&&typeof value==='object'&&!Array.isArray(value);
}
function isTelemetry(value:unknown):value is Telemetry {
 const r=isRecord(value)?value:{};
 return r.schemaVersion===1&&r.readOnly===true&&Array.isArray(r.engines)&&
   isRecord(r.rollup)&&Array.isArray(r.history);
}
function timeText(value:unknown):string {
 if(typeof value!=='string'||!Number.isFinite(Date.parse(value)))return 'Sin datos';
 return new Date(value).toLocaleString('es-CL',{dateStyle:'short',timeStyle:'short'});
}
export function ExecutiveControlCenter({summary}:{summary?:AdminSnapshot}){
 const [territory,setTerritory]=useState<TerritoryResult|null>(null);
 const [telemetry,setTelemetry]=useState<Telemetry|null>(null);
 const [refresh,setRefresh]=useState(0);
 const [loading,setLoading]=useState(true);
 const [failures,setFailures]=useState<string[]>([]);
 useEffect(()=>{
  let active=true;setLoading(true);
  const urls=['/api/admin/territorial-coverage','/api/admin/ops-telemetry'];
  void Promise.allSettled(urls.map(url=>api.get(url))).then(results=>{
    if(!active)return;
    const problems:string[]=[];
    const first=results[0],second=results[1];
    if(first.status==='fulfilled'&&isRecord(first.value.data)){
      setTerritory(first.value.data as TerritoryResult);
    }else{setTerritory(null);problems.push('cobertura por comuna');}
    if(second.status==='fulfilled'&&isTelemetry(second.value.data)){
      setTelemetry(second.value.data);
    }else{setTelemetry(null);problems.push('telemetría de motores');}
    setFailures(problems);setLoading(false);
  });
  return()=>{active=false;};
 },[refresh]);
 const cards=executiveKpis(summary,telemetry);
 const cities=cityCounts(territory);
 return <section className='tcExecCenter' aria-label='Centro de Control de Trabajo Cerca'>
   <CoreMetrics view="Ejecutivo" load={readCoreMetrics}/>
   <details><summary>Consultar indicadores V1 por separado</summary>
   <header className='tcExecHero'>
     <div className='tcExecHeroTitle'>
      <span className='tcExecEyebrow'>INDICADORES ANTERIORES · METODOLOGÍA V1</span>
      <h3>Centro de Control</h3>
      <p>Rastreo, publicaciones y publicidad local, con cifras verificables y trazabilidad.</p>
     </div>
     <div className='tcExecHeroActions'>
      <small>Datos actualizados: {timeText(telemetry?.generatedAt||territory?.checkedAt)}</small>
      <button type='button' onClick={()=>setRefresh(n=>n+1)} disabled={loading}>
       {loading?'Actualizando…':'Actualizar tablero'}
      </button>
     </div>
   </header>
   <div className='tcExecKpis'>
    {cards.map(card=><article key={card.key} className='tcExecKpi' data-accent={card.accent}>
      <span className='tcExecKpiTitle'>{card.label}</span>
      <strong className='tcExecKpiValue'>{card.value}</strong>
      <small>{card.note}</small>
    </article>)}
   </div>
   {failures.length>0&&<p className='tcExecNotice' role='status'>
      Los siguientes informes no respondieron: {failures.join(', ')}. Sus valores aparecen como «Sin datos».
   </p>}
   <ExecutiveStatusBar telemetry={telemetry}/>
   <div className='tcBIChartsTop'>
     <ActivityChart history={telemetry?.history} complete={telemetry?.historyComplete}/>
     <SourceDonut engines={telemetry?.engines}/>
   </div>
   <div className='tcBIChartsBottom'>
     <TerritoryBars cities={cities} feedComplete={territory?.feedComplete}/>
     <div className='tcBIChartCard tcBIManagement'>
      <header className='tcBIChartHead'><div><h4>Control territorial</h4>
       <p>Cobertura de las 12 comunas y estado del proceso.</p></div></header>
      <dl>
       <div><dt>Comunas principales</dt><dd>12</dd></div>
       <div><dt>Catálogo público</dt><dd>{territory?.feedComplete===true?'Completo':
         territory?.feedComplete===false?'Parcial':'Sin datos'}</dd></div>
       <div><dt>Auditoría de fuentes</dt><dd>{territory?.sourceAuditComplete===true?'Consulta completa':
         territory?.sourceAuditComplete===false?'Consulta parcial':'Sin datos'}</dd></div>
       <div><dt>Última revisión territorial</dt><dd>{timeText(territory?.checkedAt)}</dd></div>
      </dl>
      <details className='tcBICityDetails'>
       <summary>Ver cobertura detallada por comuna</summary>
       <div className='tcBITableWrap'><table>
        <thead><tr><th>Comuna</th><th>Ofertas visibles</th><th>Fuentes revisadas</th>
          <th>Fuentes previstas</th><th>Fallidas</th></tr></thead>
        <tbody>{cities.map(r=><tr key={r.city}><th scope='row'>{r.city}</th>
         <td>{r.visible}</td><td>{r.audited}</td><td>{r.expected}</td><td>{r.failed}</td></tr>)}</tbody>
       </table></div>
      </details>
      <p className='tcExecCaution'>«Revisadas» son fuentes con registro de auditoría,
       no necesariamente lecturas útiles ni empleos encontrados.</p>
     </div>
   </div>
   <EnginesTable telemetry={telemetry}/>
   <footer className='tcExecFooter'>
     <strong>Lectura responsable:</strong> el total visible procede del catálogo; las cifras de cada motor
     corresponden a sus ejecuciones y no deben sumarse como nuevas ofertas publicadas. Los datos faltantes
     permanecen explícitos. Panel privado, de solo lectura y sin información personal.
   </footer>
   </details>
 </section>;
}
