import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {directSpec,assetUrls} from '../../tools/platform/distribution.mjs';
import {pack} from '../../tools/platform/sign-package.mjs';
import {inspectDistribution,pemTrust} from '../../tools/platform/distribution-inspect.mjs';
import {validatePackage} from '../../tools/platform/catalog.mjs';
test('HTTPS targets are canonical dedicated origins with derived immutable chunk paths',()=>{
 const distribution={provider:'https-objects',origins:['https://game.example.com','https://mirror.example.com']};
 assert.deepEqual(directSpec(distribution),distribution);
 const digest='a'.repeat(64);
 assert.deepEqual(assetUrls({product:'game',version:'1.0',distribution},digest),distribution.origins.map(x=>x+'/objects/'+digest));
 for(const bad of ['http://game.example.com','https://GAME.example.com','https://game.example.com/','https://game.example.com:443','https://a@game.example.com','https://127.0.0.1','https://[::1]','https://game.local','https://game.example.com?x=1','https://game.example.com#x','https://game.example.com/path','https://sysone.top','https://www.sysone.top','https://sysone-launcher-staging.sysoneoff.workers.dev','https://github.com','https://a..example.com','https://-a.example.com'])assert.throws(()=>directSpec({provider:'https-objects',origins:[bad]}),bad);
 assert.throws(()=>directSpec({provider:'https-objects',origins:[distribution.origins[0],distribution.origins[0]]}));
 assert.throws(()=>directSpec({...distribution,repositories:['owner/repo']}));
 assert.throws(()=>assetUrls({product:'game',version:'1.0',distribution},'../secret'));
});
test('signed HTTPS package is locally inspectable but rejected by existing backend',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'sysone-https-'));
 try{
  const source=path.join(dir,'src'),output=path.join(dir,'out');await mkdir(source);
  await writeFile(path.join(source,'Game.exe'),'fixture only');
  const key=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({type:'pkcs8',format:'pem'}),packageKey=pemTrust(key);
  const distribution={provider:'https-objects',origins:['https://game.example.com']};
  const envelope=await pack({product:'game',version:'1.0',entry:'Game.exe',runtime:'windows.exe/1',source,output,key,distribution});
  assert.throws(()=>validatePackage(envelope,{packageKey}),/https_distribution_not_released/);
  const report=await inspectDistribution(output,packageKey);
  assert.equal(report.report.provider,'https-objects');assert.equal(report.report.parts,1);assert.deepEqual(report.origins,distribution.origins);
  assert.equal(report.repositories.length,0);
  const hash=[...report.groups.values()][0].keys().next().value;
  await writeFile(path.join(output,'objects',hash),'broken bytes');
  await assert.rejects(()=>inspectDistribution(output,packageKey));
 }finally{await rm(dir,{recursive:true,force:true});}
});
