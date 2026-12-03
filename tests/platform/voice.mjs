import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright-core';
import { serve } from '../../tools/platform/local.mjs';
import { hash } from '../../tools/platform/common.mjs';
const dir = await mkdtemp(path.join(os.tmpdir(), 'sysone-rtc-')),
  s = await serve({ dir, port: 0 });
let first, second;
try {
  const opts = {
    executablePath: process.env.CHROMIUM_EXECUTABLE,
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--no-zygote',
      '--single-process',
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
    ],
  };
  async function member(name, browser) {
    const token = randomUUID();
    await s.db.batch([
      ['INSERT INTO users(id,name) VALUES(?,?)', name, name],
      [
        "INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES(?,?,?,datetime('now','+1 hour'))",
        randomUUID(),
        name,
        hash(token),
      ],
    ]);
    const page = await browser.newPage({
      permissions: ['microphone'],
      reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(15000);
    await page
      .context()
      .addCookies([
        { name: 'sysone_session', value: token, url: s.url, httpOnly: true },
      ]);
    await page.goto(s.url);
    await page.locator('.tile.active').waitFor();
    return { page, token };
  }
  first = await chromium.launch(opts);
  second = await chromium.launch(opts);
  const a = await member('Aline', first),
    b = await member('Bora', second);
  await s.db.batch([
    ["INSERT INTO so_friends VALUES('Aline','Bora','Aline','accepted')"],
  ]);
  async function send(p, token, body) {
    const r = await fetch(s.url + '/api/v1/' + p, {
      method: 'POST',
      headers: {
        origin: s.url,
        'content-type': 'application/json',
        cookie: 'sysone_session=' + token,
      },
      body: JSON.stringify(body),
    });
    return { status: r.status, ...(await r.json()) };
  }
  const party = (
    await send('parties/create', a.token, { name: 'SDK voice QA' })
  ).id;
  const inv = await send('parties/invite', a.token, { party, user: 'Bora' });
  assert.equal(
    (await send('parties/join', b.token, { party, invitation: inv.id })).status,
    200,
  );
  assert.notEqual(
    (await send('parties/join', b.token, { party, invitation: inv.id })).status,
    200,
  );
  async function open(p) {
    await p.keyboard.press('Control+k');
    await p.getByRole('button', { name: 'Xabarlar', exact: true }).click();
    await p.getByRole('button', { name: 'Guruhlar', exact: true }).click();
    await p.getByRole('button', { name: 'Xonani ochish' }).click();
    await p.getByRole('button', { name: 'Mikrofonni yoqish' }).click();
  }
  await open(a.page);
  await open(b.page);
  for (const p of [a.page, b.page])
    await p.waitForFunction(
      () =>
        [...document.querySelectorAll('dialog audio')].some(
          (a) =>
            a.srcObject
              ?.getAudioTracks()
              .some((t) => t.readyState === 'live') && a.currentTime > 0.2,
        ),
      null,
      { timeout: 30000 },
    );
  await a.page.getByLabel('Guruhga xabar').fill('Realtime check');
  await a.page.getByRole('button', { name: 'Yuborish', exact: true }).click();
  await b.page.getByText('Realtime check', { exact: true }).waitFor();
  await a.page.getByRole('button', { name: 'Mikrofonni o‘chirish' }).click();
  await b.page.waitForFunction(
    () => document.querySelectorAll('dialog audio').length === 0,
  );
  assert.equal(
    (
      await s.db.first(
        "SELECT voice_until FROM so_party_members WHERE user_id='Aline'",
      )
    ).voice_until,
    0,
  );
  await send('parties/leave', a.token, { party });
  assert.equal(
    (await s.db.first('SELECT leader FROM so_parties WHERE id=?', party))
      .leader,
    'Bora',
  );
  console.log(
    'PASS two independent Chromium peers on loopback: real WebRTC audio using synthetic microphone sources; both receivers playing, opt-out disconnect, group chat polling, one-use invite and leader handover',
  );
} finally {
  await first?.close();
  await second?.close();
  await s.close();
  await rm(dir, { recursive: true, force: true });
}
