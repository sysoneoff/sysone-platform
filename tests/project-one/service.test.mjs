import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT, clone, validate } from '../../public/project-one/model.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dir = await mkdtemp(path.join(tmpdir(), 'sysone-design-test-'));
async function instance() {
  const p = spawn(process.execPath, ['tools/project-one/local.mjs'], {
    cwd: root,
    env: { ...process.env, SYSONE_STUDIO_PORT: '0', SYSONE_STUDIO_DATA: dir },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const buf = await once(p.stdout, 'data');
  const address = new URL(buf[0].toString().match(/Owner (\S+)/)[1]);
  const url = address.origin;
  const login = () =>
    fetch(url + '/owner-session', {
      method: 'POST',
      headers: { Origin: url },
      body: JSON.stringify({ token: address.hash.slice(5) }),
    });
  const response = await login();
  assert.equal(response.status, 204);
  const cookie = response.headers.get('set-cookie').split(';')[0];
  const req = (i, options = {}, owner = true) =>
    fetch(url + '/api/project-one/' + i, {
      ...options,
      headers: { ...(owner ? { Cookie: cookie } : {}), ...options.headers },
    });
  const send = (design, base) => ({
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ base, design }),
  });
  const stop = async () => {
    const closed = once(p, 'exit');
    p.kill();
    await closed;
  };
  return { req, send, stop, login, url };
}
test('Owner design service and persisted revisions', async (t) => {
  let s = await instance();
  let ref,
    d = clone(DEFAULT);
  try {
    await t.test('guest reads the default and has no write/history permission', async () => {
      const r = await s.req('edition', {}, false);
      assert.equal(r.status, 200);
      const e = await r.json();
      assert.equal(e.owner, false);
      assert.equal(e.design.brand.name, 'SYSONE');
      assert.equal((await s.req('edition', s.send(d, 0), false)).status, 403);
      assert.equal((await s.req('history', {}, false)).status, 403);
    });
    await t.test('owner bootstrap is single-use and cross-origin mutations fail', async () => {
      assert.equal((await s.login()).status, 403);
      assert.equal(
        (
          await s.req('edition', {
            ...s.send(d, 0),
            headers: { Origin: 'https://example.invalid' },
          })
        ).status,
        403,
      );
      assert.equal((await (await s.req('edition')).json()).owner, true);
    });
    await t.test('validates options, image signatures and missing asset references', async () => {
      const bad = clone(d);
      bad.theme.accent = 'invalid';
      assert.throws(() => validate(bad));
      assert.equal((await s.req('edition', s.send(bad, 0))).status, 400);
      assert.equal(
        (
          await s.req('media', {
            method: 'POST',
            headers: { 'content-type': 'image/png' },
            body: 'not a png file',
          })
        ).status,
        415,
      );
      bad.theme.accent = d.theme.accent;
      bad.brand.logo = 'media:' + 'a'.repeat(64);
      assert.equal((await s.req('edition', s.send(bad, 0))).status, 400);
    });
    await t.test(
      'stores immutable audio, supports byte ranges and rejects type mismatches',
      async () => {
        const wav = await readFile(
          path.join(root, 'public/project-one/assets/startup/arrival.wav'),
        );
        const r = await s.req('media', {
          method: 'POST',
          headers: { 'content-type': 'audio/wav' },
          body: wav,
        });
        assert.equal(r.status, 201);
        ref = (await r.json()).ref;
        const u = 'media/' + ref.slice(6);
        const partial = await s.req(u, { headers: { Range: 'bytes=0-11' } }, false);
        assert.equal(partial.status, 206);
        assert.deepEqual(Buffer.from(await partial.arrayBuffer()), wav.subarray(0, 12));
        assert.equal(
          (await s.req(u, { headers: { Range: 'bytes=1000000000-' } }, false)).status,
          416,
        );
        const bad = clone(d);
        bad.brand.icon = ref;
        assert.equal((await s.req('edition', s.send(bad, 0))).status, 400);
        d.boot.audio = ref;
      },
    );
    await t.test('two editors with one base create exactly one new revision', async () => {
      d.brand.name = 'SysOne Studio';
      const rs = await Promise.all([
        s.req('edition', s.send(d, 0)),
        s.req('edition', s.send(d, 0)),
      ]);
      assert.deepEqual(rs.map((x) => x.status).sort(), [201, 409]);
      const e = await (await s.req('edition', {}, false)).json();
      assert.equal(e.design.brand.name, d.brand.name);
      assert.equal(e.revision, 1);
    });
    await t.test('restores previous appearance as another revision', async () => {
      const d2 = clone(d);
      d2.theme.radius = 17;
      assert.equal((await s.req('edition', s.send(d2, 1))).status, 201);
      const first = await (await s.req('history/1')).json();
      assert.equal((await s.req('edition', s.send(first.design, 2))).status, 201);
      const h = await (await s.req('history')).json();
      assert.deepEqual(
        h.items.map((x) => x.revision),
        [3, 2, 1],
      );
    });
    await s.stop();
    s = await instance();
    await t.test('data and uploads survive a restart', async () => {
      const v = await (await s.req('edition', {}, false)).json();
      assert.equal(v.revision, 3);
      assert.equal(v.design.boot.audio, ref);
      assert.equal((await s.req('media/' + ref.slice(6), { method: 'HEAD' }, false)).status, 200);
    });
  } finally {
    await s.stop();
    await rm(dir, { recursive: true, force: true });
  }
});
