import {
  active,
  asUser,
  access,
  checkAccess,
  family,
  adult,
  guard,
  event,
  audit,
  str,
  number,
  id,
  key,
  token,
  uuid,
  mac,
  secret,
  now,
  fail,
  sql,
  limit,
  choice,
} from './common.mjs';
import {androidPaidReady} from './android-distribution.mjs';
import {paidDistributionReady} from './catalog.mjs';
export function charge(user, amount, kind, ref) {
  // Derive allocation inside the same write transaction as the order.
  const bonus = 'MIN(?,COALESCE(SUM(bonus_sb),0))';
  return sql(
    'INSERT INTO so_ledger(id,user_id,real_sb,bonus_sb,kind,ref) SELECT ?,?,-(?-' +
      bonus +
      '),-' +
      bonus +
      ',?,? FROM so_ledger WHERE user_id=? HAVING ?>0',
    uuid(),
    user,
    amount,
    amount,
    amount,
    kind,
    ref,
    user,
    amount,
  );
}
export async function idempotent(find, write, match) {
  const existing = await find();
  if (existing) {
    if (!match(existing)) fail(409, 'key_conflict');
    return existing;
  }
  try {
    await write();
  } catch (err) {
    const won = await find();
    if (!won) throw err;
    if (!match(won)) fail(409, 'key_conflict');
    return won;
  }
  return find();
}
export async function commerce(c) {
  const { path, method, db, b } = c,
    u = c.user?.id;
  if (path === 'catalog' && method === 'GET')
    return {
      items: await db.all(
        `SELECT product,revision,name,about,kind,price,created,(SELECT amount FROM so_prices_uzs z WHERE z.product=so_catalog.product AND z.revision=so_catalog.revision) AS priceUzs,(SELECT media_json FROM so_product_media m WHERE m.product=so_catalog.product AND m.revision=so_catalog.revision) AS media_json,package_digest IS NOT NULL AS installable,CASE WHEN EXISTS(SELECT 1 FROM so_external_products x WHERE x.product=so_catalog.product AND x.revision=so_catalog.revision) THEN 'external/web' ELSE (SELECT k.runtime FROM so_packages k WHERE k.digest=so_catalog.package_digest) END AS runtime FROM so_catalog WHERE NOT EXISTS(SELECT 1 FROM so_packages a WHERE a.digest=so_catalog.package_digest AND a.runtime='android.apk/1') ORDER BY name COLLATE NOCASE`,
      ),
    };
  if (path === 'library' && method === 'GET') {
    asUser(c);
    return {
      items: await db.all(
        `SELECT e.product_id AS product,COALESCE(c.name,p.name) AS name,e.starts_at,c.revision,c.price,c.about,COALESCE(c.kind,p.kind) AS kind,(SELECT media_json FROM so_product_media m WHERE m.product=c.product AND m.revision=c.revision) AS media_json,c.package_digest IS NOT NULL AS installable,c.package_digest AS packageDigest,(SELECT k.version FROM so_packages k WHERE k.digest=c.package_digest) AS packageVersion,CASE WHEN EXISTS(SELECT 1 FROM so_external_products x WHERE x.product=c.product AND x.revision=c.revision) THEN 'external/web' ELSE (SELECT k.runtime FROM so_packages k WHERE k.digest=c.package_digest) END AS runtime FROM entitlements e JOIN products p ON p.id=e.product_id LEFT JOIN so_catalog c ON c.product=p.id WHERE e.user_id=? AND ${active} AND NOT EXISTS(SELECT 1 FROM so_packages a WHERE a.digest=c.package_digest AND a.runtime='android.apk/1') ORDER BY e.starts_at DESC`,
        u,
      ),
    };
  }
  if (path === 'wishlist') {
    asUser(c);
    if (method === 'POST') {
      const p = id(b.product);
      await db.batch([
        guard('EXISTS(SELECT 1 FROM so_catalog WHERE product=?)', p),
        b.saved === true
          ? sql(
              'INSERT OR IGNORE INTO wishlists(user_id,product_id) VALUES(?,?)',
              u,
              p,
            )
          : sql('DELETE FROM wishlists WHERE user_id=? AND product_id=?', u, p),
      ]);
    }
    return {
      items: await db.all(
        'SELECT c.product,c.name FROM wishlists w JOIN so_catalog c ON c.product=w.product_id WHERE w.user_id=?',
        u,
      ),
    };
  }
  if (path === 'wallet' && method === 'GET') {
    asUser(c);
    const balance = await db.first(
      'SELECT COALESCE(SUM(real_sb),0) AS paid,COALESCE(SUM(bonus_sb),0) AS bonus FROM so_ledger WHERE user_id=?',
      u,
    );
    return {
      ...balance,
      items: await db.all(
        'SELECT real_sb,bonus_sb,kind,ref,created FROM so_ledger WHERE user_id=? ORDER BY rowid DESC LIMIT 100',
        u,
      ),
      topup: ['sandbox','live'].includes(c.config.click?.mode),
      offers: ['sandbox','live'].includes(c.config.click?.mode)
        ? await db.all(
            'SELECT id,uzs,sb FROM so_topup_offers WHERE enabled=1 ORDER BY uzs',
          )
        : [],
    };
  }
  if (path === 'orders' && method === 'GET') {
    asUser(c);
    return {
      items: await db.all(
        'SELECT o.id,o.status,r.product,r.price,o.created_at FROM orders o JOIN so_receipts r ON r.order_id=o.id WHERE o.user_id=? ORDER BY o.rowid DESC LIMIT 100',
        u,
      ),
    };
  }
  if (path === 'purchases' && method === 'POST') {
    asUser(c);
    const p = id(b.product),
      rev = number(b.revision, 1, 2147483647),
      request = key(b.key),
      order = uuid();
    const find = () =>
      db.first(
        'SELECT order_id,product,price,revision FROM so_receipts WHERE user_id=? AND request=?',
        u,
        request,
      );
    return idempotent(
      find,
      async () => {
        const quote = await db.first(
          'SELECT c.price,c.package_digest,k.runtime FROM so_catalog c LEFT JOIN so_packages k ON k.digest=c.package_digest WHERE c.product=? AND c.revision=?',
          p,
          rev,
        );
        if (!quote) fail(409, 'quote_changed');
        const price = quote.price;
        if (price > 0 && c.config.freeClaimsOnly) fail(403, 'product_key_required');
        if(quote.runtime==='android.apk/1'){if(!c.config.androidDistribution)fail(503,'android_distribution_disabled');if(price>0)await androidPaidReady(db,c.config,p,quote.package_digest,price);}
        if(price>0&&quote.runtime==='windows.exe/1')await paidDistributionReady(db,c.config,p,quote.package_digest,price);
        await db.batch([
          guard(
            'EXISTS(SELECT 1 FROM so_catalog WHERE product=? AND revision=? AND price=? AND package_digest IS ?)',
            p,
            rev,
            price,
            quote.package_digest,
          ),
          guard(
            'NOT EXISTS(SELECT 1 FROM entitlements e WHERE e.user_id=? AND e.product_id=? AND ' +
              active +
              ')',
            u,
            p,
          ),
          family(u, p, 'buy', price),
          sql(
            "INSERT INTO orders(id,user_id,status,subtotal_minor,total_minor,currency,payment_provider,paid_at) VALUES(?,?,'COMPLETED',?,?,?,'sysone',CURRENT_TIMESTAMP)",
            order,
            u,
            price,
            price,
            c.config.freeClaimsOnly ? 'UZS' : 'SB',
          ),
          sql(
            'INSERT INTO order_items(id,order_id,product_id,unit_price_minor) VALUES(?,?,?,?)',
            uuid(),
            order,
            p,
            price,
          ),
          sql(
            'INSERT INTO so_receipts VALUES(?,?,?,?,?,?)',
            u,
            request,
            order,
            p,
            rev,
            price,
          ),
          charge(u, price, 'purchase', order),
          sql(
            "INSERT INTO entitlements(id,user_id,product_id,order_id) VALUES(?,?,?,?) ON CONFLICT(user_id,product_id) DO UPDATE SET order_id=excluded.order_id,status='ACTIVE',starts_at=CURRENT_TIMESTAMP,ends_at=NULL",
            uuid(),
            u,
            p,
            order,
          ),
          sql(
            "UPDATE so_approvals SET state='spent' WHERE child=? AND product=? AND purpose='buy' AND state='approved' AND amount=?",
            u,
            p,
            price,
          ),
          ...event(
            u,
            'product.acquired',
            order,
            'Mahsulot kutubxonangizga qo‘shildi',
          ),
        ]);
      },
      (row) => row.product === p && row.revision === rev,
    );
  }
  if (path === 'owner/refund' && method === 'POST') {
    await checkAccess(c, 'finance.manage');
    const order = id(b.order),
      reason = str(b.reason, 3, 400);
    const r = await db.first(
      'SELECT * FROM so_receipts WHERE order_id=?',
      order,
    );
    if (!r) fail(404, 'order_missing');
    const find = () =>
      db.first(
        'SELECT order_id,reason FROM so_refunds WHERE order_id=?',
        order,
      );
    return idempotent(
      find,
      () =>
        db.batch([
          access(c, 'finance.manage'),
          sql(
            'INSERT INTO so_refunds VALUES(?,?,?,CURRENT_TIMESTAMP)',
            order,
            u,
            reason,
          ),
          sql(
            "INSERT INTO so_ledger(id,user_id,real_sb,bonus_sb,kind,ref) SELECT ?,user_id,-real_sb,-bonus_sb,'refund',ref FROM so_ledger WHERE kind='purchase' AND ref=?",
            uuid(),
            order,
          ),
          sql("UPDATE orders SET status='REFUNDED' WHERE id=?", order),
          sql(
            "UPDATE entitlements SET status='REVOKED' WHERE user_id=? AND order_id=?",
            r.user_id,
            order,
          ),
          audit(u, 'order.refund', order),
          ...event(r.user_id, 'order.refunded', order, 'Xarid qaytarildi'),
        ]),
      (row) => row.reason === reason,
    );
  }
  if (path === 'owner/promo' && method === 'POST') {
    await checkAccess(c, 'finance.manage');
    const code = token(),
      digest = mac(secret(c.config), 'promo:' + code),
      amount = number(b.amount, 1, 1000000),
      cap = number(b.cap, 1, 1000000),
      ttl = number(b.hours, 1, 8760) * 3600;
    await db.batch([
      access(c, 'finance.manage'),
      sql(
        'INSERT INTO so_promos(digest,amount,cap,expires,target,issuer) VALUES(?,?,?,?,?,?)',
        digest,
        amount,
        cap,
        now() + ttl,
        b.target ? id(b.target) : null,
        u,
      ),
      audit(u, 'promo.issue', digest),
    ]);
    return { code, amount, cap };
  }
  if (path === 'promos/redeem' && method === 'POST') {
    asUser(c);
    await limit(db, 'redeem:' + u, 15, 300);
    const digest = mac(secret(c.config), 'promo:' + str(b.code, 10, 128));
    const claim = uuid();
    return idempotent(
      () =>
        db.first(
          'SELECT id FROM so_redemptions WHERE digest=? AND user_id=?',
          digest,
          u,
        ),
      () =>
        db.batch([
          adult(u),
          guard(
            'EXISTS(SELECT 1 FROM so_promos WHERE digest=? AND used<cap AND expires>unixepoch() AND (target IS NULL OR target=?))',
            digest,
            u,
          ),
          sql('INSERT INTO so_redemptions VALUES(?,?,?)', digest, u, claim),
          sql('UPDATE so_promos SET used=used+1 WHERE digest=?', digest),
          sql(
            "INSERT INTO so_ledger(id,user_id,real_sb,bonus_sb,kind,ref) SELECT ?,?,0,amount,'promo',? FROM so_promos WHERE digest=?",
            uuid(),
            u,
            claim,
            digest,
          ),
          ...event(u, 'promo.redeemed', claim, 'Bonus SB qo‘shildi'),
        ]),
      () => true,
    );
  }
  if (path === 'plans' && method === 'GET') {
    return {
      items: await db.all(
        'SELECT p.* FROM so_plans p WHERE live=1 AND rev=(SELECT MAX(rev) FROM so_plans x WHERE x.id=p.id) ORDER BY name',
      ),
    };
  }
  if (path === 'memberships' && method === 'GET') {
    asUser(c);
    return {
      items: await db.all(
        'SELECT s.id,p.name,s.start,s.ends,s.renew,s.ends>unixepoch() AS active FROM so_memberships s JOIN so_plans p ON p.id=s.plan AND p.rev=s.rev WHERE s.user_id=? ORDER BY s.ends DESC',
        u,
      ),
    };
  }
  if (path === 'memberships/subscribe' && method === 'POST') {
    asUser(c);
    const plan = id(b.plan),
      rev = number(b.revision, 1, 2147483647),
      request = key(b.key);
    const period = uuid();
    return idempotent(
      () =>
        db.first(
          'SELECT id,plan,rev,ends FROM so_memberships WHERE user_id=? AND request=?',
          u,
          request,
        ),
      async () => {
        const p = await db.first(
          'SELECT * FROM so_plans WHERE id=? AND rev=? AND live=1',
          plan,
          rev,
        );
        if (!p) fail(404, 'plan_missing');
        await db.batch([
          adult(u),
          guard(
            'EXISTS(SELECT 1 FROM so_plans WHERE id=? AND live=1 AND rev=? AND rev=(SELECT MAX(rev) FROM so_plans WHERE id=?))',
            plan,
            rev,
            plan,
          ),
          guard(
            'NOT EXISTS(SELECT 1 FROM so_memberships WHERE user_id=? AND plan=? AND ends>unixepoch())',
            u,
            plan,
          ),
          sql(
            'INSERT INTO so_memberships(id,user_id,plan,rev,request,start,ends) VALUES(?,?,?,?,?,unixepoch(),unixepoch()+?)',
            period,
            u,
            plan,
            rev,
            request,
            p.days * 86400,
          ),
          charge(u, p.price, 'membership', period),
          ...event(u, 'membership.started', period, 'A’zolik faollashdi'),
        ]);
      },
      (r) => r.plan === plan && r.rev === rev,
    );
  }
  if (path === 'owner/plan' && method === 'POST') {
    await checkAccess(c, 'finance.manage');
    const plan = id(b.id),
      rev = number(b.base, 0, 2147483646) + 1;
    await db.batch([
      access(c, 'finance.manage'),
      guard(
        'COALESCE((SELECT MAX(rev) FROM so_plans WHERE id=?),0)=?',
        plan,
        rev - 1,
      ),
      sql(
        'INSERT INTO so_plans VALUES(?,?,?,?,?,?,?)',
        plan,
        rev,
        str(b.name, 1, 100),
        number(b.price, 0, 100000000),
        number(b.days, 1, 3660),
        number(b.extraBytes, 0, 1073741824),
        b.live === true ? 1 : 0,
      ),
      audit(u, 'plan.publish', plan),
    ]);
    return { id: plan, revision: rev };
  }
}
