import {execFileSync} from 'node:child_process';
import {createHash,randomBytes} from 'node:crypto';
import {createReadStream,lstatSync,readFileSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {encryptAndroidFile} from './android-file-crypto.mjs';
import {signAndroid,verifyAndroid} from './android-distribution.mjs';
const [product,repository,tag,apk,privateKey,publicKey,output,...rest]=process.argv.slice(2);
const paid=rest.length===3&&rest[0]==='--paid';
if((rest.length&&!paid)||!output)throw Error('Usage: sign-android-apk.mjs PRODUCT OWNER/REPO TAG APK PRIVATE_PEM PINNED_PUBLIC_JSON OUTPUT_JSON [--paid OUTPUT.soapk REGISTRATION.sysone-private.json]');
if(paid&&(!rest[1].endsWith('.soapk')||!rest[2].endsWith('.sysone-private.json')||new Set([apk,output,privateKey,publicKey,rest[1],rest[2]].map(x=>path.resolve(x))).size!==6))throw Error('Use distinct output paths and .soapk / .sysone-private.json extensions');
const before=lstatSync(apk);if(!before.isFile()||before.size<1||before.size>1024**3)throw Error('APK size or type invalid');
const run=(tool,args)=>execFileSync(tool,args,{encoding:'utf8',timeout:120000,maxBuffer:1024*1024}).trim();
const cert=run(process.env.APKSIGNER||'apksigner',['verify','--print-certs',apk]);
const certs=[...cert.matchAll(/^Signer #\d+ certificate SHA-256 digest: ([a-fA-F0-9]{64})\s*$/gm)];
if(certs.length!==1)throw Error('Exactly one verified APK signer required');
const manifest=field=>run(process.env.APKANALYZER||'apkanalyzer',['manifest',field,apk]);
const sha=createHash('sha256');for await(const bytes of createReadStream(apk))sha.update(bytes);
const m={schema:1,runtime:'android.apk/1',product,packageName:manifest('application-id'),versionCode:Number(manifest('version-code')),versionName:manifest('version-name'),minSdk:Number(manifest('min-sdk')),bytes:before.size,sha256:sha.digest('hex'),certificateSha256:certs[0][1].toLowerCase(),repository,tag,asset:path.basename(apk)};
const after=lstatSync(apk);if(before.size!==after.size||before.mtimeMs!==after.mtimeMs||before.ino!==after.ino)throw Error('APK changed during inspection');
const key=paid?randomBytes(64):null;
try{
 if(key){
  m.asset=path.basename(rest[1]);m.encryption=encryptAndroidFile(apk,rest[1],m.sha256,m.bytes,key);
 }
 const envelope=signAndroid(m,readFileSync(privateKey));const verified=verifyAndroid(envelope,{packageKey:JSON.parse(readFileSync(publicKey,'utf8'))});
 if(key)writeFileSync(rest[2],JSON.stringify({...envelope,contentKey:key.toString('hex')})+'\n',{flag:'wx',mode:0o600});
 writeFileSync(output,JSON.stringify(envelope,null,2)+'\n',{flag:'wx',mode:0o600});
 console.log(JSON.stringify({product,versionCode:m.versionCode,digest:verified.digest,bytes:m.bytes,encrypted:paid},null,2));
}finally{key?.fill(0);}
