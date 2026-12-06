import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=n=>readFileSync(new URL('../../public/project-one/platform/'+n,import.meta.url),'utf8');
test('Boot entry catches module failures and limits recovery to shell cache',()=>{
 const html=read('index.html'),watch=read('boot-watch.js');
 assert.match(html,/boot-watch\.js/);assert.doesNotMatch(html,/src="\.\/app\.mjs"/);
 assert.match(watch,/import\('\.\/app\.mjs'\)\.catch/);
 assert.match(watch,/sysone-shell-/);
 assert.doesNotMatch(watch,/localStorage\.clear|sessionStorage\.clear|deleteDatabase/);
});
test('Secondary services are bounded and do not reject the complete startup',()=>{
 const ui=read('ui.mjs');
 assert.match(ui,/Promise\.allSettled\(keys\.map/);
 assert.match(ui,/AbortSignal\.timeout\(6000\)/);
 assert.match(ui,/state\.serviceIssues=keys\.filter/);
 assert.match(ui,/state\.me\?\.profile\?\.id===me\.profile\.id/);
});
