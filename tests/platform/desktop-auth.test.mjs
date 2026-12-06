import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {localDB} from '../../tools/platform/local-db.mjs';
import {desktopAuth,bindDesktop,completeDesktop,approveDesktop} from '../../tools/platform/desktop-auth.mjs';
import {hash} from '../../tools/platform/common.mjs';
test('desktop handoff binds provider state, browser account and verifier; redemption is single use',async()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'so-desktop-auth-')),db=localDB(dir);
 try{
  db.conn.exec("INSERT INTO users(id,name) VALUES('test-user','Test'); INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES('browser','test-user','browser-hash',datetime('now','+1 hour'));");
  const request=new Request('https://sysone.top/api/v1/auth/desktop/start',{method:'POST'}),verifier='a'.repeat(64);
  const c={method:'POST',url:new URL(request.url),db,request,config:{oauth:['google','epic']},peer:'test',user:null};
  const a=await desktopAuth({...c,path:'auth/desktop/start',b:{provider:'google',challenge:hash(verifier)}});
  const b={request:a.request,verifier},state='s'.repeat(43),user={id:'test-user',session:'browser'};
  assert.deepEqual(await desktopAuth({...c,path:'auth/desktop/redeem',b}),{pending:true});
  await assert.rejects(()=>bindDesktop(db,a.request,'epic',state));
  await bindDesktop(db,a.request,'google',state);
  assert.equal(await completeDesktop(db,'google','x'.repeat(43),'browser'),null);
  assert.equal(await completeDesktop(db,'google',state,'browser'),a.request);
  await assert.rejects(()=>approveDesktop(db,a.request,{...user,session:'wrong'},a.code));
  await assert.rejects(()=>approveDesktop(db,a.request,user,a.code==='00000000'?'11111111':'00000000'));
  await approveDesktop(db,a.request,user,a.code);
  await assert.rejects(()=>desktopAuth({...c,path:'auth/desktop/redeem',b:{...b,verifier:'b'.repeat(64)}}));
  const results=await Promise.allSettled([desktopAuth({...c,path:'auth/desktop/redeem',b}),desktopAuth({...c,path:'auth/desktop/redeem',b})]);
  const wins=results.filter(x=>x.status==='fulfilled'&&x.value instanceof Response);assert.equal(wins.length,1);
  assert.match(wins[0].value.headers.get('set-cookie'),/HttpOnly/);assert.match(wins[0].value.headers.get('set-cookie'),/Secure/);
  assert.equal((await db.first("SELECT COUNT(*) AS n FROM sessions WHERE user_id='test-user'")).n,2);
  assert.equal((await db.first("SELECT COUNT(*) AS n FROM so_stepups")).n,0);
  await assert.rejects(()=>desktopAuth({...c,path:'auth/desktop/redeem',b}));
 }finally{db.conn.close();rmSync(dir,{recursive:true,force:true});}
});
