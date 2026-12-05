import test from 'node:test';
import assert from 'node:assert/strict';
import {epicConfig,epicState,validEpicState,epicAuthorize,epicProfile,EPIC_CALLBACK} from '../../tools/platform/epic-oauth.mjs';
const env={EPIC_AUTH_ENABLED:'1',EPIC_CLIENT_ID:'test-client-1',EPIC_CLIENT_SECRET:'test-secret-1',EPIC_DEPLOYMENT_ID:'test-deployment'};
const config=epicConfig(env);
test('Epic requires explicit enable and complete credentials; state is bound to cookie',()=>{
 assert.equal(epicConfig({...env,EPIC_AUTH_ENABLED:'0'}),null);
 assert.equal(epicConfig({...env,EPIC_CLIENT_SECRET:''}),null);
 const s=epicState();assert.equal(validEpicState(s,s),true);assert.equal(validEpicState(s,epicState()),false);assert.equal(validEpicState(null,s),false);
 const url=epicAuthorize(config,s);assert.equal(url.origin,'https://www.epicgames.com');assert.equal(url.searchParams.get('redirect_uri'),EPIC_CALLBACK);assert.equal(url.searchParams.get('scope'),'basic_profile');assert.equal(url.searchParams.get('state'),s);assert.ok(!url.href.includes(env.EPIC_CLIENT_SECRET));
});
test('Epic code exchange only accepts matching client and provider account',async()=>{
 const id='a'.repeat(32);
 const fetcher=async(url,init)=>{
  if(String(url).endsWith('/token')){
   assert.equal(init.body.get('grant_type'),'authorization_code');assert.equal(init.body.get('redirect_uri'),EPIC_CALLBACK);assert.equal(init.redirect,'manual');
   return Response.json({client_id:config.clientId,account_id:id,access_token:'test-access',token_type:'bearer'});
  }
  assert.equal(new URL(url).searchParams.get('accountId'),id);assert.equal(init.headers.Authorization,'Bearer test-access');
  return Response.json([{accountId:id,displayName:'QA Player',email:'ignore@example.com'}]);
 };
 assert.deepEqual(await epicProfile(config,'one-time-code',fetcher),{providerAccountId:id,name:'QA Player'});
 await assert.rejects(epicProfile(config,'code',async()=>Response.json({client_id:'wrong',account_id:id,access_token:'test',token_type:'bearer'})));
 await assert.rejects(epicProfile(config,'code',async()=>new Response('',{status:401})));
});

test('Epic failures preserve only safe HTTP status categories',async()=>{await assert.rejects(epicProfile(config,'code',async()=>new Response('sensitive upstream body',{status:401})),{message:'epic_token_failed_401'});const id='a'.repeat(32);await assert.rejects(epicProfile(config,'code',async url=>String(url).endsWith('/token')?Response.json({client_id:config.clientId,account_id:id,access_token:'test',token_type:'bearer'}):new Response('private',{status:403})),{message:'epic_profile_failed_403'});});

test('Epic OAuth works with legacy Worker redirect modes and never follows upstream redirects',async()=>{
 const id='a'.repeat(32);
 let calls=0;
 await assert.rejects(epicProfile(config,'code',async(url,init)=>{
   calls++;
   assert.equal(init.redirect,'manual');
   return new Response(null,{status:302,headers:{Location:'https://example.com/never-follow'}});
 }),{message:'epic_token_failed_302'});
 assert.equal(calls,1);
 calls=0;
 await assert.rejects(epicProfile(config,'code',async(url,init)=>{
   calls++;
   assert.equal(init.redirect,'manual');
   if(calls===1)return Response.json({client_id:config.clientId,account_id:id,access_token:'test',token_type:'bearer'});
   return new Response(null,{status:307,headers:{Location:'https://example.com/never-follow'}});
 }),{message:'epic_profile_failed_307'});
 assert.equal(calls,2);
 await assert.rejects(epicProfile(config,'code',async()=>{throw new TypeError('private runtime detail')}),{message:'epic_token_network'});
 await assert.rejects(epicProfile(config,'code',async url=>{
   if(String(url).endsWith('/token'))return Response.json({client_id:config.clientId,account_id:id,access_token:'test',token_type:'bearer'});
   throw new TypeError('private runtime detail');
 }),{message:'epic_profile_network'});
});
