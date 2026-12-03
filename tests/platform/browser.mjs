import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { randomBytes } from 'node:crypto';
import { chromium } from 'playwright-core';
import { serve } from '../../tools/platform/local.mjs';
import { totp, now, seal } from '../../tools/platform/common.mjs';
const dir = await mkdtemp(path.join(os.tmpdir(), 'sysone-ui-')),
  mail = path.join(dir, 'mail'),
  output = process.env.SYSONE_QA_OUTPUT || path.join(dir, 'images');
await mkdir(output, { recursive: true });
const server = await serve({ dir, port: 0, mailDir: mail });
let browser;
try {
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
  const page = await browser.newPage({
      viewport: { width: 1366, height: 768 },
      reducedMotion: 'reduce',
    }),
    errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(8000);
  const click = (name, root = page) =>
    root.getByRole('button', { name, exact: true }).click();
  const home = () => click('SysOne bosh ekrani'),
    center = () => page.keyboard.press('Control+k');
  await page.goto(server.url);
  await page.getByRole('heading', { name: 'Profilni tanlang' }).waitFor();
  await page.screenshot({ path: path.join(output, '01-profile.png') });
  console.log('PASS initial boot and real profile picker');
  await click('Mehmon sifatida kirish');
  await page.locator('.tile.active').waitFor();
  const initial = await page.locator('.tile.active').boundingBox();
  await page.keyboard.press('ArrowRight');
  const next = await page.locator('.tile.active').boundingBox();
  assert.ok(Math.abs(initial.x - next.x) < 2);
  for (let i = 0; i < 100; i++)
    await page.keyboard.press(i % 2 ? 'ArrowLeft' : 'ArrowRight');
  assert.equal(await page.locator('.tile.active').count(), 1);
  assert.ok(
    await page
      .locator('#page')
      .evaluate((e) => e.scrollHeight === e.clientHeight),
  );
  await page.screenshot({ path: path.join(output, '02-home.png') });
  console.log('PASS fixed focus, 100 moves and no vertical home scroll');
  await click('Do‘kon', page.locator('nav'));
  await page
    .getByRole('heading', { name: 'Hozircha nashr qilingan mahsulot yo‘q' })
    .waitFor();
  console.log('PASS unpublished catalog has no product fixtures');
  await click('Qidiruv', page.locator('#headerTools'));
  await page.getByRole('searchbox', { name: 'Qidiruv' }).fill('Mavjud');
  await page.getByLabel('Mahsulot turi').selectOption('GAME');
  await page.getByLabel('Narx filtri').selectOption('free');
  const searchResponse = page.waitForResponse(
    (r) => r.url().includes('/api/v1/search?') && r.url().includes('sort=low'),
  );
  await page.getByLabel('Tartiblash').selectOption('low');
  const called = new URL((await searchResponse).url());
  assert.equal(called.searchParams.get('cost'), 'free');
  assert.equal(called.searchParams.get('kind'), 'GAME');
  await page.getByRole('heading', { name: 'Natija topilmadi' }).waitFor();
  console.log(
    'PASS visible category, price and sort controls submit exact search filters and render server results',
  );
  await click('Profil');
  await page.getByLabel('Email', { exact: true }).fill('operator@example.test');
  await page.getByLabel('Profil nomi').fill('Operator');
  await click('Kod yuborish');
  const code = JSON.parse(
    await readFile(path.join(mail, (await readdir(mail))[0])),
  ).code;
  await page.getByLabel('Tasdiqlash kodi').fill(code);
  await click('Hisobga kirish', page.getByRole('dialog'));
  await page.locator('.tile.active').waitFor();
  assert.equal(await page.locator('.tile').count(), 4);
  console.log('PASS self-service verification and empty authenticated home');
  await center();
  await click('Hamyon', page.getByRole('dialog'));
  await page.getByText('0 SB', { exact: true }).waitFor();
  await page.screenshot({ path: path.join(output, '03-wallet.png') });
  await center();
  await click('Yordam', page.getByRole('dialog'));
  await click('Murojaat ochish');
  await page.getByLabel('Mavzu').fill('Qurilma');
  await page.getByLabel('Matn', { exact: true }).fill('Qurilma sozlamalari');
  await click('Yuborish');
  await page.getByText('Qurilma', { exact: true }).waitFor();
  console.log('PASS wallet and support from normal navigation');
  await center();
  await click('Musiqa', page.getByRole('dialog'));
  const samples = 800,
    wav = Buffer.alloc(44 + samples * 2);
  wav.write('RIFF');
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(16000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(samples * 2, 40);
  await page
    .getByLabel('Mahalliy musiqa fayllari')
    .setInputFiles({ name: 'qa-tone.wav', mimeType: 'audio/wav', buffer: wav });
  await click('Ijro etish');
  await page.waitForFunction(
    () => document.querySelector('#music').readyState >= 2,
  );
  await click('Navbatni pleylistga saqlash');
  await page.getByLabel('Pleylist nomi').fill('Testing');
  await click('Saqlash', page.getByRole('dialog'));
  await page
    .getByRole('button', { name: 'Navbatga yuklash', exact: true })
    .waitFor();
  await page.reload();
  await page.locator('.tile.active').waitFor();
  await center();
  await click('Musiqa', page.getByRole('dialog'));
  await click('Navbatga yuklash');
  await page.getByText('qa-tone.wav', { exact: true }).waitFor();
  console.log(
    'PASS actual local WAV playback, playlist persistence and reload',
  );
  await center();
  await click('Sozlamalar', page.getByRole('dialog'));
  await page.getByLabel('Yuqori kontrast').check();
  await page.getByLabel('Harakatni kamaytirish').check();
  await click('Sozlamalarni saqlash');
  await page.waitForFunction(
    () =>
      document.body.classList.contains('contrast') &&
      document.body.classList.contains('reduced'),
  );
  console.log('PASS persisted contrast and reduced motion');
  const { id } = await server.db.first(
      'SELECT id FROM users WHERE email=?',
      'operator@example.test',
    ),
    seed = randomBytes(20);
  await server.db.batch([
    ["UPDATE users SET role='OWNER' WHERE id=?", id],
    [
      'INSERT INTO so_factors(user_id,secret) VALUES(?,?)',
      id,
      seal(Buffer.from(server.config.factorKey, 'hex'), seed, 'factor:' + id),
    ],
  ]);
  await page.reload();
  await page.locator('.tile.active').waitFor();
  await center();
  await click('Owner Center', page.getByRole('dialog'));
  await page
    .getByLabel('Autentifikator kodi')
    .fill(totp(seed, Math.floor(now() / 30)));
  await click('Vakolatni tasdiqlash');
  await click('Interfeys va brend');
  await page.getByLabel('Brend nomi').fill('SYSONE QA');
  await page.getByText('Logo, intro va resurslar', { exact: true }).click();
  await page.getByText('Tizim ikonkalari', { exact: true }).click();
  await page.getByLabel('Tizim belgisi').selectOption('store');
  const iconUpload = page.waitForResponse(
    (r) =>
      r.url().endsWith('/api/project-one/media') &&
      r.request().method() === 'POST',
  );
  await page
    .getByLabel('Belgi uchun rasm')
    .setInputFiles(path.resolve('public/project-one/platform/assets/rest.png'));
  assert.equal((await iconUpload).status(), 201);
  await page
    .getByRole('dialog')
    .getByText('Belgi uchun rasm qoralamaga qo‘shildi.')
    .waitFor();
  await click('Qoralamani ko‘rib chiqish');
  await page.locator('#previewBar').waitFor();
  assert.equal(
    (await server.db.first('SELECT COUNT(*) AS n FROM project_one_design')).n,
    0,
  );
  await click('Nashr qilish', page.locator('#previewBar'));
  await page.getByRole('heading', { name: 'Owner Center' }).waitFor();
  await page.reload();
  await page.locator('.tile.active').waitFor();
  assert.equal(await page.locator('#brandName').textContent(), 'SYSONE QA');
  await page.locator('button.tile img.glyph').first().waitFor();
  assert.ok(
    await page
      .locator('button.tile img.glyph')
      .first()
      .evaluate((image) => image.complete && image.naturalWidth > 0),
  );
  await center();
  await click('Owner Center', page.getByRole('dialog'));
  await page.screenshot({ path: path.join(output, '04-owner.png') });
  console.log('PASS real MFA, local design preview, publish and reload');
  await home();
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.screenshot({ path: path.join(output, '05-home-1080p.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: path.join(output, '06-mobile.png') });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.setViewportSize({ width: 683, height: 384 });
  await click('Boshqaruv markazi');
  assert.ok(await page.getByRole('dialog').isVisible());
  await page.keyboard.press('Escape');
  assert.deepEqual(errors, []);
  console.log(
    'PASS responsive layout, keyboard dialog dismissal, zero uncaught page errors',
  );
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.context().setOffline(true);
  await page.reload();
  await page
    .getByRole('heading', { name: 'Platformaga ulanib bo‘lmadi' })
    .waitFor();
  await click('Mahalliy musiqa');
  await page.getByLabel('Mahalliy musiqa fayllari').waitFor();
  console.log(
    'PASS integrity-cached shell starts offline; local music accessible without exposing private data',
  );
} finally {
  await browser?.close();
  await server.close();
  await rm(dir, { recursive: true, force: true });
}
