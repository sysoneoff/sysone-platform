import test from 'node:test';
import assert from 'node:assert/strict';
import {createCatalogCache,publicCatalog,isCatalogUnavailable,MAX_AGE,CACHE_KEY} from '../../public/project-one/platform/offline-catalog.mjs';
const sample={items:[{product:'game',name:'Game',kind:'GAME',revision:1,price:10,token:'secret',account:'user',installable:1,runtime:'windows.exe/1'}],wallet:100,session:'secret'};
function fixture(){const map=new Map();let now=10000;const storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};return {cache:createCatalogCache(()=>storage,()=>now),map,advance:n=>now+=n};}
test('offline catalog stores only explicit public metadata, never account or token',()=>{
 const {cache,map}=fixture();assert.equal(cache.save(sample),true);const raw=map.get(CACHE_KEY);assert.ok(!/secret|wallet|account|session|token/.test(raw));const row=cache.read();assert.equal(row.offline,true);assert.equal(row.items[0].product,'game');assert.equal(row.items[0].price,10);
});
test('expired, corrupt, duplicate and future snapshots fail closed',()=>{
 const {cache,map,advance}=fixture();cache.save(sample);advance(MAX_AGE+1);assert.equal(cache.read(),null);assert.equal(map.has(CACHE_KEY),false);
 cache.save(sample);advance(-1);assert.equal(cache.read(),null);
 map.set(CACHE_KEY,'broken');assert.equal(cache.read(),null);
 assert.throws(()=>publicCatalog({items:[sample.items[0],sample.items[0]]}));
 assert.equal(cache.save({items:[{...sample.items[0],price:-1}]}),false);
});
test('fallback only for transport or gateway errors',()=>{
 assert.equal(isCatalogUnavailable(new TypeError('network')),true);assert.equal(isCatalogUnavailable({name:'TimeoutError'}),true);assert.equal(isCatalogUnavailable({status:503}),true);assert.equal(isCatalogUnavailable({status:403}),false);assert.equal(isCatalogUnavailable({status:404}),false);
});
