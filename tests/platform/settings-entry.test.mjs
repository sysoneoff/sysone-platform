import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const shell=readFileSync(new URL('../../public/project-one/platform/app.mjs',import.meta.url),'utf8');
const dock=readFileSync(new URL('../../public/project-one/platform/command-dock.mjs',import.meta.url),'utf8');
test('Settings UI is opened through Control Center, not a separate shell shortcut',()=>{
  assert.doesNotMatch(shell,/quick-settings/);
  assert.doesNotMatch(shell,/go\(['"]settings['"]\)/);
  assert.match(shell,/n\.id !== 'settings'/);
  assert.match(shell,/btn\(glyph\('studio'\),center/);
  assert.match(dock,/link\('settings',desc\('more'\)/);
});
