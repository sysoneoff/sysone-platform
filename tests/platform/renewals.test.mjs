import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { localDB } from '../../tools/platform/local-db.mjs';
import { renewDue, consent } from '../../tools/platform/renewals.mjs';
test('Membership renewal races, cancellation, price change and insufficient SB', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'sysone-renewal-')),
    db = localDB(dir);
  try {
    await db.batch([
      ["INSERT INTO users(id,name) VALUES('qa','QA')"],
      ["INSERT INTO so_plans VALUES('plan',1,'QA',7,1,80,1)"],
      [
        "INSERT INTO so_ledger VALUES('credit','qa',8,0,'qa.fixture','qa',CURRENT_TIMESTAMP)",
      ],
      [
        "INSERT INTO so_memberships VALUES('first','qa','plan',1,'start',0,unixepoch()+100,0)",
      ],
    ]);
    const choice = (on) =>
      consent({
        path: 'memberships/renewal',
        method: 'POST',
        b: { period: 'first', enabled: on },
        user: { id: 'qa' },
        db,
      });
    await choice(true);
    await choice(false);
    await db.batch([['UPDATE so_memberships SET ends=0']]);
    assert.equal((await renewDue(db)).selected, 0);
    await db.batch([['UPDATE so_memberships SET ends=unixepoch()+60']]);
    await choice(true);
    await db.batch([['UPDATE so_memberships SET ends=0']]);
    await Promise.all([renewDue(db), renewDue(db)]);
    assert.equal(
      (
        await db.first(
          "SELECT COUNT(*) AS n FROM so_ledger WHERE kind='membership'",
        )
      ).n,
      1,
    );
    await db.batch([['UPDATE so_memberships SET ends=0']]);
    assert.equal((await renewDue(db)).paused, 1);
    assert.equal(
      (await db.first('SELECT SUM(real_sb) AS n FROM so_ledger')).n,
      1,
    );
    await db.batch([
      ["INSERT INTO so_plans VALUES('plan',2,'New price',14,1,80,1)"],
      ["UPDATE so_memberships SET renew=1 WHERE id='first'"],
    ]);
    assert.equal((await renewDue(db)).paused, 1);
  } finally {
    db.conn.close();
    await rm(dir, { recursive: true, force: true });
  }
});
