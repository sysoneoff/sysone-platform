import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
test('SDK transport is per launch, local-only and capability scoped',()=>{
 const s=read('desktop/ProjectOne/ProductSdk.cs'),h=read('desktop/ProjectOne/WindowsExeHost.cs'),w=read('desktop/ProjectOne/Workspace.cs');
 assert.match(s,/TcpListener\(IPAddress.Loopback,0\)/);
 assert.match(s,/RandomNumberGenerator.Create\(\)/);
 assert.match(s,/MaxRequest=4096,MaxResponse=8192,DeadlineMs=3000/);
 assert.match(s,/if\(!SameNonce\(request.nonce,nonce\)\)/);
 assert.match(s,/if\(!active\)/);
 assert.deepEqual([...s.matchAll(/case "([^"]+)":/g)].map(x=>x[1]),['hello','ping','context','session.ready','session.poll','session.saved','session.restored','capture.submit','achievement.report','cloud.ticket','game.integration']);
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

test('installed web SDK publishes only immutable launch context in the product document', () => {
 const source = read('desktop/ProjectOne/Shell/WebProductContext.cs');
 const origin = 'https://product.sysone.invalid';
 const context = {product: 'fixture', version: '1', session: 'ephemeral', runtime: 'web/1'};
 const script = source.match(/return \$\$"""([\s\S]+?)""";/)[1]
   .replace('{{Origin}}', origin).replace('{{context}}', JSON.stringify(context));
 const window = {};
 window.top = window;
 runInNewContext(script, {window, location: {origin}});
 assert.deepEqual(JSON.parse(JSON.stringify(window.SysOneNative.hello())),
   {v: 1, methods: ['hello', 'context']});
 assert.deepEqual(JSON.parse(JSON.stringify(window.SysOneNative.context())), context);
 assert.ok(Object.isFrozen(window.SysOneNative.context()));
 assert.equal(Object.getOwnPropertyDescriptor(window, 'SysOneNative').writable, false);

 const child = {top: window};
 const external = {};
 external.top = external;
 runInNewContext(script, {window: child, location: {origin}});
 runInNewContext(script, {window: external, location: {origin: 'https://example.test'}});
 assert.equal(child.SysOneNative, undefined);
 assert.equal(external.SysOneNative, undefined);
 const host = read('desktop/ProjectOne/Shell/NativeWebRuntime.cs');
 assert.match(host, /IsWebMessageEnabled = false/);
 assert.match(host, /await core.AddScriptToExecuteOnDocumentCreatedAsync\(WebProductContext.Script/);
});

test('Per-game SDK uses fixed product/account, no arbitrary routes or provider credentials',()=>{
 const s=read('desktop/ProjectOne/ProductSdk.cs'),h=read('desktop/ProjectOne/WindowsExeHost.cs'),w=read('desktop/ProjectOne/Workspace.cs');
 assert.match(s,/reply.integration=task.Result/);
 assert.match(s,/task.Result.Valid\(context.product\)/);
 assert.match(s,/pendingIntegration!=null&&!pendingIntegration.IsCompleted/);
 assert.match(h,/new ProductSdk\(product,version,account,save,\(\)=>Running,report,saveTicket,gameIntegration,\(\)=>sdkReady=true,session,sessionId,capture\)/);
 assert.match(w,/\(\)=>RequestGameIntegration\(host,id,account\)/);
 assert.match(w,/PrivateGet\("\/api\/v1\/multiplayer\/integration",4096,json\)/);
 assert.match(w,/Serialize\(new \{product,account\}\)/);
 assert.doesNotMatch(s,/clientSecret|accessToken|refreshToken/);
});


test('native EXE screenshot targets one live product window without desktop fallback',()=>{
 const h=read('desktop/ProjectOne/WindowsExeHost.cs'),r=read('desktop/ProjectOne/Shell/NativeRuntime.cs'),g=read('desktop/ProjectOne/Shell/ExeWindowCapture.cs'),a=read('desktop/ProjectOne/Shell/App.cs');
 assert.match(h,/Running && !closing && Eligible\(window\) && !IsIconic\(window\)/);
 assert.match(r,/identity.Profile\?\.Id != prepared.Account/);
 assert.match(r,/product.Product == prepared.Product/);
 assert.match(r,/SessionId == sessionId/);
 assert.match(r,/ProductTools.WriteCapture\(prepared, png, Active\)/);
 assert.match(g,/CreateForWindow\(window, iid, out item\)/);
 assert.match(g,/Direct3D11CaptureFramePool.CreateFreeThreaded/);
 assert.match(g,/frame.ContentSize.Width != size.Width/);
 assert.match(g,/8_400_000/);
 assert.doesNotMatch(g,/CreateForMonitor|CopyFromScreen|BitBlt|PrintWindow|IsBorderRequired\s*=/);
 assert.match(a,/Save selected window screenshot/);
 assert.match(a,/finally \{ captureCancel.Cancel\(\); \}/);
});
