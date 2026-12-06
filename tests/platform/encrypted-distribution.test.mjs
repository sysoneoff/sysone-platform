import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {encryptPart,decryptPart,keyCommitment,transportChunks,wrapContentKey,unwrapContentKey,encryptedSize} from '../../tools/platform/encrypted-distribution.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
test('authenticated encrypted parts round trip and reject corruption and wrong key',()=>{
 const key=randomBytes(64),plain=Buffer.from('private fixture only'),{wire,chunk}=encryptPart(plain,key);
 assert.equal(wire.length,encryptedSize(plain.length));assert.notDeepEqual(wire,plain);assert.deepEqual(decryptPart(wire,chunk,key),plain);
 assert.throws(()=>decryptPart(wire,chunk,randomBytes(64)));
 const corrupt=Buffer.from(wire);corrupt[corrupt.length-1]^=1;
 assert.throws(()=>decryptPart(corrupt,{...chunk,cipherSha256:hash(corrupt)},key),/authentication/);
 assert.throws(()=>decryptPart(wire,{...chunk,sha256:'a'.repeat(64)},key));
});
test('wrapped key is bound to signed digest and commitment',()=>{
 const key=randomBytes(64),config={distributionKey:randomBytes(32).toString('hex')},digest='a'.repeat(64),m={runtime:'windows.exe/1',encryption:{algorithm:'A256CBC-HS512',keyCommitment:keyCommitment(key)}};
 const wrapped=wrapContentKey(config,m,digest,key.toString('hex'));assert.notEqual(wrapped,key.toString('hex'));assert.equal(unwrapContentKey(config,m,digest,wrapped),key.toString('hex'));
 assert.throws(()=>unwrapContentKey(config,m,'b'.repeat(64),wrapped));
 assert.throws(()=>wrapContentKey(config,m,digest,randomBytes(64).toString('hex')));
 const {chunk}=encryptPart(Buffer.from('fixture'),key);m.files=[{chunks:[chunk,chunk]}];assert.equal(transportChunks(m).size,1);assert.equal(transportChunks(m).get(chunk.cipherSha256),chunk.cipherBytes);
 assert.throws(()=>transportChunks({...m,files:[{chunks:[chunk,{...chunk,cipherSha256:'b'.repeat(64)}]}]}));
});
