import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { localDB } from '../../tools/platform/local-db.mjs';
import { hash } from '../../tools/platform/common.mjs';
import { platform } from '../../tools/platform/service.mjs';

test('Code issue, atomic grants, reservations and revocation across HTTP sessions', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'sysone-codes-'));
  const db = localDB(dir);
  t.after(async () => {
    db.conn.close();
    await rm(dir, { recursive: true, force: true });
  });
  for (const user of ['owner', 'first', 'second']) {
    db.conn.prepare('INSERT INTO users(id,name,role) VALUES(?,?,?)')
      .run(user, user, user === 'owner' ? 'OWNER' : 'USER');
    db.conn.prepare("INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES(?,?,?,datetime('now','+1 day'))")
      .run(user, user, hash(user));
  }
  db.conn.exec(`
    INSERT INTO products(id,slug,name) VALUES('app','app','App');
    INSERT INTO so_editions(product,revision,name,about,kind,price,state,author)
      VALUES('app',1,'App','','SOFTWARE',42,'live','owner');
  `);
  async function post(user, path, body) {
    const request = new Request('https://fixture.invalid/api/v1/' + path, {
      method: 'POST',
      headers: { origin: 'https://fixture.invalid', cookie: 'sysone_session=' + user,
        'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const response = await platform(request, path, db, {}, { factorKey: 'ab'.repeat(32) });
    return { status: response.status, data: await response.json() };
  }
  async function get(user, path) {
    const request = new Request('https://fixture.invalid/api/v1/' + path,
      { headers: { cookie: 'sysone_session=' + user } });
    const response = await platform(request, path, db, {}, { factorKey: 'ab'.repeat(32) });
    return { status: response.status, data: await response.json() };
  }
  for (const path of ['topups', 'memberships/subscribe', 'memberships/renewal', 'owner/promo', 'promos/redeem'])
    assert.equal((await post('owner', path, {})).status, 410);
  const paid = await post('first', 'purchases', { product: 'app', revision: 1, key: 'fixture-request-001' });
  assert.equal(paid.status, 403);
  assert.equal(paid.data.error, 'product_key_required');
  const issue = (kind, extra = {}) => post('owner', 'owner/codes/issue',
    { product: 'app', kind, hours: 2, cap: 1, ...extra });
  assert.equal((await issue('gift')).status, 403);
  db.conn.exec("INSERT INTO so_stepups VALUES('owner',unixepoch()+300)");
  assert.equal((await post('first', 'owner/codes/issue', {})).status, 403);
  const edition = { product: 'draft', name: 'Test', kind: 'SOFTWARE', about: '', price: 1,
    priceUzs: 19000, base: 0, state: 'draft' };
  const change = (scope, grant) => post('owner', 'owner/grants', { user: 'first', scope, grant });
  assert.equal((await change('catalog.write', true)).status, 200);
  assert.equal((await post('first', 'owner/catalog', edition)).status, 200);
  assert.equal((await db.first("SELECT amount FROM so_prices_uzs WHERE product='draft'")).amount, 19000);
  const hide = { ...edition, base: 1, state: 'hidden' };
  assert.equal((await post('first', 'owner/catalog', hide)).status, 403);
  assert.equal((await change('catalog.publish', true)).status, 200);
  assert.equal((await post('first', 'owner/catalog', { ...hide, state: 'live' })).status, 403);
  db.conn.exec("INSERT INTO so_stepups VALUES('first',unixepoch()+300)");
  assert.equal((await post('first', 'owner/catalog', hide)).status, 200);
  assert.equal((await change('catalog.publish', false)).status, 200);
  assert.equal((await post('first', 'owner/catalog', { ...hide, base: 2 })).status, 403);
  const promo = await issue('percent', { value: 25 });
  assert.equal(promo.status, 200);
  const discount = await post('first', 'redeem', { code: promo.data.code });
  assert.equal(discount.data.effect, 'discount');
  assert.equal(discount.data.checkout, false);
  assert.equal((await get('first', 'owner/codes')).status, 403);
  const report = await get('owner', 'owner/codes');
  assert.equal(report.data.items[0].reserved, 1);
  assert.equal(report.data.items[0].used, 0);
  assert.equal(JSON.stringify(report.data).includes(promo.data.code), false);
  assert.equal(Object.hasOwn(report.data.items[0], 'digest'), false);
  assert.equal((await get('first', 'redeem/history')).data.items[0].status, 'reserved');
  assert.deepEqual((await get('second', 'redeem/history')).data.items, []);
  assert.equal((await db.first('SELECT count(*) n FROM entitlements')).n, 0);
  assert.equal((await db.first("SELECT count(*) n FROM so_code_claims WHERE state='reserved'")).n, 1);
  assert.equal((await post('first', 'redeem', promo.data)).status, 409);
  const grant = await issue('lifetime');
  assert.equal(grant.status, 200);
  const code = grant.data.code.toLowerCase().replaceAll('-', '');
  assert.notEqual((await db.first('SELECT digest FROM so_codes WHERE id=?', grant.data.codeId)).digest, code);
  const results = await Promise.all(['first', 'second'].map(user => post(user, 'redeem', { code })));
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  const revoke = body => post('owner', 'owner/codes/revoke', body);
  assert.equal((await revoke({ codeId: grant.data.codeId })).status, 400);
  assert.equal((await revoke({ codeId: grant.data.codeId, confirm: true })).status, 200);
  assert.equal((await db.first('SELECT count(*) n FROM entitlements')).n, 1);
  const winner = results[0].status === 200 ? 'first' : 'second';
  assert.ok((await get(winner, 'redeem/history')).data.items.some(item => item.status === 'granted'));
  const trial = await issue('trial', { value: 24, target: 'second' });
  assert.equal((await post('first', 'redeem', trial.data)).status, 409);
  db.conn.prepare('UPDATE so_codes SET expires=unixepoch()-1 WHERE id=?').run(trial.data.codeId);
  assert.equal((await post('second', 'redeem', trial.data)).status, 409);
  const bulk = { product: 'app', kind: 'gift', hours: 2, cap: 1, count: 3 };
  assert.equal((await post('owner', 'owner/codes/issue', bulk)).status, 400);
  assert.equal((await post('owner', 'owner/codes/issue', { ...bulk, cap: 2, confirm: true })).status, 400);
  const batch = await post('owner', 'owner/codes/issue', { ...bulk, confirm: true });
  assert.equal(batch.status, 200);
  assert.equal(batch.data.items.length, 3);
  assert.equal(new Set(batch.data.items.map(item => item.code)).size, 3);
  const other = winner === 'first' ? 'second' : 'first';
  assert.equal((await post(other, 'redeem', { code: batch.data.items[0].code })).status, 200);
  assert.equal((await post(winner, 'redeem', { code: batch.data.items[1].code })).status, 409);
  for (const item of batch.data.items) {
    const stored = await db.first('SELECT digest FROM so_codes WHERE id=?', item.codeId);
    assert.ok(stored?.digest && !stored.digest.includes(item.code.replaceAll('-', '')));
  }
  assert.equal((await db.first("SELECT count(*) n FROM so_codes WHERE issuer='owner'")).n, 6);
  assert.equal((await post('owner', 'owner/codes/issue', { ...bulk, count: 20, confirm: true })).status, 200);
  assert.equal((await post('owner', 'owner/codes/issue', { ...bulk, count: 5, confirm: true })).status, 429);
  assert.equal((await db.first('SELECT count(*) n FROM so_ledger')).n, 0);
});
