import test from 'node:test';
import assert from 'node:assert/strict';
import {capacity,r2Metrics,poolInput,SAVE_BUDGET} from '../../tools/platform/storage-manager.mjs';
test('storage metrics distinguish unknown and over-limit usage',()=>{
 assert.equal(capacity(null,100).status,'unknown');assert.equal(capacity(80,100).status,'warning');assert.equal(capacity(90,100).status,'critical');assert.equal(capacity(120,100).remaining,0);assert.equal(capacity(120,100).status,'full');assert.equal(r2Metrics({}),null);
 const stage={payloadSize:100,metadataSize:2,objects:1};const m=r2Metrics({standard:{published:stage,uploaded:stage},infrequentAccess:{published:stage,uploaded:stage}});assert.equal(m.standard.bytes,204);assert.equal(m.standard.objects,2);
});
test('save pool validation rejects invalid bucket and budget',()=>{
 const b={pool:'main',bucket:'sysone-saves',capacityBytes:1048576,enabled:true,base:0};assert.equal(poolInput(b).capacity,1048576);
 for(const patch of [{bucket:'https://evil.invalid'},{capacityBytes:SAVE_BUDGET+1},{enabled:1}])assert.throws(()=>poolInput({...b,...patch}));
});
