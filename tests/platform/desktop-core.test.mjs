import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
test('desktop core gates each user and mode before starting a launcher',()=>{
 const d=read('desktop/ProjectOne/DesktopCore.cs'),p=read('desktop/ProjectOne/Program.cs');
 assert.match(d,/WindowsIdentity.GetCurrent/);
 assert.match(d,/mutex.WaitOne\(0\)/);
 assert.match(d,/AbandonedMutexException/);
 assert.match(d,/if\(!IsPrimary\)Activation.Set/);
 assert.match(d,/local-staging/);
 assert.ok(p.indexOf('if(!instance.IsPrimary)return;')<p.indexOf('Application.Run(new Launcher(args,instance))'));
});
test('tray hide preserves native jobs, close cancels, and renderer recovery is bounded',()=>{
 const d=read('desktop/ProjectOne/DesktopCore.cs'),p=read('desktop/ProjectOne/Program.cs'),q=read('desktop/ProjectOne/DownloadQueue.cs');
 const hide=d.slice(d.indexOf('void HideDesktop()'),d.indexOf('void RestoreDesktop()'));
 assert.match(hide,/Hide\(\)/);
 assert.doesNotMatch(hide,/StopQueue|CloseProduct|Close\(\)/);
 assert.match(p,/QueueClosing\(\)/);
 assert.match(d,/rendererRetries<2/);
 assert.match(d,/TimeSpan.FromMinutes\(5\)/);
 assert.match(d,/kind!=CoreWebView2ProcessFailedKind.BrowserProcessExited/);
 assert.match(q,/!recovering&&QueueSurface\(\)/);
 assert.match(d,/tray.Visible=false;tray.Dispose/);
});
