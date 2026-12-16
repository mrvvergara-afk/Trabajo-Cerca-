// Fail-closed release evidence validator. Checks metric claims and local artifact hashes; never authorizes deployment.
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, resolve, relative, sep, isAbsolute } from 'node:path';

// An operator-supplied JSON is not a trusted release attestation.
// Hashes establish byte integrity only, never the truth of measured claims.
function provenanceFailures(e, evidencePath) {
  const failures=[];
  const sha256=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
  const provenance=e?.provenance;
  if(provenance?.synthetic!==false) failures.push('Evidence must explicitly be non-synthetic');
  if(!Number.isSafeInteger(provenance?.runId)||provenance.runId<=0) failures.push('Missing CI run ID');
  if(!Number.isSafeInteger(provenance?.runAttempt)||provenance.runAttempt<=0) failures.push('Missing CI run attempt');
  if(!sha256(provenance?.sourceSha256)) failures.push('Missing source snapshot SHA-256');
  const timestamp=Date.parse(provenance?.executedAt||'');
  if(!Number.isFinite(timestamp)||timestamp>Date.now()+300000) failures.push('Invalid execution timestamp');
  try {
    const u=new URL(provenance?.isolatedUrl);
    if(u.protocol!=='https:'||u.username||u.password||u.hostname==='trabajo-cerca-laboratorio-3ojgro.v2.appdeploy.ai'||u.hostname==='api-v2.appdeploy.ai') failures.push('Isolated environment identity not acceptable');
  } catch { failures.push('Missing isolated environment URL'); }
  const root=realpathSync(dirname(resolve(evidencePath)));
  for(const key of ['bundle','mobile','load','integrity','rollback','security']){
    const entry=e?.[key];
    if(entry?.synthetic!==false||typeof entry?.command!=='string'||!entry.command.trim()||!sha256(entry?.sha256)) {
      failures.push(key+': missing non-synthetic provenance, command or SHA-256');continue;
    }
    try {
      if(typeof entry.artifact!=='string'||!entry.artifact||isAbsolute(entry.artifact)) throw Error('relative artifact required');
      const file=realpathSync(resolve(root,entry.artifact));
      const rel=relative(root,file);
      if(!rel||rel==='..'||rel.startsWith('..'+sep)||isAbsolute(rel))throw Error('artifact outside evidence directory');
      const stat=statSync(file);
      if(!stat.isFile()||stat.size<1||stat.size>64*1024*1024)throw Error('invalid artifact size');
      if(createHash('sha256').update(readFileSync(file)).digest('hex')!==entry.sha256)throw Error('artifact digest mismatch');
    }catch(error){failures.push(key+': '+error.message);}
  }
  return failures;
}

function validateRelease(e){
 const failures=[];
 const check=(ok,msg)=>{if(!ok)failures.push(msg)};
 const num=(x)=>typeof x==="number"&&Number.isFinite(x)&&x>=0;
 const sha=(x)=>typeof x==="string"&&/^[a-f0-9]{40}$/i.test(x);
 const id=(x)=>typeof x==="string"&&x.trim().length>0;
 const candidate=e?.candidate;
 check(sha(candidate?.commit),"Identidad: commit SHA completo obligatorio");
 check(id(candidate?.deployment),"Identidad: versión exacta de despliegue candidata obligatoria");
 const same=(x)=>sha(candidate?.commit)&&x?.commit===candidate.commit&&id(candidate?.deployment)&&x?.deployment===candidate.deployment;
 for(const key of ["bundle","mobile","load","integrity","rollback","security"]){check(same(e?.[key]),key+": evidencia ausente o de otra versión");check(id(e?.[key]?.artifact),key+": falta referencia a evidencia verificable");}
 const b=e?.bundle;
 check(num(b?.initialJsGzipBytes)&&b.initialJsGzipBytes>0&&b.initialJsGzipBytes<150000,"Bundle inicial JS >= 150 KB gzip o no medido");
 check(b?.adminInPublicGraph===false,"Bundle administrativo accesible desde grafo inicial público o no comprobado");
 const m=e?.mobile;
 check(m?.coldCache===true&&m?.networkProfile==="mobile-4g-throttled","Medición móvil sin caché fría y perfil 4G obligatorio");
 check(Number.isInteger(m?.samples)&&m.samples>=20,"Mínimo 20 mediciones móviles");
 check(num(m?.p95FirstOfferMs)&&m.p95FirstOfferMs<1500,"Primera oferta visible p95 >= 1.5s o sin medición");
 check(m?.unexpectedEmpty===0&&m?.errors===0,"Pantallas vacías inesperadas o errores móviles");
 const l=e?.load;
 check(l?.environment==="isolated"&&l?.readOnly===true,"Carga únicamente en entorno aislado y de lectura");
 check(Number.isInteger(l?.minConcurrent)&&l.minConcurrent>=100,"Menos de 100 usuarios concurrentes sostenidos");
 check(num(l?.sustainedSeconds)&&l.sustainedSeconds>=300,"Carga sostenida inferior a 300s");
 check(Number.isInteger(l?.requests)&&l.requests>=100&&l?.errors===0&&l?.timeouts===0&&l?.unexpectedEmpty===0,"Carga con errores, timeouts, catálogos vacíos inesperados o sin solicitudes");
 const i=e?.integrity;
 check(i?.sameSnapshot===true&&i?.missingIds===0&&i?.unexpectedIds===0&&i?.duplicateIds===0&&i?.notificationDuplicates===0,"Diferencia de catálogo, duplicados o notificaciones repetidas");
 const communes=["Angol","Collipulli","Ercilla","Lumaco","Los Sauces","Purén","Renaico","Traiguén","Victoria","Mulchén","Negrete","Nacimiento"];
 check(Array.isArray(i?.communesChecked)&&communes.every(x=>i.communesChecked.includes(x)),"No se verificaron las 12 comunas");
 check(i?.degradedRetainsLastGood===true&&i?.originalPublicationDatePreserved===true,"No se acreditó conservación del catálogo válido y fecha original");
 check(e?.rollback?.restoreRehearsed===true&&id(e?.rollback?.previousDeployment)&&e.rollback.previousDeployment!==candidate?.deployment,"Reversión no ensayada o versión anterior no identificada");
 check(e?.security?.adminAuthorizationTested===true&&e?.security?.noPublicWrites===true&&e?.security?.criticalFindings===0,"Seguridad no comprobada o hallazgos críticos");
 return {decision:failures.length?"NO-GO":"GO",failures};
}
export { validateRelease };
const fixture = {
  "candidate": {
    "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "deployment": "candidate-1",
    "artifact": "fixture-only"
  },
  "bundle": {
    "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "deployment": "candidate-1",
    "artifact": "fixture-only",
    "initialJsGzipBytes": 149999,
    "adminInPublicGraph": false
  },
  "mobile": {
    "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "deployment": "candidate-1",
    "artifact": "fixture-only",
    "coldCache": true,
    "networkProfile": "mobile-4g-throttled",
    "samples": 20,
    "p95FirstOfferMs": 1499,
    "unexpectedEmpty": 0,
    "errors": 0
  },
  "load": {
    "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "deployment": "candidate-1",
    "artifact": "fixture-only",
    "environment": "isolated",
    "readOnly": true,
    "minConcurrent": 100,
    "sustainedSeconds": 300,
    "requests": 1000,
    "errors": 0,
    "timeouts": 0,
    "unexpectedEmpty": 0
  },
  "integrity": {
    "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "deployment": "candidate-1",
    "artifact": "fixture-only",
    "sameSnapshot": true,
    "missingIds": 0,
    "unexpectedIds": 0,
    "duplicateIds": 0,
    "notificationDuplicates": 0,
    "communesChecked": [
      "Angol",
      "Collipulli",
      "Ercilla",
      "Lumaco",
      "Los Sauces",
      "Purén",
      "Renaico",
      "Traiguén",
      "Victoria",
      "Mulchén",
      "Negrete",
      "Nacimiento"
    ],
    "degradedRetainsLastGood": true,
    "originalPublicationDatePreserved": true
  },
  "rollback": {
    "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "deployment": "candidate-1",
    "artifact": "fixture-only",
    "restoreRehearsed": true,
    "previousDeployment": "prior"
  },
  "security": {
    "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "deployment": "candidate-1",
    "artifact": "fixture-only",
    "adminAuthorizationTested": true,
    "noPublicWrites": true,
    "criticalFindings": 0
  }
};
if (process.argv[2] === '--self-test') {
  const cases = [
  [
    "valid synthetic",
    {
      "candidate": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only"
      },
      "bundle": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "initialJsGzipBytes": 149999,
        "adminInPublicGraph": false
      },
      "mobile": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "coldCache": true,
        "networkProfile": "mobile-4g-throttled",
        "samples": 20,
        "p95FirstOfferMs": 1499,
        "unexpectedEmpty": 0,
        "errors": 0
      },
      "load": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "environment": "isolated",
        "readOnly": true,
        "minConcurrent": 100,
        "sustainedSeconds": 300,
        "requests": 1000,
        "errors": 0,
        "timeouts": 0,
        "unexpectedEmpty": 0
      },
      "integrity": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "sameSnapshot": true,
        "missingIds": 0,
        "unexpectedIds": 0,
        "duplicateIds": 0,
        "notificationDuplicates": 0,
        "communesChecked": [
          "Angol",
          "Collipulli",
          "Ercilla",
          "Lumaco",
          "Los Sauces",
          "Purén",
          "Renaico",
          "Traiguén",
          "Victoria",
          "Mulchén",
          "Negrete",
          "Nacimiento"
        ],
        "degradedRetainsLastGood": true,
        "originalPublicationDatePreserved": true
      },
      "rollback": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "restoreRehearsed": true,
        "previousDeployment": "prior"
      },
      "security": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "adminAuthorizationTested": true,
        "noPublicWrites": true,
        "criticalFindings": 0
      }
    },
    "GO"
  ],
  [
    "missing",
    {},
    "NO-GO"
  ],
  [
    "bundle boundary",
    {
      "candidate": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only"
      },
      "bundle": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "initialJsGzipBytes": 150000,
        "adminInPublicGraph": false
      },
      "mobile": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "coldCache": true,
        "networkProfile": "mobile-4g-throttled",
        "samples": 20,
        "p95FirstOfferMs": 1499,
        "unexpectedEmpty": 0,
        "errors": 0
      },
      "load": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "environment": "isolated",
        "readOnly": true,
        "minConcurrent": 100,
        "sustainedSeconds": 300,
        "requests": 1000,
        "errors": 0,
        "timeouts": 0,
        "unexpectedEmpty": 0
      },
      "integrity": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "sameSnapshot": true,
        "missingIds": 0,
        "unexpectedIds": 0,
        "duplicateIds": 0,
        "notificationDuplicates": 0,
        "communesChecked": [
          "Angol",
          "Collipulli",
          "Ercilla",
          "Lumaco",
          "Los Sauces",
          "Purén",
          "Renaico",
          "Traiguén",
          "Victoria",
          "Mulchén",
          "Negrete",
          "Nacimiento"
        ],
        "degradedRetainsLastGood": true,
        "originalPublicationDatePreserved": true
      },
      "rollback": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "restoreRehearsed": true,
        "previousDeployment": "prior"
      },
      "security": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "adminAuthorizationTested": true,
        "noPublicWrites": true,
        "criticalFindings": 0
      }
    },
    "NO-GO"
  ],
  [
    "mobile boundary",
    {
      "candidate": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only"
      },
      "bundle": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "initialJsGzipBytes": 149999,
        "adminInPublicGraph": false
      },
      "mobile": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "coldCache": true,
        "networkProfile": "mobile-4g-throttled",
        "samples": 20,
        "p95FirstOfferMs": 1500,
        "unexpectedEmpty": 0,
        "errors": 0
      },
      "load": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "environment": "isolated",
        "readOnly": true,
        "minConcurrent": 100,
        "sustainedSeconds": 300,
        "requests": 1000,
        "errors": 0,
        "timeouts": 0,
        "unexpectedEmpty": 0
      },
      "integrity": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "sameSnapshot": true,
        "missingIds": 0,
        "unexpectedIds": 0,
        "duplicateIds": 0,
        "notificationDuplicates": 0,
        "communesChecked": [
          "Angol",
          "Collipulli",
          "Ercilla",
          "Lumaco",
          "Los Sauces",
          "Purén",
          "Renaico",
          "Traiguén",
          "Victoria",
          "Mulchén",
          "Negrete",
          "Nacimiento"
        ],
        "degradedRetainsLastGood": true,
        "originalPublicationDatePreserved": true
      },
      "rollback": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "restoreRehearsed": true,
        "previousDeployment": "prior"
      },
      "security": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "adminAuthorizationTested": true,
        "noPublicWrites": true,
        "criticalFindings": 0
      }
    },
    "NO-GO"
  ],
  [
    "concurrency",
    {
      "candidate": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only"
      },
      "bundle": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "initialJsGzipBytes": 149999,
        "adminInPublicGraph": false
      },
      "mobile": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "coldCache": true,
        "networkProfile": "mobile-4g-throttled",
        "samples": 20,
        "p95FirstOfferMs": 1499,
        "unexpectedEmpty": 0,
        "errors": 0
      },
      "load": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "environment": "isolated",
        "readOnly": true,
        "minConcurrent": 99,
        "sustainedSeconds": 300,
        "requests": 1000,
        "errors": 0,
        "timeouts": 0,
        "unexpectedEmpty": 0
      },
      "integrity": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "sameSnapshot": true,
        "missingIds": 0,
        "unexpectedIds": 0,
        "duplicateIds": 0,
        "notificationDuplicates": 0,
        "communesChecked": [
          "Angol",
          "Collipulli",
          "Ercilla",
          "Lumaco",
          "Los Sauces",
          "Purén",
          "Renaico",
          "Traiguén",
          "Victoria",
          "Mulchén",
          "Negrete",
          "Nacimiento"
        ],
        "degradedRetainsLastGood": true,
        "originalPublicationDatePreserved": true
      },
      "rollback": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "restoreRehearsed": true,
        "previousDeployment": "prior"
      },
      "security": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "adminAuthorizationTested": true,
        "noPublicWrites": true,
        "criticalFindings": 0
      }
    },
    "NO-GO"
  ],
  [
    "production load",
    {
      "candidate": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only"
      },
      "bundle": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "initialJsGzipBytes": 149999,
        "adminInPublicGraph": false
      },
      "mobile": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "coldCache": true,
        "networkProfile": "mobile-4g-throttled",
        "samples": 20,
        "p95FirstOfferMs": 1499,
        "unexpectedEmpty": 0,
        "errors": 0
      },
      "load": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "environment": "production",
        "readOnly": true,
        "minConcurrent": 100,
        "sustainedSeconds": 300,
        "requests": 1000,
        "errors": 0,
        "timeouts": 0,
        "unexpectedEmpty": 0
      },
      "integrity": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "sameSnapshot": true,
        "missingIds": 0,
        "unexpectedIds": 0,
        "duplicateIds": 0,
        "notificationDuplicates": 0,
        "communesChecked": [
          "Angol",
          "Collipulli",
          "Ercilla",
          "Lumaco",
          "Los Sauces",
          "Purén",
          "Renaico",
          "Traiguén",
          "Victoria",
          "Mulchén",
          "Negrete",
          "Nacimiento"
        ],
        "degradedRetainsLastGood": true,
        "originalPublicationDatePreserved": true
      },
      "rollback": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "restoreRehearsed": true,
        "previousDeployment": "prior"
      },
      "security": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "adminAuthorizationTested": true,
        "noPublicWrites": true,
        "criticalFindings": 0
      }
    },
    "NO-GO"
  ],
  [
    "stale artifact",
    {
      "candidate": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only"
      },
      "bundle": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "old",
        "artifact": "fixture-only",
        "initialJsGzipBytes": 149999,
        "adminInPublicGraph": false
      },
      "mobile": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "coldCache": true,
        "networkProfile": "mobile-4g-throttled",
        "samples": 20,
        "p95FirstOfferMs": 1499,
        "unexpectedEmpty": 0,
        "errors": 0
      },
      "load": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "environment": "isolated",
        "readOnly": true,
        "minConcurrent": 100,
        "sustainedSeconds": 300,
        "requests": 1000,
        "errors": 0,
        "timeouts": 0,
        "unexpectedEmpty": 0
      },
      "integrity": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "sameSnapshot": true,
        "missingIds": 0,
        "unexpectedIds": 0,
        "duplicateIds": 0,
        "notificationDuplicates": 0,
        "communesChecked": [
          "Angol",
          "Collipulli",
          "Ercilla",
          "Lumaco",
          "Los Sauces",
          "Purén",
          "Renaico",
          "Traiguén",
          "Victoria",
          "Mulchén",
          "Negrete",
          "Nacimiento"
        ],
        "degradedRetainsLastGood": true,
        "originalPublicationDatePreserved": true
      },
      "rollback": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "restoreRehearsed": true,
        "previousDeployment": "prior"
      },
      "security": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "adminAuthorizationTested": true,
        "noPublicWrites": true,
        "criticalFindings": 0
      }
    },
    "NO-GO"
  ],
  [
    "empty feed",
    {
      "candidate": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only"
      },
      "bundle": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "initialJsGzipBytes": 149999,
        "adminInPublicGraph": false
      },
      "mobile": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "coldCache": true,
        "networkProfile": "mobile-4g-throttled",
        "samples": 20,
        "p95FirstOfferMs": 1499,
        "unexpectedEmpty": 0,
        "errors": 0
      },
      "load": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "environment": "isolated",
        "readOnly": true,
        "minConcurrent": 100,
        "sustainedSeconds": 300,
        "requests": 1000,
        "errors": 0,
        "timeouts": 0,
        "unexpectedEmpty": 1
      },
      "integrity": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "sameSnapshot": true,
        "missingIds": 0,
        "unexpectedIds": 0,
        "duplicateIds": 0,
        "notificationDuplicates": 0,
        "communesChecked": [
          "Angol",
          "Collipulli",
          "Ercilla",
          "Lumaco",
          "Los Sauces",
          "Purén",
          "Renaico",
          "Traiguén",
          "Victoria",
          "Mulchén",
          "Negrete",
          "Nacimiento"
        ],
        "degradedRetainsLastGood": true,
        "originalPublicationDatePreserved": true
      },
      "rollback": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "restoreRehearsed": true,
        "previousDeployment": "prior"
      },
      "security": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "adminAuthorizationTested": true,
        "noPublicWrites": true,
        "criticalFindings": 0
      }
    },
    "NO-GO"
  ],
  [
    "missing commune",
    {
      "candidate": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only"
      },
      "bundle": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "initialJsGzipBytes": 149999,
        "adminInPublicGraph": false
      },
      "mobile": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "coldCache": true,
        "networkProfile": "mobile-4g-throttled",
        "samples": 20,
        "p95FirstOfferMs": 1499,
        "unexpectedEmpty": 0,
        "errors": 0
      },
      "load": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "environment": "isolated",
        "readOnly": true,
        "minConcurrent": 100,
        "sustainedSeconds": 300,
        "requests": 1000,
        "errors": 0,
        "timeouts": 0,
        "unexpectedEmpty": 0
      },
      "integrity": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "sameSnapshot": true,
        "missingIds": 0,
        "unexpectedIds": 0,
        "duplicateIds": 0,
        "notificationDuplicates": 0,
        "communesChecked": [
          "Angol"
        ],
        "degradedRetainsLastGood": true,
        "originalPublicationDatePreserved": true
      },
      "rollback": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "restoreRehearsed": true,
        "previousDeployment": "prior"
      },
      "security": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "adminAuthorizationTested": true,
        "noPublicWrites": true,
        "criticalFindings": 0
      }
    },
    "NO-GO"
  ],
  [
    "rollback",
    {
      "candidate": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only"
      },
      "bundle": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "initialJsGzipBytes": 149999,
        "adminInPublicGraph": false
      },
      "mobile": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "coldCache": true,
        "networkProfile": "mobile-4g-throttled",
        "samples": 20,
        "p95FirstOfferMs": 1499,
        "unexpectedEmpty": 0,
        "errors": 0
      },
      "load": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "environment": "isolated",
        "readOnly": true,
        "minConcurrent": 100,
        "sustainedSeconds": 300,
        "requests": 1000,
        "errors": 0,
        "timeouts": 0,
        "unexpectedEmpty": 0
      },
      "integrity": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "sameSnapshot": true,
        "missingIds": 0,
        "unexpectedIds": 0,
        "duplicateIds": 0,
        "notificationDuplicates": 0,
        "communesChecked": [
          "Angol",
          "Collipulli",
          "Ercilla",
          "Lumaco",
          "Los Sauces",
          "Purén",
          "Renaico",
          "Traiguén",
          "Victoria",
          "Mulchén",
          "Negrete",
          "Nacimiento"
        ],
        "degradedRetainsLastGood": true,
        "originalPublicationDatePreserved": true
      },
      "rollback": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "restoreRehearsed": false,
        "previousDeployment": "prior"
      },
      "security": {
        "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "deployment": "candidate-1",
        "artifact": "fixture-only",
        "adminAuthorizationTested": true,
        "noPublicWrites": true,
        "criticalFindings": 0
      }
    },
    "NO-GO"
  ]
];
  for (const [name, input, expected] of cases) {
    if (validateRelease(input).decision !== expected) throw Error(name);
  }
  console.log('Synthetic tests passed: ' + cases.length);
} else {
  let result;
  try {
    const path=process.argv[2];
    if(!path)throw Error('Evidence file required');
    const evidence=JSON.parse(readFileSync(path,'utf8'));
    const metrics=validateRelease(evidence);
    const provenance=provenanceFailures(evidence,path);
    result={decision:'NO-GO',metricsDecision:metrics.decision==='GO'?'METRICS_PASS':'METRICS_FAIL',
      artifactIntegrity:provenance.length===0?'HASHES_MATCH':'NOT_VERIFIED',
      failures:[...metrics.failures,...provenance,'Trusted measurement pipeline and independent release approval not connected; local JSON can never authorize release']};
  }
  catch (error) { result = {decision:'NO-GO', failures:[String(error)]}; }
  console.log(JSON.stringify(result,null,2)); process.exitCode = result.decision === 'GO' ? 0 : 1;
}
