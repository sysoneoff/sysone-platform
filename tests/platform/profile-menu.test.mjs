import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {profileRole,profileSummary} from '../../public/project-one/platform/profile-menu.mjs';
test('profile summary uses real facts and distinguishes unknown values',()=>{
 assert.equal(profileRole({role:'OWNER'},[]),'Owner');
 assert.equal(profileRole({role:'USER'},['catalog.write']),'Admin');
 assert.equal(profileRole({child:true},[]),'Farzand profili');
 assert.equal(profileSummary(null),null);
 const s=profileSummary({profile:{name:'Test',role:'USER'},scopes:[]},{balance:0},[{product:'a'}],['library']);
 assert.equal(s.library,null);assert.equal(s.balance,0);assert.equal(s.email,'Kiritilmagan');
 assert.equal(profileSummary({profile:{name:'Test'}},{},[]).balance,null);
});
test('shared dialog separates direct children and keeps responsive layouts',()=>{
 const css=readFileSync(new URL('../../public/project-one/platform/platform.css',import.meta.url),'utf8');
 const ui=readFileSync(new URL('../../public/project-one/platform/ui.mjs',import.meta.url),'utf8');
 assert.match(css,/#sheetBody\{display:flex;flex-wrap:wrap;align-items:flex-start;gap:14px/);
 assert.match(css,/#sheet\[data-layout="account"\],#sheet\[data-layout="download"\]/);
 assert.match(ui,/d.dataset.layout=body.querySelector/);
});
