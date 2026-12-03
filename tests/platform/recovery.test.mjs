import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile, access } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { backup, restore } from '../../tools/platform/recovery.mjs';
import { serve } from '../../tools/platform/local.mjs';
import { hash } from '../../tools/platform/common.mjs';
test('Encrypted operational backup and clean-room restore with real DB and object', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'sysone-dr-')),
    live = path.join(dir, 'active'),
    archive = path.join(dir, 'encrypted'),
    clean = path.join(dir, 'restored'),
    key = randomBytes(32);
  t.after(() => rm(dir, { recursive: true, force: true }));
  const s = await serve({ dir: live, port: 0 });
  const raw = Buffer.from('isolated asset'),
    digest = hash(raw);
  await s.objects.put('design/' + digest, raw);
  await s.db.batch([
    ['INSERT INTO users(id,name) VALUES(?,?)', 'qa', 'QA'],
    [
      "INSERT INTO so_ledger VALUES('entry','qa',10,0,'qa.fixture','test',CURRENT_TIMESTAMP)",
    ],
    [
      'INSERT INTO project_one_media VALUES(?,?,?)',
      digest,
      'image/png',
      raw.length,
    ],
  ]);
  const made = await backup(live, archive, key);
  assert.equal(made.ledger, 1);
  await assert.rejects(() =>
    restore(archive, path.join(dir, 'wrong-key'), randomBytes(32)),
  );
  await assert.rejects(() => access(path.join(dir, 'wrong-key')));
  const restored = await restore(archive, clean, key);
  assert.deepEqual([restored.users, restored.ledger], [1, 1]);
  assert.deepEqual(
    await readFile(path.join(clean, 'objects/design', digest)),
    raw,
  );
  await assert.rejects(() => restore(archive, live, key));
  const b = await readFile(path.join(archive, '0.enc'));
  b[12] ^= 1;
  await writeFile(path.join(archive, '0.enc'), b);
  await assert.rejects(() => restore(archive, path.join(dir, 'bad'), key));
  await assert.rejects(() => access(path.join(dir, 'bad')));
  assert.equal(
    (await s.db.first('SELECT SUM(real_sb) AS sb FROM so_ledger')).sb,
    10,
  );
  await s.close();
  console.log(
    'DR isolated sample: backup ' +
      made.milliseconds +
      ' ms; restore ' +
      restored.milliseconds +
      ' ms; protected target and damaged inputs rejected',
  );
});
