import {createHash,createPublicKey} from 'node:crypto';
import {lstat,readFile} from 'node:fs/promises';
import path from 'node:path';
import {validatePackage} from './catalog.mjs';
import {transportChunks} from './encrypted-distribution.mjs';
import {DIRECT_RUNTIME,assetTag,directSpec} from './distribution.mjs';

export function pemTrust(pem){
 const key=createPublicKey(pem);
 if(key.asymmetricKeyType!=='rsa'||key.asymmetricKeyDetails.modulusLength<2048)throw Error('RSA publisher key required');
 const {n,e}=key.export({format:'jwk'});
 return {modulus:Buffer.from(n,'base64url').toString('base64'),exponent:Buffer.from(e,'base64url').toString('base64')};
}
// Read-only; all paths are derived from the backend-validated signed manifest.
export async function inspectDistribution(output,packageKey){
 const record=path.join(output,'envelope.json'),objects=path.join(output,'objects');
 const st=await lstat(record);
 if(!st.isFile()||st.size<1||st.size>1500000||!(await lstat(objects)).isDirectory())throw Error('Invalid package layout');
 const envelope=JSON.parse(await readFile(record,'utf8'));
 const {m,digest}=validatePackage(envelope,{packageKey,localHttpsPackageInspection:true});
 if(m.runtime!==DIRECT_RUNTIME)throw Error('Windows distribution required');
 const spec=directSpec(m.distribution),repositories=spec.repositories||[],origins=spec.origins||[],groups=new Map();
 let bytes=0,parts=0;
 for(const [hash,size] of transportChunks(m)){
  const file=path.join(objects,hash),info=await lstat(file);
  if(!info.isFile()||info.size!==size)throw Error('Missing or invalid part: '+hash);
  const data=await readFile(file);
  if(data.length!==size||createHash('sha256').update(data).digest('hex')!==hash)throw Error('Corrupt part '+hash);
  const tag=assetTag(m.product,m.version,hash);
  if(!groups.has(tag))groups.set(tag,new Map());
  groups.get(tag).set(hash,size);bytes+=size;parts++;
 }
 // Empty transport cannot produce a deployable GitHub release.
 if(!parts)throw Error('Empty distribution');
 return {m,digest,repositories,origins,groups,report:{product:m.product,version:m.version,runtime:m.runtime,encrypted:!!m.encryption,files:m.files.length,parts,bytes,targets:repositories.length+origins.length,provider:spec.provider,digest,scope:'local_transport_integrity'}};
}
