import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../../public/project-one/'+p,import.meta.url),'utf8');
test('Owner Studio runs in the current Launcher and preserves its authorization gate',()=>{
 const owner=read('platform/owner.mjs'),app=read('platform/app.mjs'),legacy=read('index.html');
 assert.doesNotMatch(owner,/index\.html#studio/);
 assert.match(owner,/params\.section === 'design'/);
 assert.match(owner,/has\('design\.publish'\) \? designer\(go\)/);
 assert.ok(owner.indexOf('if (!me.elevated)')<owner.indexOf("if (params.section === 'design')"));
 assert.match(owner,/baseEdition\(\)\.design/);
 assert.match(owner,/await publish\(base,draft\)/);
 assert.match(app,/await owner\(go,params\)/);
 assert.match(legacy,/view=owner&section=design/);
 assert.doesNotMatch(legacy,/main\.mjs/);
});
