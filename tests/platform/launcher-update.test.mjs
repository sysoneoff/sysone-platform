import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {compareVersions,validateUpdate,signUpdate,verifyUpdate,updatePublicKey,MAX_INSTALLER} from '../../tools/platform/launcher-update.mjs';
const now=1800000000;
const m={schema:1,channel:'stable',version:'1.0.4',repository:'sysoneoff/launcher-releases',bytes:100,sha256:'a'.repeat(64),issued:now,expires:now+3600};
test('strict versions, asset bounds and expiry',()=>{
 assert.equal(compareVersions('1.10.0','1.9.9'),1);assert.equal(compareVersions('1.0.3','1.0.3'),0);assert.equal(compareVersions('1.0.2','1.0.3'),-1);
 for(const v of ['01.0.0','1.0','1.0.4-beta','1.0.4/../'])assert.throws(()=>compareVersions(v,'1.0.0'));
 for(const patch of [{repository:'evil.example/a/b'},{bytes:MAX_INSTALLER+1},{expires:now},{issued:now+301},{channel:'staging'},{url:'https://evil.example'}])assert.throws(()=>validateUpdate({...m,...patch},now));
});
test('release signature rejects altered manifest and wrong key',()=>{
 const {privateKey}=generateKeyPairSync('rsa',{modulusLength:3072,privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}});
 const {envelope,publicKey}=signUpdate(m,privateKey,now);
 assert.deepEqual(updatePublicKey(privateKey),publicKey);
 assert.deepEqual(verifyUpdate(envelope,publicKey,now),m);
 const other=generateKeyPairSync('rsa',{modulusLength:3072,privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}});
 assert.throws(()=>verifyUpdate(envelope,updatePublicKey(other.privateKey),now));
 assert.throws(()=>verifyUpdate({...envelope,manifest:Buffer.from(JSON.stringify({...m,version:'9.0.0'})).toString('base64')},publicKey,now));
 assert.throws(()=>verifyUpdate(envelope,publicKey,m.expires));
});
