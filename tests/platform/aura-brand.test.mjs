import {test} from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
test('AURA real mesh is bounded, finite, colored and has depth',async()=>{
 const bytes=await readFile('public/project-one/assets/brand/aura-diamond.mesh.bin');assert.equal(bytes.length%84,0);assert.ok(bytes.length>10000&&bytes.length<750000);
 const v=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/4);
 let zMin=Infinity,zMax=-Infinity,blue=0,silver=0;
 for(let i=0;i<v.length;i+=7){assert.ok(v.subarray(i,i+7).every(Number.isFinite));zMin=Math.min(zMin,v[i+2]);zMax=Math.max(zMax,v[i+2]);assert.ok(Math.abs(v[i])<2&&Math.abs(v[i+1])<2);if(v[i+6]===0)silver++;else if(v[i+6]===1)blue++;else assert.fail('material');}
 assert.ok(zMax-zMin>.08&&blue>0&&silver>0);
 const image=await readFile('public/project-one/assets/brand/aura-diamond.webp');assert.equal(image.toString('ascii',8,12),'WEBP');
});
