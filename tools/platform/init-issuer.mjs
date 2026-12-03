import { generateKeyPairSync } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
const [dataDir, privateFile] = process.argv.slice(2);
if (!privateFile) throw Error('Usage: DATA_DIR NEW_OFFLINE_PRIVATE_KEY.pem');
const pair = generateKeyPairSync('rsa', { modulusLength: 3072 });
const { n, e } = pair.publicKey.export({ format: 'jwk' });
await writeFile(
  privateFile,
  pair.privateKey.export({ format: 'pem', type: 'pkcs8' }),
  { mode: 0o600, flag: 'wx' },
);
await writeFile(
  path.join(dataDir, 'product-key.json'),
  JSON.stringify({
    modulus: Buffer.from(n, 'base64url').toString('base64'),
    exponent: Buffer.from(e, 'base64url').toString('base64'),
  }),
  { mode: 0o600, flag: 'wx' },
);
console.log('Staging issuer initialized. Restart the local backend.');
