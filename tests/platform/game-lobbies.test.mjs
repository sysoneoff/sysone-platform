import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {localDB} from '../../tools/platform/local-db.mjs';
import {platform} from '../../tools/platform/service.mjs';
import {hash} from '../../tools/platform/common.mjs';
test('singleplayer stays independent; multiplayer lobbies are opt-in, entitled and bounded',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'sysone-lobby-')),db=localDB(dir);
 t.after(async()=>{db.conn.close();await rm(dir,{recursive:true,force:true});});
 for(const u of ['owner','a','b','c','stranger']){
  await db.batch([['INSERT INTO users(id,name,role) VALUES(?,?,?)',u,u,u==='owner'?'OWNER':'USER'],["INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES(?,?,?,datetime('now','+1 hour'))",u+'-s',u,hash(u+'-t')]]);
 }
 for(const p of ['solo','multi'])await db.batch([['INSERT INTO products(id,slug,name) VALUES(?,?,?)',p,p,p],["INSERT INTO so_editions(product,revision,name,about,kind,price,state,author) VALUES(?,1,?,'','GAME',0,'live','owner')",p,p]]);
 await db.batch([["INSERT INTO so_multiplayer_products(product,eos_product_id,sandbox_id,deployment_id,client_id,protocol,max_players,enabled,revision,updated_by) VALUES('multi','product-qa','sandbox-qa','deployment-qa','client-qa','1.0',2,1,1,'owner')"]]);
 const cfg={zeroCost:true,gameLobbies:false},origin='https://sysone.example.com';
 async function call(path,u,b){
  const r=await platform(new Request(origin+'/api/v1/'+path,{method:'POST',headers:{origin,'content-type':'application/json',cookie:'sysone_session='+u+'-t'},body:JSON.stringify(b)}),path,db,null,cfg);
  return {status:r.status,data:await r.json()};
 }
 for(const u of ['a','b','c'])for(const p of ['solo','multi'])assert.equal((await call('purchases',u,{product:p,revision:1,key:'lobby-qa-purchase-'+u+'-'+p})).status,200);
 const mode=await call('multiplayer/mode','a',{product:'solo'});
 assert.equal(mode.status,200);assert.equal(mode.data.mode,'singleplayer');assert.equal(mode.data.lobbyEnabled,false);
 assert.equal((await call('multiplayer/lobby/create','a',{product:'multi'})).status,503);
 cfg.gameLobbies=true;
 const route=(action,u,b)=>call('multiplayer/lobby/'+action,u,b);
 assert.equal((await route('create','a',{product:'solo'})).status,404);
 const created=await route('create','a',{product:'multi'});assert.equal(created.status,200);
 const lobby=created.data.lobby;assert.equal(created.data.transportReady,false);
 assert.notEqual((await route('join','stranger',{lobby})).status,200);
 assert.equal((await route('join','b',{lobby})).status,200);
 assert.notEqual((await route('join','c',{lobby})).status,200);
 assert.notEqual((await route('status','c',{lobby})).status,200);
 assert.notEqual((await route('start','a',{lobby})).status,200);
 for(const u of ['a','b'])assert.equal((await route('ready',u,{lobby,ready:true})).status,200);
 assert.notEqual((await route('start','b',{lobby})).status,200);
 await db.batch([["UPDATE sessions SET expires_at=datetime('now','-1 minute') WHERE id='b-s'"]]);
 assert.notEqual((await route('start','a',{lobby})).status,200);
 await db.batch([["UPDATE sessions SET expires_at=datetime('now','+1 hour') WHERE id='b-s'"]]);
 assert.equal((await route('start','a',{lobby})).status,200);
 const status=await route('status','b',{lobby});assert.equal(status.status,200);assert.equal(status.data.state,'started');assert.equal(status.data.transportReady,false);
 await db.batch([["UPDATE so_multiplayer_products SET enabled=0,revision=2 WHERE product='multi'"]]);
 assert.notEqual((await route('status','b',{lobby})).status,200);
 assert.equal((await route('leave','a',{lobby})).status,200);
 assert.equal((await db.all('SELECT * FROM so_game_lobby_members')).length,0);
 assert.equal((await call('multiplayer/mode','a',{product:'solo'})).data.mode,'singleplayer');
 assert.deepEqual(await db.all('PRAGMA foreign_key_check'),[]);
});
