import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
test('native Windows runtime binds process lifecycle before execution and requires attachment',()=>{
 const s=read('desktop/ProjectOne/WindowsExeHost.cs');
 assert.ok(s.indexOf('AssignProcessToJobObject(job,pi.process)')<s.indexOf('ResumeThread(pi.thread)'));
 assert.match(s,/CreateSuspended\|UnicodeEnvironment/);
 assert.match(s,/GetAncestor\(candidate,GaParent\)!=surface.Handle/);
 assert.match(s,/LimitFlags=KillOnJobClose/);
 assert.doesNotMatch(s,/sysone_session|SYSONE_TOKEN/);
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

test('native runtime allows bounded same-process window recreation and records exit reason',()=>{
 const w=read('desktop/ProjectOne/Workspace.cs'),s=read('desktop/ProjectOne/WindowsExeHost.cs');
 assert.match(w,/RuntimeReattachLimit=TimeSpan\.FromSeconds\(25\)/);
 assert.match(w,/runtime\.TryAttach\(\)/);
 assert.match(w,/runtime-window-attach-timeout/);
 assert.match(w,/runtime-process-exited-/);
 assert.match(w,/runtime-authorization-failed-/);
 assert.match(s,/owner!=\(uint\)process.Id/);
});

test('window recovery covers restyled existing children and replacement root windows',()=>{
 const s=read('desktop/ProjectOne/WindowsExeHost.cs'),w=read('desktop/ProjectOne/Workspace.cs'),q=read('tests/windows/Conformance.cs');
 assert.match(s,/EnumChildWindows\(surface.Handle,inspect/);
 assert.match(s,/if\(window!=IntPtr.Zero\)inspect\(window/);
 assert.match(s,/GetAncestor\(window,GaParent\)==surface.Handle/);
 assert.match(s,/WsChild\|WsVisible/);
 assert.match(s,/TimeSpan.FromMilliseconds\(750\)/);
 assert.match(s,/GetWindowThreadProcessId\(candidate,out uint owner\)/);
 assert.match(w,/runtime-window-retry-/);
 assert.match(q,/RunWindowHostRecovery/);
 assert.match(q,/replacement HWND/);
});

test('Windows game surface has no permanently docked header; F8 toggles the hidden controls',()=>{
 const w=read('desktop/ProjectOne/Workspace.cs'),s=read('desktop/ProjectOne/WindowsExeHost.cs'),q=read('tests/windows/Conformance.cs');
 const bar=w.slice(w.indexOf('void BuildProductBar()'),w.indexOf('void ToggleProductBar()'));
 assert.match(bar,/Dock = DockStyle.Bottom/);
 assert.match(bar,/Visible = false/);
 assert.match(bar,/if\(windowsRuntime!=null\)\{\s*productBar\.SendToBack\(\);\s*productPanel\.PerformLayout\(\);\s*return;\s*\}/);
 assert.match(w,/if\(windowsRuntime!=null\)productPanel\.PerformLayout\(\)/);
 assert.doesNotMatch(bar,/DockStyle.Top|Control Center · F8/);
 assert.match(w,/runtime\.OverlayPressed\(Handle\)\)ToggleProductBar\(\)/);
 assert.match(w,/windowsRuntime\.RestoreInputFocus\(Handle\)/);
 assert.match(s,/Keys.F8/);
 assert.match(s,/pressed&&!keyDown&&RuntimeForeground\(launcher\)/);
 assert.match(s,/foreground==launcher\|\|\(Attached&&foreground==window\)/);
 assert.match(q,/ConformanceWindowsChrome/);
 assert.match(q,/surface.Bounds!=productPanel.ClientRectangle/);
});
