import test from 'node:test';
import assert from 'node:assert/strict';
import {targetInput,targetPolicy,DEDICATED_AT} from '../../tools/platform/distribution-manager.mjs';
import {selectTarget} from '../../tools/platform/distribution.mjs';
const g=1024**3,t={repository:'SysOne/Repo',label:'Shared',capacityBytes:32*g,usedBytes:10*g,products:2,dedicated:false,enabled:true};
test('registry validates capacity and one product per dedicated target',()=>{assert.equal(targetInput(t).repository,'sysone/repo');for(const patch of [{repository:'https://github.com/a/b'},{usedBytes:33*g},{capacityBytes:0},{dedicated:true},{enabled:1}])assert.throws(()=>targetInput({...t,...patch}));});
test('policy exports enabled targets and separates shared from dedicated',()=>{const rows=[{repository:'a/shared',capacity_bytes:32*g,used_bytes:10*g,products:2,dedicated:0,enabled:1},{repository:'a/dedicated',capacity_bytes:64*g,used_bytes:0,products:0,dedicated:1,enabled:1},{repository:'a/disabled',capacity_bytes:64*g,used_bytes:0,products:0,dedicated:1,enabled:0}];const p=targetPolicy(rows);assert.equal(p.dedicatedAtBytes,DEDICATED_AT);assert.equal(p.targets.length,2);assert.equal(selectTarget(7*g,p).repository,'a/shared');assert.equal(selectTarget(8*g,p).repository,'a/dedicated');assert.equal(selectTarget(64*g,{...p,targets:p.targets.map(t=>({...t,capacityBytes:63*g}))}),null);});

import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {localDB} from '../../tools/platform/local-db.mjs';
import {distributionManager,packagePlacement} from '../../tools/platform/distribution-manager.mjs';
import {generateKeyPairSync,createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {pack} from '../../tools/platform/sign-package.mjs';
test('distribution registry enforces live scope, revisions, and read-only planning on SQLite',async()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'sysone-target-'));let db;
 try{
  db=localDB(dir);
  db.conn.exec("INSERT INTO users(id,name,role) VALUES('owner','Owner','OWNER'),('admin','Admin','USER'),('guest','Guest','USER'); INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES('os','owner','oh',datetime('now','+1 hour')),('as','admin','ah',datetime('now','+1 hour')),('gs','guest','gh',datetime('now','+1 hour')); INSERT INTO so_grants(user_id,scope,issuer) VALUES('admin','catalog.write','owner');");
  const owner={id:'owner',session:'os'},admin={id:'admin',session:'as'},guest={id:'guest',session:'gs'},base='owner/distribution-targets';
  const request=(user,method='GET',b={},suffix='')=>distributionManager({db,user,method,b,path:base+suffix,config:{},url:new URL('https://example.invalid/'+base+suffix)});
  await assert.rejects(()=>request(owner),/scope_or_mfa_required/);
  await assert.rejects(()=>request(guest),/scope_or_mfa_required/);
  db.conn.exec("INSERT INTO so_stepups VALUES('os',unixepoch()+600)");
  const input={...t,repository:'SysOne/Fixture',capacityBytes:32*g+123,usedBytes:10*g+7,base:0};
  assert.equal((await request(owner,'POST',input)).revision,1);
  await assert.rejects(()=>request(admin,'POST',input));
  assert.equal((await request(admin)).items[0].used_bytes,input.usedBytes);
  const plan=await request(admin,'POST',{bytes:17},'/plan');
  assert.equal(plan.advisory,true);assert.equal(plan.selection.repository,'sysone/fixture');
  assert.equal(plan.selection.remainingBytes,input.capacityBytes-input.usedBytes-17);
  const gamePlan=await request(admin,'POST',{bytes:17,kind:'GAME'},'/plan');
  assert.equal(gamePlan.dedicated,true);assert.equal(gamePlan.selection,null);
  for(const p of ['game-a','game-b'])await db.batch([['INSERT INTO products(id,slug,name) VALUES(?,?,?)',p,p,p],["INSERT INTO so_editions(product,revision,name,about,kind,price,state,author) VALUES(?,1,?,'','GAME',0,'draft','owner')",p,p]]);
  for(const repository of ['sysone/game-a','sysone/game-b'])await request(owner,'POST',{...input,repository,dedicated:true,products:0,base:0});
  await db.batch(distributionClaims('game-a','GAME',{provider:'github-releases',repositories:['sysone/game-a']}));
  await request(owner,'POST',{...input,repository:'sysone/game-a',dedicated:true,products:1,base:1});
  assert.equal((await request(admin,'POST',{bytes:17,kind:'GAME',product:'game-a'},'/plan')).selection.repository,'sysone/game-a');
  assert.equal((await request(admin,'POST',{bytes:17,kind:'GAME',product:'game-b'},'/plan')).selection.repository,'sysone/game-b');
  assert.equal((await request(admin,'POST',{bytes:17,kind:'GAME'},'/plan')).selection.repository,'sysone/game-b');
  await assert.rejects(()=>request(admin,'POST',{bytes:17,kind:'SOFTWARE',product:'game-a'},'/plan'),/product_kind_mismatch/);
  // Operator resets a counter: an actual claim still excludes the occupied target.
  await request(owner,'POST',{...input,repository:'sysone/game-a',dedicated:true,products:0,base:2});
  assert.equal((await request(admin,'POST',{bytes:17,kind:'GAME',product:'game-b'},'/plan')).selection.repository,'sysone/game-b');
  assert.equal((await request(owner)).items[0].used_bytes,input.usedBytes);
  await request(admin,'POST',{...input,enabled:false,base:1});
  assert.equal((await request(owner,'POST',{bytes:17},'/plan')).selection,null);
  await assert.rejects(()=>request(owner,'POST',{...input,base:1}));
  db.conn.exec("DELETE FROM so_grants WHERE user_id='admin'");
  await assert.rejects(()=>request(admin),/scope_or_mfa_required/);
  assert.equal((await request(owner)).items[0].revision,2);
 }finally{if(db)db.conn.close();rmSync(dir,{recursive:true,force:true});}
});
test('package placement verifies the registered digest against signed content',async()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'sysone-placement-'));
 try{
  const src=path.join(dir,'src'),output=path.join(dir,'out');await mkdir(src);await writeFile(path.join(src,'Game.exe'),'fixture only');
  const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048}),{n,e}=publicKey.export({format:'jwk'});
  const config={packageKey:{modulus:Buffer.from(n,'base64url').toString('base64'),exponent:Buffer.from(e,'base64url').toString('base64')}};
  const envelope=await pack({product:'fixture-game',version:'1.0',runtime:'windows.exe/1',entry:'Game.exe',source:src,output,key:privateKey.export({type:'pkcs8',format:'pem'}),distribution:{provider:'github-releases',repositories:['sysoneoff/fixture']}});
  const digest=createHash('sha256').update(Buffer.from(envelope.manifest,'base64')).digest('hex');
  const row={envelope:JSON.stringify(envelope),product:'fixture-game',version:'1.0',digest,live:0};
  assert.equal(packagePlacement(row,config).digest,digest);
  assert.throws(()=>packagePlacement({...row,digest:'0'.repeat(64)},config),/invalid_distribution/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

import {distributionClaims} from '../../tools/platform/distribution-claims.mjs';
test('published game storage is exclusive across products, mirrors and versions',async()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'sysone-claims-'));let db;
 try{
  db=localDB(dir);
  for(const p of ['game-a','game-b','app-a','app-b'])await db.batch([['INSERT INTO products(id,slug,name) VALUES(?,?,?)',p,p,p]]);
  const d=(...repositories)=>({provider:'github-releases',repositories});
  const claim=(p,kind,...r)=>db.batch(distributionClaims(p,kind,d(...r)));
  await claim('game-a','GAME','sysone/a','sysone/a-mirror');
  await claim('game-a','GAME','SYSONE/A');
  await assert.rejects(()=>claim('game-b','GAME','sysone/b','sysone/a-mirror'));
  assert.equal((await db.first("SELECT COUNT(*) AS n FROM so_distribution_claims WHERE product='game-b'")).n,0);
  await assert.rejects(()=>claim('app-a','SOFTWARE','sysone/a'));
  await claim('app-a','SOFTWARE','sysone/shared');await claim('app-b','SOFTWARE','sysone/shared');
  await assert.rejects(()=>claim('game-b','GAME','sysone/shared'));
  await claim('game-b','GAME','sysone/b');
  assert.equal((await db.first("SELECT COUNT(*) AS n FROM so_distribution_claims WHERE dedicated=1")).n,3);
 }finally{if(db)db.conn.close();rmSync(dir,{recursive:true,force:true});}
});
