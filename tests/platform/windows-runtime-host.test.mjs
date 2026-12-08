import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
test('standalone Windows runtime binds process lifecycle before execution without changing game window',()=>{
 const s=read('desktop/ProjectOne/WindowsExeHost.cs');
 assert.ok(s.indexOf('AssignProcessToJobObject(job,pi.process)')<s.indexOf('ResumeThread(pi.thread)'));
 assert.match(s,/CreateSuspended\|UnicodeEnvironment/);
 assert.match(s,/LimitFlags=KillOnJobClose/);
 assert.match(s,/EnumWindows\(inspect,IntPtr.Zero\)/);
 assert.match(s,/owner==\(uint\)process.Id/);
 assert.doesNotMatch(s,/SetParent|SetWindowLong|SetWindowPos|SetFocus|GetAsyncKeyState|sysone_session|SYSONE_TOKEN/);
});
test('launch verifies account, signature, runtime and package before execution',()=>{
 const w=read('desktop/ProjectOne/Workspace.cs'),p=read('desktop/ProjectOne/Packages.cs');
 assert.match(w,/store\.OpenForAccount\(id,envelope.account/);
 assert.match(w,/PackageFormat\.Verify\(envelope,id,key\)/);
 assert.match(w,/runtimeLease=store\.AcquireRuntimeLock/);
 assert.match(p,/VerifyWindowsTree/);
 assert.match(p,/FileAttributes\.ReparsePoint/);
 assert.match(p,/envelope.account!=account/);
 assert.match(w,/windowsRuntime\?\.Dispose\(\)/);
});
test('standalone session tolerates window recreation and retains process exit and authorization guards',()=>{
 const w=read('desktop/ProjectOne/Workspace.cs'),s=read('desktop/ProjectOne/WindowsExeHost.cs');
 assert.match(w,/runtime-process-exited-/);
 assert.match(w,/runtime-authorization-failed-/);
 const tick=w.slice(w.indexOf('void ExeTick('),w.indexOf('void CloseProduct()'));
 assert.match(tick,/!runtime.Running/);
 assert.doesNotMatch(tick,/Attached|TryAttach|GameWindow|OverlayPressed/);
 assert.match(s,/if\(Eligible\(current\)\)PostMessage/);
});
test('Windows game minimizes launcher, restores session on exit and leaves input to Windows',()=>{
 const w=read('desktop/ProjectOne/Workspace.cs'),q=read('tests/windows/Conformance.cs'),ci=read('.github/workflows/project-one-windows.yml');
 assert.match(w,/PrepareWindowsGameControls\(\);\s*MinimizeForWindowsGame\(\);\s*await host.Start/);
 assert.match(w,/if\(tray!=null\)HideDesktop\(\);\s*else WindowState=FormWindowState.Minimized/);
 assert.match(w,/if\(restoreLauncher\)RestoreDesktop\(\)/);
 assert.match(w,/windowsGameMinimized&&!DesktopClosing/);
 assert.match(q,/ConformanceWindowsStandalone/);
 assert.match(q,/RunStandaloneRuntime/);
 assert.match(q,/Replacement game window must stay top-level/);
 assert.match(ci,/--standalone-runtime/);
});
