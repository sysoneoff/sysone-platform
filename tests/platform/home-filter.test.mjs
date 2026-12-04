import test from 'node:test';
import assert from 'node:assert/strict';
import { homeProducts, wheelPixels } from '../../public/project-one/platform/scene.mjs';
const library = [
  {product:'game',kind:'GAME',installable:1,runtime:'native.canvas/1'},
  {product:'app',kind:'SOFTWARE',installable:1,runtime:'native.canvas/1'},
  {product:'web',kind:'SOFTWARE',installable:0,runtime:'external/web'},
  {product:'browser',kind:'GAME',installable:1,runtime:'web/1'},
  {product:'theme',kind:'THEME',installable:1,runtime:'native.canvas/1'},
];
const ids = x=>x.map(p=>p.product);
test('Home shows installed native and usable web products, not uninstalled items',()=>{
  assert.deepEqual(ids(homeProducts(library,['game','theme'],'home',true)),['game','web']);
  assert.deepEqual(ids(homeProducts(library,['game'],'games',true)),['game']);
  assert.deepEqual(ids(homeProducts(library,['game'],'apps',true)),['web']);
  assert.deepEqual(ids(homeProducts(library,['app'],'home',true)),['app','web']);
});
test('Browser shows owned browser runtimes without pretending native products are installed',()=>{
  assert.deepEqual(ids(homeProducts(library,[],'home',false)),['web','browser']);
  assert.deepEqual(ids(homeProducts([],[],'games',false)),[]);
});
test('Wheel normalizes mouse detents and horizontal touchpad movement',()=>{
  assert.equal(wheelPixels(0,3,1),48);
  assert.equal(wheelPixels(-80,4,0),-80);
  assert.equal(wheelPixels(0,-1,2,600),-600);
  assert.equal(wheelPixels(0,0,0),0);
});
