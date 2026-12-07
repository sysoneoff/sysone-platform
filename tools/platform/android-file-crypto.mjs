import {createCipheriv,createHmac,createHash,randomBytes} from 'node:crypto';
import {openSync,closeSync,readSync,writeFileSync,unlinkSync,fstatSync} from 'node:fs';
import {ENCRYPTION,encryptedSize,keyCommitment} from './encrypted-distribution.mjs';
// Same IV || CBC ciphertext || HS512/256 tag wire format as the Windows chunks.
// Entire APK is one signed transport object. Bounded memory even for 1 GiB APKs.
export function encryptAndroidFile(source,destination,plainHash,bytes,key){
 if(!/^[a-f0-9]{64}$/.test(plainHash)||!Number.isSafeInteger(bytes)||bytes<1||bytes>1024**3||key.length!==64)throw Error('invalid_android_encryption_input');
 const iv=randomBytes(16),aad=Buffer.from('sysone-distribution-v1:'+plainHash,'ascii'),al=Buffer.alloc(8);
 al.writeBigUInt64BE(BigInt(aad.length*8));
 const mac=createHmac('sha512',key.subarray(0,32)).update(aad).update(iv),cipher=createCipheriv('aes-256-cbc',key.subarray(32),iv),plain=createHash('sha256'),wire=createHash('sha256');
 const input=openSync(source,'r');let output,created=false,ok=false,total=0,written=0;
 try{
  if(!fstatSync(input).isFile()||fstatSync(input).size!==bytes)throw Error('invalid_apk_source');
  output=openSync(destination,'wx',0o600);created=true;
  const emit=b=>{writeFileSync(output,b);wire.update(b);written+=b.length;};
  emit(iv);const buf=Buffer.alloc(1024*1024);
  for(;;){const n=readSync(input,buf,0,buf.length,null);if(!n)break;total+=n;if(total>bytes)throw Error('APK changed');const chunk=buf.subarray(0,n);plain.update(chunk);const encrypted=cipher.update(chunk);mac.update(encrypted);emit(encrypted);}
  const final=cipher.final();mac.update(final);emit(final);emit(mac.update(al).digest().subarray(0,32));
  if(total!==bytes||plain.digest('hex')!==plainHash||written!==encryptedSize(bytes))throw Error('APK changed during encryption');
  const result={algorithm:ENCRYPTION,keyCommitment:keyCommitment(key),cipherBytes:written,cipherSha256:wire.digest('hex')};ok=true;return result;
 }finally{try{if(output!==undefined)closeSync(output);}finally{closeSync(input);if(created&&!ok)unlinkSync(destination);}}
}
