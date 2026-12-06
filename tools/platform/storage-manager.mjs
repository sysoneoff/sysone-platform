import {checkAccess,access,guard,sql,audit,limit,id,str,number,fail} from './common.mjs';
export const SAVE_BUDGET=8000000000;
export const FREE_D1=500000000,FREE_ACCOUNT=5000000000,FREE_R2=10000000000;
export function capacity(used,maximum){
 if(!Number.isSafeInteger(used)||used<0||!Number.isSafeInteger(maximum)||maximum<1)return {used:null,remaining:null,percent:null,status:'unknown'};
 return {used,remaining:Math.max(0,maximum-used),percent:Math.round(used/maximum*1000)/10,status:used>=maximum?'full':used>=maximum*.9?'critical':used>=maximum*.8?'warning':'normal'};
}
export function r2Metrics(result){
 const classes={};
 for(const kind of ['standard','infrequentAccess']){
  let bytes=0,objects=0;
  for(const stage of ['published','uploaded']){
   const r=result?.[kind]?.[stage];
   if(!r||![r.payloadSize,r.metadataSize,r.objects].every(n=>Number.isSafeInteger(n)&&n>=0))return null;
   bytes+=r.payloadSize+r.metadataSize;objects+=r.objects;
  }
  classes[kind]={bytes,objects};
 }
 return classes;
}
export async function cloudflareMetrics(config){
 const account=config.storageAccount,token=config.storageReadToken;
 if(typeof account!=='string'||! /^[a-f0-9]{32}$/i.test(account)||!token)return {status:'not_configured',databases:null,d1Total:null,r2:null,buckets:null,kv:null};
 const request=async path=>{
  const response=await fetch('https://api.cloudflare.com/client/v4/accounts/'+account+path,{headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(7000)});
  if(!response.ok)throw Error('provider_unavailable');
  const body=await response.json();if(body.success!==true)throw Error('provider_unavailable');return body;
 };
 const results=await Promise.allSettled(['/d1/database?per_page=100','/r2/metrics','/r2/buckets','/storage/kv/namespaces?per_page=100'].map(request));
 const get=i=>results[i].status==='fulfilled'?results[i].value:null;
 const d=get(0),r=get(1),b=get(2),k=get(3);
 const databases=Array.isArray(d?.result)?d.result.slice(0,100).map(x=>({name:x.name,bytes:Number.isSafeInteger(x.file_size)&&x.file_size>=0?x.file_size:null})):null;
 const complete=!!databases&&Number(d?.result_info?.total_pages||1)<=1&&databases.every(x=>x.bytes!==null);
 return {status:results.every(x=>x.status==='fulfilled')?'available':'partial',asOf:new Date().toISOString(),databases,d1Total:complete?databases.reduce((sum,x)=>sum+x.bytes,0):null,r2:r2Metrics(r?.result),buckets:Array.isArray(b?.result?.buckets)?b.result.buckets.slice(0,100).map(x=>x.name):null,kv:Array.isArray(k?.result)?k.result.slice(0,100).map(x=>x.title):null};
}
export function poolInput(b){
 const pool=id(b.pool),bucket=str(b.bucket,3,63);
 if(!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket)||typeof b.enabled!=='boolean')fail(400,'invalid_storage_pool');
 return {pool,bucket,capacity:number(b.capacityBytes,1048576,SAVE_BUDGET),enabled:+b.enabled,base:number(b.base,0,2147483646)};
}
export async function storageManager(c){
 const {db,path,method,b}=c,base='owner/server-storage';
 if(![base,base+'/pool',base+'/assign'].includes(path))return;
 await checkAccess(c,'owner');
 if(path===base&&method==='GET'){
  await limit(db,'server-storage:'+c.user.id,6,60);
  const [provider,pools,assignments,distribution]=await Promise.all([cloudflareMetrics(c.config),
   db.all('SELECT s.*,COALESCE((SELECT SUM(a.reserved_bytes) FROM so_save_assignments a WHERE a.pool=s.pool),0) AS reserved,COALESCE((SELECT SUM(v.stored_bytes) FROM so_save_versions v WHERE v.pool=s.pool),0) AS accounted FROM so_save_pools s ORDER BY s.pool LIMIT 100'),
   db.all('SELECT a.*,p.name,COALESCE((SELECT SUM(v.stored_bytes) FROM so_save_versions v WHERE v.product=a.product),0) AS accounted FROM so_save_assignments a JOIN products p ON p.id=a.product ORDER BY a.product LIMIT 500'),
   db.all('SELECT repository,label,capacity_bytes,used_bytes,products,enabled FROM so_distribution_targets ORDER BY repository LIMIT 100')]);
  return {provider,pools,assignments,distribution,budget:SAVE_BUDGET,limits:{d1:FREE_D1,account:FREE_ACCOUNT,r2:FREE_R2},saveWritesEnabled:!!c.config.gameSavesEnabled};
 }
 if(method!=='POST')fail(405,'method_not_allowed');
 if(path===base+'/pool'){
  const t=poolInput(b);
  const check=t.base===0?guard('NOT EXISTS(SELECT 1 FROM so_save_pools WHERE pool=?) AND (SELECT COUNT(*) FROM so_save_pools)<100',t.pool):guard('EXISTS(SELECT 1 FROM so_save_pools WHERE pool=? AND bucket=? AND revision=?)',t.pool,t.bucket,t.base);
  await db.batch([access(c,'owner'),check,guard('COALESCE((SELECT SUM(capacity_bytes) FROM so_save_pools WHERE pool<>?),0)+?<=?',t.pool,t.capacity,SAVE_BUDGET),
   guard('COALESCE((SELECT SUM(reserved_bytes) FROM so_save_assignments WHERE pool=?),0)<=?',t.pool,t.capacity),
   t.base===0?sql('INSERT INTO so_save_pools(pool,bucket,capacity_bytes,enabled,revision) VALUES(?,?,?,?,1)',t.pool,t.bucket,t.capacity,t.enabled):sql('UPDATE so_save_pools SET capacity_bytes=?,enabled=?,revision=revision+1,updated=CURRENT_TIMESTAMP WHERE pool=? AND revision=?',t.capacity,t.enabled,t.pool,t.base),audit(c.user.id,'storage.pool',t.pool)]);
  return {saved:true};
 }
 if(path===base+'/assign'){
  const product=id(b.product),pool=id(b.pool),reserved=number(b.reservedBytes,1048576,SAVE_BUDGET),player=number(b.playerBytes,65536,Math.min(reserved,16777216));
  await db.batch([access(c,'owner'),guard('EXISTS(SELECT 1 FROM products WHERE id=?)',product),
   guard('NOT EXISTS(SELECT 1 FROM so_save_assignments WHERE product=?) AND (SELECT COUNT(*) FROM so_save_assignments)<500',product),
   guard('EXISTS(SELECT 1 FROM so_save_pools s WHERE s.pool=? AND s.enabled=1 AND COALESCE((SELECT SUM(a.reserved_bytes) FROM so_save_assignments a WHERE a.pool=s.pool),0)+?<=s.capacity_bytes)',pool,reserved),
   sql('INSERT INTO so_save_assignments(product,pool,reserved_bytes,player_bytes) VALUES(?,?,?,?)',product,pool,reserved,player),audit(c.user.id,'storage.assign',product+'/'+pool)]);
  return {assigned:true};
 }
 fail(405,'method_not_allowed');
}
