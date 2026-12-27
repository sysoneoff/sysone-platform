import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {verifyCandidate} from '../../tools/project-one/verify-release-candidate.mjs';
const digest=b=>createHash('sha256').update(b).digest('hex');
test('native Early Access candidate validates installer digest, provenance, trust and acceptance separately from compatibility',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'sysone-native-ea-'));
 const bytes=Buffer.from('synthetic-nonexecutable-installer'),commit='a'.repeat(40),version='1.1.123';
 const evidence={commit,version,tag:'launcher-v'+version,channel:'native-early-access',bytes:bytes.length,sha256:digest(bytes),trust:Object.fromEntries(['product-key.json','update-key.json'].map(k=>[k,digest(readFileSync(join('release-trust',k)))])),payloadFiles:3,install:'PASS',duplicateRefused:'PASS',selectiveUninstall:'PASS',legacyAndSavesPreserved:'PASS',authenticode:'NotSigned'};
 const record=join(dir,'release-evidence.json'),file=join(dir,'SysOneSetup.exe');
 const check=()=>verifyCandidate('windows-native-early-access',dir,commit,version);
 try{
  writeFileSync(file,bytes);writeFileSync(record,JSON.stringify(evidence));
  assert.equal((await check()).channel,'native-early-access');
  await assert.rejects(()=>verifyCandidate('windows',dir,commit,version));
  for(const patch of [{channel:'staging'},{commit:'b'.repeat(40)},{version:'1.1.124'},{tag:'other'},{install:'FAIL'},{duplicateRefused:'FAIL'},{selectiveUninstall:'FAIL'},{legacyAndSavesPreserved:'FAIL'},{payloadFiles:0},{trust:{}},{authenticode:'HashMismatch'}]){
   writeFileSync(record,JSON.stringify({...evidence,...patch}));await assert.rejects(check);
  }
  writeFileSync(record,JSON.stringify(evidence));writeFileSync(file,Buffer.alloc(bytes.length));await assert.rejects(check,/SHA-256/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
