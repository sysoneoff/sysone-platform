import {createPublicKey,createPrivateKey,sign,verify} from 'node:crypto';
import {asUser,checkAccess,access,guard,sql,audit,id,number,owned,family,fail,hash,active} from './common.mjs';
export const ANDROID_RUNTIME='android.apk/1';
const fields='asset,bytes,certificateSha256,minSdk,packageName,product,repository,runtime,schema,sha256,tag,versionCode,versionName';
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const safe=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/.test(x)&&!x.endsWith('.');
export function validateAndroid(m){
 if(!m||typeof m!=='object'||Array.isArray(m)||Object.keys(m).sort().join(',')!==fields||m.schema!==1||m.runtime!==ANDROID_RUNTIME)fail(400,'invalid_android_manifest');
 id(m.product);
 if(typeof m.packageName!=='string'||m.packageName.length>200||! /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/.test(m.packageName)||!safe(m.versionName))fail(400,'invalid_android_identity');
 number(m.versionCode,1,2100000000);number(m.minSdk,28,100);number(m.bytes,1,1024*1024*1024);
 if(!hex(m.sha256)||!hex(m.certificateSha256)||typeof m.repository!=='string'||! /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}$/.test(m.repository)||m.repository.endsWith('.')||!safe(m.tag)||!safe(m.asset)||!m.asset.endsWith('.apk'))fail(400,'invalid_android_asset');
 return m;
}
export function androidAssetUrl(m){validateAndroid(m);return 'https://github.com/'+m.repository+'/releases/download/'+m.tag+'/'+m.asset;}
export function signAndroid(m,pem){
 validateAndroid(m);const k=createPrivateKey(pem);
 if(k.asymmetricKeyType!=='rsa'||k.asymmetricKeyDetails.modulusLength<2048)fail(400,'invalid_android_key');
 const raw=Buffer.from(JSON.stringify(m));return {manifest:raw.toString('base64'),signature:sign('sha256',raw,k).toString('base64')};
}
export function verifyAndroid(envelope,config){
 if(!config.packageKey)fail(503,'publisher_key_unavailable');
 if(!envelope||Object.keys(envelope).sort().join(',')!=='manifest,signature'||typeof envelope.manifest!=='string'||envelope.manifest.length>8192||typeof envelope.signature!=='string'||envelope.signature.length>2048)fail(400,'invalid_android_envelope');
 const raw=Buffer.from(envelope.manifest,'base64'),signature=Buffer.from(envelope.signature,'base64');
 if(raw.toString('base64')!==envelope.manifest||signature.toString('base64')!==envelope.signature)fail(400,'invalid_android_envelope');
 const k=config.packageKey;let pub;
 try{pub=createPublicKey({key:{kty:'RSA',n:Buffer.from(k.modulus,'base64').toString('base64url'),e:Buffer.from(k.exponent,'base64').toString('base64url')},format:'jwk'});}catch{fail(503,'publisher_key_unavailable');}
 if(pub.asymmetricKeyDetails.modulusLength<2048||!verify('sha256',raw,pub,signature))fail(400,'signature_invalid');
 let m;try{m=JSON.parse(raw);}catch{fail(400,'invalid_android_manifest');}
 return {m:validateAndroid(m),digest:hash(raw)};
}
export function androidRegistry(row,config,product,digest){
 if(!row||row.runtime!==ANDROID_RUNTIME)fail(409,'invalid_android_distribution');
 const envelope=JSON.parse(row.envelope),v=verifyAndroid(envelope,config);
 if(v.digest!==digest||v.m.product!==product||String(v.m.versionCode)!==row.version)fail(409,'invalid_android_distribution');
 return {...v,envelope};
}
export async function androidDistribution(c){
 const {path,method,db,config,b}=c;
 if(path!=='owner/android-package'&&path!=='mobile/catalog'&&path!=='mobile/library'&&!/^mobile\/distribution\/[\w-]+$/.test(path))return;
 if(!config.androidDistribution)fail(503,'android_distribution_disabled');
 if(path==='owner/android-package'&&method==='POST'){
  await checkAccess(c,'catalog.write');
  const {m,digest}=verifyAndroid(b,config);
  if(!await db.first('SELECT id FROM products WHERE id=?',m.product))fail(409,'create_draft_first');
  await db.batch([access(c,'catalog.write'),
   sql('INSERT OR IGNORE INTO so_packages VALUES(?,?,?,?,?)',digest,m.product,JSON.stringify(b),String(m.versionCode),ANDROID_RUNTIME),
   audit(asUser(c),'android.register',digest)]);
  return {product:m.product,digest,versionCode:m.versionCode};
 }
 if((path==='mobile/catalog'||path==='mobile/library')&&method==='GET'){
  const library=path==='mobile/library',u=library?asUser(c):null;
  const offset=number(Number(c.url.searchParams.get('offset')||0),0,1000000);
  const rows=await db.all("SELECT c.product,c.revision,c.name,c.about,c.kind,c.price,k.version,k.digest,k.envelope,k.runtime FROM so_catalog c JOIN so_packages k ON k.digest=c.package_digest AND k.product=c.product WHERE k.runtime='android.apk/1' AND c.price=0"+(library?" AND EXISTS(SELECT 1 FROM entitlements e WHERE e.user_id=? AND e.product_id=c.product AND "+active+")":"")+" ORDER BY c.name COLLATE NOCASE,c.product LIMIT 51 OFFSET ?",...(library?[u,offset]:[offset]));
  return {items:rows.slice(0,50).map(row=>{const {m}=androidRegistry(row,config,row.product,row.digest);return {product:row.product,revision:row.revision,name:row.name,about:row.about,kind:row.kind,price:0,packageName:m.packageName,versionName:m.versionName,versionCode:m.versionCode,minSdk:m.minSdk,bytes:m.bytes};}),next:rows.length>50?offset+50:null};
 }
 const match=/^mobile\/distribution\/([\w-]+)$/.exec(path);
 if(match&&method==='GET'){
  const u=asUser(c),p=id(match[1]);
  const row=await db.first("SELECT k.*,e.revision FROM so_catalog e JOIN so_packages k ON k.digest=e.package_digest AND k.product=e.product WHERE e.product=? AND e.price=0 AND k.runtime='android.apk/1'",p);
  if(!row)fail(404,'distribution_missing');
  const {envelope,digest}=androidRegistry(row,config,p,row.digest);
  await db.batch([owned(u,p),family(u,p,'launch',0),guard("EXISTS(SELECT 1 FROM sessions WHERE id=? AND user_id=? AND datetime(expires_at)>datetime('now'))",c.user.session,u),guard("EXISTS(SELECT 1 FROM so_catalog WHERE product=? AND revision=? AND package_digest=? AND price=0)",p,row.revision,digest)]);
  return envelope;
 }
 fail(405,'method_not_allowed');
}
