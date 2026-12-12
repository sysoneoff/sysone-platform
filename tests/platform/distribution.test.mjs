import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pack} from '../../tools/platform/sign-package.mjs';
import {inspectDistribution,pemTrust} from '../../tools/platform/distribution-inspect.mjs';
import {validatePackage,verifiedDistribution,catalog} from '../../tools/platform/catalog.mjs';
import {assetTag,assetUrls,directSpec,checkShards,selectTarget} from '../../tools/platform/distribution.mjs';
test('per-product GitHub release targets, signed manifest and no package upload to backend',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'so-direct-'));
 try{
 const src=path.join(dir,'source'),out=path.join(dir,'out');await mkdir(src);await writeFile(path.join(src,'Game.exe'),Buffer.from('fixture only'));
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048}),{n,e}=publicKey.export({format:'jwk'});
 const config={zeroCost:true,packageKey:{modulus:Buffer.from(n,'base64url').toString('base64'),exponent:Buffer.from(e,'base64url').toString('base64')}};
 const distribution={provider:'github-releases',repositories:['sysoneoff/game-a','sysoneoff/mirror-a']};
 const envelope=await pack({product:'game-a',version:'1.0',runtime:'windows.exe/1',entry:'Game.exe',source:src,output:out,key:privateKey.export({type:'pkcs8',format:'pem'}),distribution});
 const {m,chunks,digest}=validatePackage(envelope,config),hash=[...chunks.keys()][0];
 assert.deepEqual(m.distribution,distribution);
 assert.equal(assetUrls(m,hash)[0],'https://github.com/sysoneoff/game-a/releases/download/'+assetTag(m.product,m.version,hash)+'/'+hash);
 assert.equal(assetUrls(m,hash).length,2);
 assert.throws(()=>directSpec({provider:'github-releases',repositories:['https://evil.test/abc']}));
 assert.throws(()=>validatePackage({...envelope,signature:Buffer.alloc(256).toString('base64')},config));
 assert.throws(()=>checkShards(new Map(Array.from({length:1001},(_,i)=>['a'+i.toString(16).padStart(63,'0'),1]))));
 const db={first:async()=>({id:'game-a',digest,revision:1,runtime:'windows.exe/1',version:'1.0',envelope:JSON.stringify(envelope)}),batch:async()=>[]};
 const base={db,config,user:{id:'owner',session:'session'},objects:new Proxy({},{get(){throw Error('binary storage used');}})};
 const registered=await catalog({...base,path:'owner/distribution',method:'POST',b:envelope});
 assert.equal(registered.digest,digest);
 const result=await catalog({...base,path:'distribution/game-a',method:'GET'});
 assert.equal(result.account,'owner');assert.equal(result.manifest,envelope.manifest);
 const row=await db.first();
 assert.equal(verifiedDistribution(row,config,'game-a',digest).digest,digest);
 for(const changed of [{version:'2.0'},{runtime:'web/1'}])assert.throws(()=>verifiedDistribution({...row,...changed},config,'game-a',digest));
 assert.throws(()=>verifiedDistribution(row,config,'another-game',digest),/invalid_distribution/);
 assert.throws(()=>verifiedDistribution(row,config,'game-a','0'.repeat(64)),/invalid_distribution/);
 const bad={...db,first:async()=>({...row,digest:'0'.repeat(64)})};
 await assert.rejects(()=>catalog({...base,db:bad,path:'distribution/game-a',method:'GET'}),/invalid_distribution/);
 const batches=[];
 const mock={...db,batch:async statements=>{batches.push(statements);return [];},first:async()=>({...row,version:'2.0'})};
 await assert.rejects(()=>catalog({...base,db:mock,path:'owner/catalog',method:'POST',b:{product:'game-a',base:1,state:'live',kind:'GAME',price:0,name:'Game',about:'',package:digest}}),/invalid_distribution/);
 // Both guards must run before validation. Neither may mutate a product or edition.
 assert.equal(batches.length,2);
 for(const [i,batch] of batches.entries()){
   assert.equal(batch.length,1);
   const [query,...bindings]=batch[0];
   assert.match(query,/^INSERT INTO so_guard\(ok\) SELECT 0 WHERE/);
   assert.doesNotMatch(query,/so_editions|INSERT INTO products/);
   assert.ok(bindings.includes(['catalog.write','catalog.publish'][i]));
 }
 await assert.rejects(()=>catalog({...base,path:'owner/catalog',method:'PUT',b:{}}),/method_not_allowed/);
 await assert.rejects(catalog({...base,user:null,path:'distribution/game-a',method:'GET'}),/login_required/);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('capacity policy selects shared or empty dedicated targets, never an occupied dedicated target',()=>{
 const policy={dedicatedAtBytes:8,targets:[{repository:'sysoneoff/shared',capacityBytes:10,usedBytes:5,products:1,dedicated:false},{repository:'sysoneoff/busy',capacityBytes:99,usedBytes:10,products:1,dedicated:true},{repository:'sysoneoff/empty',capacityBytes:30,usedBytes:0,products:0,dedicated:true}]};
 assert.equal(selectTarget(4,policy).repository,'sysoneoff/shared');
 assert.equal(selectTarget(9,policy).repository,'sysoneoff/empty');
 assert.equal(selectTarget(6,policy),null);
 assert.equal(selectTarget(31,policy),null);
});

test('read-only distribution preflight validates pinned signer, schema and exact local bytes',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'so-inspect-'));
 try{
  const src=path.join(dir,'src'),out=path.join(dir,'out');await mkdir(src);
  await writeFile(path.join(src,'Game.exe'),'fixture only');
  const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
  const pem=privateKey.export({type:'pkcs8',format:'pem'}),trust=pemTrust(pem);
  const distribution={provider:'github-releases',repositories:['sysoneoff/fixture-only']};
  await pack({product:'fixture-only',version:'1.0',runtime:'windows.exe/1',entry:'Game.exe',source:src,output:out,key:pem,distribution});
  const result=await inspectDistribution(out,trust);
  assert.equal(result.report.parts,1);assert.equal(result.report.bytes,12);
  const file=path.join(out,'objects',[...result.groups.values()][0].keys().next().value);
  const original=await readFile(file);
  await writeFile(file,Buffer.alloc(original.length,0));
  await assert.rejects(()=>inspectDistribution(out,trust),/Corrupt part/);
  await writeFile(file,original);
  const other=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({type:'pkcs8',format:'pem'});
  await assert.rejects(()=>inspectDistribution(out,pemTrust(other)),/signature_invalid/);
  await rm(file);
  await assert.rejects(()=>inspectDistribution(out,trust),/ENOENT/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
