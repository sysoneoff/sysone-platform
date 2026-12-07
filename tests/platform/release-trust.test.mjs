import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {trustPair,publicTrust,matchProductTrust} from '../../tools/project-one/validate-public-key.mjs';
test('release trust separates product and update keys and rejects private material',()=>{
 const dir=mkdtempSync(path.join(os.tmpdir(),'sysone-trust-'));
 try{
  function key(bits,name){const {publicKey}=generateKeyPairSync('rsa',{modulusLength:bits});const {n,e}=publicKey.export({format:'jwk'});const file=path.join(dir,name);writeFileSync(file,JSON.stringify({modulus:Buffer.from(n,'base64url').toString('base64'),exponent:Buffer.from(e,'base64url').toString('base64')}));return file;}
  const product=key(2048,'product.json'),release=key(3072,'release.json');
  const pair=trustPair(product,release);assert.equal(pair.product.bits,2048);assert.equal(pair.release.bits,3072);assert.notEqual(pair.product.fingerprint,pair.release.fingerprint);
  const live=path.join(dir,'live.json');writeFileSync(live,JSON.stringify(publicTrust(product).key,null,2));
  assert.deepEqual(matchProductTrust(product,live),{bits:2048,fingerprint:pair.product.fingerprint,match:true});
  assert.throws(()=>matchProductTrust(product,release),/BACKEND RSA: FAIL/);
  assert.throws(()=>trustPair(release,release),/independent/);
  assert.throws(()=>trustPair(release,product),/policy/);
  const invalid=path.join(dir,'private.json');writeFileSync(invalid,JSON.stringify({modulus:'AA==',exponent:'AQAB',privateKey:'not allowed'}));assert.throws(()=>publicTrust(invalid),/Only public/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
