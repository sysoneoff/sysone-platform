import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {signAndroid,verifyAndroid,validateAndroid,androidAssetUrl,androidRegistry,androidDistribution} from '../../tools/platform/android-distribution.mjs';
const keys=generateKeyPairSync('rsa',{modulusLength:2048}),jwk=keys.publicKey.export({format:'jwk'});
const config={androidDistribution:true,packageKey:{modulus:Buffer.from(jwk.n,'base64url').toString('base64'),exponent:Buffer.from(jwk.e,'base64url').toString('base64')}};
const m={schema:1,runtime:'android.apk/1',product:'android-fixture',packageName:'top.sysone.fixture',versionCode:1,versionName:'1.0.0',minSdk:28,bytes:100,sha256:'a'.repeat(64),certificateSha256:'b'.repeat(64),repository:'sysoneoff/fixture',tag:'apk-v1',asset:'Fixture.apk'};
const envelope=signAndroid(m,keys.privateKey.export({format:'pem',type:'pkcs8'}));
test('Android metadata is signed, bounded and uses a derived GitHub HTTPS URL',()=>{
 const v=verifyAndroid(envelope,config);assert.deepEqual(v.m,m);assert.equal(androidAssetUrl(m),'https://github.com/sysoneoff/fixture/releases/download/apk-v1/Fixture.apk');
 for(const patch of [{versionCode:0},{bytes:2**31},{asset:'../file.apk'},{asset:'Game.exe'},{repository:'https://evil.invalid/a'},{packageName:'a/b'},{certificateSha256:'x'},{runtime:'windows.exe/1'},{price:1}])assert.throws(()=>validateAndroid({...m,...patch}));
 assert.throws(()=>verifyAndroid({...envelope,manifest:Buffer.from(JSON.stringify({...m,bytes:101})).toString('base64')},config),/signature_invalid/);
 assert.throws(()=>verifyAndroid({...envelope,contentKey:'secret'},config),/invalid_android_envelope/);
 const row={runtime:m.runtime,version:'1',envelope:JSON.stringify(envelope)};
 assert.equal(androidRegistry(row,config,m.product,v.digest).digest,v.digest);
 assert.throws(()=>androidRegistry({...row,version:'2'},config,m.product,v.digest),/invalid_android_distribution/);
});
test('Android routes fail closed while disabled, and reject unauthenticated downloads',async()=>{
 for(const path of ['mobile/catalog','owner/android-package','mobile/distribution/android-fixture'])await assert.rejects(()=>androidDistribution({path,method:'GET',config:{}}),/android_distribution_disabled/);
 await assert.rejects(()=>androidDistribution({path:'mobile/distribution/android-fixture',method:'GET',config}),/login|auth|session|required/i);
});

test('paid Android descriptors cannot point to raw APK; independent paid flag defaults off',async()=>{
 const {androidPaidEnabled,androidPaidReady}=await import('../../tools/platform/android-distribution.mjs');
 const {encryptPart,keyCommitment,wrapContentKey}=await import('../../tools/platform/encrypted-distribution.mjs');
 const {randomBytes}=await import('node:crypto');
 const key=randomBytes(64),part=encryptPart(Buffer.alloc(100,7),key).chunk;
 const paid={...m,sha256:part.sha256,asset:'Fixture.soapk',encryption:{algorithm:'A256CBC-HS512',cipherBytes:part.cipherBytes,cipherSha256:part.cipherSha256,keyCommitment:keyCommitment(key)}};
 const signed=signAndroid(paid,keys.privateKey.export({format:'pem',type:'pkcs8'})),v=verifyAndroid(signed,config);
 assert.throws(()=>validateAndroid({...paid,asset:'Fixture.apk'}));
 assert.throws(()=>validateAndroid({...paid,encryption:{...paid.encryption,cipherBytes:1}}));
 assert.equal(androidPaidEnabled(config),false);
 const cfg={...config,androidPaidDistribution:true,distributionKey:'1'.repeat(64)};
 const wrapped=wrapContentKey(cfg,paid,v.digest,key.toString('hex'));
 const row={runtime:paid.runtime,version:'1',envelope:JSON.stringify(signed),wrapped_key:wrapped,commitment:paid.encryption.keyCommitment};
 await assert.rejects(()=>androidPaidReady({first:async()=>row},config,m.product,v.digest,1),/android_paid_disabled/);
 assert.equal((await androidPaidReady({first:async()=>row},cfg,m.product,v.digest,1)).digest,v.digest);
 await assert.rejects(()=>androidPaidReady({first:async()=>({...row,wrapped_key:null})},cfg,m.product,v.digest,1),/distribution_key_missing/);
 await assert.rejects(()=>androidPaidReady({first:async()=>row},cfg,m.product,v.digest,0),/encrypted_distribution_paid_only/);
});
test('streamed Android APK ciphertext is compatible with the existing authenticated protocol',async()=>{
 const {encryptAndroidFile}=await import('../../tools/platform/android-file-crypto.mjs');
 const {decryptPart}=await import('../../tools/platform/encrypted-distribution.mjs');
 const {randomBytes,createHash}=await import('node:crypto');
 const {mkdtempSync,writeFileSync,readFileSync,rmSync,existsSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');const {join}=await import('node:path');
 const dir=mkdtempSync(join(tmpdir(),'android-crypto-')),src=join(dir,'a.apk'),dst=join(dir,'a.soapk'),bad=join(dir,'bad.soapk');
 try{
  const raw=randomBytes(1024*1024+31),key=randomBytes(64),sha256=createHash('sha256').update(raw).digest('hex');
  writeFileSync(src,raw);
  const meta=encryptAndroidFile(src,dst,sha256,raw.length,key),wire=readFileSync(dst);
  const chunk={bytes:raw.length,sha256,cipherBytes:meta.cipherBytes,cipherSha256:meta.cipherSha256};
  assert.deepEqual(decryptPart(wire,chunk,key),raw);
  assert.throws(()=>decryptPart(wire,chunk,randomBytes(64)));
  assert.throws(()=>encryptAndroidFile(src,bad,'0'.repeat(64),raw.length,key));assert.equal(existsSync(bad),false);
  assert.throws(()=>encryptAndroidFile(src,dst,sha256,raw.length,key));assert.deepEqual(readFileSync(dst),wire);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
