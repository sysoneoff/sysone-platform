import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import {
  mkdtemp,
  mkdir,
  writeFile,
  readFile,
  readdir,
  rm,
} from 'node:fs/promises';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { chromium } from 'playwright-core';
import { serve } from '../../tools/platform/local.mjs';
import { pack } from '../../tools/platform/sign-package.mjs';
import { hash } from '../../tools/platform/common.mjs';
const dir = await mkdtemp(path.join(os.tmpdir(), 'sysone-web-runtime-')),
  src = path.join(dir, 'payload'),
  out = path.join(dir, 'signed');
await mkdir(src);
const fixture = 'sdk-web-private';
const signing = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { format: 'pem', type: 'pkcs8' },
  publicKeyEncoding: { format: 'pem', type: 'spki' },
});
await writeFile(
  path.join(src, 'index.html'),
  '<h1>Private SDK fixture</h1><button id="write">Write</button><button id="read">Read</button><output id="state"></output><script>addEventListener("sysone:ready",()=>{state.textContent="ready";write.onclick=async()=>{await SysOne.save("slot","persisted");state.textContent="stored"};read.onclick=async()=>{state.textContent=await SysOne.load("slot")};});</script>',
);
const envelope = await pack({
    source: src,
    output: out,
    key: signing.privateKey,
    product: fixture,
    version: '1',
    runtime: 'web/1',
    entry: 'index.html',
  }),
  packageKey = JSON.parse(await readFile(path.join(out, 'product-key.json')));
const server = await serve({
  dir,
  port: 0,
  config: { packageKey, onError: (e) => console.error(e.message) },
});
let browser;
try {
  const root = server.url,
    u = 'isolated-operator',
    session = randomUUID(),
    secret = randomUUID();
  await server.db.batch([
    ["INSERT INTO users(id,name,role) VALUES(?,'QA','OWNER')", u],
    [
      "INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES(?,?,?,datetime('now','+1 hour'))",
      session,
      u,
      hash(secret),
    ],
    ['INSERT INTO so_stepups VALUES(?,unixepoch()+400)', session],
  ]);
  async function post(endpoint, b, raw = false) {
    const r = await fetch(root + '/api/v1/' + endpoint, {
      method: raw ? 'PUT' : 'POST',
      headers: {
        origin: root,
        cookie: 'sysone_session=' + secret,
        'content-type': raw ? 'application/octet-stream' : 'application/json',
      },
      body: raw ? b : JSON.stringify(b),
    });
    const result = await r.json();
    assert.ok(r.ok, JSON.stringify(result));
    return result;
  }
  const draft = {
    product: fixture,
    name: 'Private SDK fixture',
    about: 'QA only',
    kind: 'SOFTWARE',
    price: 0,
  };
  await post('owner/catalog', { ...draft, state: 'draft', base: 0 });
  for (const h of await readdir(path.join(out, 'objects')))
    await post(
      'owner/objects/' + h,
      await readFile(path.join(out, 'objects', h)),
      true,
    );
  const pkg = await post('owner/package', envelope);
  await post('owner/catalog', {
    ...draft,
    state: 'live',
    base: 1,
    package: pkg.digest,
  });
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_EXECUTABLE,
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--no-zygote',
      '--single-process',
    ],
  });
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  page.setDefaultTimeout(8000);
  await page
    .context()
    .addCookies([
      {
        name: 'sysone_session',
        value: secret,
        url: root,
        httpOnly: true,
        sameSite: 'Lax',
      },
    ]);
  await page.goto(root);
  await page
    .locator('nav')
    .getByRole('button', { name: 'Do‘kon', exact: true })
    .click();
  await page.getByRole('button', { name: 'Batafsil' }).click();
  await page.getByRole('button', { name: 'Kutubxonaga olish' }).click();
  await page.getByRole('button', { name: 'Xaridni tasdiqlash' }).click();
  async function launch() {
    await page.getByRole('button', { name: 'Batafsil' }).click();
    await page.getByRole('button', { name: 'Web Runtime’da ochish' }).click();
    const frame = page.frameLocator('#productRuntime iframe');
    await frame.getByText('ready', { exact: true }).waitFor();
    return frame;
  }
  let frame = await launch();
  await frame.getByText('Write', { exact: true }).click();
  await frame.getByText('stored', { exact: true }).waitFor();
  let product = page
    .frames()
    .find((f) => f.url().includes('/runtime/document/'));
  assert.equal(
    await product.evaluate(() => {
      try {
        return !!parent.document.querySelector('body');
      } catch {
        return false;
      }
    }),
    false,
  );
  assert.equal(
    await product.evaluate(() => {
      try {
        return document.cookie;
      } catch {
        return 'opaque';
      }
    }),
    'opaque',
  );
  await frame.locator('#write').press('Control+k');
  await page.getByRole('button', { name: 'Mahsulotni yopish' }).click();
  assert.equal(await page.locator('#productRuntime').count(), 0);
  frame = await launch();
  await frame.getByText('Read', { exact: true }).click();
  await frame.getByText('persisted', { exact: true }).waitFor();
  if (process.env.SYSONE_QA_OUTPUT)
    await page.screenshot({
      path: path.join(process.env.SYSONE_QA_OUTPUT, '07-web-runtime.png'),
    });
  console.log(
    'PASS real signed Web product published, acquired from store, opened inside shell; isolated frame cannot read parent or cookies; SDK save, Ctrl+K close and reopen/load',
  );
} finally {
  await browser?.close();
  await server.close();
  await rm(dir, { recursive: true, force: true });
}
