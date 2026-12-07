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
