import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {d1Adapter,guard,sql,fail,hash,json,readBody} from './common.mjs';
import {saveAccess,MAX_SAVE,OVERHEAD,MAX_ROWS} from './cloud-saves.mjs';
const objectKey=t=>'v1/'+hash(JSON.stringify([t.user_id,t.product,t.slot]))+'/'+t.version;
const aad=t=>Buffer.from(JSON.stringify([t.pool,t.user_id,t.product,t.slot,t.version,t.digest,t.size]));
export function encryptSave(key,t,plain){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(aad(t));
 const encrypted=Buffer.concat([cipher.update(plain),cipher.final()]);
 return Buffer.concat([iv,cipher.getAuthTag(),encrypted]);
}
export function decryptSave(key,t,wire){
 if(wire.length!==t.size+OVERHEAD)fail(503,'save_integrity');
 const decipher=createDecipheriv('aes-256-gcm',key,wire.subarray(0,12));decipher.setAAD(aad(t));decipher.setAuthTag(wire.subarray(12,28));
 const plain=Buffer.concat([decipher.update(wire.subarray(28)),decipher.final()]);
 if(plain.length!==t.size||hash(plain)!==t.digest)fail(503,'save_integrity');return plain;
}
const consume=t=>[guard('EXISTS(SELECT 1 FROM so_save_tickets WHERE ticket=? AND expires>unixepoch())',t.ticket),sql('DELETE FROM so_save_tickets WHERE ticket=?',t.ticket)];
const current=t=>guard("COALESCE((SELECT current FROM so_save_heads WHERE user_id=? AND product=? AND slot=?),'')=?",t.user_id,t.product,t.slot,t.base);
async function prune(db,bucket,t){
 const retired=await db.all("SELECT * FROM so_save_versions WHERE user_id=? AND product=? AND slot=? AND state='retired' LIMIT 8",t.user_id,t.product,t.slot);
 for(const r of retired)try{await bucket.delete(objectKey(r));await db.batch([sql("DELETE FROM so_save_versions WHERE version=? AND state='retired'",r.version)]);}catch{}
}
export async function handleSave(request,db,bucket,config){
 try{
  if(!config.enabled||typeof config.key!=='string'||! /^[a-f0-9]{64}$/i.test(config.key)||!bucket)fail(503,'save_worker_disabled');
  if(new URL(request.url).pathname!=='/v1/save'||!['PUT','GET'].includes(request.method))fail(404,'route_missing');
  const match=/^Bearer ([A-Za-z0-9_-]{32})$/.exec(request.headers.get('authorization')||'');
  if(!match)fail(401,'ticket_required');
  const t=await db.first("SELECT * FROM so_save_tickets WHERE ticket=? AND expires>unixepoch()",hash(match[1]));
  if(!t||t.pool!==config.pool||t.operation!==(request.method==='PUT'?'upload':'download'))fail(403,'ticket_invalid');
  const assignment=await db.first('SELECT p.bucket FROM so_save_assignments a JOIN so_save_pools p ON p.pool=a.pool WHERE a.product=? AND a.pool=?',t.product,t.pool);
  if(assignment?.bucket!==config.bucket)fail(503,'save_pool_mismatch');
  await db.batch(saveAccess(t));
  const key=Buffer.from(config.key,'hex');
  if(request.method==='GET'){
   await db.batch([...saveAccess(t),guard("EXISTS(SELECT 1 FROM so_save_heads h JOIN so_save_versions v ON v.version=? AND v.state='ready' WHERE h.user_id=? AND h.product=? AND h.slot=? AND (h.current=v.version OR h.previous=v.version))",t.version,t.user_id,t.product,t.slot),...consume(t)]);
   const obj=await bucket.get(objectKey(t));if(!obj||obj.size!==t.size+OVERHEAD)fail(404,'save_missing');
   const wire=Buffer.from(await obj.arrayBuffer()),plain=decryptSave(key,t,wire);
   return new Response(plain,{headers:{'content-type':'application/octet-stream','cache-control':'no-store','x-content-type-options':'nosniff'}});
  }
  if(t.size<1||t.size>MAX_SAVE||request.headers.get('content-type')!=='application/octet-stream')fail(400,'invalid_save_body');
  const plain=await readBody(request,t.size);if(plain.length!==t.size||hash(plain)!==t.digest)fail(400,'checksum_mismatch');
  await prune(db,bucket,t);
  const bytes=t.size+OVERHEAD;
  await db.batch([...saveAccess(t),current(t),...consume(t),
   guard("(SELECT COUNT(*) FROM so_save_versions)<?",MAX_ROWS),
   guard("(SELECT COUNT(DISTINCT slot) FROM so_save_versions WHERE user_id=? AND product=?)<8 OR EXISTS(SELECT 1 FROM so_save_versions WHERE user_id=? AND product=? AND slot=?)",t.user_id,t.product,t.user_id,t.product,t.slot),
   guard("NOT EXISTS(SELECT 1 FROM so_save_versions WHERE user_id=? AND product=? AND slot=? AND state='writing')",t.user_id,t.product,t.slot),
   guard('EXISTS(SELECT 1 FROM so_save_assignments a JOIN so_save_pools p ON p.pool=a.pool WHERE a.product=? AND a.pool=? AND COALESCE((SELECT SUM(stored_bytes) FROM so_save_versions WHERE product=a.product AND user_id=?),0)+?<=a.player_bytes AND COALESCE((SELECT SUM(stored_bytes) FROM so_save_versions WHERE product=a.product),0)+?<=a.reserved_bytes AND COALESCE((SELECT SUM(stored_bytes) FROM so_save_versions WHERE pool=p.pool),0)+?<=p.capacity_bytes)',t.product,t.pool,t.user_id,bytes,bytes,bytes),
   sql("INSERT INTO so_save_versions(version,user_id,product,pool,slot,base,size,stored_bytes,digest,state) VALUES(?,?,?,?,?,?,?,?,?,'writing')",t.version,t.user_id,t.product,t.pool,t.slot,t.base,t.size,bytes,t.digest)]);
  try{
   await bucket.put(objectKey(t),encryptSave(key,t,plain),{httpMetadata:{contentType:'application/octet-stream'}});
   await db.batch([...saveAccess(t),current(t),
    guard("EXISTS(SELECT 1 FROM so_save_versions WHERE version=? AND state='writing')",t.version),
    sql("UPDATE so_save_versions SET state='retired' WHERE version=(SELECT previous FROM so_save_heads WHERE user_id=? AND product=? AND slot=?) AND state='ready'",t.user_id,t.product,t.slot),
    sql("UPDATE so_save_versions SET state='ready' WHERE version=?",t.version),
    sql("INSERT INTO so_save_heads(user_id,product,slot,current,previous) VALUES(?,?,?,?,NULL) ON CONFLICT(user_id,product,slot) DO UPDATE SET previous=current,current=excluded.current",t.user_id,t.product,t.slot,t.version)]);
  }catch(e){
   try{await db.batch([sql("UPDATE so_save_versions SET state='failed' WHERE version=? AND state='writing'",t.version)]);}catch{}
   throw e;
  }
  await prune(db,bucket,t);
  return json({version:t.version,digest:t.digest,size:t.size});
 }catch(e){const conflict=/constraint|so_guard/i.test(String(e.message));return json({error:e.status?e.code:conflict?'save_conflict_or_quota':'save_unavailable'},e.status||(conflict?409:503));}
}
export default {fetch(request,env){
 return handleSave(request,d1Adapter(env.SYSONE_DB),env.SYSONE_SAVE_BUCKET,{enabled:env.SYSONE_GAME_SAVES_ENABLED==='1',pool:env.SYSONE_SAVE_POOL,bucket:env.SYSONE_SAVE_BUCKET_NAME,key:env.SYSONE_SAVE_KEY});
}};
