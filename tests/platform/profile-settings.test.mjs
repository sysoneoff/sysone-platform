import test from 'node:test';
import assert from 'node:assert/strict';
import {identity} from '../../tools/platform/identity.mjs';
function fixture(){
 const writes=[],reads=[];
 const db={
  first:async(q,...args)=>{reads.push([q,...args]);if(q.includes('so_limits'))return {hits:1};if(q.includes('FROM users'))return {id:args[0],name:'Sample',email:null,created_at:'2026-12-06'};if(q.includes('so_factors'))return null;throw Error('unexpected query');},
  all:async(q,...args)=>{reads.push([q,...args]);return [{provider:'EPIC'}];},
  batch:async statements=>writes.push(...statements)
 };
 const ctx={db,method:'GET',path:'settings/profile',user:{id:'alice'}};
 return {ctx,writes,reads};
}
test('profile settings requires a session and scopes every read to its owner',async()=>{
 const {ctx,reads,writes}=fixture();
 await assert.rejects(identity({...ctx,user:null}),{code:'login_required'});
 assert.equal(reads.length,0);
 const r=await identity(ctx);
 assert.deepEqual(r.providers,['EPIC']);assert.equal(r.factorEnrolled,false);
 assert.equal(r.profile.id,'alice');assert.ok(reads.every(q=>q[1]==='alice'));assert.equal(writes.length,0);
});
test('profile rename rejects extra fields and invalid names, writes only own row and audits',async()=>{
 const {ctx,writes}=fixture(),post={...ctx,method:'POST'};
 for(const b of [{name:'New',id:'bob'},{name:''},{name:'a'.repeat(81)},{name:'a'+String.fromCharCode(10)+'b'},{role:'OWNER'}])await assert.rejects(identity({...post,b}),e=>e.status===400);
 assert.equal(writes.length,0);
 await identity({...post,b:{name:'  New display name  '}});
 assert.match(writes[0][0],/UPDATE users SET name=\?,updated_at=CURRENT_TIMESTAMP WHERE id=\?/);
 assert.deepEqual(writes[0].slice(1),['New display name','alice']);assert.ok(writes[1].includes('profile.rename'));
});
