import {
  asUser,
  adult,
  guard,
  sql,
  uuid,
  id,
  key,
  choice,
  str,
  fail,
  number,
  event,
  access,
  checkAccess,
  audit,
  hash,
  token,
  now,
  limit,
} from './common.mjs';
const clear = (a, b) =>
  guard(
    'NOT EXISTS(SELECT 1 FROM so_blocks WHERE (actor=? AND other=?) OR (actor=? AND other=?))',
    a,
    b,
    b,
    a,
  );
const pair = (a, b) => [a, b].sort();
export async function community(c) {
  const { db, method, path, b } = c,
    u = c.user?.id,
    query = c.url.searchParams;
  if (path === 'search' && method === 'GET') {
    const q = str(query.get('q') || '', 2, 80).replace(/[\\%_]/g, '\\$&'),
      pattern = '%' + q + '%';
    const kind = query.get('kind') || '',
      cost = query.get('cost') || 'all',
      order = query.get('sort') || 'name';
    choice(kind, ['', 'GAME', 'SOFTWARE', 'THEME']);
    choice(cost, ['all', 'free', 'paid', 'owned']);
    choice(order, ['name', 'low', 'high', 'new']);
    const orderBy = {
      name: 'name COLLATE NOCASE',
      low: 'price ASC,name',
      high: 'price DESC,name',
      new: 'created DESC,product',
    }[order];
    const products = await db.all(
      "SELECT product,name,kind,price FROM so_catalog WHERE (name LIKE ? ESCAPE '\\' OR about LIKE ? ESCAPE '\\') AND (?='' OR kind=?) AND (?='all' OR (?='free' AND price=0) OR (?='paid' AND price>0) OR (?='owned' AND EXISTS(SELECT 1 FROM entitlements e WHERE e.product_id=so_catalog.product AND e.user_id=? AND e.status='ACTIVE' AND (e.ends_at IS NULL OR datetime(e.ends_at)>datetime('now'))))) ORDER BY " +
        orderBy +
        ' LIMIT 8',
      pattern,
      pattern,
      kind,
      kind,
      cost,
      cost,
      cost,
      cost,
      u || '',
    );
    const guides = await db.all(
      "SELECT key,locale,MAX(version) AS version FROM content_entries WHERE published=1 AND key LIKE 'guide.%' AND key LIKE ? ESCAPE '\\' GROUP BY key,locale LIMIT 20",
      pattern,
    );
    let people = [];
    if (u)
      people = await db.all(
        `SELECT t.id,t.name FROM users t JOIN so_preferences p ON p.user_id=t.id AND p.discoverable=1 WHERE t.id<>? AND t.name LIKE ? ESCAPE '\' AND NOT EXISTS(SELECT 1 FROM so_children WHERE user_id IN (?,t.id)) AND NOT EXISTS(SELECT 1 FROM so_blocks WHERE (actor=? AND other=t.id) OR (other=? AND actor=t.id)) LIMIT 20`.replace(
          "ESCAPE ''",
          "ESCAPE '\\'",
        ),
        u,
        pattern,
        u,
        u,
        u,
      );
    return { products, guides, people };
  }
  if (path === 'friends') {
    asUser(c);
    if (method === 'POST') {
      const other = id(b.user);
      if (other === u) fail(400, 'same_user');
      const [a, z] = pair(u, other);
      const action = choice(b.action, [
        'invite',
        'accept',
        'remove',
        'block',
        'unblock',
        'report',
      ]);
      await limit(db, 'social:' + u, 80, 60);
      if (action === 'invite')
        await db.batch([
          adult(u),
          adult(other),
          clear(u, other),
          guard(
            'EXISTS(SELECT 1 FROM so_preferences WHERE user_id=? AND discoverable=1)',
            other,
          ),
          sql("INSERT INTO so_friends VALUES(?,?,?,'pending')", a, z, u),
          ...event(other, 'friend.invited', u, 'Do‘stlik so‘rovi'),
        ]);
      if (action === 'accept')
        await db.batch([
          adult(u),
          adult(other),
          clear(u, other),
          guard(
            "EXISTS(SELECT 1 FROM so_friends WHERE a=? AND b=? AND sender=? AND state='pending')",
            a,
            z,
            other,
          ),
          sql("UPDATE so_friends SET state='accepted' WHERE a=? AND b=?", a, z),
          ...event(other, 'friend.accepted', u, 'Do‘stlik tasdiqlandi'),
        ]);
      if (action === 'remove')
        await db.batch([sql('DELETE FROM so_friends WHERE a=? AND b=?', a, z)]);
      if (action === 'block')
        await db.batch([
          sql('INSERT OR IGNORE INTO so_blocks VALUES(?,?)', u, other),
          sql('DELETE FROM so_friends WHERE a=? AND b=?', a, z),
        ]);
      if (action === 'unblock')
        await db.batch([
          sql('DELETE FROM so_blocks WHERE actor=? AND other=?', u, other),
        ]);
      if (action === 'report')
        await db.batch([
          sql(
            'INSERT INTO so_reports VALUES(?,?,?,?,CURRENT_TIMESTAMP)',
            uuid(),
            u,
            other,
            str(b.reason, 3, 1000),
          ),
        ]);
    }
    return {
      items: await db.all(
        'SELECT t.id,t.name,f.state,f.sender FROM so_friends f JOIN users t ON t.id=CASE WHEN f.a=? THEN f.b ELSE f.a END WHERE ? IN(f.a,f.b)',
        u,
        u,
      ),
      blocked: await db.all('SELECT other FROM so_blocks WHERE actor=?', u),
    };
  }
  if (path === 'messages') {
    asUser(c);
    const other = id(method === 'POST' ? b.user : query.get('user'));
    const [a, z] = pair(u, other);
    const guards = [
      adult(u),
      adult(other),
      clear(u, other),
      guard(
        "EXISTS(SELECT 1 FROM so_friends WHERE a=? AND b=? AND state='accepted')",
        a,
        z,
      ),
    ];
    if (method === 'POST') {
      const body = str(b.body, 1, 2000),
        request = key(b.key),
        mid = uuid();
      await limit(db, 'dm:' + u, 60, 60);
      await db.batch([
        ...guards,
        guard(
          'NOT EXISTS(SELECT 1 FROM so_messages WHERE author=? AND request=? AND (recipient<>? OR body<>?))',
          u,
          request,
          other,
          body,
        ),
        sql(
          'INSERT OR IGNORE INTO so_messages(id,author,recipient,request,body) VALUES(?,?,?,?,?)',
          mid,
          u,
          other,
          request,
          body,
        ),
        ...event(
          other,
          'message.received',
          hash(u + '/' + request),
          'Yangi shaxsiy xabar',
        ),
      ]);
    } else {
      await db.batch(guards);
    }
    return {
      items: await db.all(
        'SELECT id,author,recipient,body,created FROM (SELECT rowid AS seq,* FROM so_messages WHERE (author=? AND recipient=?) OR (author=? AND recipient=?) ORDER BY rowid DESC LIMIT 100) ORDER BY seq',
        u,
        other,
        other,
        u,
      ),
    };
  }
  if (path === 'notifications') {
    asUser(c);
    if (method === 'POST') {
      const nid = b.all === true ? null : id(b.id);
      await db.batch([
        sql(
          'UPDATE notifications SET read_at=COALESCE(read_at,CURRENT_TIMESTAMP) WHERE user_id=? AND (? IS NULL OR id=?)',
          u,
          nid,
          nid,
        ),
      ]);
    }
    return {
      items: await db.all(
        'SELECT id,type,title,body,read_at,created_at FROM notifications WHERE user_id=? ORDER BY rowid DESC LIMIT 100',
        u,
      ),
      unread: (
        await db.first(
          'SELECT COUNT(*) AS n FROM notifications WHERE user_id=? AND read_at IS NULL',
          u,
        )
      ).n,
    };
  }
  if (path === 'achievements' && method === 'GET') {
    asUser(c);
    return {
      items: await db.all(
        'SELECT b.label,a.xp,a.created FROM so_awards a JOIN so_badges b ON b.id=a.badge WHERE a.user_id=? ORDER BY a.rowid DESC',
        u,
      ),
      xp: (
        await db.first(
          'SELECT COALESCE(SUM(xp),0) AS xp FROM so_awards WHERE user_id=?',
          u,
        )
      ).xp,
      leaderboard: await db.all(
        'SELECT t.name,SUM(a.xp) AS xp FROM so_awards a JOIN users t ON t.id=a.user_id JOIN so_preferences p ON p.user_id=t.id AND p.discoverable=1 WHERE NOT EXISTS(SELECT 1 FROM so_children WHERE user_id=t.id) AND NOT EXISTS(SELECT 1 FROM so_blocks WHERE (actor=? AND other=t.id) OR (other=? AND actor=t.id)) GROUP BY t.id ORDER BY xp DESC LIMIT 20',
        u,
        u,
      ),
    };
  }
  if (path === 'family' && method === 'GET') {
    asUser(c);
    return {
      members: await db.all(
        'SELECT c.user_id,t.name FROM so_children c JOIN users t ON t.id=c.user_id WHERE c.guardian=?',
        u,
      ),
      my: await db.first('SELECT guardian FROM so_children WHERE user_id=?', u),
      approvals: await db.all(
        'SELECT a.* FROM so_approvals a JOIN so_children c ON c.user_id=a.child WHERE c.guardian=? OR a.child=? ORDER BY a.rowid DESC LIMIT 100',
        u,
        u,
      ),
    };
  }
  if (path === 'family/invite' && method === 'POST') {
    asUser(c);
    await limit(db, 'family:' + u, 8, 3600);
    const code = token();
    await db.batch([
      adult(u),
      sql(
        'INSERT INTO so_family_links VALUES(?,?,?)',
        hash(code),
        u,
        now() + 900,
      ),
    ]);
    return { code, minutes: 15 };
  }
  if (path === 'family/join' && method === 'POST') {
    asUser(c);
    const digest = hash(str(b.code, 20, 100));
    await db.batch([
      guard(
        'EXISTS(SELECT 1 FROM so_family_links l WHERE digest=? AND expires>unixepoch() AND guardian<>? AND NOT EXISTS(SELECT 1 FROM so_children WHERE user_id=l.guardian))',
        digest,
        u,
      ),
      guard(
        'NOT EXISTS(SELECT 1 FROM so_children WHERE user_id=? AND guardian IS NOT NULL) AND NOT EXISTS(SELECT 1 FROM so_children WHERE guardian=?)',
        u,
        u,
      ),
      sql(
        'INSERT INTO so_children(user_id,guardian) SELECT ?,guardian FROM so_family_links WHERE digest=? ON CONFLICT(user_id) DO UPDATE SET guardian=excluded.guardian',
        u,
        digest,
      ),
      sql('UPDATE so_preferences SET discoverable=0 WHERE user_id=?', u),
      sql('DELETE FROM so_friends WHERE a=? OR b=?', u, u),
      sql(
        'DELETE FROM so_family_links WHERE digest=? OR guardian=?',
        digest,
        u,
      ),
      audit(u, 'family.join', u),
    ]);
    return { joined: true };
  }
  if (path === 'family/request' && method === 'POST') {
    asUser(c);
    await limit(db, 'approval:' + u, 20, 600);
    const p = id(b.product),
      purpose = choice(b.purpose, ['buy', 'launch']),
      row = await db.first('SELECT price FROM so_catalog WHERE product=?', p),
      child = await db.first(
        'SELECT guardian FROM so_children WHERE user_id=?',
        u,
      );
    if (!child?.guardian || !row) fail(403, 'guardian_or_product_missing');
    const rid = uuid();
    await db.batch([
      sql(
        "INSERT INTO so_approvals VALUES(?,?,?,?,?,?,'pending')",
        rid,
        u,
        p,
        purpose,
        purpose === 'buy' ? row.price : 0,
        now() + 3600,
      ),
      ...event(
        child.guardian,
        'family.requested',
        rid,
        'Farzandingiz ruxsat so‘radi',
      ),
    ]);
    return { id: rid };
  }
  if (path === 'family/decide' && method === 'POST') {
    asUser(c);
    const rid = id(b.id);
    await db.batch([
      guard(
        "EXISTS(SELECT 1 FROM so_approvals a JOIN so_children c ON c.user_id=a.child WHERE a.id=? AND c.guardian=? AND a.state='pending' AND a.expires>unixepoch())",
        rid,
        u,
      ),
      sql(
        'UPDATE so_approvals SET state=? WHERE id=?',
        b.approve === true ? 'approved' : 'denied',
        rid,
      ),
      audit(u, 'family.decide', rid),
    ]);
    return { decided: true };
  }
}
