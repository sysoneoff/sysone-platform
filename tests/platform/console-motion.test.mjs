import test from 'node:test';
import assert from 'node:assert/strict';
import { navigationMotion } from '../../public/project-one/platform/scene.mjs';
test('Home exits left before Library enters right; reverse is mirrored',()=>{
 const p=navigationMotion('home','library',1500);
 assert.equal(p.exit[1].opacity,0);
 assert.equal(p.exit[1].transform,'translateX(-180px)');
 assert.equal(p.enter[0].transform,'translateX(180px)');
 assert.equal(p.enter[0].filter,'blur(6px)');
 assert.equal(p.enter[1].opacity,1);
 const r=navigationMotion('library','home',1500);
 assert.equal(r.exit[1].transform,'translateX(180px)');
 assert.equal(r.enter[0].transform,'translateX(-180px)');
 assert.equal(p.exitOptions.duration+p.enterOptions.duration,460);
});
test('Account selection uses fade only and reduced motion skips transitions',()=>{
 const p=navigationMotion('welcome','profiles',1200);
 assert.equal(p.exit[1].transform,'translateX(0px)');
 assert.equal(p.enter[0].filter,'blur(0px)');
 assert.equal(p.enter[0].opacity,0);
 assert.equal(navigationMotion('home','library',1200,true),null);
 assert.equal(navigationMotion('home','store',1200),null);
});
