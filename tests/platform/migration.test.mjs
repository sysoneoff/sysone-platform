import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { serve } from '../../tools/platform/local.mjs';

test('An existing account, cookie, product and entitlement survive two additive migrations', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'sysone-upgrade-'));
  const token = randomBytes(24).toString('hex');
  const account = 'existing-account';
  let server;
  try {
    const existing = new DatabaseSync(path.join(dir, 'platform.sqlite'));
    try {
      existing.exec(
        await readFile(
          new URL('../../database/schema.sql', import.meta.url),
          'utf8',
        ),
      );
      existing
        .prepare(
          "INSERT INTO users(id,email,name) VALUES(?,?,'Existing account')",
        )
        .run(account, 'existing@example.invalid');
      existing
        .prepare(
          "INSERT INTO auth_accounts(id,user_id,provider,provider_account_id) VALUES('oauth-row',?,'google','existing-subject')",
        )
        .run(account);
      existing
        .prepare(
          "INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES('old-session',?,?,datetime('now','+1 hour'))",
        )
        .run(account, createHash('sha256').update(token).digest('hex'));
      existing.exec(
        "INSERT INTO products(id,slug,name) VALUES('previous','previous','Old product')",
      );
      existing
        .prepare(
          "INSERT INTO entitlements(id,user_id,product_id) VALUES('previous-right',?,'previous')",
        )
        .run(account);
    } finally {
      existing.close();
    }
    for (let launch = 0; launch < 2; launch++) {
      server = await serve({ dir, port: 0 });
      const get = async (route) => {
        const result = await fetch(server.url + '/api/v1/' + route, {
          headers: { cookie: 'sysone_session=' + token },
        });
        assert.equal(result.status, 200);
        return result.json();
      };
      assert.equal((await get('me')).profile.id, account);
      assert.equal((await get('library')).items[0].product, 'previous');
      assert.equal((await get('wallet')).paid, 0);
      assert.deepEqual((await get('catalog')).items, []);
      assert.equal(
        (
          await server.db.first(
            "SELECT provider_account_id FROM auth_accounts WHERE id='oauth-row'",
          )
        ).provider_account_id,
        'existing-subject',
      );
      assert.deepEqual(await server.db.all('PRAGMA foreign_key_check'), []);
      assert.equal(
        (await server.db.first('PRAGMA integrity_check')).integrity_check,
        'ok',
      );
      await server.close();
      server = undefined;
    }
  } finally {
    if (server) await server.close();
    await rm(dir, { recursive: true, force: true });
  }
});
