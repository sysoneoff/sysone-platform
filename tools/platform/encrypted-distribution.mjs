import {createCipheriv,createDecipheriv,createHmac,randomBytes,timingSafeEqual,createHash} from 'node:crypto';
import {seal,open,fail} from './common.mjs';
// RFC 7518 §5.2.5. Wire object = IV || ciphertext || 32-byte tag.
// Bind plaintext digest as AAD; the signed manifest binds product, version and both digests.
export const ENCRYPTION='A256CBC-HS512';
const digestPattern=/^[a-f0-9]{64}$/;
const digest=b=>createHash('sha256').update(b).digest('hex');
export const encryptedSize=n=>16+16*(Math.floor(n/16)+1)+32;
export function contentKey(value){if(typeof value!=='string'||! /^[a-f0-9]{128}$/.test(value))throw Error('invalid_content_key');return Buffer.from(value,'hex');}
export function keyCommitment(key){if(key.length!==64)throw Error('invalid_content_key');return digest(key);}
function tag(key,plainHash,iv,ciphertext){
 const aad=Buffer.from('sysone-distribution-v1:'+plainHash,'ascii'),al=Buffer.alloc(8);
 al.writeBigUInt64BE(BigInt(aad.length*8));
 return createHmac('sha512',key.subarray(0,32)).update(aad).update(iv).update(ciphertext).update(al).digest().subarray(0,32);
}
export function encryptPart(plain,key){
 if(key.length!==64||!plain.length)throw Error('invalid_encryption_input');
 const sha256=digest(plain),iv=randomBytes(16),cipher=createCipheriv('aes-256-cbc',key.subarray(32),iv);
 const ciphertext=Buffer.concat([cipher.update(plain),cipher.final()]);
 const wire=Buffer.concat([iv,ciphertext,tag(key,sha256,iv,ciphertext)]);
 return {wire,chunk:{bytes:plain.length,sha256,cipherSha256:digest(wire),cipherBytes:wire.length}};
}
export function decryptPart(wire,chunk,key){
 if(key.length!==64||wire.length!==encryptedSize(chunk.bytes)||wire.length!==chunk.cipherBytes||digest(wire)!==chunk.cipherSha256)throw Error('invalid_ciphertext');
 const iv=wire.subarray(0,16),ciphertext=wire.subarray(16,-32),mac=wire.subarray(-32);
 if(!timingSafeEqual(mac,tag(key,chunk.sha256,iv,ciphertext)))throw Error('invalid_authentication_tag');
 const decipher=createDecipheriv('aes-256-cbc',key.subarray(32),iv),plain=Buffer.concat([decipher.update(ciphertext),decipher.final()]);
 if(plain.length!==chunk.bytes||digest(plain)!==chunk.sha256)throw Error('invalid_plaintext');return plain;
}
export function validateEncryption(m){
 if(m.encryption===undefined)return false;
 if(m.runtime!=='windows.exe/1'||!m.encryption||Object.keys(m.encryption).sort().join(',')!=='algorithm,keyCommitment'||m.encryption.algorithm!==ENCRYPTION||typeof m.encryption.keyCommitment!=='string'||!digestPattern.test(m.encryption.keyCommitment))throw Error('invalid_encryption');
 return true;
}
export function transportChunks(m){
 const encrypted=validateEncryption(m),map=new Map(),plain=new Map(),reverse=new Map();
 for(const f of m.files)for(const ch of f.chunks){
  if(!encrypted){if(ch.cipherSha256!==undefined||ch.cipherBytes!==undefined)throw Error('unexpected_encryption');map.set(ch.sha256,ch.bytes);continue;}
  if(typeof ch.cipherSha256!=='string'||!digestPattern.test(ch.cipherSha256)||ch.cipherSha256===ch.sha256||ch.cipherBytes!==encryptedSize(ch.bytes))throw Error('invalid_cipher_chunk');
  if(plain.has(ch.sha256)&&plain.get(ch.sha256)!==ch.cipherSha256||reverse.has(ch.cipherSha256)&&reverse.get(ch.cipherSha256)!==ch.sha256||map.has(ch.cipherSha256)&&map.get(ch.cipherSha256)!==ch.cipherBytes)throw Error('inconsistent_cipher_chunk');
  plain.set(ch.sha256,ch.cipherSha256);reverse.set(ch.cipherSha256,ch.sha256);map.set(ch.cipherSha256,ch.cipherBytes);
 }
 return map;
}
function wrappingKey(config){
 if(typeof config.distributionKey!=='string'||! /^[a-f0-9]{64}$/i.test(config.distributionKey))fail(503,'distribution_key_unavailable');
 return Buffer.from(config.distributionKey,'hex');
}
export function wrapContentKey(config,m,digest,value){
 const key=contentKey(value);try{if(keyCommitment(key)!==m.encryption.keyCommitment)fail(400,'content_key_mismatch');return seal(wrappingKey(config),key,'distribution:'+digest);}finally{key.fill(0);}
}
export function unwrapContentKey(config,m,digest,wrapped){
 const key=open(wrappingKey(config),wrapped,'distribution:'+digest);
 try{if(keyCommitment(key)!==m.encryption.keyCommitment)fail(503,'content_key_mismatch');return key.toString('hex');}finally{key.fill(0);}
}
