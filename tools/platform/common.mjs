import {
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  createCipheriv,
  createDecipheriv,
  timingSafeEqual,
} from 'node:crypto';
export const uuid = randomUUID;
export const token = () => randomBytes(24).toString('base64url');
export const hash = (x) => createHash('sha256').update(x).digest('hex');
export const mac = (key, value) =>
  createHmac('sha256', key).update(value).digest('hex');
export const now = () => Math.floor(Date.now() / 1000);
export function fail(status, code) {
  throw Object.assign(new Error(code), { status, code });
}
export function str(x, min = 1, max = 256) {
  if (typeof x !== 'string' || x.trim().length < min || x.trim().length > max)
    fail(400, 'invalid_text');
  return x.trim();
}
export function id(x) {
  if (typeof x !== 'string' || !/^[a-zA-Z0-9][\w-]{0,95}$/.test(x))
    fail(400, 'invalid_id');
  return x;
}
export function number(x, min, max) {
  if (!Number.isSafeInteger(x) || x < min || x > max)
    fail(400, 'invalid_number');
  return x;
}
export function choice(x, values) {
  if (!values.includes(x)) fail(400, 'invalid_option');
  return x;
}
export function key(x) {
  if (typeof x !== 'string' || !/^[-A-Za-z0-9_]{16,96}$/.test(x))
    fail(400, 'request_key_required');
  return x;
}
export function eq(a, b) {
  const x = Buffer.from(String(a)),
    y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}
export function secret(config) {
  if (!config.factorKey || !/^[a-f0-9]{64}$/i.test(config.factorKey))
    fail(503, 'key_unavailable');
  return Buffer.from(config.factorKey, 'hex');
}
export function seal(key, data, context) {
  const iv = randomBytes(12),
    cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(context));
  const content = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), content]).toString('base64');
}
export function open(key, encoded, context) {
  const raw = Buffer.from(encoded, 'base64'),
    decipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12));
  decipher.setAAD(Buffer.from(context));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]);
}
export function totp(seed, step) {
  const time = Buffer.alloc(8);
  time.writeBigUInt64BE(BigInt(step));
  const b = createHmac('sha1', seed).update(time).digest(),
    off = b[19] & 15;
  return ((b.readUInt32BE(off) & 0x7fffffff) % 1000000)
    .toString()
    .padStart(6, '0');
}
export const scopes = [
  'catalog.write',
  'catalog.publish',
  'finance.manage',
  'keys.manage',
  'support.manage',
  'design.publish',
  'family.help',
  'platform.audit',
];
export const sql = (s, ...args) => [s, ...args];
export const guard = (where, ...args) =>
  sql(
    'INSERT INTO so_guard(ok) SELECT 0 WHERE NOT COALESCE((' + where + '),0)',
    ...args,
  );
export const audit = (u, action, subject) =>
  sql(
    'INSERT INTO so_ops(id,actor,action,subject) VALUES(?,?,?,?)',
    uuid(),
    u,
    action,
    subject,
  );
export const active =
  "e.status='ACTIVE' AND datetime(e.starts_at)<=datetime('now') AND (e.ends_at IS NULL OR datetime(e.ends_at)>datetime('now'))";
export const owned = (u, p) =>
  guard(
    'EXISTS(SELECT 1 FROM entitlements e WHERE e.user_id=? AND e.product_id=? AND ' +
      active +
      ')',
    u,
    p,
  );
export const adult = (u) =>
  guard('NOT EXISTS(SELECT 1 FROM so_children WHERE user_id=?)', u);
export function family(u, p, purpose, amount) {
  return guard(
    "NOT EXISTS(SELECT 1 FROM so_children WHERE user_id=?) OR EXISTS(SELECT 1 FROM so_approvals WHERE child=? AND product=? AND purpose=? AND amount=? AND state='approved' AND expires>unixepoch())",
    u,
    u,
    p,
    purpose,
    amount,
  );
}
export function event(user, kind, ref, title) {
  const eventId = hash(JSON.stringify([user, kind, ref]));
  return [
    sql(
      'INSERT OR IGNORE INTO so_events(id,user_id,kind,ref) VALUES(?,?,?,?)',
      eventId,
      user,
      kind,
      ref,
    ),
    sql(
      'INSERT OR IGNORE INTO notifications(id,user_id,type,title) VALUES(?,?,?,?)',
      eventId,
      user,
      kind,
      title,
    ),
  ];
}
export function asUser(ctx) {
  if (!ctx.user) fail(401, 'login_required');
  return ctx.user.id;
}
export function access(ctx, scope) {
  const u = asUser(ctx);
  if(scope!=='owner'&&!scopes.includes(scope))fail(403,'scope_or_mfa_required');
  const owner = "EXISTS(SELECT 1 FROM users WHERE id=? AND role='OWNER')";
  const granted = 'EXISTS(SELECT 1 FROM so_grants WHERE user_id=? AND scope=?)';
  const mfa =
    "EXISTS(SELECT 1 FROM so_stepups t JOIN sessions s ON s.id=t.session_id WHERE s.user_id=? AND s.id=? AND datetime(s.expires_at)>datetime('now') AND t.until_time>unixepoch() AND NOT EXISTS(SELECT 1 FROM so_children c WHERE c.user_id=s.user_id))";
  if (scope === 'owner')
    return guard(owner + ' AND ' + mfa, u, u, ctx.user.session);
  // A delegated catalog administrator uses their own valid login session.
  // Owner accounts must always pass step-up, even for catalog operations.
  if (scope === 'catalog.write') {
    const login = "EXISTS(SELECT 1 FROM sessions s JOIN users a ON a.id=s.user_id WHERE s.user_id=? AND s.id=? AND a.role<>'OWNER' AND datetime(s.expires_at)>datetime('now') AND NOT EXISTS(SELECT 1 FROM so_children c WHERE c.user_id=a.id))";
    return guard('(' + owner + ' AND ' + mfa + ') OR (' + granted + ' AND ' + login + ')',
      u, u, ctx.user.session, u, scope, u, ctx.user.session);
  }
  const designDelegate =
    scope === 'design.publish' && u === ctx.config?.ownerId ? 1 : 0;
  return guard(
    '(' + owner + ' OR ' + granted + ' OR ?=1) AND ' + mfa,
    u,
    u,
    scope,
    designDelegate,
    u,
    ctx.user.session,
  );
}
export async function checkAccess(ctx, scope) {
  try {
    await ctx.db.batch([access(ctx, scope)]);
  } catch {
    fail(403, 'scope_or_mfa_required');
  }
}
export async function limit(db, bucket, count, ttl, units = 1) {
  number(units, 1, count);
  const k = hash(bucket);
  const row = await db.first(
    'INSERT INTO so_limits(bucket,hits,expires) VALUES(?,?,?) ON CONFLICT(bucket) DO UPDATE SET hits=CASE WHEN expires<=unixepoch() THEN excluded.hits ELSE hits+excluded.hits END,expires=CASE WHEN expires<=unixepoch() THEN excluded.expires ELSE expires END RETURNING hits',
    k,
    units,
    now() + ttl,
  );
  if (row.hits > count) fail(429, 'try_later');
}
export async function session(db, raw) {
  if (!raw || raw.length > 160) return null;
  return db.first(
    "SELECT u.id,u.name,u.email,u.role,u.locale,s.id AS session FROM sessions s JOIN users u ON s.user_id=u.id WHERE s.token_hash=? AND datetime(s.expires_at)>datetime('now')",
    hash(raw),
  );
}
export const reqToken = (r) => {
  const matches=(r.headers.get('cookie')||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith('sysone_session='));
  return matches.length===1?matches[0].slice(15):undefined;
};
export async function readBody(request, max = 65536) {
  const reader = request.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  let n = 0;
  const parts = [];
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      n += value.length;
      if (n > max) {
        await reader.cancel();
        fail(413, 'body_too_large');
      }
      parts.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(parts);
}
export const json = (body, status = 200, headers = {}) =>
  Response.json(body, {
    status,
    headers: {
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      ...headers,
    },
  });
export function cookie(req, value, age) {
  return (
    'sysone_session=' +
    value +
    '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' +
    age +
    (new URL(req.url).protocol === 'https:' ? '; Secure' : '')
  );
}
export const d1Adapter = (binding) => ({
  first: (q, ...p) =>
    binding
      .prepare(q)
      .bind(...p)
      .first(),
  all: async (q, ...p) =>
    (
      await binding
        .prepare(q)
        .bind(...p)
        .all()
    ).results,
  batch: (s) =>
    binding.batch(s.map(([q, ...p]) => binding.prepare(q).bind(...p))),
});
