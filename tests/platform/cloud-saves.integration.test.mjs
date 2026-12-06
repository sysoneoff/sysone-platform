import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createHash,randomBytes} from 'node:crypto';
import {localDB} from '../../tools/platform/local-db.mjs';
import {cloudSaves,poolEndpoints} from '../../tools/platform/cloud-saves.mjs';
import {handleSave} from '../../tools/platform/save-worker.mjs';
const digest=b=>createHash('sha256').update(b).digest('hex');
test('cloud save direct worker: single-use, private ciphertext, conflict, quota, consent, revocation and backup',async()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'so-cloud-save-')),db=localDB(dir);
 const data=new Map();
 const bucket={
  async put(key,value){data.set(key,Buffer.from(value));},
  async get(key){const value=data.get(key);return value?{size:value.length,arrayBuffer:async()=>Uint8Array.from(value).buffer}:null;},
  async delete(key){data.delete(key);}
 };
 try{
  db.conn.exec("INSERT INTO users(id,name,role) VALUES('owner','Owner','OWNER'),('player','Player','USER'),('other','Other','USER'); INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES('player-s','player','p',datetime('now','+1 hour')),('other-s','other','o',datetime('now','+1 hour')); INSERT INTO products(id,slug,name) VALUES('game','game','Game'); INSERT INTO so_editions(product,revision,name,about,kind,price,state,author) VALUES('game',1,'Game','','GAME',0,'live','owner'); INSERT INTO entitlements(id,user_id,product_id) VALUES('ent','player','game'); INSERT INTO so_save_pools(pool,bucket,capacity_bytes,enabled,revision) VALUES('main','sysone-test-saves',1048576,1,1); INSERT INTO so_save_assignments(product,pool,reserved_bytes,player_bytes) VALUES('game','main',1048576,65536);");
  const user={id:'player',session:'player-s'},other={id:'other',session:'other-s'};
  const config={gameSavesEnabled:true,saveEndpoints:poolEndpoints(JSON.stringify({main:{bucket:'sysone-test-saves',origin:'https://save.example.invalid'}}))};
  const wc={enabled:true,pool:'main',bucket:'sysone-test-saves',key:randomBytes(32).toString('hex')};
  const call=(route,b={},who=user,method='POST',cfg=config)=>cloudSaves({db,config:cfg,user:who,method,path:route,b,url:new URL('https://launcher.example.invalid')});
  const uploadTicket=(value,base='',who=user,slot='main')=>call('game-saves/ticket',{account:who.id,product:'game',slot,operation:'upload',base,size:value.length,digest:digest(value)},who);
  const downloadTicket=(version='')=>call('game-saves/ticket',{account:user.id,product:'game',slot:'main',operation:'download',version});
  const send=(t,value)=>handleSave(new Request(t.url,{method:'PUT',headers:{authorization:'Bearer '+t.ticket,'content-type':'application/octet-stream'},body:value}),db,bucket,wc);
  const fetchSave=t=>handleSave(new Request(t.url,{headers:{authorization:'Bearer '+t.ticket}}),db,bucket,wc);
  const a=Buffer.from('checkpoint one'),b=Buffer.from('checkpoint two'),c=Buffer.from('checkpoint three');
  await assert.rejects(()=>uploadTicket(a)); // consent absent
  await call('game-saves/consent',{enabled:true});
  await call('game-saves/consent',{enabled:true},other);
  await assert.rejects(()=>uploadTicket(a,'',other)); // no license
  await assert.rejects(()=>call('game-saves/ticket',{account:'other',product:'game',slot:'main',operation:'download'}),/account_changed/);
  assert.equal((await downloadTicket()).missing,true);
  const t1=await uploadTicket(a),r1=await send(t1,a);assert.equal(r1.status,200);assert.equal((await r1.json()).version,t1.version);
  assert.equal(data.size,1);assert.notDeepEqual([...data.values()][0],a);assert.equal([...data.values()][0].length,a.length+28);
  assert.equal((await send(t1,a)).status,403); // replay denied
  const dl=await downloadTicket();assert.deepEqual(Buffer.from(await (await fetchSave(dl)).arrayBuffer()),a);
  assert.equal((await fetchSave(dl)).status,403);
  await assert.rejects(()=>uploadTicket(b,''),/save_conflict/);
  const t2=await uploadTicket(b,t1.version),stale=await uploadTicket(c,t1.version);
  assert.equal((await send(t2,b)).status,200);
  assert.equal((await send(stale,c)).status,409);
  assert.deepEqual(Buffer.from(await (await fetchSave(await downloadTicket(t1.version))).arrayBuffer()),a);
  const t3=await uploadTicket(c,t2.version);assert.equal((await send(t3,c)).status,200);
  assert.equal(data.size,2);
  await assert.rejects(()=>downloadTicket(t1.version),/save_missing/);
  const info=await call('game-saves',{},user,'GET');
  assert.equal(info.items[0].version,t3.version);assert.equal(info.items[0].previous,t2.version);assert.equal(info.usage,b.length+c.length+56);
  const big=Buffer.alloc(65536-28,1),large=await uploadTicket(big,t3.version);
  assert.equal((await send(large,big)).status,409);assert.equal(data.size,2);
  const pending=await uploadTicket(a,t3.version);await call('game-saves/consent',{enabled:false});
  assert.notEqual((await send(pending,a)).status,200);
  await call('game-saves/consent',{enabled:true});const revoked=await downloadTicket();
  db.conn.exec("UPDATE entitlements SET status='REVOKED' WHERE id='ent'");
  assert.notEqual((await fetchSave(revoked)).status,200);
  const disabled=await call('game-saves',{},user,'GET',{...config,gameSavesEnabled:false});assert.equal(disabled.available,false);
 }finally{db.conn.close();rmSync(dir,{recursive:true,force:true});}
});
