import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { localDB } from '../../tools/platform/local-db.mjs';
import { platform } from '../../tools/platform/service.mjs';
import { hash } from '../../tools/platform/common.mjs';
import { externalSpec } from '../../tools/platform/external.mjs';

test('external product publication, purchase and one-time server exchange', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'sysone-external-'));
  const db = localDB(dir), config = { factorKey: randomBytes(32).toString('hex'), zeroCost: true };
  t.after(async () => { db.conn.close(); await rm(dir, { recursive:true, force:true }); });
  for (const [id,role] of [['owner','OWNER'],['buyer','USER'],['stranger','USER']]) {
    await db.batch([["INSERT INTO users(id,name,role) VALUES(?,?,?)",id,id,role], ["INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES(?,?,?,datetime('now','+1 hour'))",id+'-session',id,hash(id+'-token')]]);
  }
  await db.batch([['INSERT INTO so_stepups VALUES(?,unixepoch()+600)','owner-session']]);
  const origin='https://sysone.example.com', key=randomBytes(32).toString('hex'), external={url:'https://products.example.com/launch',keyHash:hash(key)};
  async function call(path, body, account, extra={}) {
    const headers={...(body===undefined?{}:{'content-type':'application/json'}),...(account?{cookie:'sysone_session='+account+'-token',origin}:{}),...extra};
    const req=new Request(origin+'/api/v1/'+path,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body)});
    const res=await platform(req,path,db,null,config); return {status:res.status,data:await res.json()};
  }
  async function ok(...args) { const r=await call(...args); assert.equal(r.status,200,JSON.stringify(r.data)); return r.data; }
  const draft={product:'external-qa',base:0,name:'QA External',kind:'SOFTWARE',about:'Test only',price:0,state:'live',external};
  assert.equal((await call('owner/catalog',draft,'stranger')).status,403);
  assert.equal((await call('owner/catalog',{...draft,external:{...external,url:'http://products.example.com'}},'owner')).status,400);
  await ok('owner/catalog',draft,'owner');
  const pub=await ok('catalog'); assert.equal(pub.items[0].runtime,'external/web'); assert.equal(pub.items[0].installable,0); assert.ok(!JSON.stringify(pub).includes(external.keyHash));
  const admin=await ok('owner/catalog',undefined,'owner'); assert.ok(!JSON.stringify(admin).includes(external.keyHash));
  assert.equal((await call('external/issue',{product:draft.product},'stranger')).status,409);
  assert.equal((await call('external/issue',{product:draft.product})).status,403);
  await ok('purchases',{product:draft.product,revision:1,key:'external-qa-purchase-01'},'buyer');
  assert.equal((await ok('library',undefined,'buyer')).items[0].runtime,'external/web');
  const issue=()=>ok('external/issue',{product:draft.product},'buyer');
  const redeem=(ticket,k=key,product=draft.product)=>call('external/redeem',{product,ticket,key:k});
  const first=await issue(); assert.equal(first.url,external.url); assert.equal(first.expiresIn,60);
  const frame = async (ticket, account='buyer', headers={}) => platform(new Request(origin+'/api/v1/external/frame', {method:'POST',headers:{origin,cookie:'sysone_session='+account+'-token','content-type':'application/x-www-form-urlencoded','sec-fetch-site':'same-origin','sec-fetch-dest':'iframe',...headers},body:new URLSearchParams({product:draft.product,ticket})}),'external/frame',db,null,config);
  const embedded = await frame(first.ticket);
  assert.equal(embedded.status,200);
  assert.equal(embedded.headers.get('cache-control'),'private, no-store');
  assert.match(embedded.headers.get('content-security-policy'),/frame-src https:\/\/products\.example\.com; form-action https:\/\/products\.example\.com; frame-ancestors 'self'/);
  const html = await embedded.text(); assert.ok(html.includes('method="post"')); assert.ok(html.includes('sandbox="allow-scripts allow-forms allow-same-origin"')); assert.ok(html.includes(first.ticket));
  assert.equal((await frame(first.ticket,'buyer',{'sec-fetch-dest':'document'})).status,403);
  assert.equal((await frame(first.ticket,'buyer',{origin:'https://evil.example.com'})).status,403);
  assert.notEqual((await frame(first.ticket,'stranger')).status,200);
  assert.equal((await ok('external/status',{product:draft.product},'buyer')).account,'buyer');
  assert.notEqual((await call('external/status',{product:draft.product},'stranger')).status,200);

  assert.equal((await redeem(first.ticket,'0'.repeat(64))).status,403);
  assert.equal((await redeem(first.ticket,key,'other')).status,403);
  assert.equal((await call('external/redeem',{product:draft.product,ticket:first.ticket,key},'buyer')).status,403);
  const success=await redeem(first.ticket); assert.equal(success.status,200); assert.match(success.data.subject,/^[a-f0-9]{64}$/); assert.ok(!JSON.stringify(success.data).includes('buyer'));
  assert.equal((await redeem(first.ticket)).status,403);
  assert.notEqual((await frame(first.ticket)).status,200);
  const second=await issue(); const parallel=await Promise.all([redeem(second.ticket),redeem(second.ticket)]); assert.equal(parallel.filter(r=>r.status===200).length,1); assert.equal(parallel.find(r=>r.status===200).data.subject,success.data.subject);
  const expired=await issue(); await db.batch([['UPDATE so_external_tickets SET expires=unixepoch()-1 WHERE digest=?',hash(expired.ticket)]]); assert.equal((await redeem(expired.ticket)).status,403);
  const revoked=await issue(); await db.batch([["UPDATE entitlements SET status='REVOKED' WHERE user_id='buyer'"]]); assert.notEqual((await redeem(revoked.ticket)).status,200); assert.notEqual((await call('external/status',{product:draft.product},'buyer')).status,200);
  await db.batch([["UPDATE entitlements SET status='ACTIVE' WHERE user_id='buyer'"]]);
  // Simulate expiry after dispatcher authentication but before the guarded transaction.
  const raceTicket=await issue();
  const originalBatch=db.batch;
  const expireBeforeGuard=async (fn)=>{
    let injected=false;
    db.batch=async statements=>{
      if(!injected&&statements.some(([q])=>q.includes('EXISTS(SELECT 1 FROM so_catalog WHERE product=? AND revision=?)'))){
        injected=true;
        await originalBatch([["UPDATE sessions SET expires_at=datetime('now','-1 minute') WHERE id=?",'buyer-session']]);
      }
      return originalBatch(statements);
    };
    try{
      const r=await fn();assert.ok(injected,'expiry must occur inside the authorization race');assert.notEqual(r.status,200);
    }finally{
      db.batch=originalBatch;
      await originalBatch([["UPDATE sessions SET expires_at=datetime('now','+1 hour') WHERE id=?",'buyer-session']]);
    }
  };
  await expireBeforeGuard(()=>call('external/issue',{product:draft.product},'buyer'));
  await expireBeforeGuard(()=>call('external/status',{product:draft.product},'buyer'));
  await expireBeforeGuard(()=>frame(raceTicket.ticket));
  assert.equal((await redeem(raceTicket.ticket)).status,200);
  const stale=await issue(); await ok('owner/catalog',{...draft,base:1,state:'hidden',external:null},'owner'); assert.equal((await redeem(stale.ticket)).status,403); assert.equal((await call('external/issue',{product:draft.product},'buyer')).status,404);
});

test('external origin validation rejects credential, query, same-origin and local URLs', () => {
  for (const url of ['https://user:pass@products.example.com/','https://products.example.com/?secret=x','https://sysone.example.com/','https://127.0.0.1/','https://host.local/','http://products.example.com/']) assert.throws(()=>externalSpec({url,keyHash:'a'.repeat(64)},'https://sysone.example.com'));
});
