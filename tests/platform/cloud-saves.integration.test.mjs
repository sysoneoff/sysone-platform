import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {localDB} from '../../tools/platform/local-db.mjs';
import {cloudSaves,poolEndpoints} from '../../tools/platform/cloud-saves.mjs';
import {handleSave} from '../../tools/platform/save-worker.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
test('private save transfer enforces revisions, quotas, one-use tickets, consent and retention',async()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'so-save-')),db=localDB(dir);
 try{
  db.conn.exec(`INSERT INTO users(id,name,role) VALUES('owner','Owner','OWNER'),('player','Player','USER'),('other','Other','USER');
   INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES('player-s','player','h1',datetime('now','+1 hour')),('other-s','other','h2',datetime('now','+1 hour'));
   INSERT INTO products(id,slug,name) VALUES('game','game','Game');
   INSERT INTO so_editions(product,revision,name,about,kind,price,state,author) VALUES('game',1,'Game','','GAME',0,'live','owner');
   INSERT INTO entitlements(id,user_id,product_id) VALUES('ent','player','game');
   INSERT INTO so_save_pools(pool,bucket,capacity_bytes,enabled,revision) VALUES('main','sysone-saves-test',1048576,1,1);
   INSERT INTO so_save_assignments(product,pool,reserved_bytes,player_bytes) VALUES('game','main',1048576,65536);`);
  const config={gameSavesEnabled:true,saveEndpoints:poolEndpoints(JSON.stringify({main:{bucket:'sysone-saves-test',origin:'https://saves.example.com'}}))};
  const workerConfig={enabled:true,pool:'main',bucket:'sysone-saves-test',key:randomBytes(32).toString('hex')};
  const data=new Map(),bucket={
   async put(k,v){data.set(k,Buffer.from(v));},
   async get(k){const v=data.get(k);return v?{size:v.length,arrayBuffer:async()=>Uint8Array.from(v).buffer}:null;},
   async delete(k){data.delete(k);}
  };
  const player={id:'player',session:'player-s'},other={id:'other',session:'other-s'};
  const c={db,config,user:player,url:new URL('https://launcher.example.com'),method:'POST'};
  const consent=(enabled,user=player)=>cloudSaves({...c,user,path:'game-saves/consent',b:{enabled}});
  const ticket=(operation,extra={},user=player)=>cloudSaves({...c,user,path:'game-saves/ticket',b:{account:user.id,product:'game',slot:'main',operation,...extra}});
  const upload=(plain,base='')=>ticket('upload',{base,size:plain.length,digest:hash(plain)});
  const transfer=(t,plain)=>handleSave(new Request(t.url,{method:plain?'PUT':'GET',headers:{Authorization:'Bearer '+t.ticket,...(plain?{'Content-Type':'application/octet-stream'}:{})},...(plain?{body:plain}:{})}),db,bucket,workerConfig);
  const list=()=>cloudSaves({...c,path:'game-saves',method:'GET'});
  const first=Buffer.from('first snapshot');
  await assert.rejects(()=>upload(first));
  await consent(true);await consent(true,other);
  await assert.rejects(()=>ticket('download',{},other));
  const a=await upload(first);assert.equal((await transfer(a,first)).status,200);
  assert.equal((await transfer(a,first)).status,403);
  assert.equal(data.size,1);assert.ok(![...data.values()][0].equals(first));
  const second=Buffer.from('second snapshot'),b=await upload(second,a.version),stale=await upload(second,a.version);
  assert.equal((await transfer(b,second)).status,200);
  assert.equal((await transfer(stale,second)).status,409);
  const d=await ticket('download',{version:a.version});assert.deepEqual(Buffer.from(await (await transfer(d)).arrayBuffer()),first);
  const third=Buffer.from('third snapshot'),t=await upload(third,b.version);assert.equal((await transfer(t,third)).status,200);
  assert.equal(data.size,2);await assert.rejects(()=>ticket('download',{version:a.version}));
  const current=await list();assert.equal(current.items[0].version,t.version);assert.equal(current.items[0].previous,b.version);assert.equal(current.usage,second.length+third.length+56);
  const large=Buffer.alloc(65500,1),q=await upload(large,t.version);assert.equal((await transfer(q,large)).status,409);
  assert.equal(data.size,2);
  const bad=await upload(first,t.version);assert.equal((await transfer(bad,Buffer.alloc(first.length))).status,400);
  const revocation=await ticket('download');await consent(false);assert.equal((await transfer(revocation)).status,409);
  await consent(true);const revoked=await ticket('download');db.conn.exec("UPDATE entitlements SET status='REVOKED' WHERE id='ent'");
  assert.equal((await transfer(revoked)).status,409);assert.equal((await list()).items[0].version,t.version);
 }finally{db.conn.close();rmSync(dir,{recursive:true,force:true});}
});
