import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shellBoxTransform, SHELL_MOTION } from '../../public/project-one/platform/scene.mjs';
test('Header expands smoothly from previous visible geometry and reverses',()=>{
 const small={left:48,top:14,width:100,height:30};
 const large={left:82,top:18,width:125,height:40};
 assert.deepEqual(shellBoxTransform(small,large),{dx:-34,dy:-4,sx:.8,sy:.75});
 assert.deepEqual(shellBoxTransform(large,small),{dx:34,dy:4,sx:1.25,sy:40/30});
 assert.equal(shellBoxTransform(small,small),null);
 assert.equal(SHELL_MOTION.duration,460);
});
test('Hidden and invalid shell geometry does not produce infinite scale',()=>{
 const visible={left:0,top:0,width:100,height:30};
 assert.equal(shellBoxTransform(null,visible),null);
 assert.equal(shellBoxTransform({...visible,width:0},visible),null);
 assert.equal(shellBoxTransform(visible,{...visible,height:0}),null);
 assert.equal(shellBoxTransform(visible,{...visible,left:NaN}),null);
});
test('White shell logo keeps all original paths and no opaque backdrop or colors',()=>{
 const old=readFileSync(new URL('../../public/project-one/assets/brand/symbol.svg',import.meta.url),'utf8');
 const svg=readFileSync(new URL('../../public/project-one/assets/brand/white.svg',import.meta.url),'utf8');
 assert.deepEqual([...svg.matchAll(/\bd="([^"]+)"/g)].map(x=>x[1]),[...old.matchAll(/\bd="([^"]+)"/g)].map(x=>x[1]));
 assert.ok(!/<rect\b|linearGradient|opacity=|fill="url\(/.test(svg));
 assert.ok([...svg.matchAll(/fill="([^"]+)"/g)].every(m=>['none','#ffffff'].includes(m[1])));
});
