import {randomBytes,timingSafeEqual} from 'node:crypto';
export const EPIC_ORIGIN='https://sysone.top';
export const EPIC_CALLBACK=EPIC_ORIGIN+'/api/auth/epic/callback';
export const EPIC_COOKIE='__Host-sysone_epic_state';
export const EPIC_TTL=600;
export function epicConfig(env) {
  const {EPIC_CLIENT_ID:clientId,EPIC_CLIENT_SECRET:clientSecret,EPIC_DEPLOYMENT_ID:deploymentId}=env;
  if(env.EPIC_AUTH_ENABLED!=='1'||typeof clientId!=='string'||! /^[A-Za-z0-9_-]{8,128}$/.test(clientId)||typeof clientSecret!=='string'||! /^[!-~]{8,256}$/.test(clientSecret)||typeof deploymentId!=='string'||! /^[A-Za-z0-9_-]{8,128}$/.test(deploymentId)) return null;
  return {clientId,clientSecret,deploymentId};
}
export function epicState() {return randomBytes(32).toString('base64url');}
export function validEpicState(cookie,state) {
  return typeof cookie==='string'&&typeof state==='string'&&/^[A-Za-z0-9_-]{43}$/.test(cookie)&&/^[A-Za-z0-9_-]{43}$/.test(state)&&timingSafeEqual(Buffer.from(cookie),Buffer.from(state));
}
export function epicAuthorize(config,state) {
  const url=new URL('https://www.epicgames.com/id/authorize');
  url.search=new URLSearchParams({client_id:config.clientId,response_type:'code',scope:'basic_profile',redirect_uri:EPIC_CALLBACK,state}).toString();
  return url;
}
// Workers compatibility dates before 2026-12-22 reject redirect:'error'
// unless opted in. Manual mode never follows upstream redirects; reject all
// non-2xx responses below, preserving fail-closed credential handling.
async function epicFetch(fetcher,stage,url,init) {
  try { return await fetcher(url,{...init,redirect:'manual'}); }
  catch { throw Error('epic_'+stage+'_network'); }
}
export async function epicProfile(config,code,fetcher=fetch) {
  if(typeof code!=='string'||code.length<1||code.length>2048||/\s/.test(code))throw Error('invalid_code');
  const tokenResponse=await epicFetch(fetcher,'token','https://api.epicgames.dev/epic/oauth/v2/token',{
    method:'POST',cache:'no-store',signal:AbortSignal.timeout(10000),
    headers:{Authorization:'Basic '+Buffer.from(config.clientId+':'+config.clientSecret).toString('base64'),'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},
    body:new URLSearchParams({grant_type:'authorization_code',code,redirect_uri:EPIC_CALLBACK,deployment_id:config.deploymentId,scope:'basic_profile'})
  });
  if(!tokenResponse.ok)throw Error('epic_token_failed_'+tokenResponse.status);
  const t=await tokenResponse.json().catch(()=>{throw Error('epic_token_invalid')});
  if(t.client_id!==config.clientId||typeof t.account_id!=='string'||! /^[a-f0-9]{32}$/i.test(t.account_id)||typeof t.access_token!=='string'||t.access_token.length<1||t.access_token.length>16384||String(t.token_type).toLowerCase()!=='bearer')throw Error('epic_token_invalid');
  const url=new URL('https://api.epicgames.dev/epic/id/v2/accounts');
  url.searchParams.set('accountId',t.account_id);
  const result=await epicFetch(fetcher,'profile',url,{headers:{Authorization:'Bearer '+t.access_token,Accept:'application/json'},cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!result.ok)throw Error('epic_profile_failed_'+result.status);
  const rows=await result.json().catch(()=>{throw Error('epic_profile_invalid')});
  const p=Array.isArray(rows)&&rows.find(x=>x?.accountId===t.account_id);
  if(!p||typeof p.displayName!=='string'||!p.displayName.trim()||p.displayName.length>80)throw Error('epic_profile_invalid');
  return {providerAccountId:t.account_id,name:p.displayName.trim()};
}
