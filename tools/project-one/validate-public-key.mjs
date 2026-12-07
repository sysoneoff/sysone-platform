import {readFileSync,lstatSync} from 'node:fs';
import {createPublicKey,createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
export function publicTrust(file,minBits=2048){
 if(!file)throw Error('Public key file required');
 const st=lstatSync(file);
 if(!st.isFile()||st.size<1||st.size>8192)throw Error('Public key file invalid');
 const k=JSON.parse(readFileSync(file,'utf8'));
 if(!k||Object.keys(k).sort().join(',')!=='exponent,modulus')throw Error('Only public modulus and exponent allowed');
 function base64(v){if(typeof v!=='string'||!v||!/^[A-Za-z0-9+/]+={0,2}$/.test(v)||Buffer.from(v,'base64').toString('base64')!==v||Buffer.from(v,'base64')[0]===0)throw Error('Invalid canonical base64 public key');return Buffer.from(v,'base64').toString('base64url');}
 const rsa=createPublicKey({key:{kty:'RSA',n:base64(k.modulus),e:base64(k.exponent)},format:'jwk'});
 const bits=rsa.asymmetricKeyDetails.modulusLength;
 if(rsa.asymmetricKeyType!=='rsa'||bits<minBits||bits>8192||rsa.asymmetricKeyDetails.publicExponent!==65537n)throw Error('Invalid RSA trust policy');
 return {key:k,bits,fingerprint:createHash('sha256').update(rsa.export({type:'spki',format:'der'})).digest('hex'),modulus:rsa.export({format:'jwk'}).n};
}
export function trustPair(product,release){
 const a=publicTrust(product,2048),b=publicTrust(release,3072);
 if(a.modulus===b.modulus)throw Error('Product and release keys must be independent');
 return {product:{bits:a.bits,fingerprint:a.fingerprint},release:{bits:b.bits,fingerprint:b.fingerprint}};
}
export function matchProductTrust(expected,live){
 const a=publicTrust(expected),b=publicTrust(live);
 if(a.fingerprint!==b.fingerprint)throw Error('BACKEND RSA: FAIL — public key does not match pinned product trust');
 return {bits:b.bits,fingerprint:b.fingerprint,match:true};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(process.argv[2]==='--match'){
  const [, , ,expected,live,...rest]=process.argv;
  if(!expected||!live||rest.length)throw Error('Usage: validate-public-key.mjs --match expected-product.json live-product.json');
  console.log(JSON.stringify(matchProductTrust(expected,live),null,2));
  console.log('BACKEND RSA: PASS');
 }else{
 const [a,b,...rest]=process.argv.slice(2);
 if(!a||rest.length)throw Error('Usage: validate-public-key.mjs product-key.json [update-key.json]');
 if(b)console.log(JSON.stringify(trustPair(a,b),null,2));
 else{const k=publicTrust(a);console.log(JSON.stringify({bits:k.bits,fingerprint:k.fingerprint}));}
 }
}
