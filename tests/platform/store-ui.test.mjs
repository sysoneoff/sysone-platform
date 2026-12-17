import test from 'node:test';
import assert from 'node:assert/strict';
import {filterCatalog,compatibility} from '../../public/project-one/platform/store.mjs';
import {routeSnapshot} from '../../public/project-one/platform/navigation.mjs';
const items=[{product:'a',name:'Alpha',kind:'GAME',price:0,runtime:'windows.exe/1',created:'2026-01-01'},{product:'b',name:'Beta',kind:'SOFTWARE',price:10,runtime:'external/web',created:'2026-02-01'}];
test('Store filters real catalog and distinguishes runtime compatibility',()=>{
 assert.deepEqual(filterCatalog(items,{cost:'free',kind:'GAME',platform:'windows'}).map(x=>x.product),['a']);
 assert.deepEqual(filterCatalog(items,{sort:'new'}).map(x=>x.product),['b','a']);
 assert.deepEqual(filterCatalog(items,{cost:'owned'},new Set(['b'])).map(x=>x.product),['b']);
 assert.equal(compatibility('web/1'),'Windows + Browser');
 assert.equal(compatibility('windows.exe/1'),'Windows');
});
test('product navigation retains only a valid product identifier',()=>{
 assert.deepEqual(routeSnapshot('product',{product:'game-a',token:'private'}).params,{product:'game-a'});
 assert.deepEqual(routeSnapshot('product',{product:'../../secret'}).params,{});
});
test('Price sorting ignores legacy values and keeps unpriced key products last',()=>{
 const priced=[...items,{...items[1],product:'c',price:1,priceUzs:52000},{...items[1],product:'d',price:2,priceUzs:12000}];
 assert.deepEqual(filterCatalog(priced,{sort:'low'}).map(p=>p.product),['a','d','c','b']);
 assert.deepEqual(filterCatalog(priced,{sort:'high'}).map(p=>p.product),['c','d','a','b']);
});

test('Store offers name ordering in both directions without changing catalog input',()=>{
 assert.deepEqual(filterCatalog(items,{sort:'name'}).map(x=>x.product),['a','b']);
 assert.deepEqual(filterCatalog(items,{sort:'name-desc'}).map(x=>x.product),['b','a']);
 assert.equal(items[0].product,'a');
});
