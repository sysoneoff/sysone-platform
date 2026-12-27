import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const shell=readFileSync(new URL('../../public/project-one/platform/app.mjs',import.meta.url),'utf8');
const dock=readFileSync(new URL('../../public/project-one/platform/command-dock.mjs',import.meta.url),'utf8');
test('Settings is directly discoverable in professional navigation and still available through Control Center',()=>{
  assert.doesNotMatch(shell,/quick-settings/);
  assert.doesNotMatch(shell,/go\(['"]settings['"]\)/);
  assert.match(shell,/const base=\[.*'settings'.*\]/);
  assert.match(shell,/btn\(glyph\('studio'\),center/);
  assert.match(dock,/link\('settings',desc\('more'\)/);
});

test('Smart Hub delegates settings access to the existing Control Center',()=>{
 const hub=shell.slice(shell.indexOf('async function smartHub()'),shell.indexOf('function selectedRailKey()'));
 assert.match(hub,/btn\('Control Center',\(\)=>center\(\)\)/);
 assert.doesNotMatch(hub,/go\(['"]settings['"]\)/);
});
