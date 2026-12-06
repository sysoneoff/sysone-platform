import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
test('desktop shell is installed locally and fails closed on missing resources',()=>{
 const h=read('desktop/ProjectOne/LocalShell.cs'),p=read('desktop/ProjectOne/Program.cs');
 assert.match(h,/public","project-one"/);assert.match(h,/CreateWebResourceResponse\(stream,200/);assert.match(h,/CreateWebResourceResponse\(null,404/);
 assert.match(h,/file.StartsWith\(root\+Path.DirectorySeparatorChar/);assert.match(p,/await ConfigureLocalShell\(core,environment\)/);
 assert.match(p,/localDesktopShell&&!IsShellDocument/);
});
test('local startup does not block on server and uses a separate shell profile',()=>{
 const app=read('public/project-one/platform/app.mjs'),ui=read('public/project-one/platform/ui.mjs');
 assert.match(app,/await boot\(async\(\)=>\{await go\('welcome'\);\}\);\s*syncDesktop/);
 assert.match(app,/!desktopLocal\(\) && 'serviceWorker'/);assert.match(app,/if\(desktopLocal\(\)&&\(!state.route\|\|document.body.classList.contains\('booting'\)\)\)return navigate/);
 assert.match(ui,/path==='catalog'&&body===undefined/);assert.match(ui,/catalogUntil=Date.now\(\)\+30000/);
});
test('online and isolated staging installers remain separate',()=>{
 assert.match(read('desktop/ProjectOne/build.ps1'),/\$Mode = "Online"/);
 assert.match(read('tools/project-one/package-windows.mjs'),/SYSONE_BUILD_MODE==='staging'/);
 assert.match(read('.github/workflows/project-one-windows.yml'),/build.ps1 -Mode Staging/);
});
