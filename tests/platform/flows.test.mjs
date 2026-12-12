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
import {signAndroid} from '../../tools/platform/android-distribution.mjs';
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
      historicalLedgerFixture: true,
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
      const delegated=await ok('me',bob.c);
      assert.equal(delegated.elevated,false);
      assert.ok(delegated.scopes.includes('catalog.write'));
      await ok('owner/catalog',bob.c);
      assert.equal((await call('owner/distribution-readiness',bob.c)).status,403);
      assert.equal((await call('owner/grants',bob.c)).status,403);
      assert.equal((await call('owner/promo',bob.c,{amount:1,cap:1,hours:1})).status,403);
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
      assert.equal((await call('owner/catalog',bob.c,{...draft,base:0,state:'draft'})).status,403);
      assert.equal((await call('owner/distribution',bob.c,{})).status,403);
      assert.equal((await call('owner/distribution-targets',bob.c)).status,403);
      assert.ok(!(await ok('me',bob.c)).scopes.includes('catalog.write'));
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
  await t.test('Privileged scopes fail closed for a child with legacy grants and a session-bound elevation',async()=>{
    const me=await ok('devices',child.c);
    const sid=me.items.find(x=>x.current).id;
    // Simulate a legacy grant and elevation surviving a prior account-state change.
    await db.batch([
      ['INSERT INTO so_grants VALUES(?,?,?)',child.id,'finance.manage',owner.id],
      ['INSERT INTO so_grants VALUES(?,?,?)',child.id,'catalog.write',owner.id],
      ['INSERT INTO so_stepups VALUES(?,?)',sid,now()+600],
    ]);
    assert.deepEqual((await ok('me',child.c)).scopes,[]);
    assert.equal((await ok('me',child.c)).elevated,false);
    assert.equal((await call('owner/billing',child.c)).status,403);
    assert.equal((await call('owner/catalog',child.c)).status,403);
    assert.equal((await call('owner/grants',owner.c,{user:child.id,scope:'finance.manage',grant:'false'})).status,400);
    await ok('owner/grants',owner.c,{user:child.id,scope:'finance.manage',grant:false});
    await ok('owner/grants',owner.c,{user:child.id,scope:'catalog.write',grant:false});
    assert.equal((await db.first('SELECT COUNT(*) AS n FROM so_grants WHERE user_id=?',child.id)).n,0);
    await db.batch([['DELETE FROM so_stepups WHERE session_id=?',sid]]);
    assert.equal((await call('wallet',alice.c+'; '+bob.c)).status,401);
    assert.equal((await call('wallet',alice.c+'; '+alice.c)).status,401);
    await ok('wallet',alice.c);
  });
  await t.test('Owner directory and system snapshot use real scoped records',async()=>{
    assert.equal((await call('owner/users',alice.c)).status,403);
    assert.equal((await call('owner/system',bob.c)).status,403);
    const data=await ok('owner/users?q=alice',owner.c);
    assert.equal(data.items.length,1);
    assert.equal(data.items[0].id,alice.id);
    assert.equal(data.items[0].sessions,1);
    assert.equal(data.items[0].token_hash,undefined);
    assert.equal(data.more,false);
    const overview=await ok('owner/overview/users',owner.c);
    assert.equal(overview.metrics.total,4);
    assert.equal((await ok('owner/system',owner.c)).database,'ready');
    assert.equal((await call('owner/users?offset=-1',owner.c)).status,400);
  });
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
      const request=uuid();
      const top = await ok('topups', alice.c, {offer:'qa-only',key:request});
      assert.equal((await ok('topups',alice.c,{offer:'qa-only',key:request})).id,top.id);
      assert.equal((await ok('topups/'+top.id,alice.c)).state,'pending');
      assert.equal((await call('topups/'+top.id,bob.c)).status,404);
      assert.equal((await ok('topups',bob.c)).items.length,0);
      assert.equal((await call('owner/billing',alice.c)).status,403);
      assert.equal((await call('owner/offer-status',alice.c,{id:'qa-only',enabled:false})).status,403);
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
      assert.equal((await submit({...complete,error:'-9'})).error,-9);
      assert.equal((await ok('topups/'+top.id,alice.c)).state,'prepared');
      assert.equal((await submit(complete)).error, -7);
      assert.equal((await ok('wallet', alice.c)).paid, 0);
      confirms = true;
      for (const reply of await Promise.all([
        submit(complete),
        submit(complete),
      ]))
        assert.equal(reply.error, 0);
      assert.equal((await ok('wallet', alice.c)).paid, 15);
      assert.equal((await submit({...complete,error:'-9'})).error,-4);
      const history=await ok('topups',alice.c);
      assert.equal(history.mode,'sandbox');
      assert.equal(history.items.find(x=>x.id===top.id).state,'paid');
      const finance=await ok('owner/billing',owner.c);
      assert.equal(finance.totals.find(x=>x.state==='paid').sb,15);
      await ok('owner/offer-status',owner.c,{id:'qa-only',enabled:false});
      assert.ok(!(await ok('wallet',alice.c)).offers.some(o=>o.id==='qa-only'));
      assert.equal((await ok('topups',alice.c,{offer:'qa-only',key:request})).id,top.id);
      assert.notEqual((await call('topups',alice.c,{offer:'qa-only',key:uuid()})).status,200);
    },
  );
  await t.test(
    'Concurrent acquisition, wallet and private package ACL',
    async () => {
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
      assert.equal((await call('achievements', alice.c)).status, 410);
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
  await t.test('Web launch tickets are single-use, session-bound and reject tampered chunks',async()=>{
    const product=draft.product,route='runtime/document/'+product+'?ticket=';
    const opts={headers:{'sec-fetch-dest':'iframe','sec-fetch-site':'same-origin'}};
    assert.equal((await call('runtime/token',bob.c,{product})).status,409);
    const first=(await ok('runtime/token',alice.c,{product})).token;
    assert.equal((await call(route+first,bob.c,undefined,opts)).status,403);
    assert.equal((await call(route+first,alice.c)).status,403);
    const pair=await Promise.all([call(route+first,alice.c,undefined,opts),call(route+first,alice.c,undefined,opts)]);
    assert.equal(pair.filter(r=>r.status===200).length,1);
    assert.notEqual((await call(route+first,alice.c,undefined,opts)).status,200);
    const h=(await readdir(path.join(out,'objects')))[0],storage='signed/chunks/'+h;
    const original=await server.objects.get(storage);
    const corrupt=Buffer.from(original);corrupt[0]^=1;
    const ticket=(await ok('runtime/token',alice.c,{product})).token;
    try{
      await server.objects.put(storage,corrupt);
      assert.equal((await call('packages/'+product+'/objects/'+h,alice.c)).status,503);
      assert.equal((await call(route+ticket,alice.c,undefined,opts)).status,503);
      await server.objects.put(storage,Buffer.concat([original,Buffer.from([0])]));
      assert.equal((await call('packages/'+product+'/objects/'+h,alice.c)).status,503);
    }finally{await server.objects.put(storage,original);}
    assert.equal(hash(await ok('packages/'+product+'/objects/'+h,alice.c)),h);
    const fresh=(await ok('runtime/token',alice.c,{product})).token;
    assert.equal((await call(route+fresh,alice.c,undefined,opts)).status,200);
  });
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
  await t.test('Product-owned saves and social services are unavailable; search stays private', async () => {
    for (const endpoint of ['cloud', 'cloud/commit', 'friends', 'messages', 'owner/quota', 'owner/badge']) assert.equal((await call(endpoint, alice.c)).status, 410);
    assert.equal((await call('settings', bob.c, { discoverable: true })).status, 400);
    assert.equal((await call('settings', alice.c, { cloud: true })).status, 400);
    assert.equal((await ok('search?q=Bob', alice.c)).people.length, 0);
    assert.equal((await ok('search?q=QA', alice.c)).products.length, 1);
    assert.equal((await db.first('SELECT COUNT(*) AS n FROM so_awards')).n, 0);
  });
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
      assert.equal((await call('cloud', alice.c)).status, 410);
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
      const ticket=(await ok('runtime/token',alice.c,{product:draft.product})).token;
      const x = { order, reason: 'Test rollback' };
      await ok('owner/refund', owner.c, x);
      assert.equal((await call('runtime/token',alice.c,{product:draft.product})).status,409);
      assert.notEqual((await call('runtime/document/'+draft.product+'?ticket='+ticket,alice.c,undefined,{headers:{'sec-fetch-dest':'iframe','sec-fetch-site':'same-origin'}})).status,200);
      assert.equal((await call('packages/'+draft.product,alice.c)).status,409);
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
  await t.test('Android free distribution: signed metadata, entitlement, publication and version continuity',async()=>{
    assert.equal((await call('mobile/catalog')).status,503);
    server.config.androidDistribution=true;
    const product='qa-android',draft={product,name:'APK fixture',kind:'SOFTWARE',about:'Isolated metadata only',price:0};
    const m={schema:1,runtime:'android.apk/1',product,packageName:'top.sysone.fixture',versionCode:1,versionName:'1.0',minSdk:28,bytes:100,sha256:'a'.repeat(64),certificateSha256:'b'.repeat(64),repository:'sysoneoff/fixture',tag:'apk-v1',asset:'Fixture.apk'};
    const signed=signAndroid(m,keys.privateKey);
    await ok('owner/catalog',owner.c,{...draft,base:0,state:'draft'});
    assert.equal((await call('owner/android-package',alice.c,signed)).status,403);
    assert.equal((await call('owner/android-package',bob.c,signed)).status,403);
    const {digest}=await ok('owner/android-package',owner.c,signed);
    assert.equal((await call('owner/catalog',owner.c,{...draft,base:1,state:'live',price:1,package:digest})).status,409);
    const live=await ok('owner/catalog',owner.c,{...draft,base:1,state:'live',package:digest});
    assert.equal((await ok('mobile/catalog')).items[0].product,product);
    assert.ok(!(await ok('catalog')).items.some(x=>x.product===product));
    assert.notEqual((await call('mobile/distribution/'+product,alice.c)).status,200);
    assert.equal((await call('mobile/library')).status,401);
    assert.equal((await ok('mobile/library',alice.c)).items.length,0);
    await ok('purchases',alice.c,{product,revision:live.revision,key:uuid()});
    assert.equal((await ok('mobile/library',alice.c)).items[0].product,product);
    assert.equal((await ok('mobile/library',bob.c)).items.length,0);
    assert.deepEqual(await ok('mobile/distribution/'+product,alice.c),signed);
    const next=await ok('owner/android-package',owner.c,signAndroid({...m,versionCode:2,certificateSha256:'c'.repeat(64)},keys.privateKey));
    assert.equal((await call('owner/catalog',owner.c,{...draft,base:2,state:'live',package:next.digest})).status,409);
    const sameVersion=await ok('owner/android-package',owner.c,signAndroid({...m,sha256:'e'.repeat(64)},keys.privateKey));
    assert.equal((await call('owner/catalog',owner.c,{...draft,base:2,state:'live',package:sameVersion.digest})).status,409);
    const renamed=await ok('owner/android-package',owner.c,signAndroid({...m,versionCode:2,packageName:'top.sysone.renamed'},keys.privateKey));
    assert.equal((await call('owner/catalog',owner.c,{...draft,base:2,state:'live',package:renamed.digest})).status,409);
    const upgraded=signAndroid({...m,versionCode:2,versionName:'2.0',sha256:'f'.repeat(64),tag:'apk-v2'},keys.privateKey);
    const upgrade=await ok('owner/android-package',owner.c,upgraded);
    const liveUpgrade=await ok('owner/catalog',owner.c,{...draft,base:2,state:'live',package:upgrade.digest});
    assert.equal(liveUpgrade.revision,3);
    assert.deepEqual(await ok('mobile/distribution/'+product,alice.c),upgraded);
    assert.equal((await ok('mobile/library',alice.c)).items[0].versionCode,2);
    assert.equal((await call('owner/catalog',owner.c,{...draft,base:3,state:'live',package:digest})).status,409);
    await ok('owner/catalog',owner.c,{...draft,base:3,state:'hidden',package:upgrade.digest});
    assert.equal((await ok('mobile/catalog')).items.length,0);
    assert.equal((await ok('mobile/library',alice.c)).items.length,0);
    assert.equal((await call('mobile/distribution/'+product,alice.c)).status,404);
    server.config.androidDistribution=false;
  });
  await t.test('Paid Android encrypted release: purchase gate, key ACL and refund',async()=>{
    const {encryptPart,keyCommitment}=await import('../../tools/platform/encrypted-distribution.mjs');
    const key=randomBytes(64),contentKey=key.toString('hex'),ch=encryptPart(Buffer.alloc(100,9),key).chunk;
    const product='qa-android-paid',draft={product,name:'Paid fixture',kind:'SOFTWARE',about:'Isolated test metadata',price:5};
    const m={schema:1,runtime:'android.apk/1',product,packageName:'top.sysone.paidfixture',versionCode:1,versionName:'1.0',minSdk:28,bytes:ch.bytes,sha256:ch.sha256,certificateSha256:'d'.repeat(64),repository:'sysoneoff/fixture',tag:'paid-v1',asset:'Paid.soapk',encryption:{algorithm:'A256CBC-HS512',cipherBytes:ch.cipherBytes,cipherSha256:ch.cipherSha256,keyCommitment:keyCommitment(key)}};
    const envelope=signAndroid(m,keys.privateKey),body={...envelope,contentKey};
    server.config.androidDistribution=true;
    server.config.distributionKey=randomBytes(32).toString('hex');
    try{
      await ok('owner/catalog',owner.c,{...draft,base:0,state:'draft'});
      assert.equal((await call('owner/android-package',owner.c,body)).status,503);
      server.config.androidPaidDistribution=true;
      assert.equal((await call('owner/android-package',alice.c,body)).status,403);
      assert.notEqual((await call('owner/android-package',owner.c,{...body,contentKey:'0'.repeat(128)})).status,200);
      const {digest}=await ok('owner/android-package',owner.c,body);
      const stored=await db.first('SELECT envelope FROM so_packages WHERE digest=?',digest);
      assert.deepEqual(JSON.parse(stored.envelope),envelope);
      assert.equal((await call('owner/catalog',owner.c,{...draft,price:0,base:1,state:'live',package:digest})).status,409);
      const live=await ok('owner/catalog',owner.c,{...draft,base:1,state:'live',package:digest});
      const endpoint='mobile/distribution-key/'+product;
      assert.notEqual((await call(endpoint,'',{digest})).status,200);
      assert.notEqual((await call(endpoint,alice.c,{digest})).status,200);
      const before=await ok('wallet',alice.c);
      server.config.androidPaidDistribution=false;
      assert.equal((await ok('mobile/catalog')).items.length,0);
      assert.equal((await call('purchases',alice.c,{product,revision:live.revision,key:uuid()})).status,503);
      assert.deepEqual(await ok('wallet',alice.c),before);
      server.config.androidPaidDistribution=true;
      await ok('purchases',alice.c,{product,revision:live.revision,key:uuid()});
      const after=await ok('wallet',alice.c);
      assert.equal(after.bonus+after.paid,before.bonus+before.paid-5);
      assert.deepEqual(await ok('mobile/distribution/'+product,alice.c),envelope);
      assert.deepEqual(await ok(endpoint,alice.c,{digest}),{account:alice.id,digest,contentKey});
      assert.notEqual((await call(endpoint,bob.c,{digest})).status,200);
      assert.notEqual((await call(endpoint,alice.c,{digest:'0'.repeat(64)})).status,200);
      server.config.androidPaidDistribution=false;
      assert.equal((await call(endpoint,alice.c,{digest})).status,503);
      assert.equal((await call('mobile/distribution/'+product,alice.c)).status,503);
      assert.equal((await ok('mobile/library',alice.c)).items.length,0);
      server.config.androidPaidDistribution=true;
      // Expire a real fixture session after authentication, before the atomic download guard.
      const session=await db.first('SELECT id,expires_at FROM sessions WHERE user_id=? AND datetime(expires_at)>datetime(\'now\') ORDER BY id LIMIT 1',alice.id);
      assert.ok(session);
      const batch=db.batch;
      for(const invoke of [()=>call('mobile/distribution/'+product,alice.c),()=>call(endpoint,alice.c,{digest})]){
        let injected=false;
        db.batch=async statements=>{
          if(!injected&&statements.some(([q])=>q.includes('EXISTS(SELECT 1 FROM sessions WHERE id=? AND user_id=?'))){
            injected=true;
            await batch([["UPDATE sessions SET expires_at=datetime('now','-1 minute') WHERE id=?",session.id]]);
          }
          return batch(statements);
        };
        try{
          const rejected=await invoke();
          assert.ok(injected,'authorization batch must be reached');
          assert.notEqual(rejected.status,200);
          assert.equal(rejected.data?.contentKey,undefined);
        }finally{
          db.batch=batch;
          await batch([['UPDATE sessions SET expires_at=? WHERE id=?',session.expires_at,session.id]]);
        }
      }
      assert.deepEqual(await ok(endpoint,alice.c,{digest}),{account:alice.id,digest,contentKey});
      const receipt=await db.first('SELECT order_id FROM so_receipts WHERE product=? AND user_id=?',product,alice.id);
      await ok('owner/refund',owner.c,{order:receipt.order_id,reason:'QA encrypted APK refund'});
      assert.notEqual((await call(endpoint,alice.c,{digest})).status,200);
      await ok('owner/catalog',owner.c,{...draft,base:2,state:'hidden',package:digest});
    }finally{
      server.config.androidPaidDistribution=false;server.config.androidDistribution=false;delete server.config.distributionKey;
    }
  });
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
