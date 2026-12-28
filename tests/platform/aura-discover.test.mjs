import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const root=new URL('../../public/project-one/platform/',import.meta.url);
const source=async name=>readFile(new URL(name,root),'utf8');
test('Discover supports safe live status, cancellation and retry',async()=>{
 const s=await source('screens.mjs');
 assert.match(s,/id:'auraGlobalSearch'/);
 assert.match(s,/'aria-live':'polite'/);
 assert.match(s,/active\?\.abort\(\)/);
 assert.match(s,/n!==stamp\|\|!input\.isConnected/);
 assert.match(s,/controller\.signal/);
 assert.match(s,/Qayta urinish/);
 assert.match(s,/q.length<2/);
 assert.match(s,/maxLength:120/);
});
test('Discover shortcut excludes active dialogs, product runtime and editable fields',async()=>{
 const s=await source('app.mjs');
 const shortcut=s.slice(s.indexOf("if((e.ctrlKey||e.metaKey)"),s.indexOf("if (dockShortcut"));
 assert.match(shortcut,/e\.key\.toLowerCase\(\)==='k'/);
 for(const predicate of ['!transitioning','!dockOpen()',"!$('#sheet').open","!$('#productRuntime')",'input,textarea,select','booting'])assert.ok(shortcut.includes(predicate));
 assert.match(s,/state.route==='search'\)main.querySelector\('#auraGlobalSearch'\)\?\.focus/);
});
test('Home grid preserves ordinary vertical scrolling and direct entry no longer waits for splash',async()=>{
 const a=await source('app.mjs'),b=await source('design.mjs');
 assert.match(a,/Math\.abs\(e\.deltaY\)>=Math\.abs\(e\.deltaX\)\)return/);
 const web=b.slice(b.indexOf('if (!window.chrome?.webview'),b.indexOf('  let prior;'));
 assert.match(web,/await initializer\(\)/);
 assert.match(web,/box\.hidden = true/);
 assert.doesNotMatch(web,/sleep\(|new Audio\(|setTimeout\(/);
});
