import test from 'node:test';
import assert from 'node:assert/strict';
import {encryptKeyExport,decryptKeyExport} from '../../public/project-one/platform/key-export.mjs';

const items=[
  {codeId:'11111111-1111-4111-8111-111111111111',code:'ABCD-EF01-2345-6789-ABCD-EF01-2345-6789'},
  {codeId:'22222222-2222-4222-8222-222222222222',code:'1234-5678-90AB-CDEF-1234-5678-90AB-CDEF'},
];
const raw=value=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));

test('bulk Product Keys export as authenticated encrypted bytes only',async()=>{
  const phrase='a-long-private-recovery-phrase';
  const exported=await encryptKeyExport(items,phrase);
  assert.equal(exported.cipher,'AES-256-GCM');
  assert.equal(exported.kdf,'PBKDF2-SHA256');
  assert.ok(!JSON.stringify(exported).includes(items[0].code));
  assert.deepEqual(await decryptKeyExport(JSON.stringify(exported),phrase),items);
  await assert.rejects(decryptKeyExport(JSON.stringify(exported),'incorrect-recovery-phrase'));
  const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(phrase),'PBKDF2',false,['deriveKey']);
  const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt:raw(exported.salt),iterations:exported.iterations,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['decrypt']);
  const decrypted=await crypto.subtle.decrypt({name:'AES-GCM',iv:raw(exported.nonce)},key,raw(exported.data));
  assert.deepEqual(JSON.parse(new TextDecoder().decode(decrypted)).items,items);
  const damaged=raw(exported.data);damaged[0]^=1;
  await assert.rejects(crypto.subtle.decrypt({name:'AES-GCM',iv:raw(exported.nonce)},key,damaged));
  await assert.rejects(encryptKeyExport(items,'short'));
});
