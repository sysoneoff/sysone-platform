import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {localDB} from '../../tools/platform/local-db.mjs';
import {hash} from '../../tools/platform/common.mjs';
import {platform} from '../../tools/platform/service.mjs';

test('bundle Product Key atomically grants missing products and preserves owned licenses',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'sysone-bundle-'));
  const db=localDB(dir);
  t.after(async()=>{db.conn.close();await rm(dir,{recursive:true,force:true});});
  db.conn.exec(`INSERT INTO users(id,name,role) VALUES('owner','Owner','OWNER'),('player','Player','USER');
    INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES
    ('owner','owner','${hash('owner')}',datetime('now','+1 day')),
    ('player','player','${hash('player')}',datetime('now','+1 day'));
    INSERT INTO so_stepups VALUES('owner',unixepoch()+600);
    INSERT INTO products(id,slug,name) VALUES('a','a','A'),('b','b','B'),('c','c','C');
    INSERT INTO so_editions(product,revision,name,about,kind,price,state,author) VALUES
    ('a',1,'A','','GAME',0,'live','owner'),('b',1,'B','','GAME',0,'live','owner'),
    ('c',1,'C','','GAME',0,'live','owner');`);
  const post=async(user,path,body)=>{
    const response=await platform(new Request('https://fixture.invalid/api/v1/'+path,{method:'POST',
      headers:{origin:'https://fixture.invalid',cookie:'sysone_session='+user,'content-type':'application/json'},
      body:JSON.stringify(body)}),path,db,{}, {factorKey:'ab'.repeat(32)});
    return {status:response.status,data:await response.json()};
  };
  const issue=products=>post('owner','owner/codes/issue',{kind:'bundle',products,hours:24,cap:1,count:1,value:0});
  const first=await issue(['a','b']);
  assert.equal(first.status,200);
  assert.deepEqual(first.data.products,['a','b']);
  assert.equal((await post('player','redeem',{code:first.data.code})).status,200);
  assert.equal((await db.first('SELECT COUNT(*) AS n FROM entitlements WHERE user_id=?','player')).n,2);
  assert.equal((await post('player','redeem',{code:first.data.code})).status,409);
  const second=await issue(['b','c']);
  assert.equal(second.status,200);
  const prior=await db.first('SELECT id FROM entitlements WHERE user_id=? AND product_id=?','player','b');
  assert.deepEqual((await post('player','redeem',{code:second.data.code})).data.products,['b','c']);
  assert.equal((await db.first('SELECT id FROM entitlements WHERE user_id=? AND product_id=?','player','b')).id,prior.id);
  assert.equal((await db.first('SELECT COUNT(*) AS n FROM entitlements WHERE user_id=?','player')).n,3);
  const allOwned=await issue(['a','c']);
  assert.equal((await post('player','redeem',{code:allOwned.data.code})).status,409);
  assert.equal((await db.first('SELECT COUNT(*) AS n FROM so_code_claims WHERE code_id=?',allOwned.data.codeId)).n,0);
});
