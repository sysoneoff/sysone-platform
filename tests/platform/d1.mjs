// All bindings in this test are Miniflare-local. No production config or credentials are loaded.
import { getPlatformProxy } from 'wrangler';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createHash, randomUUID } from 'node:crypto';
import { d1Adapter } from '../../tools/platform/common.mjs';
import { platform } from '../../tools/platform/service.mjs';
const dir = await mkdtemp(path.join(os.tmpdir(), 'sysone-miniflare-')),
  file = path.join(dir, 'wrangler.json');
await writeFile(
  file,
  JSON.stringify({
    name: 'sysone-isolated-qa',
    compatibility_date: '2025-09-01',
    d1_databases: [
      {
        binding: 'DB',
        database_name: 'qa',
        database_id: '00000000-0000-4000-8000-000000000001',
      },
    ],
    r2_buckets: [{ binding: 'FILES', bucket_name: 'qa-local' }],
  }),
);
let proxy;
const hash = (b) => createHash('sha256').update(b).digest('hex');
try {
  proxy = await getPlatformProxy({
    configPath: file,
    persist: { path: path.join(dir, 'data') },
  });
  const db = d1Adapter(proxy.env.DB),
    bucket = proxy.env.FILES;
  for (const f of [
    'database/schema.sql',
    'database/migrations/project_one_design.sql',
    'database/migrations/project_one_platform.sql',
    'database/migrations/project_one_external.sql',
    'database/migrations/project_one_multiplayer.sql',
    'database/migrations/project_one_game_lobbies.sql',
  ]) {
    const lines = (await readFile(f, 'utf8'))
      .replace(/^--.*$/gm, '')
      .split('\n');
    let statement = '';
    for (const line of lines) {
      statement += line + '\n';
      if (!statement.trim().endsWith(';')) continue;
      if (
        /^\s*CREATE TRIGGER/i.test(statement) &&
        line.trim() !== 'END;' &&
        !/^CREATE TRIGGER .+ BEGIN .+ END;$/.test(line.trim())
      )
        continue;
      await proxy.env.DB.prepare(statement.trim()).run();
      statement = '';
    }
    assert.equal(statement.trim(), '');
  }
  const token = randomUUID(),
    pid = 'qa-miniflare',
    uid = 'qa-member';
  await db.batch([
    ['INSERT INTO users(id,name) VALUES(?,?)', uid, 'QA'],
    [
      "INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES(?,?,?,datetime('now','+1 hour'))",
      randomUUID(),
      uid,
      hash(token),
    ],
    ['INSERT INTO products(id,slug,name) VALUES(?,?,?)', pid, pid, 'QA'],
    [
      "INSERT INTO so_editions(product,revision,name,about,kind,price,state,author) VALUES(?,1,'QA','','SOFTWARE',7,'live',?)",
      pid,
      uid,
    ],
    [
      "INSERT INTO so_ledger VALUES(?,?,20,0,'qa.fixture','qa',CURRENT_TIMESTAMP)",
      randomUUID(),
      uid,
    ],
  ]);
  const objects = {
    get: async (key) => (await bucket.get(key))?.body,
    size: async (key) => (await bucket.head(key))?.size,
    put: (key, b) => bucket.put(key, b),
  };
  const origin = 'http://127.0.0.1';
  const api = async (path, body) => {
    const request = new Request(origin + '/api/v1/' + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        origin,
        cookie: 'sysone_session=' + token,
        'content-type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const r = await platform(request, path, db, objects, {
      onError: (e) => console.error(e.message),
    });
    return [r.status, await r.json()];
  };
  assert.equal((await api('me'))[1].profile.id, uid);
  const key = randomUUID();
  const concurrent = await Promise.all(
    Array.from({ length: 12 }, () =>
      api('purchases', { product: pid, revision: 1, key }),
    ),
  );
  assert.ok(
    concurrent.every((r) => r[0] === 200),
    JSON.stringify(concurrent),
  );
  assert.equal(new Set(concurrent.map((r) => r[1].order_id)).size, 1);
  assert.equal((await api('wallet'))[1].paid, 13);
  assert.equal((await api('library'))[1].items.length, 1);
  await objects.put('qa-only', Buffer.from('R2 proof'));
  assert.equal(await objects.size('qa-only'), 8);
  assert.equal(
    await new Response(await objects.get('qa-only')).text(),
    'R2 proof',
  );
  const t = performance.now(),
    n = 100;
  for (let i = 0; i < n; i++) assert.equal((await api('catalog'))[0], 200);
  console.log(
    'PASS local Cloudflare D1 schema and session, 12 concurrent purchases = one debit and one entitlement; private R2 object roundtrip',
  );
  console.log(
    '100 sequential local D1 catalog calls: ' +
      Math.round(performance.now() - t) +
      ' ms',
  );
  assert.deepEqual(await db.all('PRAGMA foreign_key_check'), []);
} finally {
  await proxy?.dispose();
  await rm(dir, { recursive: true, force: true });
}
