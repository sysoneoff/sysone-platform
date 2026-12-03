import {
  asUser,
  guard,
  owned,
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
  secret,
  seal,
  open,
} from './common.mjs';
import { idempotent } from './commerce.mjs';
const quota =
  'COALESCE((SELECT bytes FROM so_quota WHERE user_id=?),0)+COALESCE((SELECT SUM(p.extra_bytes) FROM so_memberships m JOIN so_plans p ON p.id=m.plan AND p.rev=m.rev WHERE m.user_id=? AND m.ends>unixepoch()),0)';
export async function storage(c) {
  const { db, method, path, b, url } = c,
    u = c.user?.id;
  if (path === 'cloud' && method === 'GET') {
    asUser(c);
    return {
      usage: await db.first(
        'SELECT (' +
          quota +
          ') AS quota,COALESCE((SELECT SUM(size) FROM so_saves WHERE user_id=?),0) AS used',
        u,
        u,
        u,
      ),
      items: await db.all(
        'SELECT id,product,slot,base,conflict,digest,size,created FROM so_saves WHERE user_id=? ORDER BY rowid DESC LIMIT 200',
        u,
      ),
    };
  }
  if (path === 'cloud/commit' && method === 'POST') {
    asUser(c);
    const p = id(b.product),
      slot = id(b.slot),
      base = b.base ? id(b.base) : null,
      request = key(b.key),
      sid = uuid(),
      value = str(b.data, 1, 360000);
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value)) fail(400, 'invalid_data');
    const data = Buffer.from(value, 'base64'),
      size = number(data.length, 1, 262144),
      digest = hash(data);
    if (value !== data.toString('base64') || digest !== b.digest)
      fail(400, 'checksum_mismatch');
    const cipher = seal(
      secret({ factorKey: c.config.cloudKey }),
      data,
      ['save', u, p, sid].join(':'),
    );
    return idempotent(
      () =>
        db.first(
          'SELECT id,product,slot,base,conflict,digest FROM so_saves WHERE user_id=? AND request=?',
          u,
          request,
        ),
      () =>
        db.batch([
          owned(u, p),
          guard(
            'EXISTS(SELECT 1 FROM so_preferences WHERE user_id=? AND cloud=1)',
            u,
          ),
          guard(
            '? IS NULL OR EXISTS(SELECT 1 FROM so_saves WHERE id=? AND user_id=? AND product=? AND slot=?)',
            base,
            base,
            u,
            p,
            slot,
          ),
          guard(
            'COALESCE((SELECT SUM(size) FROM so_saves WHERE user_id=?),0)+?<=(' +
              quota +
              ')',
            u,
            size,
            u,
            u,
          ),
          sql(
            'INSERT INTO so_saves(id,user_id,product,slot,base,conflict,digest,size,payload,request) VALUES(?,?,?,?,?,(SELECT id FROM so_saves WHERE user_id=? AND product=? AND slot=? AND conflict=0 ORDER BY rowid DESC LIMIT 1) IS NOT ?,?,?,?,?)',
            sid,
            u,
            p,
            slot,
            base,
            u,
            p,
            slot,
            base,
            digest,
            size,
            cipher,
            request,
          ),
          ...event(u, 'save.committed', sid, 'Bulut nusxasi saqlandi'),
        ]),
      (r) =>
        r.product === p &&
        r.slot === slot &&
        r.base === base &&
        r.digest === digest,
    );
  }
  if (/^cloud\/[\w-]+$/.test(path) && method === 'GET') {
    asUser(c);
    const sid = id(path.slice(6)),
      r = await db.first(
        'SELECT * FROM so_saves WHERE id=? AND user_id=?',
        sid,
        u,
      );
    if (!r) fail(404, 'save_missing');
    const data = open(
      secret({ factorKey: c.config.cloudKey }),
      r.payload,
      ['save', u, r.product, sid].join(':'),
    );
    if (hash(data) !== r.digest) fail(503, 'integrity_error');
    return {
      id: sid,
      slot: r.slot,
      product: r.product,
      data: data.toString('base64'),
      digest: r.digest,
    };
  }
  if (path === 'guides' && method === 'GET') {
    const locale = choice(url.searchParams.get('locale') || 'uz', [
      'uz',
      'uz-Cyrl',
      'ru',
      'en',
    ]);
    const rows = await db.all(
      "SELECT e.key,e.locale,e.value_json,e.version FROM content_entries e WHERE e.key LIKE 'guide.%' AND e.locale=? AND e.published=1 AND e.version=(SELECT MAX(version) FROM content_entries x WHERE x.key=e.key AND x.locale=e.locale AND x.published=1)",
      locale,
    );
    return {
      items: rows.map((x) => ({
        id: x.key,
        revision: x.version,
        ...JSON.parse(x.value_json),
      })),
    };
  }
  if (path === 'owner/guide' && method === 'POST') {
    await checkAccess(c, 'support.manage');
    const name = 'guide.' + id(b.id),
      locale = choice(b.locale, ['uz', 'uz-Cyrl', 'ru', 'en']),
      rev = number(b.base, 0, 10000000) + 1;
    await db.batch([
      access(c, 'support.manage'),
      guard(
        'COALESCE((SELECT MAX(version) FROM content_entries WHERE key=? AND locale=?),0)=?',
        name,
        locale,
        rev - 1,
      ),
      sql(
        'INSERT INTO content_entries(id,key,locale,value_json,version,published,updated_by) VALUES(?,?,?,?,?,?,?)',
        uuid(),
        name,
        locale,
        JSON.stringify({
          title: str(b.title, 1, 160),
          body: str(b.body, 1, 10000),
        }),
        rev,
        b.publish === true ? 1 : 0,
        u,
      ),
      audit(u, 'guide.write', name),
    ]);
    return { revision: rev };
  }
  if (path === 'tickets') {
    asUser(c);
    if (method === 'POST') {
      const sid = uuid();
      await db.batch([
        sql(
          "INSERT INTO support_tickets(id,user_id,category,subject) VALUES(?,?,'platform',?)",
          sid,
          u,
          str(b.subject, 2, 180),
        ),
        sql(
          'INSERT INTO support_messages(id,ticket_id,author_user_id,body) VALUES(?,?,?,?)',
          uuid(),
          sid,
          u,
          str(b.body, 1, 5000),
        ),
        ...event(u, 'ticket.opened', sid, 'Murojaat qabul qilindi'),
      ]);
      return { id: sid };
    }
    return {
      items: await db.all(
        'SELECT id,subject,status,updated_at FROM support_tickets WHERE user_id=? ORDER BY updated_at DESC LIMIT 100',
        u,
      ),
    };
  }
  if (path === 'owner/tickets' && method === 'GET') {
    await checkAccess(c, 'support.manage');
    return {
      items: await db.all(
        'SELECT id,subject,status,updated_at FROM support_tickets ORDER BY updated_at DESC LIMIT 100',
      ),
    };
  }
  const ticket = /^(owner\/)?tickets\/([\w-]+)$/.exec(path);
  if (ticket) {
    asUser(c);
    const tid = id(ticket[2]),
      admin = !!ticket[1];
    if (admin) await checkAccess(c, 'support.manage');
    const t = await db.first(
      'SELECT id,user_id,subject,status FROM support_tickets WHERE id=?' +
        (admin ? '' : ' AND user_id=?'),
      ...(admin ? [tid] : [tid, u]),
    );
    if (!t) fail(404, 'ticket_missing');
    if (method === 'POST') {
      const state = b.status ? choice(b.status, ['OPEN', 'CLOSED']) : t.status,
        ops = [
          admin
            ? access(c, 'support.manage')
            : guard(
                'EXISTS(SELECT 1 FROM support_tickets WHERE id=? AND user_id=?)',
                tid,
                u,
              ),
        ];
      if (b.body)
        ops.push(
          sql(
            'INSERT INTO support_messages(id,ticket_id,author_user_id,author_type,body) VALUES(?,?,?,?,?)',
            uuid(),
            tid,
            u,
            admin ? 'STAFF' : 'USER',
            str(b.body, 1, 5000),
          ),
        );
      else if (!b.status) fail(400, 'message_required');
      ops.push(
        sql(
          'UPDATE support_tickets SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?',
          state,
          tid,
        ),
      );
      if (admin)
        ops.push(
          audit(u, 'ticket.reply', tid),
          ...event(
            t.user_id,
            'ticket.updated',
            uuid(),
            'Murojaatingizga javob bor',
          ),
        );
      await db.batch(ops);
      t.status = state;
    }
    return {
      ...t,
      items: await db.all(
        'SELECT author_type,body,created_at FROM support_messages WHERE ticket_id=? ORDER BY rowid',
        tid,
      ),
    };
  }
}
