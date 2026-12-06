import {readFileSync,statSync} from 'node:fs';
import {createPublicKey} from 'node:crypto';
const file=process.argv[2];
if(!file||statSync(file).size>8192)throw Error('Public key file invalid');
const k=JSON.parse(readFileSync(file,'utf8'));
if(Object.keys(k).sort().join(',')!=='exponent,modulus')throw Error('Only public modulus and exponent allowed');
function base64(v){if(typeof v!=='string'||!v||!/^[-A-Za-z0-9+/]+={0,2}$/.test(v)||Buffer.from(v,'base64').toString('base64')!==v)throw Error('Invalid base64 public key');return Buffer.from(v,'base64').toString('base64url');}
const rsa=createPublicKey({key:{kty:'RSA',n:base64(k.modulus),e:base64(k.exponent)},format:'jwk'});
if(rsa.asymmetricKeyType!=='rsa'||rsa.asymmetricKeyDetails.modulusLength<2048)throw Error('RSA public key must be at least 2048 bits');
console.log('Public RSA trust key verified.');
