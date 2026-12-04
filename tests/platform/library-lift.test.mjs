import test from 'node:test';
import assert from 'node:assert/strict';
import { isConsoleRoute, railLift, libraryStatus } from '../../public/project-one/platform/scene.mjs';
test('Home and Library share the console rail while other pages do not',()=>{
  for(const route of ['home','apps','games','library']) assert.equal(isConsoleRoute(route),true);
  for(const route of ['store','settings','signin']) assert.equal(isConsoleRoute(route),false);
});
test('Rail moves from its previous visual position in both directions',()=>{
  assert.equal(railLift({top:560},{top:180}),380);
  assert.equal(railLift({top:180},{top:560}),-380);
  assert.equal(railLift(null,{top:180}),0);
});
test('Library distinguishes owned web, installed and uninstalled native products',()=>{
  const p={product:'game',installable:1,runtime:'native.canvas/1'};
  assert.equal(libraryStatus(p,['game'],true),'installed');
  assert.equal(libraryStatus(p,[],true),'not-installed');
  assert.equal(libraryStatus({...p,runtime:'external/web'},[],false),'web');
  assert.equal(libraryStatus({...p,installable:0},[],true),'unavailable');
});
