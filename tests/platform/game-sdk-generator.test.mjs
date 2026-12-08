import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {buildConfig,renderConfig,generateKit} from '../../tools/platform/game-sdk-generator.mjs';
const eos={product:'game-a',mode:'both',provider:'eos',protocol:'1.0',maxPlayers:6,eosOwnership:'sysone',eosProductId:'product-eos1',sandboxId:'sandbox-eos1',deploymentId:'deploy-eos1',clientId:'client-eos1'};
const custom={product:'game-b',mode:'multiplayer',provider:'custom',protocol:'2',maxPlayers:4};
const solo={product:'game-c',mode:'singleplayer',provider:'none'};
test('individual build config is strict and provider specific, never carries secrets or activation state',()=>{
 for(const c of [eos,custom,solo,{...eos,eosOwnership:'external'}])assert.deepEqual(buildConfig(c),c);
 for(const bad of [{...eos,clientSecret:'secret'},{...eos,enabled:true},{...eos,revision:1},{...eos,product:'../game'},{...eos,protocol:'x"\nprint(1)'},{...eos,maxPlayers:65},{...eos,mode:'singleplayer'},{...custom,clientId:'other-id'},{...solo,protocol:'1'}])assert.throws(()=>buildConfig(bad));
 assert.match(renderConfig(solo),/HAS_MULTIPLAYER := false/);
 assert.match(renderConfig(eos),/HAS_MULTIPLAYER := true/);
 assert.doesNotMatch(renderConfig(custom),/eosProductId|clientId/);
});
test('generator creates deterministic isolated kits with verified inventory and never overwrites',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'sysone-kit-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const a=path.join(dir,'a'),b=path.join(dir,'b'),c=path.join(dir,'c');
 const first=await generateKit(eos,a),second=await generateKit(eos,b),other=await generateKit(custom,c);
 assert.deepEqual(first,second);assert.equal(first.files.length,10);assert.equal(first.publicationApproved,false);
 assert.equal(other.product,'game-b');
 for(const f of first.files){
  const data=await readFile(path.join(a,f.path));
  assert.equal(data.length,f.bytes);assert.equal(createHash('sha256').update(data).digest('hex'),f.sha256);
 }
 assert.deepEqual(JSON.parse(await readFile(path.join(a,'build-config.json'),'utf8')),eos);
 assert.deepEqual(JSON.parse(await readFile(path.join(c,'build-config.json'),'utf8')),custom);
 assert.equal((await readdir(a)).includes('project.godot'),false);
 await assert.rejects(()=>generateKit(custom,a),e=>e.code==='EEXIST');
 assert.deepEqual(JSON.parse(await readFile(path.join(a,'build-config.json'),'utf8')),eos);
});
