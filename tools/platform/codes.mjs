import { randomBytes } from 'node:crypto';
import {
  access, adult, asUser, audit, checkAccess, choice, fail, guard, id, limit,
  mac, now, number, secret, sql, uuid,
} from './common.mjs';

const scope = 'keys.manage';
const digest = (config, raw) => mac(secret(config), 'sysone:redeem:v1:' + raw);
const invalid = () => fail(409, 'code_unavailable');

export async function codes(c) {
  const { path, method, db, b, config } = c;
  if (method !== 'POST') return;
  if (path === 'owner/codes/issue') {
    await checkAccess(c, scope);
    const issuer = asUser(c);
    await limit(db, 'issue:' + issuer, 30, 60);
    const product = id(b.product);
    const target = b.target == null ? null : id(b.target);
    const kind = choice(b.kind, ['lifetime', 'gift', 'trial', 'beta', 'percent', 'fixed_uzs']);
    const cap = number(b.cap, 1, target ? 1 : 100000);
    const expires = now() + number(b.hours, 1, 8760) * 3600;
    // Trial and beta values are hours. Discounts never translate into a free grant.
    const value = kind === 'percent' ? number(b.value, 1, 99)
      : kind === 'fixed_uzs' ? number(b.value, 1, 1000000000)
      : ['beta', 'trial'].includes(kind) ? number(b.value, 1, 8760)
      : number(b.value ?? 0, 0, 0);
    const codeId = uuid();
    const raw = randomBytes(16).toString('hex').toUpperCase();
    await db.batch([
      access(c, scope),
      guard('EXISTS(SELECT 1 FROM so_catalog WHERE product=?)', product),
      sql('INSERT INTO so_codes(id,digest,issuer,product,target,kind,value,cap,expires) VALUES(?,?,?,?,?,?,?,?,?)',
        codeId, digest(config, raw), issuer, product, target, kind, value, cap, expires),
      audit(issuer, 'code.issue', codeId),
    ]);
    return { codeId, code: raw.match(/.{4}/g).join('-'), product, kind, value, expires, cap };
  }

  if (path === 'owner/codes/revoke') {
    await checkAccess(c, scope);
    const codeId = id(b.codeId);
    if (b.confirm !== true) fail(400, 'confirmation_required');
    await db.batch([
      access(c, scope),
      guard('EXISTS(SELECT 1 FROM so_codes WHERE id=? AND revoked IS NULL)', codeId),
      sql('UPDATE so_codes SET revoked=unixepoch() WHERE id=?', codeId),
      audit(asUser(c), 'code.revoke', codeId),
    ]);
    return { revoked: true };
  }

  if (path !== 'redeem') return;
  const user = asUser(c);
  await limit(db, 'redeem:user:' + user, 10, 60);
  await limit(db, 'redeem:peer:' + c.peer, 60, 60);
  if (typeof b.code !== 'string' || b.code.length > 80) invalid();
  const raw = b.code.replace(/[ -]/g, '').toUpperCase();
  if (!/^[A-F0-9]{32}$/.test(raw)) invalid();
  const row = await db.first('SELECT id,product,kind,value,expires FROM so_codes WHERE digest=?', digest(config, raw));
  if (!row) invalid();
  const { product, kind, value, expires } = row;
  const offer = kind === 'percent' || kind === 'fixed_uzs';
  // Recheck eligibility under the same write lock as the claim and entitlement.
  // A reservation never consumes capacity. Checkout must revalidate and consume atomically.
  const statements = [
    adult(user),
    guard(`EXISTS(SELECT 1 FROM so_codes k JOIN so_catalog p ON p.product=k.product
      WHERE k.id=? AND k.revoked IS NULL AND k.expires>unixepoch()
      AND (k.target IS NULL OR k.target=?)
      AND (SELECT count(*) FROM so_code_claims WHERE code_id=k.id AND state<>'reserved')<k.cap)`, row.id, user),
    sql('INSERT INTO so_code_claims(code_id,user_id,state) VALUES(?,?,?)',
      row.id, user, offer ? 'reserved' : 'granted'),
  ];
  if (!offer) {
    // Never overwrite an existing license, including a revoked or scheduled grant.
    statements.push(sql(`INSERT INTO entitlements(id,user_id,product_id,ends_at)
      VALUES(?,?,?,CASE WHEN ?>0 THEN datetime('now','+'||?||' hours') ELSE NULL END)`,
      uuid(), user, product, value, value));
  }
  statements.push(audit(user, offer ? 'code.reserve' : 'code.grant', row.id));
  try {
    await db.batch(statements);
  } catch (error) {
    if (/constraint|so_guard|UNIQUE/i.test([error.message, error.cause?.message].join(' '))) invalid();
    throw error;
  }
  return offer
    ? { effect: 'discount', product, kind, value, expires, checkout: false }
    : { effect: 'entitlement', product, kind, hours: value || null };
}
