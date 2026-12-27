// Offline signing only; never publishes files, modifies stable.json or accesses the network.
import {createHash,createPrivateKey,createPublicKey,sign} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {verifyCandidate} from '../project-one/verify-release-candidate.mjs';
import {publicTrust} from '../project-one/validate-public-key.mjs';
const [directory,commit,version,keyPath,output,approval,...extra]=process.argv.slice(2);
if(extra.length||approval!=='--physical-windows-accepted'||!output||!keyPath||!directory)throw Error('Usage: CANDIDATE_DIR COMMIT VERSION OFFLINE_PRIVATE_PEM NEW_EARLY_ACCESS_JSON --physical-windows-accepted');
const candidate=await verifyCandidate('windows-native-early-access',directory,commit,version);
const key=createPrivateKey(await readFile(keyPath)),pub=createPublicKey(key);
const pin=publicTrust('release-trust/update-key.json',3072);
if(key.asymmetricKeyType!=='rsa'||createHash('sha256').update(pub.export({type:'spki',format:'der'})).digest('hex')!==pin.fingerprint)throw Error('Existing release key does not match pinned trust');
const issued=Math.floor(Date.now()/1000);
const manifest={schema:1,channel:'early-access',version,repository:'sysoneoff/sysone-platform',bytes:candidate.bytes,sha256:candidate.sha256,issued,expires:issued+14*86400};
const raw=Buffer.from(JSON.stringify(manifest));
await writeFile(output,JSON.stringify({manifest:raw.toString('base64'),signature:sign('sha256',raw,key).toString('base64')})+'\n',{flag:'wx'});
console.log('Signed manual Early Access offer. No publication or stable update performed.');
