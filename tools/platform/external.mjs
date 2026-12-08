import { externalFrame } from './external-frame.mjs';
import { asUser, id, fail, hash, eq, str, token, now, owned, family, guard, sql, limit, mac, secret } from './common.mjs';

export function externalSpec(value, origin) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(400, 'invalid_external');
  let url;
  try { url = new URL(str(value.url, 8, 2048)); } catch { fail(400, 'invalid_external_url'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.port || url.origin === origin || !url.hostname.includes('.') || /^\d/.test(url.hostname) || /\.(local|localhost|internal|test|invalid)$/.test(url.hostname)) fail(400, 'invalid_external_url');
  if (typeof value.keyHash !== 'string' || !/^[a-f0-9]{64}$/.test(value.keyHash)) fail(400, 'invalid_external_key');
  return { url: url.href, keyHash: value.keyHash };
}

export async function external(c) {
  const { path, method, db, b } = c;
  if (path === 'external/frame' || path === 'external/status') return externalFrame(c);
  if (!['external/issue', 'external/redeem'].includes(path)) return;
  if (method !== 'POST') fail(405, 'method_not_allowed');
  const p = id(b.product);
  if (path === 'external/issue') {
    const user = asUser(c);
    await limit(db, 'external-issue:' + user, 30, 60);
    const row = await db.first('SELECT x.* FROM so_external_products x JOIN so_catalog e ON e.product=x.product AND e.revision=x.revision WHERE x.product=?', p);
    if (!row) fail(404, 'external_unavailable');
    const ticket = token();
    await db.batch([
      owned(user, p), family(user, p, 'launch', 0),
      guard("EXISTS(SELECT 1 FROM sessions WHERE id=? AND user_id=? AND datetime(expires_at)>datetime('now'))", c.user.session, user),
      guard('EXISTS(SELECT 1 FROM so_catalog WHERE product=? AND revision=?)', p, row.revision),
      sql('DELETE FROM so_external_tickets WHERE expires<=unixepoch()'),
      sql('INSERT INTO so_external_tickets VALUES(?,?,?,?,?)', hash(ticket), c.user.session, p, row.revision, now()+60),
    ]);
    return { product:p, url:row.launch_url, ticket, expiresIn:60, transport:'form-post' };
  }
  await limit(db, 'external-redeem:' + c.peer, 60, 60);
  const key = str(b.key, 64, 64), ticket = hash(str(b.ticket, 20, 90));
  if (!/^[a-f0-9]{64}$/.test(key)) fail(403, 'invalid_external_grant');
  const row = await db.first("SELECT t.*,s.user_id,x.key_hash FROM so_external_tickets t JOIN sessions s ON s.id=t.session JOIN so_external_products x ON x.product=t.product AND x.revision=t.revision JOIN so_catalog e ON e.product=t.product AND e.revision=t.revision WHERE t.digest=? AND t.product=? AND t.expires>unixepoch() AND datetime(s.expires_at)>datetime('now')", ticket, p);
  if (!row || !eq(hash(key), row.key_hash)) fail(403, 'invalid_external_grant');
  // Use the platform secret only to derive a product-scoped stable pseudonym, never expose the account identifier.
  const subject = mac(secret(c.config), JSON.stringify(['external-subject', p, row.user_id]));
  await db.batch([
    owned(row.user_id, p), family(row.user_id, p, 'launch', 0),
    guard("EXISTS(SELECT 1 FROM so_external_tickets t JOIN sessions s ON s.id=t.session JOIN so_catalog e ON e.product=t.product AND e.revision=t.revision WHERE t.digest=? AND t.product=? AND t.revision=? AND t.expires>unixepoch() AND datetime(s.expires_at)>datetime('now'))", ticket, p, row.revision),
    sql('DELETE FROM so_external_tickets WHERE digest=?', ticket),
  ]);
  return { product:p, subject, revision:row.revision };
}
