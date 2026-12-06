import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {readFile,writeFile,stat} from 'node:fs/promises';
import {signUpdate,updatePublicKey,MAX_INSTALLER} from './launcher-update.mjs';
const [version,repository,installer,keyFile,output,keyOutput]=process.argv.slice(2);
if(version==='--public-key'){if(!repository||!installer||keyFile)throw Error('Usage: --public-key private.pem update-key.json');await writeFile(installer,JSON.stringify(updatePublicKey(await readFile(repository)))+'\n',{flag:'wx'});process.exit(0);}
if(!keyOutput)throw Error('Usage: version owner/repo SysOneSetup.exe private.pem stable.json update-key.json');
const info=await stat(installer);
if(!info.isFile()||info.size<1||info.size>MAX_INSTALLER)throw Error('installer size');
const hash=createHash('sha256');let bytes=0;
for await(const chunk of createReadStream(installer)){bytes+=chunk.length;if(bytes>MAX_INSTALLER)throw Error('installer size');hash.update(chunk);}
if(bytes!==info.size)throw Error('installer changed');
const issued=Math.floor(Date.now()/1000),m={schema:1,channel:'stable',version,repository,bytes,sha256:hash.digest('hex'),issued,expires:issued+14*86400};
const {envelope,publicKey}=signUpdate(m,await readFile(keyFile),issued);
await writeFile(output,JSON.stringify(envelope)+'\n',{flag:'wx'});
await writeFile(keyOutput,JSON.stringify(publicKey)+'\n',{flag:'wx'});
console.log('Signed manifest: '+output+'; release tag launcher-v'+version+'; asset SysOneSetup.exe');
