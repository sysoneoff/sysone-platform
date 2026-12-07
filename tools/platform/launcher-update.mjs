import {createPrivateKey,createPublicKey,sign,verify} from 'node:crypto';
export const MAX_INSTALLER=512*1024*1024,MAX_TTL=30*86400;
export function versionParts(v){
 if(typeof v!=='string'||! /^(0|[1-9][0-9]{0,3})\.(0|[1-9][0-9]{0,3})\.(0|[1-9][0-9]{0,3})$/.test(v))throw Error('invalid_version');
 return v.split('.').map(Number);
}
export function compareVersions(a,b){const x=versionParts(a),y=versionParts(b);for(let i=0;i<3;i++)if(x[i]!==y[i])return Math.sign(x[i]-y[i]);return 0;}
export function validateUpdate(m,now=Math.floor(Date.now()/1000)){
 if(!m||Object.keys(m).sort().join(',')!=='bytes,channel,expires,issued,repository,schema,sha256,version'||m.schema!==1||m.channel!=='stable')throw Error('invalid_update');
 versionParts(m.version);
 if(typeof m.repository!=='string'||! /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}$/.test(m.repository)||m.repository.endsWith('.')||!Number.isSafeInteger(m.bytes)||m.bytes<1||m.bytes>MAX_INSTALLER||typeof m.sha256!=='string'||! /^[a-f0-9]{64}$/.test(m.sha256))throw Error('invalid_asset');
 if(!Number.isSafeInteger(m.issued)||!Number.isSafeInteger(m.expires)||m.issued<1||m.issued>now+300||m.expires<=now||m.expires<=m.issued||m.expires-m.issued>MAX_TTL)throw Error('update_expired');
 return m;
}
function releaseKey(pem){const key=createPrivateKey(pem);if(key.asymmetricKeyType!=='rsa'||key.asymmetricKeyDetails.modulusLength<3072)throw Error('dedicated RSA 3072+ release key required');return key;}
export function updatePublicKey(pem){const {n,e}=createPublicKey(releaseKey(pem)).export({format:'jwk'});return {modulus:Buffer.from(n,'base64url').toString('base64'),exponent:Buffer.from(e,'base64url').toString('base64')};}
export function signUpdate(m,pem,now){
 validateUpdate(m,now);const key=releaseKey(pem),raw=Buffer.from(JSON.stringify(m));
 return {envelope:{manifest:raw.toString('base64'),signature:sign('sha256',raw,key).toString('base64')},publicKey:updatePublicKey(pem)};
}
export function verifyUpdate(envelope,key,now){
 if(typeof envelope?.manifest!=='string'||envelope.manifest.length>8192||typeof envelope.signature!=='string'||envelope.signature.length>2048)throw Error('invalid_envelope');
 const raw=Buffer.from(envelope.manifest,'base64'),pub=createPublicKey({key:{kty:'RSA',n:Buffer.from(key.modulus,'base64').toString('base64url'),e:Buffer.from(key.exponent,'base64').toString('base64url')},format:'jwk'});
 if(pub.asymmetricKeyDetails.modulusLength<3072||!verify('sha256',raw,pub,Buffer.from(envelope.signature,'base64')))throw Error('invalid_signature');
 return validateUpdate(JSON.parse(raw),now);
}
