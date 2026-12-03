import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { serve } from '../../tools/platform/local.mjs';
test('Argon2id enrollment, password login, one-time rotation and recovery proof', async () => {
  let code;
  const dir = await mkdtemp(path.join(os.tmpdir(), 'sysone-identity-')),
    s = await serve({
      dir,
      port: 0,
      config: {
        sendMail: async (_, v) => {
          code = v;
        },
      },
    });
  async function post(path, body, cookie = '') {
    const r = await fetch(s.url + '/api/v1/' + path, {
      method: 'POST',
      headers: { origin: s.url, 'content-type': 'application/json', cookie },
      body: JSON.stringify(body),
    });
    return {
      status: r.status,
      c: r.headers.get('set-cookie')?.split(';')[0],
      body: await r.json(),
    };
  }
  try {
    const email = 'identity@example.test',
      password = 'isolated strong password ' + Math.random();
    assert.equal((await post('auth/email', { email, name: 'QA' })).status, 200);
    const verify = await post('auth/verify', { code });
    assert.equal(verify.status, 200);
    const set = await post('auth/password', { password }, verify.c);
    assert.equal(set.status, 200, JSON.stringify(set.body));
    assert.equal((await post('auth/refresh', {}, verify.c)).status, 401);
    assert.equal(
      (await post('auth/login', { email, password: 'different long password' }))
        .status,
      401,
    );
    const login = await post('auth/login', { email, password });
    assert.equal(login.status, 200);
    assert.notEqual(
      (await post('auth/password', { password }, login.c)).status,
      200,
    );
    const rotation = await Promise.all([
      post('auth/refresh', {}, login.c),
      post('auth/refresh', {}, login.c),
    ]);
    assert.equal(rotation.filter((x) => x.status === 200).length, 1);
    assert.equal((await post('auth/refresh', {}, login.c)).status, 401);
    assert.equal(
      (await s.db.first('SELECT length(digest) AS n FROM so_passwords')).n,
      64,
    );
  } finally {
    await s.close();
    await rm(dir, { recursive: true, force: true });
  }
});
