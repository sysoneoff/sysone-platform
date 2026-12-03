import {
  asUser,
  adult,
  guard,
  sql,
  fail,
  uuid,
  now,
  id,
  str,
  choice,
  key,
  event,
  limit,
} from './common.mjs';
const member = (p, u) =>
  guard(
    'EXISTS(SELECT 1 FROM so_party_members WHERE party=? AND user_id=?)',
    p,
    u,
  );
const leader = (p, u) =>
  guard('EXISTS(SELECT 1 FROM so_parties WHERE id=? AND leader=?)', p, u);
const unblocked = (p, u) =>
  guard(
    'NOT EXISTS(SELECT 1 FROM so_party_members m JOIN so_blocks b ON (b.actor=m.user_id AND b.other=?) OR (b.other=m.user_id AND b.actor=?) WHERE m.party=?)',
    u,
    u,
    p,
  );
export async function parties(c) {
  const { path, method, db, b } = c;
  if (!path.startsWith('parties')) return;
  const u = asUser(c);
  if (path === 'parties' && method === 'GET')
    return {
      items: await db.all(
        'SELECT p.id,p.name,p.leader FROM so_parties p JOIN so_party_members m ON m.party=p.id WHERE m.user_id=? ORDER BY p.rowid DESC LIMIT 50',
        u,
      ),
      invitations: await db.all(
        'SELECT i.id,i.party,p.name,i.expires FROM so_party_invites i JOIN so_parties p ON p.id=i.party WHERE i.user_id=? AND i.expires>unixepoch() LIMIT 50',
        u,
      ),
      enabled: !!c.config.partySize,
    };
  if (!c.config.partySize) fail(503, 'party_policy_unavailable');
  if (path === 'parties/create' && method === 'POST') {
    await limit(db, 'party:' + u, 8, 3600);
    const party = uuid();
    await db.batch([
      adult(u),
      sql(
        'INSERT INTO so_parties VALUES(?,?,?,?)',
        party,
        u,
        str(b.name, 1, 80),
        c.config.partySize,
      ),
      sql('INSERT INTO so_party_members VALUES(?,?,0)', party, u),
    ]);
    return { id: party };
  }
  const p = id(method === 'POST' ? b.party : c.url.searchParams.get('party'));
  if (path === 'parties/invite' && method === 'POST') {
    const other = id(b.user),
      invite = uuid(),
      [a, z] = [u, other].sort();
    await db.batch([
      adult(u),
      adult(other),
      leader(p, u),
      unblocked(p, other),
      guard(
        "EXISTS(SELECT 1 FROM so_friends WHERE a=? AND b=? AND state='accepted')",
        a,
        z,
      ),
      guard(
        'NOT EXISTS(SELECT 1 FROM so_party_members WHERE party=? AND user_id=?)',
        p,
        other,
      ),
      sql(
        'INSERT INTO so_party_invites VALUES(?,?,?,?) ON CONFLICT(party,user_id) DO UPDATE SET id=excluded.id,expires=excluded.expires',
        invite,
        p,
        other,
        now() + 600,
      ),
      ...event(other, 'party.invited', invite, 'Suhbat guruhiga taklif'),
    ]);
    return { id: invite };
  }
  if (path === 'parties/join' && method === 'POST') {
    const inv = id(b.invitation);
    await db.batch([
      adult(u),
      unblocked(p, u),
      guard(
        'EXISTS(SELECT 1 FROM so_party_invites WHERE id=? AND party=? AND user_id=? AND expires>unixepoch())',
        inv,
        p,
        u,
      ),
      guard(
        '(SELECT COUNT(*) FROM so_party_members WHERE party=?)<(SELECT capacity FROM so_parties WHERE id=?)',
        p,
        p,
      ),
      sql('INSERT INTO so_party_members VALUES(?,?,0)', p, u),
      sql('DELETE FROM so_party_invites WHERE id=?', inv),
    ]);
    return { joined: true };
  }
  if (path === 'parties/leave' && method === 'POST') {
    await db.batch([
      member(p, u),
      sql('DELETE FROM so_party_members WHERE party=? AND user_id=?', p, u),
      sql(
        'DELETE FROM so_party_signals WHERE party=? AND (sender=? OR recipient=?)',
        p,
        u,
        u,
      ),
      sql(
        'DELETE FROM so_parties WHERE id=? AND NOT EXISTS(SELECT 1 FROM so_party_members WHERE party=?)',
        p,
        p,
      ),
      sql(
        'UPDATE so_parties SET leader=(SELECT user_id FROM so_party_members WHERE party=? ORDER BY rowid LIMIT 1) WHERE id=? AND leader=?',
        p,
        p,
        u,
      ),
    ]);
    return { left: true };
  }
  if (path === 'parties/voice' && method === 'POST') {
    await db.batch([
      adult(u),
      member(p, u),
      unblocked(p, u),
      sql(
        'UPDATE so_party_members SET voice_until=? WHERE party=? AND user_id=?',
        b.enabled === true ? now() + 35 : 0,
        p,
        u,
      ),
      ...(b.enabled === true
        ? []
        : [
            sql(
              'DELETE FROM so_party_signals WHERE party=? AND (sender=? OR recipient=?)',
              p,
              u,
              u,
            ),
          ]),
    ]);
    return { enabled: b.enabled === true };
  }
  const base = [adult(u), member(p, u), unblocked(p, u)];
  if (path === 'parties/signal' && method === 'POST') {
    const peer = id(b.peer),
      kind = choice(b.kind, ['offer', 'answer', 'ice']),
      payload = str(b.payload, 1, 16000);
    if (peer === u) fail(400, 'same_user');
    await limit(db, 'signal:' + u, 400, 60);
    await db.batch([
      ...base,
      member(p, peer),
      guard(
        '2=(SELECT COUNT(*) FROM so_party_members WHERE party=? AND user_id IN (?,?) AND voice_until>unixepoch())',
        p,
        u,
        peer,
      ),
      sql('DELETE FROM so_party_signals WHERE expires<=unixepoch()'),
      sql(
        'INSERT INTO so_party_signals(party,sender,recipient,kind,payload,expires) VALUES(?,?,?,?,?,?)',
        p,
        u,
        peer,
        kind,
        payload,
        now() + 40,
      ),
    ]);
    return { sent: true };
  }
  if (path === 'parties/room') {
    if (method === 'POST') {
      await limit(db, 'group-chat:' + u, 60, 60);
      const body = str(b.body, 1, 1800),
        request = key(b.key);
      await db.batch([
        ...base,
        guard(
          'NOT EXISTS(SELECT 1 FROM so_party_chat WHERE author=? AND request=? AND (party<>? OR body<>?))',
          u,
          request,
          p,
          body,
        ),
        sql(
          'INSERT OR IGNORE INTO so_party_chat(party,author,request,body) VALUES(?,?,?,?)',
          p,
          u,
          request,
          body,
        ),
      ]);
    } else await db.batch(base);
    const since = Number(c.url.searchParams.get('after') || 0);
    if (!Number.isSafeInteger(since) || since < 0) fail(400, 'invalid_cursor');
    return {
      members: await db.all(
        'SELECT m.user_id,t.name,m.voice_until>unixepoch() AS voice FROM so_party_members m JOIN users t ON t.id=m.user_id WHERE m.party=? ORDER BY m.rowid',
        p,
      ),
      messages: await db.all(
        'SELECT * FROM (SELECT id,author,body FROM so_party_chat WHERE party=? ORDER BY id DESC LIMIT 50) ORDER BY id',
        p,
      ),
      signals: await db.all(
        'SELECT s.seq,s.sender,s.kind,s.payload FROM so_party_signals s JOIN so_party_members m ON m.party=s.party AND m.user_id=s.sender AND m.voice_until>unixepoch() WHERE s.party=? AND s.recipient=? AND s.seq>? AND s.expires>unixepoch() ORDER BY s.seq LIMIT 100',
        p,
        u,
        since,
      ),
    };
  }
}
