import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,symlink,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {inspectBuild,submissionSpec,verifySubmission} from '../../tools/platform/developer-submission.mjs';
const request={schema:1,product:'external-game',version:'1.0',entry:'Game.exe',distribution:{provider:'github-releases',repositories:['studio/game']},integration:{developerName:'Independent Studio',mode:'both',provider:'eos',protocol:'1.0',maxPlayers:6,eosOwnership:'external',eosProductId:'product-eos1',sandboxId:'sandbox-eos1',deploymentId:'deploy-eos1',clientId:'client-eos1'}};
test('external intake validates public config only, never publishing credentials or revision control',()=>{
 assert.deepEqual(submissionSpec(request),request);
 for(const field of ['clientSecret','enabled','base','developerType','account'])assert.throws(()=>submissionSpec({...request,integration:{...request.integration,[field]:'x'}}));
 assert.throws(()=>submissionSpec({...request,entry:'Game.dll'}));
 assert.throws(()=>submissionSpec({...request,distribution:{provider:'https-objects',origins:['https://127.0.0.1']}}));
 assert.equal(submissionSpec({...request,integration:{developerName:'Studio',mode:'singleplayer',provider:'none'}}).integration.provider,'none');
 assert.equal(submissionSpec({...request,integration:{developerName:'Studio',mode:'multiplayer',provider:'custom',protocol:'1',maxPlayers:4}}).integration.provider,'custom');
});
test('unsigned external build inventory is deterministic and detects changes and unsafe files',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'sysone-external-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const src=path.join(dir,'build');await mkdir(src);await writeFile(path.join(src,'Game.exe'),'fixture');await writeFile(path.join(src,'Game.pck'),'data');
 const report=await inspectBuild(src,request);
 assert.equal(report.scope,'unsigned_external_submission');assert.equal(report.bytes,11);assert.equal(report.files.length,2);
 assert.deepEqual(await verifySubmission(src,JSON.parse(JSON.stringify(report))),report);
 await writeFile(path.join(src,'Game.pck'),'xxxx');await assert.rejects(()=>verifySubmission(src,report),/inventory mismatch/);
 await writeFile(path.join(src,'Game.pck'),'data');
 await writeFile(path.join(src,'private.pem'),'fixture');await assert.rejects(()=>inspectBuild(src,request),/Private material/);await rm(path.join(src,'private.pem'));
 await symlink(path.join(src,'Game.pck'),path.join(src,'alias.pck'));await assert.rejects(()=>inspectBuild(src,request),/Invalid build file/);await rm(path.join(src,'alias.pck'));
 // NTFS normally rejects the second spelling as an existing file. Never overwrite the original.
 let distinct=true;
 try{await writeFile(path.join(src,'game.exe'),'duplicate',{flag:'wx'});}
 catch(e){if(e.code!=='EEXIST')throw e;distinct=false;}
 if(distinct)await assert.rejects(()=>inspectBuild(src,request),/ambiguous/);
 else assert.deepEqual(await verifySubmission(src,report),report);
});
