import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {studioNavigation} from '../../public/project-one/platform/owner-dashboard.mjs';
const read=n=>readFileSync(new URL('../../public/project-one/platform/'+n,import.meta.url),'utf8');
test('Console 3 restores semantic groups and compact operational controls without changing authorization',()=>{
 const css=read('platform.css'),owner=read('owner.mjs');
 for(const token of ['--ui3-surface','--ui3-border','--ui3-radius','--ui3-control'])assert.ok(css.includes(token));
 assert.match(css,/\.settingsGroup,\.publisherRail,\.publisherMain/);
 assert.match(css,/\.ownerV3AdminGrid/);
 assert.match(owner,/const nodes=entries\.filter\(n=>ids\.includes\(n\[0\]\)\)/);
 assert.match(owner,/active\?\.\[4\]\.length/);
 assert.deepEqual(studioNavigation({scopes:['catalog.write'],elevated:false,profile:{id:'a'}}).map(x=>x[0]),['overview','catalog','distribution']);
 assert.deepEqual(studioNavigation({scopes:['owner'],elevated:false,profile:{id:'o'}}),[]);
});
