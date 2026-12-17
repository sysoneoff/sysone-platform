import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {screenshotExchange,validateScreenshot} from '../../public/project-one/platform/web-capture.mjs';
import {documentForProduct} from '../../tools/platform/web-document.mjs';
const id='00000000-0000-4000-8000-000000000001';
const png=()=>{const b=new Uint8Array(32);b.set([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]);const v=new DataView(b.buffer);v.setUint32(16,640);v.setUint32(20,480);return new Blob([b],{type:'image/png'});};
test('Cooperative screenshot requires one live correlated host request',async()=>{
 let active=true;const sent=[],e=screenshotExchange({send:v=>sent.push(v),current:()=>active,id:()=>id});
 assert.equal(e.receive({type:'capture-result',request:id,ok:true,blob:png()}),true);
 const p=e.request();assert.deepEqual(sent,[{type:'capture-request',request:id}]);await assert.rejects(e.request());
 e.receive({type:'capture-result',request:'wrong',ok:true,blob:png()});
 const b=png();e.receive({type:'capture-result',request:id,ok:true,blob:b});assert.equal(await p,b);
 const q=e.request();active=false;e.receive({type:'capture-result',request:id,ok:true,blob:b});await assert.rejects(q);
});
test('Screenshot cancellation, timeout, and PNG validation fail closed',async()=>{
 const e=screenshotExchange({send:()=>{},current:()=>true,id:()=>id,timeout:10});
 const p=e.request();e.cancel();await assert.rejects(p);
 await assert.rejects(e.request());await assert.rejects(validateScreenshot(new Blob(['not png'],{type:'image/png'})));
 assert.equal((await validateScreenshot(png())).type,'image/png');
});
test('Product SDK sends PNG only in response to host capture request',async()=>{
 const events={},sent=[],parent={},window={},port={postMessage:v=>sent.push(v)};
 const source=documentForProduct('').match(/<script>([\s\S]+?)<\/script>/)[1];
 runInNewContext(source,{parent,window,Blob,Map,Error,TypeError,addEventListener:(k,f)=>{events[k]=f;},removeEventListener:()=>{},dispatchEvent:()=>{},Event:class{},CustomEvent:class{}});
 events.message({source:parent,data:{type:'sysone.init'},ports:[port]});
 window.SysOne.onScreenshot(()=>png());
 assert.equal(sent.length,1);assert.equal(sent[0].type,'capture-capability');
 await port.onmessage({data:{type:'capture-request',request:id}});
 assert.equal(sent[1].ok,true);assert.equal(sent[1].blob.type,'image/png');
 window.SysOne.onScreenshot(null);await port.onmessage({data:{type:'capture-request',request:id}});assert.equal(sent.at(-1).ok,false);
});
