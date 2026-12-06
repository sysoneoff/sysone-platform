import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
test('optional shell precache and notification polling are bounded',()=>{
 const app=read('public/project-one/platform/app.mjs'),sw=read('public/project-one/platform/sw.js');
 assert.match(app,/addEventListener\('load',idle,\{once:true\}\)/);
 assert.match(app,/setInterval\(pollActivity, 60000\)/);
 assert.match(app,/finally \{notificationPending=false;\}/);
 assert.match(sw,/i\+=3/);
 assert.match(sw,/controller.abort\(\),12000/);
 assert.match(sw,/Asset integrity mismatch/);
});
test('boot audio waits for activation and no-transform is scoped to public shell',()=>{
 assert.match(read('public/project-one/platform/design.mjs'),/navigator.userActivation\?\.isActive/);
 const h=read('public/_headers');assert.match(h,/no-transform/);assert.doesNotMatch(h,/\/api\//);
});
