import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runtimeIcons} from '../../public/project-one/platform/store.mjs';
import { isConsoleRoute, railLift, libraryStatus, filterOwnedLibrary } from '../../public/project-one/platform/scene.mjs';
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

test('Library selection uses owned product, real status, keyboard and responsive columns',()=>{
 const a=readFileSync(new URL('../../public/project-one/platform/app.mjs',import.meta.url),'utf8');
 assert.ok(a.includes('const owned = account ? state.lib : []'));
 assert.ok(a.includes('libraryStatus(p,ids,Boolean(window.chrome?.webview))'));
 assert.ok(a.includes("cards.forEach((card,j)=>card.setAttribute('aria-pressed',String(i===j)))"));
 assert.ok(a.includes('()=>selected&&detail(selected,go)'));
 assert.ok(a.includes('cards.filter(card=>card.offsetTop===cards[0].offsetTop).length'));
 assert.deepEqual(runtimeIcons('web/1'),['pc','browser']);assert.deepEqual(runtimeIcons('windows.exe/1'),['pc']);assert.deepEqual(runtimeIcons('external/web'),['browser']);assert.deepEqual(runtimeIcons('unknown'),[]);
});

 test('Owned library search and platform/installation filtering preserve ownership',()=>{
 const rows=[{product:'z',name:'Zeta',runtime:'windows.exe/1'},{product:'a',name:'Alpha',runtime:'web/1'},{product:'b',name:'Beta',runtime:'external/web'}];
 const keys=x=>x.map(p=>p.product);
 assert.deepEqual(keys(filterOwnedLibrary(rows)),['a','b','z']);
 assert.deepEqual(keys(filterOwnedLibrary(rows,{query:' ALP '})),['a']);
 assert.deepEqual(keys(filterOwnedLibrary(rows,{filter:'browser',order:'desc'})),['b','a']);
 assert.deepEqual(keys(filterOwnedLibrary(rows,{filter:'windows'})),['a','z']);
 assert.deepEqual(keys(filterOwnedLibrary(rows,{filter:'installed'},['a','not-owned'],true)),['a']);
 assert.deepEqual(keys(filterOwnedLibrary(rows,{filter:'not-installed'},['a'],true)),['b','z']);
 assert.deepEqual(keys(filterOwnedLibrary(rows,{filter:'installed'},['a'],false)),[]);
 assert.deepEqual(keys(rows),['z','a','b']);
});
