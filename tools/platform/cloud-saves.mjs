import {asUser,owned,family,guard,sql,id,number,fail,limit,hash,token,uuid,now} from './common.mjs';
export const MAX_SAVE=16777216,OVERHEAD=28,MAX_ROWS=20000;
export function uploadInput(b){
 const slot=id(b.slot),base=b.base===''?'':id(b.base),size=number(b.size,1,MAX_SAVE);
 if(typeof b.digest!=='string'||! /^[a-f0-9]{64}$/.test(b.digest))fail(400,'invalid_digest');
 return {slot,base,size,digest:b.digest};
}
export function poolEndpoints(raw){
 const out=Object.create(null);
 if(typeof raw!=='string'||raw.length>20000)return out;
 let data;try{data=JSON.parse(raw);}catch{return out;}
 if(!data||typeof data!=='object'||Array.isArray(data))return out;
 for(const [pool,v] of Object.entries(data)){
  if(!/^[A-Za-z0-9][\w-]{0,95}$/.test(pool)||!v||typeof v.bucket!=='string'||! /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(v.bucket)||typeof v.origin!=='string')continue;
  // Exact configured HTTPS DNS origin, no port, path, credentials or redirects.
  if(/^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(v.origin))out[pool]={bucket:v.bucket,origin:v.origin};
 }
 return out;
}
export function saveAccess(t){
 return [guard("EXISTS(SELECT 1 FROM sessions WHERE id=? AND user_id=? AND datetime(expires_at)>datetime('now'))",t.session_id,t.user_id),
 owned(t.user_id,t.product),family(t.user_id,t.product,'launch',0),
 guard('EXISTS(SELECT 1 FROM so_save_consent WHERE user_id=? AND enabled=1)',t.user_id),
 guard('EXISTS(SELECT 1 FROM so_save_assignments a JOIN so_save_pools p ON p.pool=a.pool WHERE a.product=? AND a.pool=? AND p.enabled=1)',t.product,t.pool),
 guard("EXISTS(SELECT 1 FROM so_catalog WHERE product=?)",t.product)];
}
export async function cloudSaves(c){
 const {db,path,method,b,url,config}=c;
 if(!['game-saves','game-saves/consent','game-saves/ticket'].includes(path))return;
 const u=asUser(c);
 if(path==='game-saves/consent'&&method==='POST'){
  if(typeof b.enabled!=='boolean')fail(400,'invalid_consent');
  await limit(db,'save-consent:'+u,10,60);
  await db.batch([guard("EXISTS(SELECT 1 FROM sessions WHERE id=? AND user_id=? AND datetime(expires_at)>datetime('now'))",c.user.session,u),sql('INSERT INTO so_save_consent(user_id,enabled) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET enabled=excluded.enabled',u,+b.enabled)]);
  return {enabled:b.enabled};
 }
 if(path==='game-saves'&&method==='GET'){
  await limit(db,'save-list:'+u,20,60);
  const offset=number(Number(url.searchParams.get('offset')||0),0,MAX_ROWS);
  const consent=await db.first('SELECT enabled FROM so_save_consent WHERE user_id=?',u);
  const items=await db.all("SELECT h.product,p.name,h.slot,v.version,v.size,v.digest,v.created,h.previous FROM so_save_heads h JOIN so_save_versions v ON v.version=h.current JOIN products p ON p.id=h.product WHERE h.user_id=? ORDER BY h.product,h.slot LIMIT 41 OFFSET ?",u,offset);
  const usage=await db.first('SELECT COALESCE(SUM(stored_bytes),0) AS bytes FROM so_save_versions WHERE user_id=?',u);
  return {enabled:!!consent?.enabled,available:!!config.gameSavesEnabled,items:items.slice(0,40),next:items.length>40?offset+40:null,usage:usage.bytes};
 }
 if(path!=='game-saves/ticket'||method!=='POST')fail(405,'method_not_allowed');
 if(!config.gameSavesEnabled)fail(503,'game_saves_disabled');
 if(b.account!==u)fail(403,'account_changed');
 const product=id(b.product),slot=id(b.slot),operation=b.operation;
 if(!['upload','download'].includes(operation))fail(400,'invalid_operation');
 await limit(db,'save-ticket:'+u,20,60);
 const assignment=await db.first('SELECT a.*,p.bucket,p.enabled FROM so_save_assignments a JOIN so_save_pools p ON p.pool=a.pool WHERE a.product=?',product);
 const endpoint=assignment&&config.saveEndpoints?.[assignment.pool];
 if(!assignment?.enabled||!endpoint||endpoint.bucket!==assignment.bucket)fail(503,'save_pool_unavailable');
 const t={user_id:u,session_id:c.user.session,product,pool:assignment.pool,slot,operation};
 await db.batch(saveAccess(t));
 const head=await db.first('SELECT current,previous FROM so_save_heads WHERE user_id=? AND product=? AND slot=?',u,product,slot);
 let version,base='',size,digest;
 if(operation==='upload'){
  const input=uploadInput(b);base=input.base;size=input.size;digest=input.digest;
  if(base!==(head?.current||''))fail(409,'save_conflict');
  if(size+OVERHEAD>assignment.player_bytes)fail(413,'save_too_large');
  version=uuid();
 }else{
  version=b.version?id(b.version):head?.current;
  if(!version)return {missing:true};
  if(version!==head?.current&&version!==head?.previous)fail(404,'save_missing');
  const row=await db.first("SELECT size,digest FROM so_save_versions WHERE version=? AND user_id=? AND product=? AND slot=? AND state='ready'",version,u,product,slot);
  if(!row)fail(404,'save_missing');
  size=row.size;digest=row.digest;
 }
 const raw=token(),expires=now()+120;
 await db.batch([...saveAccess(t),
  sql('DELETE FROM so_save_tickets WHERE ticket IN(SELECT ticket FROM so_save_tickets WHERE expires<=unixepoch() LIMIT 200)'),
  guard('(SELECT COUNT(*) FROM so_save_tickets)<1000 AND (SELECT COUNT(*) FROM so_save_tickets WHERE user_id=?)<10',u),
  sql('INSERT INTO so_save_tickets(ticket,user_id,session_id,product,pool,slot,operation,version,base,size,digest,expires) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',hash(raw),u,t.session_id,product,t.pool,slot,operation,version,base,size,digest,expires)]);
 return {url:endpoint.origin+'/v1/save',ticket:raw,version,base,size,digest,expires};
}
