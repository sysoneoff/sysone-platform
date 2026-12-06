import test from 'node:test';
import assert from 'node:assert/strict';
import {productPayload} from '../../public/project-one/platform/publisher.mjs';
const v={product:'game',name:'Game',about:'Description',kind:'GAME',price:'0',url:'',keyHash:''};
test('Publisher supports draft, signed Windows publication and new revision without payload proxy',()=>{
 assert.equal(productPayload(v,0,'none',null,'draft').base,0);
 assert.throws(()=>productPayload(v,1,'windows',null,'live'),/manifest/i);
 const attachment={product:'game',digest:'a'.repeat(64)};
 assert.equal(productPayload(v,1,'windows',attachment,'live').package,attachment.digest);
 assert.throws(()=>productPayload({...v,price:'10'},1,'windows',attachment,'live'),/0 SB/);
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
