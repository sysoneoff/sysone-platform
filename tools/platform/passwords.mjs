import * as crypto from 'node:crypto';
import {
  asUser,
  guard,
  sql,
  uuid,
  token,
  hash,
  now,
  limit,
  str,
  fail,
  json,
  cookie,
  eq,
  audit,
} from './common.mjs';
export const passwordAvailable = () => typeof crypto.argon2 === 'function';
function password(value) {
  if (
    typeof value !== 'string' ||
    value.length < 12 ||
    Buffer.byteLength(value) > 256
  )
    fail(400, 'password_length');
  return value;
}
async function derive(value, salt) {
  if (!passwordAvailable()) fail(503, 'password_auth_unavailable');
  return new Promise((resolve, reject) =>
    crypto.argon2(
      'argon2id',
      {
        message: Buffer.from(value),
        nonce: Buffer.from(salt, 'hex'),
        parallelism: 1,
        tagLength: 32,
        memory: 19456,
        passes: 3,
      },
      (err, out) =>
        err ? reject(err) : resolve(Buffer.from(out).toString('hex')),
    ),
  );
}
async function newSession(c, user, statements) {
  const raw = token(),
    sid = uuid(),
    ttl = 43200;
  statements.push(
    sql(
      'INSERT INTO sessions(id,user_id,token_hash,expires_at,device_label) VALUES(?,?,?,?,?)',
      sid,
      user,
      hash(raw),
      new Date((now() + ttl) * 1000).toISOString(),
      c.device,
    ),
  );
  await c.db.batch(statements);
  return json({ authenticated: true }, 200, {
    'set-cookie': cookie(c.request, raw, ttl),
  });
}
export async function passwords(c) {
  const { path, method, db, b } = c;
  if (method !== 'POST') return;
  if (path === 'auth/password') {
    const u = asUser(c);
    await limit(db, 'password-update:' + u, 6, 3600);
    const salt = crypto.randomBytes(16).toString('hex'),
      digest = await derive(password(b.password), salt);
    // Password enrollment and recovery require a recently consumed, independently emailed challenge.
    return newSession(c, u, [
      guard(
        'EXISTS(SELECT 1 FROM so_email_proofs WHERE session=? AND expires>unixepoch())',
        c.user.session,
      ),
      sql(
        'INSERT INTO so_passwords VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET salt=excluded.salt,digest=excluded.digest',
        u,
        salt,
        digest,
      ),
      sql('DELETE FROM sessions WHERE user_id=?', u),
      audit(u, 'password.changed', u),
    ]);
  }
  if (path === 'auth/login') {
    const email = str(b.email, 3, 254).toLowerCase(),
      value = password(b.password);
    await limit(db, 'login:' + email, 12, 600);
    await limit(db, 'login-ip:' + c.peer, 50, 600);
    const row = await db.first(
      'SELECT u.id,p.salt,p.digest FROM users u JOIN so_passwords p ON p.user_id=u.id WHERE lower(u.email)=?',
      email,
    );
    const check = await derive(value, row?.salt || '99'.repeat(16));
    if (!row || !eq(check, row.digest)) fail(401, 'invalid_login');
    return newSession(c, row.id, [
      guard(
        'EXISTS(SELECT 1 FROM so_passwords WHERE user_id=? AND digest=?)',
        row.id,
        row.digest,
      ),
    ]);
  }
  if (path === 'auth/refresh') {
    const u = asUser(c);
    return newSession(c, u, [
      guard(
        "EXISTS(SELECT 1 FROM sessions WHERE id=? AND token_hash=? AND datetime(expires_at)>datetime('now'))",
        c.user.session,
        hash(c.rawToken),
      ),
      sql('DELETE FROM sessions WHERE id=?', c.user.session),
    ]);
  }
}
