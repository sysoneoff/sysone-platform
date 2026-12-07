import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=n=>readFileSync(new URL('../../public/project-one/platform/'+n,import.meta.url),'utf8');
test('Owner MFA remains mandatory and resumes the requested subsection',()=>{
 const s=read('owner.mjs');
 assert.match(s,/if \(!me\?\.scopes\?\.length\) return empty/);
 assert.match(s,/if \(!me.elevated && \(isOwner \|\| !catalogAdmin \|\| params.section==='verify'\)\) return ownerVerification/);
 assert.match(s,/const catalogAdmin=!isOwner&&me.scopes.includes\('catalog.write'\)/);
 assert.match(s,/await api\('auth\/step-up',v\);\s*await refresh\(\);\s*await go\('owner',params\)/);
 assert.match(s,/code.inputMode='numeric'/);
 assert.match(s,/code.autocomplete='one-time-code'/);
 assert.match(s,/code.maxLength=6/);
 assert.match(s,/code.pattern='\[0-9\]\{6\}'/);
});
test('Verification stays centered and compact in the open layout',()=>{
 const app=read('app.mjs'),css=read('platform.css');
 assert.match(app,/name==='owner'&&node\?\.classList.contains\('ownerVerification'\)/);
 assert.match(app,/main.classList.add\('ownerVerificationPage'\);\s*head.remove\(\)/);
 assert.match(css,/ownerVerificationPage>\.pane\{[^}]*place-items:center/);
 assert.match(css,/\.ownerVerification\{[^}]*width:min\(100%,390px\)/);
 const open=css.slice(css.indexOf('/* UI-004 — OPEN:'));
 assert.match(open,/\.ownerVerification,\.ownerVerificationIcon,[\s\S]*?backdrop-filter:none!important/);
 assert.match(css,/input\[name="code"\]\{[^}]*width:min\(100%,240px\)/);
 assert.match(css,/\.ownerVerification \.controls>button\[type="submit"\]\{[^}]*justify-self:center/);
});
