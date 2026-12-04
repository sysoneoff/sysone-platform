// Experimental SOPKG v1 container; deliberately not an executable runtime.
import { createHash, createCipheriv, createDecipheriv, randomBytes, createPrivateKey, createPublicKey, sign, verify, constants, publicEncrypt, privateDecrypt } from 'node:crypto';
import { open, unlink } from 'node:fs/promises';
const MAGIC = Buffer.from('SOPKG001'), CHUNK = 1048576, MAX = 64 * 1024 ** 3;
const digest = b => createHash('sha256').update(b).digest('hex');
const requireValue = (condition, message) => { if (!condition) throw Error(message); };
function rsa(key, isPrivate) {
  const k = isPrivate ? (key?.type === 'private' ? key : createPrivateKey(key)) : (key?.type === 'public' ? key : createPublicKey(key));
  requireValue(k.asymmetricKeyType === 'rsa' && k.asymmetricKeyDetails.modulusLength >= 2048 && k.asymmetricKeyDetails.modulusLength <= 8192, 'rsa_key_required');
  return k;
}
const pss = key => ({key, padding:constants.RSA_PKCS1_PSS_PADDING, saltLength:32});
function validManifest(m) {
  requireValue(m && m.schema === 1 && typeof m.product === 'string' && /^[a-zA-Z0-9][\w-]{0,95}$/.test(m.product) && typeof m.version === 'string' && /^[\da-z][\w.-]{0,63}$/i.test(m.version), 'invalid_manifest');
  requireValue(typeof m.packageId === 'string' && /^[0-9a-f]{32}$/.test(m.packageId) && typeof m.noncePrefix === 'string' && /^[0-9a-f]{16}$/.test(m.noncePrefix) && typeof m.sha256 === 'string' && /^[0-9a-f]{64}$/.test(m.sha256) && m.chunkSize === CHUNK && Number.isSafeInteger(m.bytes) && m.bytes >= 1 && m.bytes <= MAX, 'invalid_manifest');
}
async function readExact(file, length, position) {
  const b = Buffer.alloc(length); let at=0;
  while (at < length) { const {bytesRead} = await file.read(b,at,length-at,position+at); requireValue(bytesRead>0,'truncated_package'); at+=bytesRead; }
  return b;
}
async function writeExact(file, b) {
  let at=0; while(at<b.length) { const {bytesWritten}=await file.write(b,at,b.length-at,null); requireValue(bytesWritten>0,'write_failed'); at+=bytesWritten; }
}
function nonce(m, index) { const b=Buffer.alloc(12); Buffer.from(m.noncePrefix,'hex').copy(b); b.writeUInt32BE(index,8); return b; }
function aad(raw, index) { const b=Buffer.alloc(36); createHash('sha256').update(raw).digest().copy(b); b.writeUInt32BE(index,32); return b; }
const keyCheck = k => requireValue(Buffer.isBuffer(k) && k.length===32,'content_key_required');
// A fresh random content key is generated per container. Do not publish it with the package.
export async function sealPackage({source, output, product, version, signingKey}) {
  const signing = rsa(signingKey,true), input = await open(source,'r'); let out, created=false, success=false;
  const contentKey=randomBytes(32);
  try {
    const stats=await input.stat(); requireValue(stats.isFile() && stats.size>=1 && stats.size<=MAX,'invalid_payload_size');
    const bytes=stats.size, sha=createHash('sha256');
    for(let pos=0;pos<bytes;pos+=CHUNK) sha.update(await readExact(input,Math.min(CHUNK,bytes-pos),pos));
    const manifest={schema:1,product,version,packageId:randomBytes(16).toString('hex'),noncePrefix:randomBytes(8).toString('hex'),chunkSize:CHUNK,bytes,sha256:sha.digest('hex')}; validManifest(manifest);
    const raw=Buffer.from(JSON.stringify(manifest)), signature=sign('sha256',raw,pss(signing));
    const prefix=Buffer.alloc(16); MAGIC.copy(prefix); prefix.writeUInt32BE(raw.length,8); prefix.writeUInt32BE(signature.length,12);
    out=await open(output,'wx',0o600); created=true;
    await writeExact(out,prefix); await writeExact(out,raw); await writeExact(out,signature);
    const recheck=createHash('sha256');
    for(let pos=0,index=0;pos<bytes;pos+=CHUNK,index++) {
      const block=await readExact(input,Math.min(CHUNK,bytes-pos),pos); recheck.update(block);
      const cipher=createCipheriv('aes-256-gcm',contentKey,nonce(manifest,index)); cipher.setAAD(aad(raw,index));
      await writeExact(out,Buffer.concat([cipher.update(block),cipher.final(),cipher.getAuthTag()]));
    }
    requireValue(recheck.digest('hex')===manifest.sha256 && (await input.stat()).size===bytes,'payload_changed');
    await out.sync(); success=true; return {manifest,contentKey};
  } finally { await input.close(); await out?.close(); if(!success){contentKey.fill(0); if(created) await unlink(output);} }
}
async function header(file, publisherKey, expected={}) {
  const publisher=rsa(publisherKey,false), p=await readExact(file,16,0);
  requireValue(p.subarray(0,8).equals(MAGIC),'invalid_magic');
  const n=p.readUInt32BE(8), s=p.readUInt32BE(12); requireValue(n>0&&n<=4096&&s===publisher.asymmetricKeyDetails.modulusLength/8,'invalid_header');
  const raw=await readExact(file,n,16), signature=await readExact(file,s,16+n);
  requireValue(verify('sha256',raw,pss(publisher),signature),'signature_invalid');
  const manifest=JSON.parse(raw.toString('utf8')); validManifest(manifest);
  for(const k of ['product','version','packageId']) if(expected[k]!==undefined) requireValue(expected[k]===manifest[k],'package_identity_mismatch');
  const offset=16+n+s;
  requireValue((await file.stat()).size===offset+manifest.bytes+16*Math.ceil(manifest.bytes/CHUNK),'invalid_container_size');
  return {manifest,raw,offset};
}
// Verifies signed metadata and length only, not payload authenticity. Full decrypt is required before activation.
export async function inspectPackage({source,publisherKey,expected}) {
  const file=await open(source,'r'); try {return (await header(file,publisherKey,expected)).manifest;} finally {await file.close();}
}
// Developer/QA extraction. Production runtime must use private staging, verify before activating and protect its local keys.
export async function decryptPackage({source,output,publisherKey,expected,contentKey}) {
  keyCheck(contentKey); const file=await open(source,'r'); let out,created=false,success=false;
  try {
    const {manifest:m,raw,offset}=await header(file,publisherKey,expected);
    out=await open(output,'wx',0o600); created=true;
    const sha=createHash('sha256'); let at=offset;
    for(let pos=0,index=0;pos<m.bytes;pos+=CHUNK,index++) {
      const length=Math.min(CHUNK,m.bytes-pos), record=await readExact(file,length+16,at); at+=record.length;
      const decipher=createDecipheriv('aes-256-gcm',contentKey,nonce(m,index)); decipher.setAAD(aad(raw,index)); decipher.setAuthTag(record.subarray(length));
      const block=Buffer.concat([decipher.update(record.subarray(0,length)),decipher.final()]); sha.update(block); await writeExact(out,block);
    }
    requireValue(sha.digest('hex')===m.sha256,'payload_digest_mismatch'); await out.sync(); success=true; return m;
  } finally { await file.close(); await out?.close(); if(!success&&created) await unlink(output); }
}
function label(packageId){requireValue(typeof packageId==='string'&&/^[0-9a-f]{32}$/.test(packageId),'invalid_package_id');return Buffer.from('SysOne SOPKG v1:'+packageId);}
export function wrapContentKey(contentKey, devicePublicKey, packageId) {
  keyCheck(contentKey); return publicEncrypt({key:rsa(devicePublicKey,false),padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256',oaepLabel:label(packageId)},contentKey);
}
export function unwrapContentKey(wrapped, devicePrivateKey, packageId) {
  const k=privateDecrypt({key:rsa(devicePrivateKey,true),padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256',oaepLabel:label(packageId)},wrapped); keyCheck(k); return k;
}
