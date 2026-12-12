import {createPublicKey,createPrivateKey,sign,verify} from 'node:crypto';
import {asUser,checkAccess,access,guard,sql,audit,id,number,owned,family,fail,hash,active,limit} from './common.mjs';
import {ENCRYPTION,encryptedSize,wrapContentKey,unwrapContentKey} from './encrypted-distribution.mjs';
export const ANDROID_RUNTIME='android.apk/1';
const fields='asset,bytes,certificateSha256,minSdk,packageName,product,repository,runtime,schema,sha256,tag,versionCode,versionName';
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const safe=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/.test(x)&&!x.endsWith('.');
export function validateAndroid(m){
 if(!m||typeof m!=='object'||Array.isArray(m)||Object.keys(m).sort().join(',')!==(m.encryption===undefined?fields:'asset,bytes,certificateSha256,encryption,minSdk,packageName,product,repository,runtime,schema,sha256,tag,versionCode,versionName')||m.schema!==1||m.runtime!==ANDROID_RUNTIME)fail(400,'invalid_android_manifest');
 id(m.product);
 if(typeof m.packageName!=='string'||m.packageName.length>200||! /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/.test(m.packageName)||!safe(m.versionName))fail(400,'invalid_android_identity');
 number(m.versionCode,1,2100000000);number(m.minSdk,28,100);number(m.bytes,1,1024*1024*1024);
 if(!hex(m.sha256)||!hex(m.certificateSha256)||typeof m.repository!=='string'||! /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}$/.test(m.repository)||m.repository.endsWith('.')||!safe(m.tag)||!safe(m.asset)||!m.asset.endsWith(m.encryption===undefined?'.apk':'.soapk'))fail(400,'invalid_android_asset');
 if(m.encryption!==undefined){const e=m.encryption;if(!e||Object.keys(e).sort().join(',')!=='algorithm,cipherBytes,cipherSha256,keyCommitment'||e.algorithm!==ENCRYPTION||!hex(e.keyCommitment)||!hex(e.cipherSha256)||e.cipherSha256===m.sha256||e.cipherBytes!==encryptedSize(m.bytes))fail(400,'invalid_android_encryption');}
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
export function androidPaidEnabled(config){
 return config.androidDistribution===true&&config.androidPaidDistribution===true&&typeof config.distributionKey==='string'&&/^[a-f0-9]{64}$/i.test(config.distributionKey);
}
export async function androidPaidReady(db,config,product,digest,price){
 if(!androidPaidEnabled(config))fail(503,'android_paid_disabled');
 if(!(price>0))fail(409,'encrypted_distribution_paid_only');
 const row=await db.first("SELECT k.*,d.wrapped_key,d.commitment FROM so_packages k LEFT JOIN so_distribution_keys d ON d.digest=k.digest WHERE k.product=? AND k.digest=? AND k.runtime='android.apk/1'",product,digest);
 const v=androidRegistry(row,config,product,digest);
 if(!v.m.encryption||!row.wrapped_key||row.commitment!==v.m.encryption.keyCommitment)fail(409,'distribution_key_missing');
 unwrapContentKey(config,v.m,digest,row.wrapped_key);
 return v;
}
export async function androidDistribution(c){
 const {path,method,db,config,b}=c;
 if(path!=='owner/android-package'&&path!=='mobile/catalog'&&path!=='mobile/library'&&!/^mobile\/distribution(?:-key)?\/[\w-]+$/.test(path))return;
 if(!config.androidDistribution)fail(503,'android_distribution_disabled');
 if(path==='owner/android-package'&&method==='POST'){
  await checkAccess(c,'catalog.write');
  if(!b||typeof b!=='object'||Array.isArray(b))fail(400,'invalid_android_envelope');
  const envelope={manifest:b.manifest,signature:b.signature};
  if(Object.keys(b).some(k=>!['manifest','signature','contentKey'].includes(k)))fail(400,'invalid_android_envelope');
  const {m,digest}=verifyAndroid(envelope,config);
  let wrapped;
  if(m.encryption){
   await checkAccess(c,'owner');
   if(!androidPaidEnabled(config))fail(503,'android_paid_disabled');
   if(typeof b.contentKey!=='string'||! /^[a-f0-9]{128}$/.test(b.contentKey))fail(400,'invalid_content_key');
   wrapped=wrapContentKey(config,m,digest,b.contentKey);
  }else if(b.contentKey!==undefined)fail(400,'unexpected_content_key');
  if(!await db.first('SELECT id FROM products WHERE id=?',m.product))fail(409,'create_draft_first');
  await db.batch([access(c,m.encryption?'owner':'catalog.write'),
   sql('INSERT OR IGNORE INTO so_packages VALUES(?,?,?,?,?)',digest,m.product,JSON.stringify(envelope),String(m.versionCode),ANDROID_RUNTIME),
   ...(m.encryption?[sql('INSERT OR IGNORE INTO so_distribution_keys(digest,commitment,wrapped_key) VALUES(?,?,?)',digest,m.encryption.keyCommitment,wrapped),guard('EXISTS(SELECT 1 FROM so_distribution_keys WHERE digest=? AND commitment=?)',digest,m.encryption.keyCommitment)]:[]),
   audit(asUser(c),'android.register',digest)]);
  return {product:m.product,digest,versionCode:m.versionCode};
 }
 if((path==='mobile/catalog'||path==='mobile/library')&&method==='GET'){
  const library=path==='mobile/library',u=library?asUser(c):null;
  const offset=number(Number(c.url.searchParams.get('offset')||0),0,1000000);
  const rows=await db.all("SELECT c.product,c.revision,c.name,c.about,c.kind,c.price,(SELECT amount FROM so_prices_uzs z WHERE z.product=c.product AND z.revision=c.revision) AS priceUzs,k.version,k.digest,k.envelope,k.runtime FROM so_catalog c JOIN so_packages k ON k.digest=c.package_digest AND k.product=c.product WHERE k.runtime='android.apk/1'"+(androidPaidEnabled(config)?"":" AND c.price=0")+(library?" AND EXISTS(SELECT 1 FROM entitlements e WHERE e.user_id=? AND e.product_id=c.product AND "+active+")":"")+" ORDER BY c.name COLLATE NOCASE,c.product LIMIT 51 OFFSET ?",...(library?[u,offset]:[offset]));
  return {items:rows.slice(0,50).map(row=>{const {m}=androidRegistry(row,config,row.product,row.digest);return {product:row.product,revision:row.revision,name:row.name,about:row.about,kind:row.kind,price:row.price,priceUzs:row.priceUzs,encrypted:!!m.encryption,packageName:m.packageName,versionName:m.versionName,versionCode:m.versionCode,minSdk:m.minSdk,bytes:m.bytes};}),next:rows.length>50?offset+50:null};
 }
 const keyRequest=/^mobile\/distribution-key\/([\w-]+)$/.exec(path);
 if(keyRequest&&method==='POST'){
  const u=asUser(c),p=id(keyRequest[1]);
  if(!androidPaidEnabled(config))fail(503,'android_paid_disabled');
  if(!b||Object.keys(b).join(',')!=='digest'||!hex(b.digest))fail(400,'invalid_package');
  await limit(db,'android-key:'+u,30,60);
  const row=await db.first("SELECT k.*,e.revision,e.price,d.wrapped_key,d.commitment FROM so_catalog e JOIN so_packages k ON k.digest=e.package_digest AND k.product=e.product JOIN so_distribution_keys d ON d.digest=k.digest WHERE e.product=? AND e.price>0 AND k.digest=? AND k.runtime='android.apk/1'",p,b.digest);
  if(!row)fail(404,'distribution_key_missing');
  const {m,digest}=androidRegistry(row,config,p,b.digest);
  if(!m.encryption||row.commitment!==m.encryption.keyCommitment)fail(409,'distribution_key_missing');
  await db.batch([owned(u,p),family(u,p,'launch',0),guard("EXISTS(SELECT 1 FROM sessions WHERE id=? AND user_id=? AND datetime(expires_at)>datetime('now'))",c.user.session,u),guard("EXISTS(SELECT 1 FROM so_catalog WHERE product=? AND revision=? AND package_digest=? AND price=?)",p,row.revision,digest,row.price)]);
  return {account:u,digest,contentKey:unwrapContentKey(config,m,digest,row.wrapped_key)};
 }
 const match=/^mobile\/distribution\/([\w-]+)$/.exec(path);
 if(match&&method==='GET'){
  const u=asUser(c),p=id(match[1]);
  const row=await db.first("SELECT k.*,e.revision,e.price FROM so_catalog e JOIN so_packages k ON k.digest=e.package_digest AND k.product=e.product WHERE e.product=? AND k.runtime='android.apk/1'",p);
  if(!row)fail(404,'distribution_missing');
  const {envelope,digest,m}=androidRegistry(row,config,p,row.digest);
  if(row.price>0)await androidPaidReady(db,config,p,digest,row.price);
  else if(m.encryption)fail(409,'encrypted_distribution_paid_only');
  await db.batch([owned(u,p),family(u,p,'launch',0),guard("EXISTS(SELECT 1 FROM sessions WHERE id=? AND user_id=? AND datetime(expires_at)>datetime('now'))",c.user.session,u),guard("EXISTS(SELECT 1 FROM so_catalog WHERE product=? AND revision=? AND package_digest=? AND price=?)",p,row.revision,digest,row.price)]);
  return envelope;
 }
 fail(405,'method_not_allowed');
}
