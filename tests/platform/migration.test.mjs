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
      const retired = await fetch(server.url + '/api/v1/wallet', {
        headers: { cookie: 'sysone_session=' + token },
      });
      assert.equal(retired.status, 410);
      assert.equal((await retired.json()).error, 'wallet_retired');
      const totals = await server.db.first(
        'SELECT COALESCE(SUM(real_sb),0) paid,COALESCE(SUM(bonus_sb),0) bonus FROM so_ledger WHERE user_id=?',
        account,
      );
      assert.equal(totals.paid, launch === 0 ? 0 : 47);
      assert.equal(totals.bonus, launch === 0 ? 0 : 9);
      if (launch === 0) {
        server.db.conn.prepare(
          "INSERT INTO so_ledger(id,user_id,real_sb,bonus_sb,kind,ref) VALUES('old-entry',?,47,9,'historical','fixture')",
        ).run(account);
      }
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
