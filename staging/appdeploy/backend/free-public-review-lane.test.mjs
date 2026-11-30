import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
import assert from 'node:assert/strict';
import {test} from 'node:test';

const source=await readFile(new URL('./free-public-sources.ts',import.meta.url),'utf8');
const policy=source.slice(
  source.indexOf('export function usePriorityReviewLane'),
  source.indexOf('function localDiscoverySource'),
);
const usePriority=new Function(
  stripTypeScriptTypes(policy.replace('export ',''))+'\nreturn usePriorityReviewLane;',
)();

test('a large recheck backlog leaves review time for new leads throughout the run',()=>{
  const recheck={url:'https://example.com/job/1'};
  let newReviews=0, rechecks=0;
  const sequence=[];
  for (let slot=0;slot<10;slot++) {
    if (usePriority(recheck,true,newReviews,rechecks,8)) {
      rechecks++;
      sequence.push('recheck');
    } else {
      newReviews++;
      sequence.push('new');
    }
  }
  assert.deepEqual(sequence.slice(0,4),['new','recheck','new','recheck']);
  assert.equal(newReviews,5);
  assert.equal(rechecks,5);
});

test('idle capacity and explicitly prioritized candidates remain usable',()=>{
  const regular={url:'https://example.com/job/1'};
  assert.equal(usePriority(undefined,true,0,0,8),false);
  assert.equal(usePriority(regular,false,0,2,2),true);
  assert.equal(usePriority(regular,true,3,2,2),false);
  assert.equal(usePriority({...regular,priority:true},true,0,0,2),true);
});
