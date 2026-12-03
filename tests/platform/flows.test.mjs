import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  writeFile,
  rm,
} from 'node:fs/promises';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { serve } from '../../tools/platform/local.mjs';
import { pack } from '../../tools/platform/sign-package.mjs';
import { hash, seal, totp, now, uuid } from '../../tools/platform/common.mjs';
import { signature } from '../../tools/platform/billing.mjs';
test('Isolated platform via HTTP and physical SQLite/object storage', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'sysone-flow-')),
    src = path.join(dir, 'fixture'),
    out = path.join(dir, 'signed'),
    mail = path.join(dir, 'mail');
  await mkdir(src);
  const keys = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { format: 'pem', type: 'pkcs8' },
    publicKeyEncoding: { format: 'pem', type: 'spki' },
  });
  await writeFile(
    path.join(src, 'index.html'),
    '<!doctype html><title>Fixture</title><p>SDK test</p>',
  );
  const env = await pack({
    source: src,
    output: out,
    product: 'qa-sdk',
    version: '1',
    runtime: 'web/1',
    entry: 'index.html',
    key: keys.privateKey,
  });
  const pkgKey = JSON.parse(await readFile(path.join(out, 'product-key.json')));
  let confirms = false;
  const click = {
    mode: 'sandbox',
    serviceId: '77',
    secret: randomBytes(32).toString('hex'),
    confirm: async () => confirms,
  };
  const server = await serve({
    dir,
    port: 0,
    mailDir: mail,
    config: {
      packageKey: pkgKey,
      click,
      onError: (e) => console.error('unexpected service exception', e.message),
    },
  });
  t.after(async () => {
    await server.close();
    await rm(dir, { recursive: true, force: true });
  });
  const db = server.db;
  async function call(endpoint, cookie = '', body, opts = {}) {
    const method = opts.method || (body === undefined ? 'GET' : 'POST');
    const response = await fetch(server.url + '/api/v1/' + endpoint, {
      method,
      headers: {
        cookie,
        origin: server.url,
        'content-type': 'application/json',
        ...opts.headers,
      },
      body:
        body === undefined ? undefined : opts.raw ? body : JSON.stringify(body),
    });
    const type = response.headers.get('content-type') || '';
    const data = type.includes('json')
      ? await response.json()
      : Buffer.from(await response.arrayBuffer());
    return {
      status: response.status,
      data,
      cookie: response.headers.get('set-cookie')?.split(';')[0],
    };
  }
  async function ok(...args) {
    const r = await call(...args);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    return r.data;
  }
  async function account(name, child = false) {
    const email = name.toLowerCase() + '@example.test';
    await ok('auth/email', '', { email, name, child });
    let challenge;
    for (const file of await readdir(mail)) {
      const row = JSON.parse(await readFile(path.join(mail, file)));
      if (row.email === email) {
        challenge = row;
        break;
      }
    }
    const signed = await call('auth/verify', '', { code: challenge.code });
    assert.equal(signed.status, 200, JSON.stringify(signed.data));
    assert.equal(
      (await call('auth/verify', '', { code: challenge.code })).status,
      401,
    );
    const me = await ok('me', signed.cookie);
    return { id: me.profile.id, c: signed.cookie };
  }
  const owner = await account('operator'),
    alice = await account('Alice'),
    bob = await account('Bob'),
    child = await account('Kid', true);
  const seed = randomBytes(20);
  await db.batch([
    ["UPDATE users SET role='OWNER' WHERE id=?", owner.id],
    [
      'INSERT INTO so_factors(user_id,secret) VALUES(?,?)',
      owner.id,
      seal(
        Buffer.from(server.config.factorKey, 'hex'),
        seed,
        'factor:' + owner.id,
      ),
    ],
  ]);
  let manifest, quote, order;
  const draft = {
    product: 'qa-sdk',
    name: 'QA SDK',
    kind: 'SOFTWARE',
    about: 'Isolated test only',
    price: 23,
  };
  await t.test(
    'Shared identity, single-use token, child profile, no cookie leakage',
    async () => {
      assert.equal((await ok('me')).profile, null);
      assert.equal((await ok('me', child.c)).profile.child, true);
      assert.deepEqual((await ok('library', alice.c)).items, []);
      assert.equal((await call('wallet')).status, 401);
    },
  );
  await t.test(
    'Step-up, replay rejection, admin delegation and immediate revoke',
    async () => {
      assert.equal((await call('owner/catalog', owner.c)).status, 403);
      assert.equal(
        (
          await call('owner/catalog', alice.c, {
            ...draft,
            base: 0,
            state: 'draft',
          })
        ).status,
        403,
      );
      const code = totp(seed, Math.floor(now() / 30));
      await ok('auth/step-up', owner.c, { code });
      assert.equal((await call('auth/step-up', owner.c, { code })).status, 403);
      await ok('owner/grants', owner.c, {
        user: bob.id,
        scope: 'catalog.write',
        grant: true,
      });
      const k = randomBytes(20);
      await db.batch([
        [
          'INSERT INTO so_factors(user_id,secret) VALUES(?,?)',
          bob.id,
          seal(
            Buffer.from(server.config.factorKey, 'hex'),
            k,
            'factor:' + bob.id,
          ),
        ],
      ]);
      await ok('auth/step-up', bob.c, {
        code: totp(k, Math.floor(now() / 30)),
      });
      await ok('owner/catalog', bob.c);
      assert.equal(
        (await call('owner/promo', bob.c, { amount: 1, cap: 1, hours: 1 }))
          .status,
        403,
      );
      await ok('owner/grants', owner.c, {
        user: bob.id,
        scope: 'catalog.write',
        grant: false,
      });
      assert.equal((await call('owner/catalog', bob.c)).status, 403);
      assert.equal(
        (
          await call('owner/catalog', owner.c, draft, {
            headers: { origin: 'http://unrelated.invalid' },
          })
        ).status,
        403,
      );
    },
  );
  await t.test(
    'Immutable publications, draft privacy, actual signed objects, release validation',
    async () => {
      await ok('owner/catalog', owner.c, { ...draft, base: 0, state: 'draft' });
      assert.equal((await ok('catalog')).items.length, 0);
      assert.equal(
        (
          await call('owner/package', owner.c, {
            ...env,
            signature: Buffer.alloc(256).toString('base64'),
          })
        ).status,
        400,
      );
      assert.equal((await call('owner/package', owner.c, env)).status, 409);
      for (const h of await readdir(path.join(out, 'objects')))
        await ok(
          'owner/objects/' + h,
          owner.c,
          await readFile(path.join(out, 'objects', h)),
          { method: 'PUT', raw: true },
        );
      manifest = await ok('owner/package', owner.c, env);
      quote = await ok('owner/catalog', owner.c, {
        ...draft,
        base: 1,
        state: 'live',
        package: manifest.digest,
      });
      assert.equal((await ok('catalog')).items[0].price, 23);
      assert.equal(
        (
          await call('owner/catalog', owner.c, {
            ...draft,
            base: 1,
            state: 'hidden',
          })
        ).status,
        409,
      );
    },
  );
  await t.test(
    'Wallet starts at zero, empty balance rolls back all order rows',
    async () => {
      assert.equal((await ok('wallet', alice.c)).paid, 0);
      assert.equal(
        (
          await call('purchases', alice.c, {
            product: draft.product,
            revision: quote.revision,
            key: uuid(),
          })
        ).status,
        409,
      );
      assert.deepEqual((await ok('orders', alice.c)).items, []);
    },
  );
  await t.test(
    'Promo caps, idempotent redemption, no trust in Telegram',
    async () => {
      const { code } = await ok('owner/promo', owner.c, {
        amount: 60,
        cap: 1,
        hours: 1,
      });
      const both = await Promise.all([
        call('promos/redeem', alice.c, { code }),
        call('promos/redeem', bob.c, { code }),
      ]);
      assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
      const winner = both[0].status === 200 ? alice : bob;
      await ok('promos/redeem', winner.c, { code });
      assert.equal((await ok('wallet', winner.c)).bonus, 60);
      if (winner !== alice) {
        const x = await ok('owner/promo', owner.c, {
          amount: 60,
          cap: 1,
          hours: 1,
          target: alice.id,
        });
        await ok('promos/redeem', alice.c, { code: x.code });
      }
      assert.notEqual(
        (await call('billing/telegram', alice.c, { paid: true })).status,
        200,
      );
    },
  );
  await t.test(
    'Sandbox protocol fixture: signed Prepare/Complete, amount, confirmation, duplicates',
    async () => {
      await ok('owner/offer', owner.c, {
        id: 'qa-only',
        uzs: 1000,
        sb: 15,
        enabled: true,
      });
      const top = await ok('topups', alice.c, {
        offer: 'qa-only',
        key: uuid(),
      });
      const v = {
        click_trans_id: '1234',
        click_paydoc_id: '999',
        service_id: '77',
        merchant_trans_id: top.id,
        amount: '1000.00',
        action: '0',
        error: '0',
        sign_time: new Date((now() + 18000) * 1000)
          .toISOString()
          .replace('T', ' ')
          .slice(0, 19),
      };
      const submit = async (fields, valid = true) => {
        const p = {
          ...fields,
          sign_string: valid ? signature(fields, click.secret) : '0'.repeat(32),
        };
        return ok('billing/click', '', new URLSearchParams(p).toString(), {
          raw: true,
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
        });
      };
      assert.equal((await submit(v, false)).error, -1);
      assert.equal((await submit({ ...v, amount: '1001' })).error, -2);
      const prep = await submit(v);
      assert.equal(prep.error, 0);
      assert.equal(
        (await submit(v)).merchant_prepare_id,
        prep.merchant_prepare_id,
      );
      const complete = {
        ...v,
        action: '1',
        merchant_prepare_id: String(prep.merchant_prepare_id),
      };
      assert.equal((await submit(complete)).error, -7);
      assert.equal((await ok('wallet', alice.c)).paid, 0);
      confirms = true;
      for (const reply of await Promise.all([
        submit(complete),
        submit(complete),
      ]))
        assert.equal(reply.error, 0);
      assert.equal((await ok('wallet', alice.c)).paid, 15);
    },
  );
  await t.test(
    'Concurrent acquisition, XP from server event, package and private object ACL',
    async () => {
      await ok('owner/badge', owner.c, {
        id: 'qa-first',
        label: 'First acquisition',
        event: 'product.acquired',
        threshold: 1,
        xp: 7,
      });
      const input = {
        product: draft.product,
        revision: quote.revision,
        key: uuid(),
      };
      const purchases = await Promise.all([
        ok('purchases', alice.c, input),
        ok('purchases', alice.c, input),
      ]);
      assert.equal(purchases[0].order_id, purchases[1].order_id);
      order = purchases[0].order_id;
      assert.equal((await ok('wallet', alice.c)).bonus, 37);
      assert.equal(
        (await call('purchases', alice.c, { ...input, key: uuid() })).status,
        409,
      );
      assert.equal((await ok('achievements', alice.c)).xp, 7);
      assert.equal((await ok('library', alice.c)).items.length, 1);
      assert.equal((await ok('packages/qa-sdk', alice.c)).account, alice.id);
      assert.equal((await call('packages/qa-sdk', bob.c)).status, 409);
      const h = (await readdir(path.join(out, 'objects')))[0];
      assert.equal(hash(await ok('packages/qa-sdk/objects/' + h, alice.c)), h);
      assert.equal(
        (await call('packages/qa-sdk/objects/' + 'a'.repeat(64), alice.c))
          .status,
        404,
      );
    },
  );
  await t.test(
    'Family policy, time-limited grant, one-shot spend and independent launch permission',
    async () => {
      const invite = await ok('family/invite', owner.c, {});
      await ok('family/join', child.c, { code: invite.code });
      assert.equal(
        (await call('family/join', alice.c, { code: invite.code })).status,
        409,
      );
      const p = {
        ...draft,
        base: quote.revision,
        price: 0,
        state: 'live',
        package: manifest.digest,
      };
      const q = await ok('owner/catalog', owner.c, p);
      const input = {
        product: draft.product,
        revision: q.revision,
        key: uuid(),
      };
      assert.equal((await call('purchases', child.c, input)).status, 409);
      const r = await ok('family/request', child.c, {
        product: draft.product,
        purpose: 'buy',
      });
      assert.equal(
        (await call('family/decide', bob.c, { id: r.id, approve: true }))
          .status,
        409,
      );
      await ok('family/decide', owner.c, { id: r.id, approve: true });
      await ok('purchases', child.c, input);
      assert.equal((await call('packages/qa-sdk', child.c)).status, 409);
      const launch = await ok('family/request', child.c, {
        product: draft.product,
        purpose: 'launch',
      });
      await ok('family/decide', owner.c, { id: launch.id, approve: true });
      await ok('packages/qa-sdk', child.c);
    },
  );
  await t.test(
    'Opt-in encrypted saves, divergent versions retain both, atomic quota and isolation',
    async () => {
      const payload = (text) => ({
        product: draft.product,
        slot: 'main',
        key: uuid(),
        data: Buffer.from(text).toString('base64'),
        digest: hash(text),
      });
      await ok('owner/quota', owner.c, { user: alice.id, bytes: 18 });
      assert.equal(
        (await call('cloud/commit', alice.c, payload('first'))).status,
        409,
      );
      await ok('settings', alice.c, { cloud: true });
      const a = await ok('cloud/commit', alice.c, payload('first'));
      assert.equal(a.conflict, 0);
      const b = await ok('cloud/commit', alice.c, {
        ...payload('next'),
        base: a.id,
      });
      const d = await ok('cloud/commit', alice.c, {
        ...payload('fork'),
        base: a.id,
      });
      assert.equal(b.conflict, 0);
      assert.equal(d.conflict, 1);
      assert.equal(
        (await ok('cloud/' + d.id, alice.c)).data,
        Buffer.from('fork').toString('base64'),
      );
      assert.equal((await call('cloud/' + d.id, bob.c)).status, 404);
      assert.notEqual(
        (await db.first('SELECT payload FROM so_saves WHERE id=?', d.id))
          .payload,
        Buffer.from('fork').toString('base64'),
      );
      assert.equal(
        (await call('cloud/commit', alice.c, payload('much too large'))).status,
        409,
      );
    },
  );
  await t.test(
    'Search, friendship ACL, message idempotency, block and child privacy',
    async () => {
      await ok('settings', bob.c, { discoverable: true });
      assert.equal((await ok('search?q=Bob', alice.c)).people.length, 1);
      assert.equal((await ok('search?q=Bob', child.c)).people.length, 0);
      await ok('friends', alice.c, { action: 'invite', user: bob.id });
      assert.equal(
        (await call('messages?user=' + bob.id, alice.c)).status,
        409,
      );
      await ok('friends', bob.c, { action: 'accept', user: alice.id });
      const msg = { user: bob.id, body: 'private', key: uuid() };
      await ok('messages', alice.c, msg);
      await ok('messages', alice.c, msg);
      assert.equal(
        (await ok('messages?user=' + alice.id, bob.c)).items.length,
        1,
      );
      await ok('friends', bob.c, { action: 'block', user: alice.id });
      assert.equal(
        (await call('messages?user=' + bob.id, alice.c)).status,
        409,
      );
      assert.equal((await ok('search?q=Bob', alice.c)).people.length, 0);
    },
  );
  await t.test(
    'Notifications/read state, versioned plan, membership retry and benefits',
    async () => {
      assert.ok((await ok('notifications', alice.c)).unread > 0);
      await ok('notifications', alice.c, { all: true });
      assert.equal((await ok('notifications', alice.c)).unread, 0);
      await ok('owner/plan', owner.c, {
        id: 'qa-plan',
        name: 'QA',
        base: 0,
        price: 3,
        days: 1,
        extraBytes: 9,
        live: true,
      });
      const b = { plan: 'qa-plan', revision: 1, key: uuid() };
      const [one, two] = await Promise.all([
        ok('memberships/subscribe', alice.c, b),
        ok('memberships/subscribe', alice.c, b),
      ]);
      assert.equal(one.id, two.id);
      assert.equal((await ok('cloud', alice.c)).usage.quota, 27);
      assert.equal(
        (await call('memberships/subscribe', child.c, { ...b, key: uuid() }))
          .status,
        409,
      );
    },
  );
  await t.test(
    'Support threads, private ACL and published localized guide',
    async () => {
      const a = await ok('tickets', alice.c, {
        subject: 'Disk',
        body: 'SSD xotirasi',
      });
      assert.equal((await call('tickets/' + a.id, bob.c)).status, 404);
      await ok('owner/tickets/' + a.id, owner.c, {
        body: 'Tekshirildi',
        status: 'CLOSED',
      });
      assert.equal((await ok('tickets/' + a.id, alice.c)).items.length, 2);
      await ok('tickets/' + a.id, alice.c, { status: 'OPEN' });
      await ok('owner/guide', owner.c, {
        id: 'disk',
        locale: 'uz',
        base: 0,
        publish: true,
        title: 'Disk',
        body: 'Qo‘llanma',
      });
      assert.equal((await ok('guides?locale=uz')).items.length, 1);
    },
  );
  await t.test(
    'Refund is a single compensating entry and revokes only its purchase',
    async () => {
      const x = { order, reason: 'Test rollback' };
      await ok('owner/refund', owner.c, x);
      await ok('owner/refund', owner.c, x);
      assert.equal((await ok('wallet', alice.c)).bonus, 57);
      assert.equal((await ok('library', alice.c)).items.length, 0);
      assert.equal((await ok('library', child.c)).items.length, 1);
      assert.throws(
        () => db.conn.prepare('UPDATE so_ledger SET real_sb=0').run(),
        /immutable/,
      );
      assert.throws(
        () => db.conn.prepare('DELETE FROM so_ops').run(),
        /immutable/,
      );
    },
  );
  await t.test(
    'Session revoke, foreign keys and database integrity',
    async () => {
      const x = await ok('devices', bob.c);
      await ok('devices/revoke', bob.c, { id: x.items[0].id });
      assert.equal((await call('wallet', bob.c)).status, 401);
      assert.equal(
        (await db.first('PRAGMA integrity_check')).integrity_check,
        'ok',
      );
      assert.deepEqual(await db.all('PRAGMA foreign_key_check'), []);
    },
  );
});
