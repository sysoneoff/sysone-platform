import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
test('native Windows runtime binds process lifecycle before execution and requires attachment',()=>{
 const s=read('desktop/ProjectOne/WindowsExeHost.cs');
 assert.ok(s.indexOf('AssignProcessToJobObject(job,pi.process)')<s.indexOf('ResumeThread(pi.thread)'));
 assert.match(s,/CreateSuspended\|UnicodeEnvironment/);
 assert.match(s,/GetParent\(candidate\)!=surface.Handle/);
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
 assert.match(w,/RuntimeReattachLimit=TimeSpan\.FromSeconds\(8\)/);
 assert.match(w,/runtime\.TryAttach\(\)/);
 assert.match(w,/runtime-window-attach-timeout/);
 assert.match(w,/runtime-process-exited-/);
 assert.match(w,/runtime-authorization-failed-/);
 assert.match(s,/owner!=\(uint\)process.Id/);
});
