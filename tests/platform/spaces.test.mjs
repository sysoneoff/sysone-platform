import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultSpaces,validSpaces,selectSpace,readSpaces,writeSpaces} from '../../public/project-one/platform/spaces.mjs';
test('Spaces match native default names and bounded pins',()=>{
 const d=defaultSpaces();
 assert.deepEqual(d.spaces.map(s=>s.name),['All','Gaming','Work','Education','Creative','Personal']);
 assert.ok(validSpaces(d));
 d.spaces[0].pins=Array.from({length:17},(_,i)=>'p'+i);
 assert.equal(validSpaces(d),false);
 d.spaces[0].pins=[];d.spaces.push({name:'all',filter:'pins',pins:[]});assert.equal(validSpaces(d),false);
});
test('Space projection cannot add a product outside eligible input',()=>{
 const p=[{product:'a',kind:'GAME'},{product:'b',kind:'SOFTWARE'},{product:'c',kind:'GAME'}];
 assert.deepEqual(selectSpace(p,{filter:'games',pins:['c','missing','b']}).map(x=>x.product),['c','a']);
 assert.deepEqual(selectSpace(p,{filter:'pins',pins:['b','missing']}).map(x=>x.product),['b']);
 assert.deepEqual(selectSpace(p,{filter:'all',pins:['c']}).map(x=>x.product),['c','a','b']);
 assert.equal(p[0].product,'a');
});
test('Spaces persist by account, guest never persists, limit is eight profiles',()=>{
 const m=new Map(),storage={getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v)};
 const d=defaultSpaces();d.active='Gaming';
 assert.ok(writeSpaces('a',d,storage));
 assert.equal(readSpaces('a',storage).active,'Gaming');
 assert.equal(readSpaces('b',storage).active,'All');
 assert.equal(readSpaces(null,storage).active,'All');
 assert.equal(writeSpaces(null,d,storage),false);
 for(let i=0;i<7;i++)assert.ok(writeSpaces('p'+i,d,storage));
 assert.equal(writeSpaces('overflow',d,storage),false);
 assert.ok(writeSpaces('a',defaultSpaces(),storage));
 m.set('so-home-spaces-v1','bad');assert.equal(readSpaces('a',storage).active,'All');
 assert.equal(writeSpaces('a',d,storage),false);
});
