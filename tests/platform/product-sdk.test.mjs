import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
test('SDK transport is per launch, local-only and capability scoped',()=>{
 const s=read('desktop/ProjectOne/ProductSdk.cs'),h=read('desktop/ProjectOne/WindowsExeHost.cs'),w=read('desktop/ProjectOne/Workspace.cs');
 assert.match(s,/TcpListener\(IPAddress.Loopback,0\)/);
 assert.match(s,/RandomNumberGenerator.Create\(\)/);
 assert.match(s,/MaxRequest=4096,MaxResponse=8192,DeadlineMs=3000/);
 assert.match(s,/if\(!SameNonce\(request.nonce,nonce\)\)/);
 assert.match(s,/if\(!active\)/);
 assert.deepEqual([...s.matchAll(/case "([^"]+)":/g)].map(x=>x[1]),['hello','ping','context','session.ready','session.poll','session.saved','session.restored','achievement.report','cloud.ticket','game.integration']);
 assert.match(h,/env\["SYSONE_SDK_NONCE"\]=sdk.Nonce/);
 assert.match(h,/sdk\?\.Dispose\(\)/);
 assert.match(w,/m.version,envelope.account,/);
 assert.match(w,/activeAccount!=account/);
 assert.match(w,/PrivateGet\("\/api\/v1\/game-achievements\/report"/);
 assert.match(s,/pendingReport!=null&&!pendingReport.IsCompleted/);
 assert.match(w,/PrivateGet\("\/api\/v1\/game-saves\/ticket"/);
 assert.match(s,/pendingSave!=null&&!pendingSave.IsCompleted/);
 assert.doesNotMatch(s,/PrivateGet|sysone_session|HttpClient|distribution-key/);
});
test('old Windows conformance runner uses the current single-instance constructor',()=>{
 const c=read('tests/windows/Conformance.cs');
 assert.match(c,/new InstanceGate\(launchArgs\)/);
 assert.match(c,/new Launcher\(launchArgs,instance\)/);
});

test('Per-game SDK uses fixed product/account, no arbitrary routes or provider credentials',()=>{
 const s=read('desktop/ProjectOne/ProductSdk.cs'),h=read('desktop/ProjectOne/WindowsExeHost.cs'),w=read('desktop/ProjectOne/Workspace.cs');
 assert.match(s,/reply.integration=task.Result/);
 assert.match(s,/task.Result.Valid\(context.product\)/);
 assert.match(s,/pendingIntegration!=null&&!pendingIntegration.IsCompleted/);
 assert.match(h,/new ProductSdk\(product,version,account,save,\(\)=>Running,report,saveTicket,gameIntegration,\(\)=>sdkReady=true,session,sessionId\)/);
 assert.match(w,/\(\)=>RequestGameIntegration\(host,id,account\)/);
 assert.match(w,/PrivateGet\("\/api\/v1\/multiplayer\/integration",4096,json\)/);
 assert.match(w,/Serialize\(new \{product,account\}\)/);
 assert.doesNotMatch(s,/clientSecret|accessToken|refreshToken/);
});
