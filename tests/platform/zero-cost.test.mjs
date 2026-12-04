import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { zeroCostStaging } from '../../tools/platform/staging-config.mjs';
import { platform, configuration } from '../../tools/platform/service.mjs';
const current=JSON.parse(await readFile(new URL('../../wrangler.jsonc',import.meta.url),'utf8'));
const env={SYSONE_STAGING_WORKER:'sysone-web-staging',SYSONE_STAGING_D1_ID:'11111111-1111-4111-8111-111111111111',SYSONE_STAGING_KV_ID:'2'.repeat(32)};
test('Zero-cost staging only binds independent D1/KV, without R2, cron or production domains',()=>{
  const cfg=zeroCostStaging(current,{env});
  assert.equal(cfg.main,'.open-next/worker.js'); assert.equal(cfg.vars.SYSONE_ZERO_COST,'1');
  for(const k of ['r2_buckets','triggers','routes','durable_objects','queues']) assert.equal(Object.hasOwn(cfg,k),false,k);
  assert.equal(cfg.name,env.SYSONE_STAGING_WORKER); assert.equal(cfg.d1_databases[0].database_id,env.SYSONE_STAGING_D1_ID);
  assert.throws(()=>zeroCostStaging(current,{env:{...env,SYSONE_STAGING_WORKER:current.name}}));
  assert.throws(()=>zeroCostStaging(current,{env:{...env,SYSONE_STAGING_D1_ID:current.d1_databases[0].database_id}}));
  assert.throws(()=>zeroCostStaging(current,{env:{...env,SYSONE_STAGING_KV_ID:current.kv_namespaces[0].id}}));
  assert.throws(()=>zeroCostStaging(current,{env:{...env,SYSONE_STAGING_D1_ID:'00000000-0000-4000-8000-000000000001'}}));
  assert.equal(zeroCostStaging(current,{local:true}).workers_dev,false);
});
test('Zero-cost storage routes fail closed before DB/object access',async()=>{
  const cfg=configuration({SYSONE_ZERO_COST:'1'});
  for(const path of ['owner/package','owner/objects/'+'a'.repeat(64),'packages/demo','packages/demo/objects/'+'a'.repeat(64),'runtime/token','runtime/document/demo']){
    const r=await platform(new Request('https://example.invalid/api/v1/'+path),path,null,null,cfg);
    assert.equal(r.status,503,path); assert.equal((await r.json()).error,'package_storage_disabled');
  }
});
