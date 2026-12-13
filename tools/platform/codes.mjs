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
  if (method === 'GET' && ['owner/codes', 'redeem/history'].includes(path)) {
    const user = asUser(c);
    const admin = path === 'owner/codes';
    if (admin) await checkAccess(c, scope);
    const offset = number(Number(c.url.searchParams.get('offset') || 0), 0, 1000000);
    const rows = admin
      ? await db.all(`SELECT k.id,k.product,CASE WHEN EXISTS(SELECT 1 FROM so_code_bundle_items i WHERE i.code_id=k.id) THEN 'bundle' ELSE k.kind END AS kind,k.value,k.created,k.expires,k.cap,
          CASE WHEN k.revoked IS NOT NULL THEN 'revoked' WHEN k.expires<=unixepoch() THEN 'expired'
          ELSE 'active' END AS status,
          (SELECT count(*) FROM so_code_claims WHERE code_id=k.id AND state='reserved') AS reserved,
          (SELECT count(*) FROM so_code_claims WHERE code_id=k.id AND state<>'reserved') AS used
          FROM so_codes k ORDER BY k.rowid DESC LIMIT 51 OFFSET ?`, offset)
      : await db.all(`SELECT k.product,CASE WHEN EXISTS(SELECT 1 FROM so_code_bundle_items i WHERE i.code_id=k.id) THEN 'bundle' ELSE k.kind END AS kind,k.value,c.created,
          CASE WHEN c.state<>'reserved' THEN c.state
               WHEN k.revoked IS NOT NULL THEN 'revoked'
               WHEN k.expires<=unixepoch() THEN 'expired'
               ELSE 'reserved' END AS status
          FROM so_code_claims c JOIN so_codes k ON k.id=c.code_id
          WHERE c.user_id=? ORDER BY c.created DESC,c.rowid DESC LIMIT 51 OFFSET ?`, user, offset);
    return { items: rows.slice(0, 50), next: rows.length > 50 ? offset + 50 : null };
  }
  if (method !== 'POST') return;
  if (path === 'owner/codes/issue') {
    await checkAccess(c, scope);
    const issuer = asUser(c);
    const count = number(b.count ?? 1, 1, 20);
    if (count > 1 && b.confirm !== true) fail(400, 'confirmation_required');
    if (count > 1 && b.cap !== 1) fail(400, 'single_use_required');
    await limit(db, 'issue:' + issuer, 30, 60, count);
    const kind = choice(b.kind, ['lifetime', 'gift', 'trial', 'beta', 'percent', 'fixed_uzs', 'bundle']);
    const products = kind === 'bundle' ? b.products : [b.product];
    if (!Array.isArray(products) || products.length < 1 || products.length > (kind === 'bundle' ? 10 : 1) ||
        (kind === 'bundle' && products.length < 2)) fail(400, 'invalid_bundle');
    const normalized = products.map(id);
    if (new Set(normalized).size !== normalized.length) fail(400, 'duplicate_bundle_product');
    const product = normalized[0];
    const target = b.target == null ? null : id(b.target);
    const cap = number(b.cap, 1, target ? 1 : 100000);
    const expires = now() + number(b.hours, 1, 8760) * 3600;
    // Trial and beta values are hours. Discounts never translate into a free grant.
    const value = kind === 'percent' ? number(b.value, 1, 99)
      : kind === 'fixed_uzs' ? number(b.value, 1, 1000000000)
      : ['beta', 'trial'].includes(kind) ? number(b.value, 1, 8760)
      : number(b.value ?? 0, 0, 0);
    const issued = Array.from({ length: count }, () => ({
      codeId: uuid(), raw: randomBytes(16).toString('hex').toUpperCase(),
    }));
    await db.batch([
      access(c, scope),
      ...normalized.map(item => guard('EXISTS(SELECT 1 FROM so_catalog WHERE product=?)', item)),
      ...issued.flatMap(({ codeId, raw }) => [
        sql('INSERT INTO so_codes(id,digest,issuer,product,target,kind,value,cap,expires) VALUES(?,?,?,?,?,?,?,?,?)',
          codeId, digest(config, raw), issuer, product, target, kind === 'bundle' ? 'gift' : kind, value, cap, expires),
        ...(kind === 'bundle' ? normalized.map((item, position) =>
          sql('INSERT INTO so_code_bundle_items(code_id,product,position) VALUES(?,?,?)', codeId, item, position)) : []),
        audit(issuer, 'code.issue', codeId),
      ]),
    ]);
    const items = issued.map(({ codeId, raw }) => ({ codeId, code: raw.match(/.{4}/g).join('-') }));
    const details = { product, ...(kind === 'bundle' ? { products: normalized } : {}), kind, value, expires, cap };
    return count === 1 ? { ...items[0], ...details } : { items, ...details };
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
  const row = await db.first(`SELECT id,product,
    CASE WHEN EXISTS(SELECT 1 FROM so_code_bundle_items i WHERE i.code_id=so_codes.id) THEN 'bundle' ELSE kind END AS kind,
    value,expires FROM so_codes WHERE digest=?`, digest(config, raw));
  if (!row) invalid();
  const { product, kind, value, expires } = row;
  const bundle = kind === 'bundle'
    ? await db.all('SELECT product FROM so_code_bundle_items WHERE code_id=? ORDER BY position', row.id)
    : [];
  if (kind === 'bundle' && (bundle.length < 2 || bundle.length > 10)) invalid();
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
    if (kind === 'bundle') {
      statements.push(guard(`EXISTS(SELECT 1 FROM so_code_bundle_items i WHERE i.code_id=?
        AND NOT EXISTS(SELECT 1 FROM entitlements e WHERE e.user_id=? AND e.product_id=i.product))`, row.id, user));
      for (const item of bundle) statements.push(sql(`INSERT INTO entitlements(id,user_id,product_id,ends_at)
        SELECT ?,?,?,NULL WHERE NOT EXISTS(SELECT 1 FROM entitlements WHERE user_id=? AND product_id=?)`,
        uuid(), user, item.product, user, item.product));
    } else {
      // Never overwrite an existing license, including a revoked or scheduled grant.
      statements.push(sql(`INSERT INTO entitlements(id,user_id,product_id,ends_at)
        VALUES(?,?,?,CASE WHEN ?>0 THEN datetime('now','+'||?||' hours') ELSE NULL END)`,
        uuid(), user, product, value, value));
    }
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
    : { effect: 'entitlement', product, ...(kind === 'bundle' ? { products: bundle.map(x => x.product) } : {}),
      kind, hours: value || null };
}
