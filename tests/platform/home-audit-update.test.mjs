import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {auditEvent,auditSnapshot,apiAuditKind} from '../../public/project-one/platform/audit.mjs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
test('audit only accepts fixed categories, bounds memory and never captures secrets',()=>{
 assert.equal(apiAuditKind('packages/private-token'),'packages');
 assert.equal(apiAuditKind('secret-token'),'other');
 auditEvent('raw-password-secret');assert.equal(auditSnapshot(),'');
 for(let i=0;i<510;i++)auditEvent('api-packages-ok');
 assert.equal(auditSnapshot().split('\n').length,500);
 assert.doesNotMatch(auditSnapshot(),/secret|private-token/);
});
test('Home invokes existing authorized runtime, Enter uses the tile, audit is local',()=>{
 const a=read('public/project-one/platform/app.mjs'),c=read('desktop/ProjectOne/Program.cs'),w=read('desktop/ProjectOne/Workspace.cs');
 assert.match(a,/inventory\.account===account&&inventory\.ids\.includes/);
 assert.match(a,/kind:'product',action:'open'/);
 assert.match(a,/e.key==='Enter'&&homeRoutes/);
 assert.match(c,/kind"\]=="audit-event"&&localDesktopShell&&IsShellDocument/);
 assert.match(w,/if\(keys==Keys.F9\)/);
});
test('signed update checks recur and direct Update action preserves active product guards',()=>{
 const a=read('public/project-one/platform/app.mjs'),u=read('desktop/ProjectOne/LauncherUpdate.cs');
 assert.match(a,/btn\('Update',\(\)=>window.chrome.webview.postMessage\(\{kind:'launcher-update'\}\)/);
 assert.match(u,/Task.Delay\(TimeSpan.FromMinutes\(15\)\)/);
 assert.match(u,/productPanel!=null\|\|queuePumping\|\|activeJob!=null/);
 assert.match(u,/VerifyUpdate\(data.ToArray\(\),key\)/);
});
