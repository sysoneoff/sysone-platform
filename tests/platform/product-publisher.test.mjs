import test from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {productPayload,parsePublicEnvelope,parseAndroidEnvelope,saveImportedDraft,nativePublisherRequest} from '../../public/project-one/platform/publisher.mjs';
const v={product:'game',name:'Game',about:'Description',kind:'GAME',price:'0',url:'',keyHash:''};
test('Publisher supports draft, signed Windows publication and new revision without payload proxy',()=>{
 assert.equal(productPayload(v,0,'none',null,'draft').base,0);
 assert.throws(()=>productPayload(v,1,'windows',null,'live'),/manifest/i);
 const attachment={product:'game',digest:'a'.repeat(64)};
 assert.equal(productPayload(v,1,'windows',attachment,'live').package,attachment.digest);
 assert.throws(()=>productPayload({...v,price:'10'},1,'windows',attachment,'live'),/bepul/);
 assert.throws(()=>productPayload(v,1,'windows',{...attachment,product:'other'},'live'));
 assert.equal(productPayload(v,5,'windows',attachment,'hidden').package,undefined);
});
test('Publisher preserves existing external credentials by same-product revision, without exposing a hash',()=>{
 const url='https://product.example.com/launch';
 const previous={externalRevision:2,url};
 const payload=productPayload({...v,url},5,'external',previous,'live');
 assert.equal(payload.externalRevision,2);assert.equal(payload.external,undefined);
 assert.throws(()=>productPayload({...v,url:url+'/new'},5,'external',previous,'live'));
});

const publicText=(extra={})=>JSON.stringify({manifest:Buffer.from(JSON.stringify({product:'game',version:'1.0.0',runtime:'windows.exe/1',distribution:{provider:'github-releases',repositories:['org/repo']},...extra})).toString('base64'),signature:'test'});
test('Clipboard accepts only public Windows envelopes, never content keys',()=>{
 const data=parsePublicEnvelope(publicText());assert.equal(data.product,'game');assert.equal(data.version,'1.0.0');
 assert.throws(()=>parsePublicEnvelope(publicText({encryption:{}})));
 assert.throws(()=>parsePublicEnvelope(JSON.stringify({...JSON.parse(publicText()),contentKey:'secret'})));
 assert.throws(()=>parsePublicEnvelope(publicText({product:'../invalid'})));
});
test('Import creates a private draft, registers the signed package, and attaches without publishing',async()=>{
 const calls=[];const request=async(path,body)=>{calls.push([path,body]);return path==='owner/distribution'?{product:'game',version:'1.0.0',digest:'a'.repeat(64),encrypted:false}:{product:'game',revision:calls.length===1?1:2,state:'draft'};};
 await saveImportedDraft(request,parsePublicEnvelope(publicText()),null,{name:'Game',about:'',kind:'GAME'});
 assert.deepEqual(calls.map(c=>c[0]),['owner/catalog','owner/distribution','owner/catalog']);
 assert.equal(calls[0][1].state,'draft');assert.equal(calls[2][1].state,'draft');assert.equal(calls[2][1].base,1);assert.equal(calls[2][1].package,'a'.repeat(64));
});
test('Import rejects paid products and stops on failed scope or signature',async()=>{
 let count=0;const request=async()=>{count++;throw Error('denied');};
 const imported=parsePublicEnvelope(publicText()),previous={product:'game',revision:2,price:5,name:'Game',kind:'GAME',about:''};
 await assert.rejects(()=>saveImportedDraft(request,imported,previous,{}));assert.equal(count,0);
 await assert.rejects(()=>saveImportedDraft(request,imported,{...previous,price:0},{}));assert.equal(count,1);
});

test('Native Publisher bridge is restricted to shell and rechecks live account and catalog permission',()=>{
 const native=readFileSync(new URL('../../desktop/ProjectOne/NativePublisher.cs',import.meta.url),'utf8');
 const program=readFileSync(new URL('../../desktop/ProjectOne/Program.cs',import.meta.url),'utf8');
 assert.match(program,/data\["kind"\]=="publisher-native"&&IsShellDocument/);
 assert.match(native,/PrivateGet\("\/api\/v1\/owner\/distribution-targets",/);
 assert.match(native,/PrivateGet\("\/api\/v1\/owner\/distribution-targets\/plan",/);
 assert.match(native,/PackageFormat.Verify\(/);
 assert.match(native,/verified.encryption!=null/);
 assert.match(native,/FileAttributes.ReparsePoint/);
 assert.doesNotMatch(native,/Process.Start|clipboard/i);
 assert.doesNotMatch(native,/reply\([^\n]*contentKey/i);
});
test('Native publisher correlates responses by account and request, and cleans up listener',async()=>{
 const listeners=new Set();let sent;
 const bridge={addEventListener:(n,f)=>listeners.add(f),removeEventListener:(n,f)=>listeners.delete(f),postMessage:v=>{sent=v;}};
 const p=nativePublisherRequest('plan','account-a',bridge,1000);
 for(const fn of listeners)fn({data:{kind:'publisher-result',request:sent.request,account:'account-b',ok:true}});
 assert.equal(listeners.size,1);
 for(const fn of listeners)fn({data:{kind:'publisher-result',request:sent.request,account:'account-a',ok:true,cancelled:true}});
 assert.equal((await p).cancelled,true);assert.equal(listeners.size,0);
});

test('Native upload progress only accepts matching request and bounded byte counts',async()=>{
 const listeners=new Set(),progress=[];let sent;
 const bridge={addEventListener:(n,f)=>listeners.add(f),removeEventListener:(n,f)=>listeners.delete(f),postMessage:v=>{sent=v;}};
 const p=nativePublisherRequest('upload','account-a',bridge,1000,d=>progress.push(d.done));
 const send=d=>{for(const fn of listeners)fn({data:{request:sent.request,account:'account-a',...d}});};
 send({kind:'publisher-progress',account:'wrong',done:1,total:2,elapsedMs:1});
 send({kind:'publisher-progress',done:3,total:2,elapsedMs:1});
 send({kind:'publisher-progress',done:1,total:2,elapsedMs:1});
 send({kind:'publisher-result',ok:true});
 await p;assert.deepEqual(progress,[1]);assert.equal(listeners.size,0);
});

test('Paid native publisher keeps registration in native API and requires owner readiness',()=>{
 const native=readFileSync(new URL('../../desktop/ProjectOne/NativePublisher.cs',import.meta.url),'utf8');
 assert.match(native,/owner\/distribution-readiness/);
 assert.match(native,/ProtectedData\.Protect\(key,KeyEntropy\(envelope\),DataProtectionScope\.CurrentUser\)/);
 assert.match(native,/output\+"\.sysone-key"/);
 assert.match(native,/owner\/distribution.*contentKey=PackageFormat\.Hex/);
 assert.match(native,/state="draft",package=digest/);
});

test('Android publisher accepts only a signed-descriptor envelope and free matching runtime',()=>{
 const envelope={manifest:Buffer.from(JSON.stringify({schema:1,runtime:'android.apk/1',product:'game',versionCode:2})).toString('base64'),signature:'test'};
 assert.equal(parseAndroidEnvelope(JSON.stringify(envelope)).versionCode,2);
 assert.throws(()=>parseAndroidEnvelope(JSON.stringify({...envelope,contentKey:'secret'})));
 assert.throws(()=>parseAndroidEnvelope(publicText()));
 const attachment={product:'game',runtime:'android.apk/1',digest:'a'.repeat(64)};
 assert.equal(productPayload(v,2,'android',attachment,'live').package,attachment.digest);
 assert.throws(()=>productPayload({...v,price:'1'},2,'android',attachment,'live'),/bepul/);
 assert.throws(()=>productPayload(v,2,'android',{...attachment,runtime:'windows.exe/1'},'live'));
 assert.throws(()=>productPayload(v,2,'android',null,'live'));
});

test('Android paid registration must be explicit and cannot publish encrypted APK for free access',()=>{
 const e={manifest:Buffer.from(JSON.stringify({schema:1,runtime:'android.apk/1',product:'game',versionCode:2,encryption:{algorithm:'A256CBC-HS512'}})).toString('base64'),signature:'fixture'};
 const registration={...e,contentKey:'a'.repeat(128)};
 assert.throws(()=>parseAndroidEnvelope(JSON.stringify(registration)));
 assert.throws(()=>parseAndroidEnvelope(JSON.stringify(e),true));
 assert.equal(parseAndroidEnvelope(JSON.stringify(registration),true).encrypted,true);
 const attachment={product:'game',runtime:'android.apk/1',digest:'a'.repeat(64),encrypted:true};
 assert.equal(productPayload({...v,price:'5'},2,'android',attachment,'live').price,5);
 assert.throws(()=>productPayload(v,2,'android',attachment,'live'));
});

test('Native preparation and planning transmit selected kind and reject shared game target',()=>{
 const native=readFileSync(new URL('../../desktop/ProjectOne/NativePublisher.cs',import.meta.url),'utf8');
 assert.match(native,/ChoosePublisherKind\(\)/);
 assert.match(native,/Serialize\(new\{bytes,kind,product\}\)/);
 assert.match(native,/Serialize\(new \{bytes,kind\}\)/);
 assert.match(native,/kind=="GAME"&&\(!target\.TryGetValue\("dedicated"/);
 assert.match(native,/await PaidDraft\(product\)\)\["kind"\]/);
});

test('Publisher requires explicit integer UZS and never converts a historical price',()=>{
 const draft=input=>productPayload({...v,...input},0,'none',null,'draft');
 assert.equal(draft({price:'18'}).priceUzs,undefined);
 assert.equal(draft({price:'1',priceUzs:'18000'}).priceUzs,18000);
 for(const priceUzs of ['0','1.2','1e4','-1','1000000001'])assert.throws(()=>draft({price:'1',priceUzs}));
 assert.throws(()=>draft({price:'0',priceUzs:'5000'}));
});
