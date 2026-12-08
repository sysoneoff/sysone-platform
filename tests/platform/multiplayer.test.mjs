import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {localDB} from '../../tools/platform/local-db.mjs';
import {platform} from '../../tools/platform/service.mjs';
import {hash} from '../../tools/platform/common.mjs';
import {multiplayerSpec} from '../../tools/platform/multiplayer.mjs';
const spec={product:'qa-game',base:0,eosProductId:'qa-product-001',sandboxId:'qa-sandbox-001',deploymentId:'qa-deploy-001',clientId:'qa-client-001',protocol:'1.0',maxPlayers:6,enabled:true};
test('EOS registry rejects credentials and invalid configuration',()=>{
 assert.deepEqual(multiplayerSpec(spec),spec);
 for(const extra of [{clientSecret:'never'},{maxPlayers:1},{enabled:'true'},{protocol:'bad space'},{deploymentId:'x'}]) assert.throws(()=>multiplayerSpec({...spec,...extra}));
});
test('EOS registry requires owner MFA, ownership, active game and unique deployment',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'sysone-multiplayer-')),db=localDB(dir);
 t.after(async()=>{db.conn.close();await rm(dir,{recursive:true,force:true});});
 for(const [id,role] of [['owner','OWNER'],['buyer','USER'],['stranger','USER']]) await db.batch([
  ['INSERT INTO users(id,name,role) VALUES(?,?,?)',id,id,role],
  ["INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES(?,?,?,datetime('now','+1 hour'))",id+'-s',id,hash(id+'-t')]
 ]);
 for(const p of ['qa-game','qa-other']) await db.batch([
  ['INSERT INTO products(id,slug,name) VALUES(?,?,?)',p,p,p],
  ["INSERT INTO so_editions(product,revision,name,about,kind,price,state,author) VALUES(?,1,?,'','GAME',0,'live','owner')",p,p]
 ]);
 const origin='https://sysone.example.com';
 async function call(path,body,user) {
  const r=await platform(new Request(origin+'/api/v1/'+path,{method:body===undefined?'GET':'POST',headers:{origin,'content-type':'application/json',...(user?{cookie:'sysone_session='+user+'-t'}:{})},body:body===undefined?undefined:JSON.stringify(body)}),path,db,null,{zeroCost:true});
  return {status:r.status,data:await r.json()};
 }
 assert.equal((await call('owner/multiplayer',spec,'owner')).status,403);
 await db.batch([["INSERT INTO so_stepups VALUES('owner-s',unixepoch()+600)"]]);
 assert.equal((await call('owner/multiplayer',spec,'stranger')).status,403);
 const initial=await call('owner/multiplayer',undefined,'owner');
 assert.equal(initial.status,200);assert.ok(initial.data.items.every(x=>x.mode==='singleplayer'&&x.configuration===null));
 assert.equal((await call('owner/multiplayer',spec,'owner')).status,200);
 const configured=await call('owner/multiplayer',undefined,'owner');
 assert.equal(configured.data.items.find(x=>x.product===spec.product).mode,'multiplayer');
 assert.equal(configured.data.items.find(x=>x.product==='qa-other').mode,'singleplayer');
 assert.equal((await call('owner/multiplayer',spec,'owner')).status,409);
 assert.equal((await call('owner/multiplayer',{...spec,product:'qa-other'},'owner')).status,409);
 assert.equal((await call('multiplayer/config',{product:spec.product},'stranger')).status,409);
 assert.equal((await call('purchases',{product:spec.product,revision:1,key:'multiplayer-qa-purchase-1'},'buyer')).status,200);
 const cfg=await call('multiplayer/config',{product:spec.product},'buyer');
 assert.equal(cfg.status,200);assert.equal(cfg.data.maxPlayers,6);assert.equal(cfg.data.runtimeVerified,false);assert.equal(cfg.data.provider,'eos');
 assert.equal((await call('owner/multiplayer',{...spec,base:1,enabled:false},'owner')).status,200);
 assert.equal((await call('multiplayer/config',{product:spec.product},'buyer')).status,404);
 const disabled=await call('owner/multiplayer',undefined,'owner');
 assert.equal(disabled.data.items.find(x=>x.product===spec.product).mode,'multiplayer');
 assert.equal(disabled.data.items.find(x=>x.product===spec.product).configuration.enabled,false);
 assert.deepEqual(await db.all('PRAGMA foreign_key_check'),[]);
});
