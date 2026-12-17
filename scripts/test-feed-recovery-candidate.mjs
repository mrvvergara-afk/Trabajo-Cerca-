// Isolated patch-contract regression tests. No AppDeploy requests and no real records.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const script=fileURLToPath(new URL('./prepare-feed-recovery-candidate.mjs',import.meta.url));
const raw=readFileSync(script,'utf8');
const patches=JSON.parse(raw.slice(raw.indexOf('const patches=')+14,raw.indexOf(';\nconst [mode')));
const root=mkdtempSync(join(tmpdir(),'tc-patch-test-'));
let count=0;
function test(name,fn){fn();count++;console.log('PASS '+name);}
function exec(mode,version='1797451646316'){return spawnSync(process.execPath,[script,mode,root,version],{encoding:'utf8'});}
const paths=[...new Set(patches.map(p=>p.path))];
const fixture=p=>patches.filter(x=>x.path===p).map(x=>x.from).join('\n// fixture separator\n');
try {
 for(const p of paths){mkdirSync(join(root,p.split('/')[0]),{recursive:true});writeFileSync(join(root,p),fixture(p));}
 test('check does not modify any source',()=>{assert.equal(exec('--check').status,0);for(const p of paths)assert.equal(readFileSync(join(root,p),'utf8'),fixture(p));});
 test('reject wrong snapshot',()=>assert.notEqual(exec('--apply','wrong').status,0));
 test('reject changed source before any writes',()=>{
  const last=paths.at(-1);writeFileSync(join(root,last),'drift');assert.notEqual(exec('--apply').status,0);
  assert.equal(readFileSync(join(root,paths[0]),'utf8'),fixture(paths[0]));writeFileSync(join(root,last),fixture(last));
 });
 test('apply all replacements, including two edits to same file',()=>{
  assert.equal(exec('--apply').status,0);
  for(const p of patches)assert.ok(readFileSync(join(root,p.path),'utf8').includes(p.to));
 });
 test('reject reapplying the same candidate',()=>assert.notEqual(exec('--apply').status,0));
 const branch=patches.find(p=>p.path==='src/App.tsx'&&p.to.includes('const safe =')).to;
 const invoke=new Function('items','append','response','incoming','setCachedView','setItems','setNextCursor','setLoadError',branch);
 const job={id:'test-1',kind:'job_offer',verified:true,review:false,active:true};
 const run=(items,incoming,feedState='building_partial',append=false,totalsProvisional=true)=>{
  const out={};invoke(items,append,{data:{feedState,totalsProvisional}},incoming,
    v=>out.cached=v,v=>out.items=v,v=>out.cursor=v,v=>out.error=v);return out;
 };
 test('cold start shows unique verified active jobs only',()=>{
  const out=run([], [job,job,{...job,id:'inactive',active:false},{...job,id:'review',review:true},{...job,id:'bad id'},{...job,id:'private',kind:'worker_available'},{...job,id:'unverified',verified:false}]);
  assert.deepEqual(out.items,[job]);assert.equal(out.cached,true);assert.equal(out.cursor,null);
 });
 test('existing inventory is never replaced by degraded response',()=>{const out=run([job],[{...job,id:'other'}]);assert.equal(out.items,undefined);assert.equal(out.cached,true);});
 test('untrusted status, nonprovisional or append does not publish fallback',()=>{
  for(const out of [run([],[job],'other'),run([],[job],'building_partial',false,false),run([],[job],'building_partial',true)])assert.equal(out.items,undefined);
 });
 test('empty and rejected items do not create public records',()=>{assert.equal(run([],[]).items,undefined);assert.equal(run([],[{...job,review:true}]).items,undefined);});
 test('valid response clears old recovery message',()=>assert.match(patches.find(p=>p.to.includes('Clear the previous recovery banner')).to,/setLoadError\(''\)/));
 const backend=patches.find(p=>p.path==='backend/public-feed.ts').to;
 const select=new Function('leaves','PAGE_SIZE','confirmedTerritorialWithdrawal','let items=[]; for(const {leaf,ref} of leaves){'+backend+'} return items;');
 test('backend rejects corrupt pages and withdrawn public entries',()=>{
  const bad={leaf:{entries:[{key:'a',item:job}]},ref:{keys:['wrong']}};
  const good={leaf:{entries:[{key:'a',item:{...job,withdrawn:true}},{key:'b',item:{...job,id:'test-2'}}]},ref:{keys:['a','b']}};
  assert.deepEqual(select([bad,good],40,x=>x.withdrawn===true),[{...job,id:'test-2'}]);
 });
 // Execute the candidate request-coalescing helper itself, with SDK stub only.
 const helper=patches.find(p=>p.to.includes('const publicFeedRequests=new Map')).to
   .replace('new Map<string,ReturnType<typeof api.get>>()','new Map()')
   .replace('getPublicFeed(url:string):ReturnType<typeof api.get>','getPublicFeed(url)')
   .replace('function App() {','');
 let requests=0;
 const getPublicFeed=new Function('api',helper+';return getPublicFeed;')({get:(url)=>{requests++;return url==='reject'?Promise.reject(Error('network')):Promise.resolve({data:{url}});}});
 const a=getPublicFeed('one'),b=getPublicFeed('one'),c=getPublicFeed('two');
 test('identical in-flight reads coalesce without merging different queries',()=>{assert.equal(a,b);assert.notEqual(a,c);assert.equal(requests,2);});
 await Promise.all([a,b,c]);
 await getPublicFeed('one');
 test('completed reads are not cached',()=>assert.equal(requests,3));
 await assert.rejects(getPublicFeed('reject'));await assert.rejects(getPublicFeed('reject'));
 test('failed reads clear in-flight registry for retry',()=>assert.equal(requests,5));
 console.log('Synthetic patch contracts passed: '+count);
} finally {rmSync(root,{recursive:true,force:true});}
