import test from 'node:test';
import assert from 'node:assert/strict';
import {validateMedia,readMedia,mediaUrl} from '../../public/project-one/platform/product-media.mjs';
const base='https://raw.githubusercontent.com/sysoneoff/media/'+ 'a'.repeat(40)+'/';
test('product media accepts pinned public raster images and direct video only',()=>{
 const m={cover:base+'cover.webp',icon:base+'icon.png',wallpaper:base+'wall.jpg',screenshots:[base+'shot.png'],trailer:base+'trailer.mp4',minimum:{ram:'8 GB'},recommended:{gpu:'GTX 1060'}};
 assert.deepEqual(validateMedia(m),m);assert.deepEqual(readMedia({media_json:JSON.stringify(m)}),m);
 for(const x of ['javascript:alert(1)','https://evil.test/cover.png',base+'../cover.png',base+'a.svg',base+'a.png?secret=x',base.replace('a'.repeat(40),'main')+'cover.png'])assert.equal(mediaUrl(x),'');
 assert.equal(mediaUrl(base+'trailer.mp4',true),base+'trailer.mp4');
 assert.throws(()=>validateMedia({screenshots:Array(9).fill(base+'shot.png')}));
 assert.throws(()=>validateMedia({minimum:{ram:123}}));
 assert.throws(()=>validateMedia({unknown:'value'}));
 assert.deepEqual(readMedia({media_json:'invalid'}),{});
});
