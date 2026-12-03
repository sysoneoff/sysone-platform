import { createReadStream, createWriteStream } from 'node:fs';
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  stat,
  rename,
  rm,
  writeFile,
  lstat,
} from 'node:fs/promises';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { open, seal } from './common.mjs';
const fileRule =
  /^(platform\.sqlite|factor\.key|cloud\.key|product-key\.json|objects\/(?:design|signed\/chunks|signed\/index)\/[a-f0-9]{64})$/;
const digest = (b) => createHash('sha256').update(b).digest('hex');
async function exists(name) {
  try {
    await lstat(name);
    return true;
  } catch (e) {
    if (e.code === 'ENOENT') return false;
    throw e;
  }
}
function integrity(file) {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    if (
      db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok' ||
      db.prepare('PRAGMA foreign_key_check').all().length
    )
      throw Error('SQLite integrity failed');
    if (
      db
        .prepare(
          'SELECT 1 FROM so_ledger GROUP BY user_id HAVING SUM(real_sb)<0 OR SUM(bonus_sb)<0 LIMIT 1',
        )
        .get()
    )
      throw Error('Negative wallet');
    if (
      db
        .prepare(
          "SELECT 1 FROM so_topups t LEFT JOIN so_ledger l ON l.kind='topup' AND l.ref=t.id WHERE t.state='paid' AND (l.id IS NULL OR l.user_id<>t.user_id OR l.real_sb<>t.sb) LIMIT 1",
        )
        .get()
    )
      throw Error('Payment reconciliation failed');
    if (
      db
        .prepare(
          "SELECT 1 FROM so_receipts r JOIN orders o ON o.id=r.order_id LEFT JOIN so_ledger l ON l.kind='purchase' AND l.ref=o.id WHERE r.price>0 AND (l.id IS NULL OR l.real_sb+l.bonus_sb<>-r.price OR l.user_id<>r.user_id) LIMIT 1",
        )
        .get()
    )
      throw Error('Purchase reconciliation failed');
    return {
      users: db.prepare('SELECT COUNT(*) AS n FROM users').get().n,
      ledger: db.prepare('SELECT COUNT(*) AS n FROM so_ledger').get().n,
      entitlements: db.prepare('SELECT COUNT(*) AS n FROM entitlements').get()
        .n,
    };
  } finally {
    db.close();
  }
}
async function linkedFiles(snapshot) {
  const db = new DatabaseSync(snapshot, { readOnly: true }),
    files = new Set();
  try {
    for (const r of db.prepare('SELECT digest FROM project_one_media').all())
      files.add('objects/design/' + r.digest);
    for (const row of db.prepare('SELECT envelope FROM so_packages').all()) {
      const m = JSON.parse(
        Buffer.from(JSON.parse(row.envelope).manifest, 'base64'),
      );
      for (const f of m.files)
        for (const ch of f.chunks)
          files.add('objects/signed/chunks/' + ch.sha256);
    }
  } finally {
    db.close();
  }
  return [...files];
}
function hashStream(hash) {
  return new Transform({
    transform(chunk, encoding, cb) {
      hash.update(chunk);
      cb(null, chunk);
    },
  });
}
async function transaction(dest, fn) {
  const output = path.resolve(dest);
  if (await exists(output)) throw Error('Choose a new output directory');
  await mkdir(path.dirname(output), { recursive: true });
  const stage = await mkdtemp(
    path.join(path.dirname(output), '.sysone-recovery-'),
  );
  try {
    const report = await fn(stage);
    if (await exists(output)) throw Error('Output appeared while writing');
    await rename(stage, output);
    return report;
  } catch (e) {
    await rm(stage, { recursive: true, force: true });
    throw e;
  }
}
export async function backup(source, destination, key) {
  if (key.length !== 32)
    throw Error('Expected a 32-byte independent recovery key');
  const started = performance.now();
  source = path.resolve(source);
  return transaction(destination, async (stage) => {
    const snap = path.join(stage, 'snapshot.tmp');
    const db = new DatabaseSync(path.join(source, 'platform.sqlite'), {
      readOnly: true,
    });
    try {
      db.prepare('VACUUM INTO ?').run(snap);
    } finally {
      db.close();
    }
    const counts = integrity(snap),
      names = [
        'platform.sqlite',
        'factor.key',
        'cloud.key',
        ...(await linkedFiles(snap)),
      ];
    if (await exists(path.join(source, 'product-key.json')))
      names.push('product-key.json');
    const entries = [];
    for (const name of names) {
      if (!fileRule.test(name))
        throw Error('Unexpected referenced object path');
      const file = name === 'platform.sqlite' ? snap : path.join(source, name),
        blob = String(entries.length) + '.enc',
        iv = randomBytes(12);
      if (!(await lstat(file)).isFile()) throw Error('Expected regular file');
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      cipher.setAAD(Buffer.from(name));
      const h = createHash('sha256');
      await pipeline(
        createReadStream(file),
        hashStream(h),
        cipher,
        createWriteStream(path.join(stage, blob), { flags: 'wx', mode: 0o600 }),
      );
      const sha = h.digest('hex');
      if (name.startsWith('objects/') && sha !== path.basename(name))
        throw Error('Stored object digest mismatch');
      entries.push({
        name,
        blob,
        iv: iv.toString('base64'),
        tag: cipher.getAuthTag().toString('base64'),
        sha,
        size: (await stat(file)).size,
      });
    }
    await rm(snap);
    await writeFile(
      path.join(stage, 'manifest'),
      seal(
        key,
        Buffer.from(JSON.stringify({ schema: 1, entries, counts })),
        'sysone-backup-v1',
      ),
      { mode: 0o600, flag: 'wx' },
    );
    return {
      files: entries.length,
      ...counts,
      milliseconds: Math.round(performance.now() - started),
    };
  });
}
export async function restore(source, destination, key) {
  if (key.length !== 32)
    throw Error('Expected a 32-byte independent recovery key');
  const started = performance.now(),
    encoded = await readFile(path.join(source, 'manifest'), 'utf8');
  const manifest = JSON.parse(open(key, encoded, 'sysone-backup-v1'));
  if (manifest.schema !== 1 || !Array.isArray(manifest.entries))
    throw Error('Unknown backup schema');
  return transaction(destination, async (stage) => {
    const names = new Set();
    for (const [i, e] of manifest.entries.entries()) {
      if (
        !fileRule.test(e.name) ||
        e.blob !== i + '.enc' ||
        names.has(e.name) ||
        !Number.isSafeInteger(e.size) ||
        e.size < 0
      )
        throw Error('Invalid backup entry');
      names.add(e.name);
      const file = path.join(stage, e.name),
        decipher = createDecipheriv(
          'aes-256-gcm',
          key,
          Buffer.from(e.iv, 'base64'),
        );
      decipher.setAAD(Buffer.from(e.name));
      decipher.setAuthTag(Buffer.from(e.tag, 'base64'));
      const blob = path.join(source, e.blob);
      if (!(await lstat(blob)).isFile() || (await stat(blob)).size !== e.size)
        throw Error('Invalid blob');
      await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
      const h = createHash('sha256');
      await pipeline(
        createReadStream(blob),
        decipher,
        hashStream(h),
        createWriteStream(file, { flags: 'wx', mode: 0o600 }),
      );
      if (h.digest('hex') !== e.sha) throw Error('Restored digest mismatch');
    }
    for (const required of [
      'platform.sqlite',
      'factor.key',
      'cloud.key',
      ...(await linkedFiles(path.join(stage, 'platform.sqlite'))),
    ])
      if (!names.has(required)) throw Error('Missing backup component');
    const counts = integrity(path.join(stage, 'platform.sqlite'));
    return {
      files: names.size,
      ...counts,
      milliseconds: Math.round(performance.now() - started),
    };
  });
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [op, src, dst, keyfile] = process.argv.slice(2);
  if (!['backup', 'restore'].includes(op) || !keyfile)
    throw Error('backup|restore SOURCE NEW_DESTINATION RECOVERY_KEY_FILE');
  console.log(
    JSON.stringify(
      await (op === 'backup' ? backup : restore)(
        src,
        dst,
        await readFile(keyfile),
      ),
    ),
  );
}
