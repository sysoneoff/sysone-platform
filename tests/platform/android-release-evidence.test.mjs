import test from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {createHash} from 'node:crypto';import {verifyCandidate} from '../../tools/project-one/verify-release-candidate.mjs';import {publicTrust} from '../../tools/project-one/validate-public-key.mjs';
test('unsigned Android release evidence is distinct from debug QA and detects corruption',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'sysone-unsigned-')),file=join(dir,'app-release-unsigned.apk'),record=join(dir,'release-evidence.json'),bytes=Buffer.from('fixture-not-an-apk'),commit='a'.repeat(40);
 try{
  const e={commit,version:'0.4.1',versionCode:5,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),channel:'unsigned-release',productFingerprint:publicTrust('release-trust/product-key.json').fingerprint};
  writeFileSync(file,bytes);writeFileSync(record,JSON.stringify(e));
  assert.equal((await verifyCandidate('android-unsigned',dir,commit,e.version)).channel,'unsigned-release');
  await assert.rejects(()=>verifyCandidate('android',dir,commit,e.version));
  writeFileSync(record,JSON.stringify({...e,channel:'debug-qa'}));await assert.rejects(()=>verifyCandidate('android-unsigned',dir,commit,e.version));
  writeFileSync(record,JSON.stringify(e));writeFileSync(file,Buffer.alloc(bytes.length));await assert.rejects(()=>verifyCandidate('android-unsigned',dir,commit,e.version),/SHA-256/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
