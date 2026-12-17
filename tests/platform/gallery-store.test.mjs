import test from 'node:test';
import assert from 'node:assert/strict';
import {mediaFormat,galleryBudget,selectGallery,GALLERY_LIMITS} from '../../public/project-one/platform/gallery-store.mjs';
const png=()=>{const b=new Uint8Array(32);b.set([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]);const v=new DataView(b.buffer);v.setUint32(16,640);v.setUint32(20,480);return b;};
test('Gallery admits bounded PNG and recognizable video containers only',()=>{
 assert.equal(mediaFormat(png(),100).ext,'png');assert.equal(mediaFormat(png(),GALLERY_LIMITS.png+1),null);
 const huge=png();new DataView(huge.buffer).setUint32(16,100000);assert.equal(mediaFormat(huge,100),null);
 const video=new Uint8Array(32);video.set([26,69,223,163]);assert.equal(mediaFormat(video,100).ext,'webm');
 video.fill(0);video.set([102,116,121,112],4);assert.equal(mediaFormat(video,100).ext,'mp4');
 assert.equal(mediaFormat(new Uint8Array(32),100),null);
});
test('Gallery global limits reject oversized and malformed usage without eviction',()=>{
 assert.equal(galleryBudget([],1024),true);assert.equal(galleryBudget(Array(32).fill({bytes:1}),1),false);
 assert.equal(galleryBudget([{bytes:32*1048576},{bytes:32*1048576}],1),false);
 assert.equal(galleryBudget([{bytes:-1}],1),false);assert.equal(galleryBudget([],0),false);
});
test('Gallery projection isolates account and media filters and sorts deterministically',()=>{
 const row=(account,id,time,ext)=>({account,id,time,ext,bytes:1,blob:new Blob(['a'],{type:ext==='png'?'image/png':'video/webm'})});
 const x=row('a','00000000-0000-4000-8000-000000000001',1,'png'),y=row('a','00000000-0000-4000-8000-000000000002',2,'webm'),z=row('b','00000000-0000-4000-8000-000000000003',3,'png');
 assert.deepEqual(selectGallery([x,y,z],'a'),[y,x]);assert.deepEqual(selectGallery([x,y,z],'a','image'),[x]);assert.deepEqual(selectGallery([x,y,z],'a','all',false),[x,y]);assert.deepEqual(selectGallery([x,y,z],null),[]);
});
