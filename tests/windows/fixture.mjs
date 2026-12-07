import { generateKeyPairSync, randomUUID } from 'node:crypto';
import {
  mkdir,
  writeFile,
  readFile,
  readdir,
  mkdtemp,
  rm,
} from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import { pack } from '../../tools/platform/sign-package.mjs';
import { serve } from '../../tools/platform/local.mjs';
import { hash } from '../../tools/platform/common.mjs';
const [exe, output] = process.argv.slice(2);
if (process.platform !== 'win32' || !exe || !output)
  throw Error(
    'Run the x64 Windows conformance project on Windows with WebView2; output directory required.',
  );
const dir = await mkdtemp(path.join(os.tmpdir(), 'sysone-windows-qa-'));
await mkdir(output, { recursive: true });
const signing = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
const keyFile = path.join(dir, 'test-only-public.json');
const { n, e } = signing.publicKey.export
  ? signing.publicKey.export({ format: 'jwk' })
  : (await import('node:crypto'))
      .createPublicKey(signing.publicKey)
      .export({ format: 'jwk' });
const pin = {
  modulus: Buffer.from(n, 'base64url').toString('base64'),
  exponent: Buffer.from(e, 'base64url').toString('base64'),
};
await writeFile(keyFile, JSON.stringify(pin));
const s = await serve({ dir, port: 0, config: { packageKey: pin } });
try {
  const account = randomUUID(),
    session = randomUUID(),
    raw = randomUUID();
  await s.db.batch([
    ["INSERT INTO users(id,name,role) VALUES(?,'SDK test','OWNER')", account],
    [
      "INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES(?,?,?,datetime('now','+1 hour'))",
      session,
      account,
      hash(raw),
    ],
    ['INSERT INTO so_stepups VALUES(?,unixepoch()+600)', session],
  ]);
  async function post(p, b, upload = false) {
    const r = await fetch(s.url + '/api/v1/' + p, {
      method: upload ? 'PUT' : 'POST',
      headers: {
        origin: s.url,
        cookie: 'sysone_session=' + raw,
        'content-type': upload
          ? 'application/octet-stream'
          : 'application/json',
      },
      body: upload ? b : JSON.stringify(b),
    });
    const d = await r.json();
    assert.ok(r.ok, JSON.stringify(d));
    return d;
  }
  for (const [id, runtime, entry, body] of [
    [
      'qa-native',
      'native.canvas/1',
      'canvas.json',
      JSON.stringify({
        title: 'SDK fixture',
        strokes: [[1500, 2000, 4500, 6500, 8200, 3000]],
      }),
    ],
    [
      'qa-web',
      'web/1',
      'index.html',
      '<!doctype html><title>SDK fixture</title><h1>Inside SysOne</h1>',
    ],
  ]) {
    const src = path.join(dir, id),
      out = path.join(dir, id + '-packed');
    await mkdir(src);
    await writeFile(path.join(src, entry), body);
    const pkg = await pack({
      source: src,
      output: out,
      key: signing.privateKey,
      product: id,
      version: '1',
      runtime,
      entry,
    });
    const draft = {
      product: id,
      name: id,
      kind: 'SOFTWARE',
      about: 'Test only',
      price: 0,
    };
    await post('owner/catalog', { ...draft, base: 0, state: 'draft' });
    for (const name of await readdir(path.join(out, 'objects')))
      await post(
        'owner/objects/' + name,
        await readFile(path.join(out, 'objects', name)),
        true,
      );
    const { digest } = await post('owner/package', pkg);
    await post('owner/catalog', {
      ...draft,
      base: 1,
      state: 'live',
      package: digest,
    });
    await post('purchases', { product: id, revision: 2, key: randomUUID() });
  }
  const child = spawn(
    exe,
    [s.url + '/project-one/platform/index.html', path.resolve(output)],
    {
      stdio: 'inherit',
      env: {
        ...process.env,
        SYSONE_QA_SESSION: raw,
        SYSONE_QA_PRODUCT_KEY: keyFile,
        SYSONE_QA_ACCOUNT_ROOT: path.join(dir, 'account'),
      },
    },
  );
  const timer = setTimeout(() => child.kill(), 150000);
  try {
    const [exit] = await once(child, 'exit');
    assert.equal(exit, 0);
  } finally {
    clearTimeout(timer);
  }
} finally {
  await s.close();
  // WebView2 browser subprocesses may release the profile lock after the host exits.
  // Retry only temporary cleanup; do not suppress a failed conformance assertion.
  await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 150 });
}
