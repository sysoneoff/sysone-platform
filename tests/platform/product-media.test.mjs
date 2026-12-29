import test from 'node:test';
import assert from 'node:assert/strict';
import {validateMedia,readMedia,mediaUrl} from '../../public/project-one/platform/product-media.mjs';
const base='https://raw.githubusercontent.com/sysoneoff/media/'+ 'a'.repeat(40)+'/';
test('product media accepts pinned public raster images and direct video only',()=>{
 const m={cover:base+'cover.webp',icon:base+'icon.png',wallpaper:base+'wall.jpg',foreground:base+'subject.png',screenshots:[base+'shot.png'],trailer:base+'trailer.mp4',minimum:{ram:'8 GB'},recommended:{gpu:'GTX 1060'}};
 assert.deepEqual(validateMedia(m),m);assert.deepEqual(readMedia({media_json:JSON.stringify(m)}),m);
 for(const x of ['javascript:alert(1)','https://evil.test/cover.png',base+'../cover.png',base+'a.svg',base+'a.png?secret=x',base.replace('a'.repeat(40),'main')+'cover.png'])assert.equal(mediaUrl(x),'');
 assert.equal(mediaUrl(base+'trailer.mp4',true),base+'trailer.mp4');
 assert.throws(()=>validateMedia({screenshots:Array(9).fill(base+'shot.png')}));
 assert.throws(()=>validateMedia({minimum:{ram:123}}));
 assert.throws(()=>validateMedia({unknown:'value'}));
 assert.throws(()=>validateMedia({foreground:base+'subject.jpg'}));
 assert.deepEqual(readMedia({media_json:'invalid'}),{});
});

import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {localDB} from '../../tools/platform/local-db.mjs';
import {catalog} from '../../tools/platform/catalog.mjs';
import {commerce} from '../../tools/platform/commerce.mjs';
test('media revisions stay private until publication, legacy edits preserve media, and history is immutable',async()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'so-media-'));const db=localDB(dir);
 try{
 db.conn.exec("INSERT INTO users(id,name,role) VALUES('owner','Owner','OWNER'); INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES('session','owner','fixture',datetime('now','+1 day')); INSERT INTO so_stepups VALUES('session',unixepoch()+3600)");
 const ctx={db,user:{id:'owner',session:'session'},config:{zeroCost:true},url:new URL('https://sysone.example/api/v1/owner/catalog'),method:'POST',path:'owner/catalog'};
 const first={product:'game',base:0,name:'Game',about:'',kind:'GAME',price:0,external:{url:'https://game.example.com/launch',keyHash:'a'.repeat(64)},media:{cover:base+'first.webp'}};
 const publish=b=>catalog({...ctx,b});
 const publicItems=async()=>(await commerce({...ctx,path:'catalog',method:'GET',user:null})).items;
 await publish({...first,state:'live'});
 assert.equal(readMedia((await publicItems())[0]).cover,first.media.cover);
 await publish({...first,base:1,state:'draft',media:{cover:base+'draft.webp'}});
 assert.equal(readMedia((await publicItems())[0]).cover,first.media.cover);
 await assert.rejects(publish({...first,base:2,state:'live',media:{cover:'https://evil.test/a.png'}}),/invalid_product_media_url/);
 await publish({...first,base:2,state:'live',media:undefined});
 assert.equal(readMedia((await publicItems())[0]).cover,base+'draft.webp');
 const history=await catalog({...ctx,path:'owner/catalog-history/game',method:'GET'});
 assert.equal(readMedia(history.items.find(x=>x.revision===1)).cover,first.media.cover);
 await assert.rejects(catalog({...ctx,path:'owner/catalog-history/game',method:'GET',user:null}),/login_required|scope_or_mfa_required/);
 assert.throws(()=>db.conn.exec("UPDATE so_product_media SET media_json='{}' WHERE product='game' AND revision=1"),/immutable_product_media/);
 }finally{db.conn.close();rmSync(dir,{recursive:true,force:true});}
});
