import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const config = 'wrangler.platform.staging.generated.json';
const cfg = JSON.parse(await readFile(config));
assert.equal(
  cfg.name,
  'sysone-platform-isolated-local',
  'Generate the isolated configuration with node tools/platform/staging-config.mjs --local.',
);
const dir = await mkdtemp(path.join(os.tmpdir(), 'sysone-worker-http-'));
const cli = path.resolve('node_modules/wrangler/bin/wrangler.js');
const args = ['--config', config, '--local', '--persist-to', dir];
let service;
function invoke(options) {
  const child = spawn(process.execPath, [cli, ...options], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
  });
  let log = '';
  const append = (data) => {
    log = (log + data).slice(-6000);
  };
  child.stdout.on('data', append);
  child.stderr.on('data', append);
  const done = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', (code) => resolve({ code, log }));
  });
  return { child, done };
}
async function reserve() {
  const server = net.createServer();
  await new Promise((ok, bad) => {
    server.once('error', bad);
    server.listen(0, '127.0.0.1', ok);
  });
  return server;
}
try {
  for (const file of [
    'database/schema.sql',
    'database/migrations/project_one_design.sql',
    'database/migrations/project_one_platform.sql',
    'database/migrations/project_one_codes.sql',
    'database/migrations/project_one_external.sql',
  ]) {
    const result = await invoke([
      'd1',
      'execute',
      'SYSONE_DB',
      ...args,
      '--file',
      file,
    ]).done;
    assert.equal(result.code, 0, result.log);
  }
  const ports = await Promise.all([reserve(), reserve()]);
  const [port, inspector] = ports.map((server) => server.address().port);
  await Promise.all(
    ports.map((server) => new Promise((ok) => server.close(ok))),
  );
  service = invoke([
    'dev',
    ...args,
    '--ip',
    '127.0.0.1',
    '--port',
    String(port),
    '--inspector-port',
    String(inspector),
  ]);
  const base = 'http://127.0.0.1:' + port;
  const get = (route) =>
    fetch(base + route, { signal: AbortSignal.timeout(15000) });
  let health;
  for (let iteration = 0; iteration < 80; iteration++) {
    if (service.child.exitCode !== null) throw Error((await service.done).log);
    try {
      health = await get('/api/v1/health');
      break;
    } catch {}
    await delay(250);
  }
  assert.ok(health, 'Worker did not bind to loopback');
  assert.equal(health.status, 200, (await health.clone().text()).slice(0, 300));
  assert.equal((await health.json()).database, 'ready');
  assert.deepEqual((await (await get('/api/v1/catalog')).json()).items, []);
  assert.equal((await (await get('/api/v1/me')).json()).profile, null);
  assert.equal((await get('/api/v1/wallet')).status, 401);
  const home = await get('/');
  assert.equal(home.status, 200);
  assert.match(
    new URL(home.url).pathname,
    /^\/project-one\/platform\/(?:index\.html)?$/,
  );
  assert.match(await home.text(), /<html/i);
  const design = await get('/api/project-one/edition');
  assert.equal(design.status, 200);
  assert.equal((await design.json()).revision, 0);
  if (process.env.CHROMIUM_EXECUTABLE) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_EXECUTABLE,
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-gpu',
        '--disable-dev-shm-usage',
        '--no-zygote',
        '--single-process',
      ],
    });
    try {
      const context = await browser.newContext({ reducedMotion: 'reduce' });
      const page = await context.newPage();
      await page.goto(base + '/');
      await page.getByRole('heading', { name: 'Profilni tanlang' }).waitFor();
      await page
        .getByRole('button', { name: 'Mehmon sifatida kirish' })
        .click();
      await page.locator('.tile.active').waitFor();
      await page.waitForFunction(
        () => Boolean(navigator.serviceWorker.controller),
        undefined,
        { timeout: 18000 },
      );
      await context.setOffline(true);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page
        .getByRole('heading', { name: 'Platformaga ulanib bo‘lmadi' })
        .waitFor({ timeout: 12000 });
      await page.getByRole('button', { name: 'Mahalliy musiqa' }).click();
      await page.getByLabel('Mahalliy musiqa fayllari').waitFor();
      console.log(
        'PASS Chromium entered the served Worker anonymously, then loaded its verified shell offline at the canonical directory URL.',
      );
    } finally {
      await browser.close();
    }
  }
  console.log(
    'PASS built OpenNext Worker running in local workerd with isolated D1 and R2: root redirects to the serving shell, existing design API responds, health and empty catalog respond, guest identity and wallet protection verified.',
  );
} finally {
  if (service) {
    service.child.kill('SIGTERM');
    await Promise.race([service.done, delay(4000, undefined, { ref: false })]);
    if (service.child.exitCode === null && !service.child.signalCode)
      service.child.kill('SIGKILL');
  }
  await rm(dir, { recursive: true, force: true });
}
