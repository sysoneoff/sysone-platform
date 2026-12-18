import test from 'node:test';
import assert from 'node:assert/strict';
import { carouselOffset,scenePaused } from '../../public/project-one/platform/scene.mjs';
test('decorative scene yields to every foreground or invisible surface',()=>{
 assert.equal(scenePaused(),false);
 for(const key of ['hidden','booting','runtime','section','routeMotion','overlay'])assert.equal(scenePaused({[key]:true}),true,key);
 assert.equal(scenePaused({section:false,routeMotion:false,overlay:false}),false);
});
test('portrait rail keeps selected card at 18% of desktop width',()=>{
  const p=carouselOffset(1280,155,320);
  assert.ok(Math.abs(p.anchor-230.4)<.001);
  assert.ok(Math.abs(p.offset+89.6)<.001);
  const a=carouselOffset(1280,155,0);
  assert.ok(Math.abs(a.anchor-230.4)<.001);
  assert.equal(a.offset,a.anchor);
});
test('rail anchor remains inside narrow screens',()=>{
  for(const width of [320,375,768,1920]){
    const card=Math.min(168,width*.26);
    const p=carouselOffset(width,card,450);
    assert.ok(p.anchor>=12);
    assert.ok(p.anchor+card<=width-12);
    assert.ok(Math.abs(p.offset+450-p.anchor)<.001);
  }
});
