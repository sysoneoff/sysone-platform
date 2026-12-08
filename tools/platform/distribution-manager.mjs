import {transportChunks} from './encrypted-distribution.mjs';
import {directSpec,selectTarget,DIRECT_TOTAL} from './distribution.mjs';
import {validatePackage} from './catalog.mjs';
import {checkAccess,access,guard,sql,audit,limit,number,str,id,fail} from './common.mjs';
export const DEDICATED_AT=8*1024**3;
const MAX_CAPACITY=64*1024**4;
export function targetInput(b){
 if(!b||typeof b.repository!=='string'||typeof b.label!=='string'||!b.label.trim()||b.label.trim().length>80||!Number.isSafeInteger(b.capacityBytes)||b.capacityBytes<1||b.capacityBytes>MAX_CAPACITY||!Number.isSafeInteger(b.usedBytes)||b.usedBytes<0||b.usedBytes>b.capacityBytes||!Number.isSafeInteger(b.products)||b.products<0||b.products>1000000||typeof b.enabled!=='boolean'||typeof b.dedicated!=='boolean'||(b.dedicated&&b.products>1))throw Error('invalid_target');
 directSpec({provider:'github-releases',repositories:[b.repository]});
 return {repository:b.repository.toLowerCase(),label:b.label.trim(),capacityBytes:b.capacityBytes,usedBytes:b.usedBytes,products:b.products,dedicated:b.dedicated,enabled:b.enabled};
}
export function targetPolicy(rows){
 return {dedicatedAtBytes:DEDICATED_AT,targets:rows.filter(r=>r.enabled).map(r=>({repository:r.repository,capacityBytes:r.capacity_bytes,usedBytes:r.used_bytes,products:r.products,dedicated:!!r.dedicated}))};
}
export function packagePlacement(row,config){
 const {m,digest}=validatePackage(JSON.parse(row.envelope),config);
 if(m.runtime!=='windows.exe/1'||m.product!==row.product||m.version!==row.version||digest!==row.digest)throw Error('invalid_distribution');
 return {product:m.product,version:m.version,digest:row.digest,live:!!row.live,bytes:m.files.reduce((n,f)=>n+f.bytes,0),transferBytes:[...transportChunks(m).values()].reduce((n,v)=>n+v,0),encrypted:!!m.encryption,repositories:m.distribution.repositories};
}
export async function distributionManager(c){
 if(!/^owner\/distribution-targets(?:\/(plan|packages|probe))?$/.test(c.path))return;
 await checkAccess(c,'catalog.write');
 const {db,b,path,method}=c,base='owner/distribution-targets';
 if(path===base&&method==='GET'){
  const items=await db.all('SELECT * FROM so_distribution_targets ORDER BY repository LIMIT 100');
  return {items,policy:targetPolicy(items)};
 }
 if(path===base&&method==='POST'){
  let t;try{t=targetInput(b);}catch{fail(400,'invalid_distribution_target');}
  const rev=number(b.base,0,2147483646),next=rev+1;
  const values=[t.label,t.capacityBytes,t.usedBytes,t.products,+t.dedicated,+t.enabled,next];
  const statement=rev===0?sql('INSERT INTO so_distribution_targets(repository,label,capacity_bytes,used_bytes,products,dedicated,enabled,revision) VALUES(?,?,?,?,?,?,?,?)',t.repository,...values):sql('UPDATE so_distribution_targets SET label=?,capacity_bytes=?,used_bytes=?,products=?,dedicated=?,enabled=?,revision=?,updated=CURRENT_TIMESTAMP WHERE repository=? AND revision=?',...values,t.repository,rev);
  await db.batch([access(c,'catalog.write'),rev===0?guard('(SELECT COUNT(*) FROM so_distribution_targets)<100 AND NOT EXISTS(SELECT 1 FROM so_distribution_targets WHERE repository=?)',t.repository):guard('EXISTS(SELECT 1 FROM so_distribution_targets WHERE repository=? AND revision=?)',t.repository,rev),statement,audit(c.user.id,'distribution.target',t.repository)]);
  return {repository:t.repository,revision:next};
 }
 if(path===base+'/plan'&&method==='POST'){
  const bytes=number(b.bytes,1,DIRECT_TOTAL),product=b.product===undefined?'':id(b.product);
  if(b.kind!==undefined&&!['GAME','SOFTWARE','THEME'].includes(b.kind))fail(400,'invalid_product_kind');
  const record=product?await db.first('SELECT kind FROM so_editions WHERE product=? ORDER BY revision DESC LIMIT 1',product):null;
  if(record&&b.kind!==undefined&&record.kind!==b.kind)fail(400,'product_kind_mismatch');
  const game=(record?.kind||b.kind)==='GAME',dedicated=game||bytes>=DEDICATED_AT;
  // The operator's counters are advisory; permanent publication claims override them.
  const rows=await db.all("SELECT t.*,EXISTS(SELECT 1 FROM so_distribution_claims c WHERE c.repository=t.repository AND c.product=?) AS own_claim,EXISTS(SELECT 1 FROM so_distribution_claims c WHERE c.repository=t.repository AND c.product<>?) AS other_claim,EXISTS(SELECT 1 FROM so_distribution_claims c WHERE c.repository=t.repository AND c.product<>? AND c.dedicated=1) AS other_dedicated FROM so_distribution_targets t ORDER BY t.repository LIMIT 100",product,product,product);
  const allowed=rows.filter(r=>!r.other_dedicated&&(!dedicated||!r.other_claim));
  const policy=targetPolicy(allowed),threshold=dedicated?1:DEDICATED_AT;
  const choose=targets=>selectTarget(bytes,{dedicatedAtBytes:threshold,targets});
  const own=policy.targets.filter(t=>allowed.some(r=>r.repository===t.repository&&r.own_claim)).map(t=>dedicated?{...t,products:0}:t);
  const selection=choose(own)||choose(policy.targets.filter(t=>!allowed.some(r=>r.repository===t.repository&&r.own_claim)));
  return {selection,dedicated,advisory:true};
 }
 if(path===base+'/packages'&&method==='GET'){
  const offset=number(Number(c.url.searchParams.get('offset')||0),0,1000000);
  const rows=await db.all("SELECT k.*,EXISTS(SELECT 1 FROM so_catalog e WHERE e.package_digest=k.digest) AS live FROM so_packages k WHERE k.runtime='windows.exe/1' ORDER BY k.rowid DESC LIMIT 6 OFFSET ?",offset);
  return {items:rows.slice(0,5).map(row=>{try{return packagePlacement(row,c.config);}catch{return {product:row.product,version:row.version,digest:row.digest,invalid:true};}}),next:rows.length>5?offset+5:null};
 }
 if(path===base+'/probe'&&method==='POST'){
  const repository=str(b.repository,3,140).toLowerCase();
  const row=await db.first('SELECT repository FROM so_distribution_targets WHERE repository=?',repository);
  if(!row)fail(404,'distribution_target_missing');
  try{directSpec({provider:'github-releases',repositories:[row.repository]});}catch{fail(400,'invalid_distribution_target');}
  await limit(db,'distribution-probe:'+c.user.id,8,60);
  let status=null;try{
   const r=await fetch('https://api.github.com/repos/'+row.repository,{method:'HEAD',redirect:'manual',signal:AbortSignal.timeout(8000),headers:{Accept:'application/vnd.github+json','User-Agent':'SysOne-Distribution-Manager'}});
   status=r.status;await r.body?.cancel();
  }catch{}
  return {repository:row.repository,status,reachable:status===200,checkedAt:new Date().toISOString(),scope:'public_repository_only'};
 }
 fail(405,'method_not_allowed');
}
