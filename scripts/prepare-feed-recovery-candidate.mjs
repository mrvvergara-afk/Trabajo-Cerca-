// Candidate-only patch prepared from exact AppDeploy source snapshot 1797451646316.
// Never invokes deployment or accesses production data. Apply only to an exported, disposable source tree.
import {readFileSync,writeFileSync,realpathSync,existsSync} from 'node:fs';
import {resolve,relative,isAbsolute,sep} from 'node:path';
const patches=[
  {
    "path": "backend/public-feed.ts",
    "from": "    if(!leaf || !Array.isArray(leaf.entries))continue;\n    if(leaf.entries.length){items=leaf.entries.map(entry=>entry.item);break;}",
    "to": "    if(!leaf || !Array.isArray(leaf.entries) || !Array.isArray(ref.keys) || leaf.entries.length!==ref.keys.length || leaf.entries.length>PAGE_SIZE)continue;\n    if(leaf.entries.some((entry,index)=>!entry || entry.key!==ref.keys[index] || !entry.item))continue;\n    const approved=leaf.entries.map(entry=>entry.item).filter(item=>!confirmedTerritorialWithdrawal(item));\n    if(approved.length){items=approved;break;}"
  },
  {
    "path": "src/App.tsx",
    "from": "        if (items.length) setCachedView(false);\n        else setLoadError('El catálogo se está recuperando. No significa que no existan ofertas. Vuelve a intentar.');\n        return;",
    "to": "        if (items.length) {\n          setCachedView(true);\n        } else if (!append && response.data.totalsProvisional === true &&\n            ['building_partial','degraded_emergency_subset','degraded_last_good'].includes(response.data.feedState)) {\n          // Show only approved, active public jobs. Never persist a provisional inventory.\n          const safe = incoming.filter(item=>item && item.kind==='job_offer' &&\n            item.verified===true && item.review===false && item.active!==false &&\n            typeof item.id==='string' && /^[A-Za-z0-9_-]{1,128}$/.test(item.id));\n          const unique = [...new Map(safe.map(item=>[item.id,item])).values()];\n          if(unique.length) {\n            setItems(unique);\n            setNextCursor(null);\n            setCachedView(true);\n            setLoadError('Catálogo en sincronización. Solo se muestran ofertas verificadas recuperadas; el total aún no está confirmado.');\n          } else setLoadError('El catálogo se está recuperando. No significa que no existan ofertas. Vuelve a intentar.');\n        } else setLoadError('El catálogo se está recuperando. No significa que no existan ofertas. Vuelve a intentar.');\n        return;"
  },
  {
    "path": "src/App.tsx",
    "from": "      setFeedUpdatedAt(typeof response.data.updatedAt==='string'?response.data.updatedAt:null);\n      setFeedComplete(!refreshedCursor);",
    "to": "      // Clear the previous recovery banner only after a complete valid response.\n      setLoadError('');\n      setFeedUpdatedAt(typeof response.data.updatedAt==='string'?response.data.updatedAt:null);\n      setFeedComplete(!refreshedCursor);"
  },
  {
    "path": "src/App.tsx",
    "from": "function App() {",
    "to": "// Coalesce identical in-flight public catalogue reads only. Never cache results,\n // owner actions, sessions or private routes. Existing generation guards still reject obsolete responses.\nconst publicFeedRequests=new Map<string,ReturnType<typeof api.get>>();\nfunction getPublicFeed(url:string):ReturnType<typeof api.get>{\n  const inFlight=publicFeedRequests.get(url);\n  if(inFlight)return inFlight;\n  const pending=api.get(url).finally(()=>{if(publicFeedRequests.get(url)===pending)publicFeedRequests.delete(url);});\n  publicFeedRequests.set(url,pending);\n  return pending;\n}\nfunction App() {"
  },
  {
    "path": "src/App.tsx",
    "from": "response=await api.get('/api/listings?' + params.toString());",
    "to": "response=await getPublicFeed('/api/listings?' + params.toString());"
  },
  {
    "path": "src/App.tsx",
    "from": "async next=>(await api.get('/api/listings?cursor='+encodeURIComponent(next)+'&limit=40')).data,",
    "to": "async next=>(await getPublicFeed('/api/listings?cursor='+encodeURIComponent(next)+'&limit=40')).data,"
  },
  {
    "path": "src/App.tsx",
    "from": "async cursor=>(await api.get('/api/listings?cursor='+encodeURIComponent(cursor)+'&limit=40')).data,",
    "to": "async cursor=>(await getPublicFeed('/api/listings?cursor='+encodeURIComponent(cursor)+'&limit=40')).data,"
  }
];
const [mode,dir,version]=process.argv.slice(2);
if(!['--check','--apply'].includes(mode)||!dir||version!=='1797451646316')throw Error('Usage: node scripts/prepare-feed-recovery-candidate.mjs --check|--apply <exported-source-dir> 1797451646316');
const root=realpathSync(dir);
if(existsSync(resolve(root,'.git')))throw Error('Use a disposable exported source copy, not a Git working tree');
const byPath=new Map();
for(const p of patches) {
 const path=realpathSync(resolve(root,p.path));
 const rel=relative(root,path);
 if(rel.startsWith('..'+sep)||rel==='..'||isAbsolute(rel))throw Error('Path escapes export');
 const before=byPath.get(path) ?? readFileSync(path,'utf8');
 if(before.split(p.from).length!==2)throw Error('Source drift or already patched: '+p.path);
 byPath.set(path,before.replace(p.from,p.to));
}
if(mode==='--apply')for(const [path,after] of byPath)writeFileSync(path,after,'utf8');
console.log(JSON.stringify({mode,baseVersion:version,files:patches.map(p=>p.path),status:mode==='--apply'?'candidate_patch_applied_not_compiled':'exact_context_verified'},null,2));
