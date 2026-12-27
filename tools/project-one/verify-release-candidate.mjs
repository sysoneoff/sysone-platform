import {createHash} from 'node:crypto';
import {lstatSync,readFileSync,createReadStream} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {trustPair,publicTrust} from './validate-public-key.mjs';
export async function verifyCandidate(platform,dir,commit,version,trustDir='release-trust'){
 if(!['windows','windows-native-early-access','android','android-unsigned'].includes(platform)||! /^[a-f0-9]{40}$/.test(commit)||! /^\d+\.\d+\.\d+$/.test(version))throw Error('invalid candidate inputs');
 const record=join(dir,'release-evidence.json'),rs=lstatSync(record);
 if(!rs.isFile()||rs.size>8192)throw Error('invalid evidence');
 const e=JSON.parse(readFileSync(record,'utf8').replace(/^\uFEFF/,''));
 const native=platform==='windows-native-early-access';
 const name=(platform==='windows'||native)?'SysOneSetup.exe':platform==='android-unsigned'?'app-release-unsigned.apk':'app-debug.apk',file=join(dir,name),st=lstatSync(file);
 if(!st.isFile()||st.size<1||st.size>512*1024*1024||e.commit!==commit||e.version!==version||e.bytes!==st.size||! /^[a-f0-9]{64}$/.test(e.sha256))throw Error('candidate metadata mismatch');
 const sha=createHash('sha256');for await(const b of createReadStream(file))sha.update(b);
 if(sha.digest('hex')!==e.sha256)throw Error('candidate SHA-256 mismatch');
 if(platform==='windows'){
  const expected=trustPair(join(trustDir,'product-key.json'),join(trustDir,'update-key.json'));
  for(const name of ['product','release'])if(e.trust?.[name]?.bits!==expected[name].bits||e.trust?.[name]?.fingerprint!==expected[name].fingerprint)throw Error('candidate trust mismatch');
 }else if(native){
  if(!/^1\.1\.[1-9][0-9]{0,3}$/.test(version)||e.tag!=='launcher-v'+version||e.channel!=='native-early-access'||!Number.isSafeInteger(e.payloadFiles)||e.payloadFiles<1)throw Error('native candidate metadata mismatch');
  for(const step of ['install','duplicateRefused','selectiveUninstall','legacyAndSavesPreserved'])if(e[step]!=='PASS')throw Error('native candidate acceptance mismatch: '+step);
  if(!['NotSigned','Valid'].includes(e.authenticode))throw Error('native candidate Authenticode status invalid');
  trustPair(join(trustDir,'product-key.json'),join(trustDir,'update-key.json'));
  for(const name of ['product-key.json','update-key.json'])if(e.trust?.[name]!==createHash('sha256').update(readFileSync(join(trustDir,name))).digest('hex'))throw Error('native candidate trust mismatch');
 }else{
  const pin=publicTrust(join(trustDir,'product-key.json'));
  if(e.channel!==(platform==='android-unsigned'?'unsigned-release':'debug-qa')||e.productFingerprint!==pin.fingerprint||(platform==='android-unsigned'&&(!Number.isSafeInteger(e.versionCode)||e.versionCode<1)))throw Error('Android candidate trust mismatch');
 }
 return {platform,commit,version,bytes:st.size,sha256:e.sha256,channel:platform==='windows'?'trusted-candidate':e.channel};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const [platform,dir,commit,version,...extra]=process.argv.slice(2);if(extra.length||!version)throw Error('Usage: verify-release-candidate.mjs windows|windows-native-early-access|android|android-unsigned DIRECTORY EXACT_COMMIT VERSION');
 console.log(JSON.stringify(await verifyCandidate(platform,dir,commit,version),null,2));console.log('CANDIDATE INTEGRITY: PASS');
}
