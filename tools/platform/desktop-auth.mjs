import {token,hash,now,fail,eq,sql,guard,limit,uuid,cookie,json} from './common.mjs';
const ORIGIN='https://sysone.top',TTL=600;
const requestPattern=/^[A-Za-z0-9_-]{32}$/,hashPattern=/^[a-f0-9]{64}$/;
const providerOk=p=>p==='google'||p==='epic';
function requestId(value){if(typeof value!=='string'||!requestPattern.test(value))fail(400,'desktop_request_invalid');return value;}
function proof(value){if(typeof value!=='string'||! /^[a-f0-9]{64}$/.test(value))fail(400,'desktop_proof_invalid');return hash(value);}
const available=(db,id)=>db.first('SELECT * FROM so_desktop_auth WHERE request=? AND expires>unixepoch()',id);
export async function bindDesktop(db,request,provider,state){
 if(request===null)return;
 const id=requestId(request);
 if(!providerOk(provider)||typeof state!=='string'||state.length<32||state.length>128)fail(400,'desktop_request_invalid');
 const row=await db.first('UPDATE so_desktop_auth SET provider_state=? WHERE request=? AND provider=? AND provider_state IS NULL AND expires>unixepoch() RETURNING request',hash(state),id,provider);
 if(!row)fail(409,'desktop_request_expired');
}
export async function completeDesktop(db,provider,state,browserSession){
 if(!providerOk(provider)||typeof state!=='string')return null;
 const row=await db.first('UPDATE so_desktop_auth SET browser_session=? WHERE provider=? AND provider_state=? AND browser_session IS NULL AND expires>unixepoch() RETURNING request',browserSession,provider,hash(state));
 return row?.request||null;
}
export async function desktopConfirmation(db,id,user){
 const row=await available(db,requestId(id));
 if(!row||!user||row.browser_session!==user.session||row.approved)fail(403,'desktop_confirmation_unavailable');
 return {provider:row.provider};
}
export async function approveDesktop(db,id,user,code){
 await desktopConfirmation(db,id,user);
 await limit(db,'desktop-confirm:'+id,6,TTL);
 if(typeof code!=='string'||! /^[A-F0-9]{8}$/.test(code))fail(400,'desktop_confirmation_invalid');
 const row=await available(db,id);
 if(!row||!eq(row.confirmation,hash(code)))fail(403,'desktop_confirmation_invalid');
 await db.batch([guard('EXISTS(SELECT 1 FROM so_desktop_auth WHERE request=? AND browser_session=? AND confirmation=? AND approved=0 AND expires>unixepoch())',id,user.session,hash(code)),sql('UPDATE so_desktop_auth SET approved=1 WHERE request=?',id)]);
}
export async function desktopAuth(c){
 if(!/^auth\/desktop\/(start|redeem|cancel)$/.test(c.path)||c.method!=='POST')return;
 if(c.url.origin!==ORIGIN&&!c.config.localStaging)fail(403,'desktop_origin_invalid');
 const {db,b}=c;
 if(c.path==='auth/desktop/start'){
  if(c.user)fail(409,'desktop_sign_out_first');
  if(!providerOk(b.provider)||!(c.config.oauth||[]).includes(b.provider)||typeof b.challenge!=='string'||!hashPattern.test(b.challenge))fail(400,'desktop_request_invalid');
  await limit(db,'desktop-start:'+c.peer,8,TTL);
  const id=token(),code=hash(token()).slice(0,8).toUpperCase();
  await db.batch([sql('DELETE FROM so_desktop_auth WHERE expires<=unixepoch()'),sql('INSERT INTO so_desktop_auth(request,provider,challenge,confirmation,expires) VALUES(?,?,?,?,?)',id,b.provider,b.challenge,hash(code),now()+TTL)]);
  return {request:id,code,expiresIn:TTL};
 }
 const id=requestId(b.request),challenge=proof(b.verifier);
 await limit(db,'desktop-peer:'+c.peer,300,TTL);
 const row=await available(db,id);
 if(!row||!eq(row.challenge,challenge))fail(401,'desktop_request_expired');
 await limit(db,'desktop-redeem:'+id,150,TTL);
 if(c.path==='auth/desktop/cancel'){await db.batch([sql('DELETE FROM so_desktop_auth WHERE request=? AND challenge=?',id,challenge)]);return {cancelled:true};}
 if(c.user)fail(409,'desktop_sign_out_first');
 if(!row.approved)return {pending:true};
 const browser=await db.first("SELECT user_id FROM sessions WHERE id=? AND datetime(expires_at)>datetime('now')",row.browser_session);
 if(!browser)fail(401,'desktop_request_expired');
 const raw=token(),sid=uuid(),ttl=3600*12;
 await db.batch([
  guard("EXISTS(SELECT 1 FROM so_desktop_auth a JOIN sessions s ON s.id=a.browser_session WHERE a.request=? AND a.challenge=? AND a.approved=1 AND a.expires>unixepoch() AND s.id=? AND s.user_id=? AND datetime(s.expires_at)>datetime('now'))",id,challenge,row.browser_session,browser.user_id),
  sql('INSERT INTO sessions(id,user_id,token_hash,expires_at,device_label) VALUES(?,?,?,?,?)',sid,browser.user_id,hash(raw),new Date((now()+ttl)*1000).toISOString(),(b.platform==='android'?'Android Store':'Windows Launcher')+' · '+row.provider),
  sql('DELETE FROM so_desktop_auth WHERE request=?',id)
 ]);
 return json({authenticated:true},200,{'set-cookie':cookie(c.request,raw,ttl)});
}
