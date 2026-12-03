// Local operator command. Neither factor seeds nor codes are printed.
import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { localDB } from './local-db.mjs';
import { seal, sql, audit } from './common.mjs';
const [dir, userId, file, mode] = process.argv.slice(2);
if (!dir || !userId || !file)
  throw Error(
    'Usage: node tools/platform/provision.mjs DATA_DIR VERIFIED_USER_ID NEW_PRIVATE_URI_FILE',
  );
const db = localDB(dir),
  user = await db.first('SELECT id,email FROM users WHERE id=?', userId);
if (!user) throw Error('Sign in and verify the user first.');
if (await db.first('SELECT user_id FROM so_children WHERE user_id=?', userId))
  throw Error('Adult operator required.');
if (await db.first('SELECT user_id FROM so_factors WHERE user_id=?', userId))
  throw Error('Operator already enrolled.');
const seed = randomBytes(20),
  bits = [...seed].map((x) => x.toString(2).padStart(8, '0')).join(''),
  alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567',
  base32 = bits
    .match(/.{5}/g)
    .map((f) => alphabet[parseInt(f, 2)])
    .join('');
const encryption = Buffer.from(
  (await readFile(path.join(dir, 'factor.key'), 'utf8')).trim(),
  'hex',
);
await writeFile(
  file,
  'otpauth://totp/SysOne:' +
    encodeURIComponent(user.email || user.id) +
    '?issuer=SysOne&secret=' +
    base32,
  { flag: 'wx', mode: 0o600 },
);
await db.batch([
  sql(
    'INSERT INTO so_factors(user_id,secret) VALUES(?,?)',
    userId,
    seal(encryption, seed, 'factor:' + userId),
  ),
  ...(mode === '--owner'
    ? [sql("UPDATE users SET role='OWNER' WHERE id=?", userId)]
    : []),
  audit(
    userId,
    mode === '--owner' ? 'owner.provision' : 'factor.provision',
    userId,
  ),
]);
db.conn.close();
console.log(
  'Authenticator enrolled. Import the private URI into the authenticator.',
);
