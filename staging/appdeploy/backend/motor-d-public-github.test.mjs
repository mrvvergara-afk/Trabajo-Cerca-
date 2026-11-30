import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
import {test} from 'node:test';

const source=await readFile(new URL('./motor-d-auto-import.ts',import.meta.url),'utf8');
const loader=source.slice(source.indexOf('function createBatchLoader'),source.indexOf('async function recordStatus'));
const createLoader=new Function('fetch','REPO','PRODUCER_HEARTBEAT',
 stripTypeScriptTypes(loader)+'\nreturn createBatchLoader;');
const index='automation/motor_d_ready/index.json';
const batch='automation/motor_d_ready/20261130/motor-d-20261130-4010b1a17e5a2fc2d1.json';
const repo='mrvvergara-afk/Trabajo-Cerca-';
const heartbeat='automation/motor_d_discovery/producer_heartbeat.json';

function publicResponse(data){
 const bytes=Buffer.from(JSON.stringify(data));
 return Response.json({encoding:'base64',sha:'test-sha',size:bytes.length,content:bytes.toString('base64')});
}

test('uses the public repository after a 401 for the rest of the batch',async()=>{
 const calls=[];
 const read=createLoader(async (url,{headers})=>{
  calls.push({url,authorization:headers.authorization});
  return headers.authorization?new Response('Unauthorized',{status:401}):publicResponse({schema_version:1});
 },repo,heartbeat)('invalid-fixture');
 assert.equal((await read(index)).data.schema_version,1);
 assert.equal((await read(batch)).data.schema_version,1);
 assert.deepEqual(calls.map(call=>call.authorization),['Bearer invalid-fixture',undefined,undefined]);
 assert.equal(calls[2].url,'https://api.github.com/repos/'+repo+'/contents/'+batch+'?ref=main');
});

test('allows public reads without a credential and keeps the exact repository and path allowlist',async()=>{
 const calls=[];
 const read=createLoader(async (url,{headers})=>{
  assert.equal(headers.authorization,undefined);
  calls.push(url);
  return publicResponse({valid:true});
 },repo,heartbeat)();
 assert.equal((await read(heartbeat)).data.valid,true);
 await assert.rejects(read('automation/other.json'),/invalid_d_path/);
 assert.equal(calls.length,1);
});

test('keeps authenticated reads when valid and surfaces rate limits',async()=>{
 const tokens=[];
 const read=createLoader(async (_url,{headers})=>{
  tokens.push(headers.authorization);
  return tokens.length===1?publicResponse({schema_version:1}):new Response('',{status:429});
 },repo,heartbeat)('valid-fixture');
 assert.equal((await read(index)).data.schema_version,1);
 await assert.rejects(read(batch),/github_http_429/);
 assert.deepEqual(tokens,['Bearer valid-fixture','Bearer valid-fixture']);
});

test('rejects malformed public content after fallback',async()=>{
 const read=createLoader(async (_url,{headers})=>headers.authorization
  ?new Response('',{status:401})
  :Response.json({encoding:'base64',size:7,content:'e30=',sha:'test-sha'}),repo,heartbeat)('invalid-fixture');
 await assert.rejects(read(index),/github_size_mismatch/);
});
