import test from 'node:test';
import assert from 'node:assert/strict';
import {navigationMotion} from '../../public/project-one/platform/scene.mjs';
test('Library fallback uses the shared bounded motion and mirrors direction in Max',()=>{
 const p=navigationMotion('home','library',1500,false,'max');
 assert.equal(p.exit[1].opacity,0);
 assert.equal(p.enter[0].transform,'translateX(16px)');
 assert.equal(p.enter[1].opacity,1);
 const r=navigationMotion('library','home',1500,false,'max');
 assert.equal(r.enter[0].transform,'translateX(-16px)');
 assert.equal(p.exitOptions.duration+p.enterOptions.duration,180);
});
test('Account selection is a fade; accessibility and performance are honored',()=>{
 const p=navigationMotion('welcome','profiles',1200);
 assert.equal(p.enter[0].transform,'translateX(0px)');
 assert.equal(p.enter[0].opacity,0);
 assert.equal(navigationMotion('home','library',1200,true),null);
 assert.equal(navigationMotion('home','store',1200),null);
 const eco=navigationMotion('home','library',1200,false,'performance');
 assert.equal(eco.exitOptions.duration+eco.enterOptions.duration,90);
});
