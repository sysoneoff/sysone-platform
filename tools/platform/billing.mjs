import { createHash, randomInt } from 'node:crypto';
import {
  asUser,
  adult,
  guard,
  sql,
  uuid,
  id,
  key,
  fail,
  eq,
  now,
  event,
  access,
  checkAccess,
  audit,
  number,
} from './common.mjs';
import { idempotent } from './commerce.mjs';
export function signature(v, secret) {
  return createHash('md5')
    .update(
      v.click_trans_id +
        v.service_id +
        secret +
        v.merchant_trans_id +
        (v.action === '1' ? v.merchant_prepare_id : '') +
        v.amount +
        v.action +
        v.sign_time,
    )
    .digest('hex');
}
export async function clickEvent(c) {
  const { config, db, b: v } = c,
    provider = config.click;
  if (!provider || provider.mode !== 'sandbox')
    fail(503, 'merchant_sandbox_unavailable');
  const res = (error, note, fields = {}) => ({
    click_trans_id: v.click_trans_id,
    merchant_trans_id: v.merchant_trans_id,
    error,
    error_note: note,
    ...fields,
  });
  if (
    !/^\d{1,18}$/.test(v.click_trans_id) ||
    v.service_id !== provider.serviceId ||
    !['0', '1'].includes(v.action) ||
    !v.sign_time ||
    !eq(signature(v, provider.secret), v.sign_string)
  )
    return res(-1, 'SIGN CHECK FAILED');
  if (!/^\d{1,12}(?:\.0{1,2})?$/.test(v.amount))
    return res(-2, 'Incorrect amount');
  const order = await db.first(
    'SELECT * FROM so_topups WHERE id=?',
    v.merchant_trans_id,
  );
  if (!order) return res(-5, 'Order missing');
  if (order.uzs !== Number(v.amount)) return res(-2, 'Incorrect amount');
  if (order.provider_tx && order.provider_tx !== v.click_trans_id)
    return res(-4, 'Other transaction');
  if (v.action === '1' && String(order.prepare_id) !== v.merchant_prepare_id)
    return res(-6, 'Prepare missing');
  if (order.state === 'paid')
    return res(0, 'Success', {
      merchant_prepare_id: order.prepare_id,
      merchant_confirm_id: order.prepare_id,
    });
  if (order.state === 'cancelled' || order.expires <= now())
    return res(-9, 'Cancelled or expired');
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(v.sign_time))
    return res(-1, 'Invalid time');
  const signedAt = Date.parse(v.sign_time.replace(' ', 'T') + '+05:00');
  if (!Number.isFinite(signedAt) || Math.abs(Date.now() - signedAt) > 300000)
    return res(-1, 'Time expired');
  if (!/^-?\d+$/.test(v.error)) return res(-8, 'Invalid request');
  if (Number(v.error) < 0) {
    if (order.state === 'prepared')
      await db.batch([
        sql(
          "UPDATE so_topups SET state='cancelled' WHERE id=? AND state='prepared' AND provider_tx=?",
          order.id,
          v.click_trans_id,
        ),
      ]);
    return res(-9, 'Cancelled');
  }
  if (v.error !== '0') return res(-8, 'Invalid request');
  if (v.action === '0') {
    if (order.state === 'prepared')
      return res(0, 'Success', { merchant_prepare_id: order.prepare_id });
    const prepare = randomInt(1, 2147483647);
    try {
      await db.batch([
        guard(
          "EXISTS(SELECT 1 FROM so_topups WHERE id=? AND state='pending' AND expires>unixepoch())",
          order.id,
        ),
        sql(
          "UPDATE so_topups SET state='prepared',provider_tx=?,prepare_id=? WHERE id=?",
          v.click_trans_id,
          prepare,
          order.id,
        ),
        sql(
          'INSERT INTO so_payment_events(provider_tx,action,order_id,amount) VALUES(?,0,?,?)',
          v.click_trans_id,
          order.id,
          order.uzs,
        ),
      ]);
    } catch {
      const again = await db.first(
        'SELECT * FROM so_topups WHERE id=?',
        order.id,
      );
      if (again?.provider_tx === v.click_trans_id && again.state === 'prepared')
        return res(0, 'Success', { merchant_prepare_id: again.prepare_id });
      return res(-8, 'Prepare failed');
    }
    return res(0, 'Success', { merchant_prepare_id: prepare });
  }
  if (order.state !== 'prepared') return res(-6, 'Prepare missing');
  // A separate merchant lookup must corroborate the signed Shop callback before any credit.
  if (!(await provider.confirm(v, order)))
    return res(-7, 'Provider confirmation pending');
  try {
    await db.batch([
      guard(
        "EXISTS(SELECT 1 FROM so_topups WHERE id=? AND state='prepared' AND provider_tx=? AND prepare_id=? AND expires>unixepoch())",
        order.id,
        v.click_trans_id,
        order.prepare_id,
      ),
      sql(
        'INSERT INTO so_payment_events(provider_tx,action,order_id,amount) VALUES(?,1,?,?)',
        v.click_trans_id,
        order.id,
        order.uzs,
      ),
      sql("UPDATE so_topups SET state='paid' WHERE id=?", order.id),
      sql(
        "INSERT INTO so_ledger(id,user_id,real_sb,bonus_sb,kind,ref) VALUES(?,?,?,0,'topup',?)",
        uuid(),
        order.user_id,
        order.sb,
        order.id,
      ),
      ...event(
        order.user_id,
        'wallet.credited',
        order.id,
        'SB balansga qo‘shildi',
      ),
    ]);
  } catch {
    const again = await db.first(
      'SELECT state,provider_tx FROM so_topups WHERE id=?',
      order.id,
    );
    if (again?.state !== 'paid' || again.provider_tx !== v.click_trans_id)
      return res(-7, 'Credit pending');
  }
  return res(0, 'Success', { merchant_confirm_id: order.prepare_id });
}
export function sandboxClick(env) {
  if (
    env.SYSONE_CLICK_MODE !== 'sandbox' ||
    !env.SYSONE_CLICK_SERVICE ||
    !env.SYSONE_CLICK_SECRET ||
    !env.SYSONE_CLICK_USER ||
    !env.SYSONE_CLICK_SANDBOX_API
  )
    return null;
  const endpoint = new URL(env.SYSONE_CLICK_SANDBOX_API);
  if (
    endpoint.protocol !== 'https:' ||
    !endpoint.hostname.endsWith('.click.uz') ||
    endpoint.hostname === 'api.click.uz'
  )
    return null;
  return {
    mode: 'sandbox',
    secret: env.SYSONE_CLICK_SECRET,
    serviceId: env.SYSONE_CLICK_SERVICE,
    confirm: async (v, order) => {
      if (!/^\d{1,18}$/.test(v.click_paydoc_id)) return false;
      const timestamp = now().toString(),
        auth =
          env.SYSONE_CLICK_USER +
          ':' +
          createHash('sha1')
            .update(timestamp + env.SYSONE_CLICK_SECRET)
            .digest('hex') +
          ':' +
          timestamp;
      const r = await fetch(
        new URL(
          'payment/status/' +
            env.SYSONE_CLICK_SERVICE +
            '/' +
            v.click_paydoc_id,
          endpoint,
        ),
        {
          headers: { Auth: auth, Accept: 'application/json' },
          redirect: 'error',
          signal: AbortSignal.timeout(8000),
        },
      );
      if (!r.ok) return false;
      const data = await r.json();
      return (
        data.error_code === 0 &&
        Number(data.payment_status) === 2 &&
        String(data.payment_id) === v.click_paydoc_id &&
        String(data.merchant_trans_id) === order.id &&
        Number(data.amount) === order.uzs
      );
    },
  };
}
export async function billing(c) {
  const { path, method, b, db, config } = c;
  if (path === 'billing/click' && method === 'POST') return clickEvent(c);
  if (path === 'owner/offer' && method === 'POST') {
    await checkAccess(c, 'finance.manage');
    const offer = id(b.id);
    await db.batch([
      access(c, 'finance.manage'),
      sql(
        'INSERT INTO so_topup_offers VALUES(?,?,?,?)',
        offer,
        number(b.uzs, 1, 1000000000),
        number(b.sb, 1, 10000000),
        b.enabled === true ? 1 : 0,
      ),
      audit(c.user.id, 'offer.create', offer),
    ]);
    return { id: offer };
  }
  if (path === 'topups' && method === 'POST') {
    const u = asUser(c);
    if (!config.click) fail(503, 'merchant_sandbox_unavailable');
    const offer = id(b.offer),
      request = key(b.key),
      order = uuid();
    return idempotent(
      () =>
        db.first(
          'SELECT id,offer,uzs,sb,state FROM so_topups WHERE user_id=? AND request=?',
          u,
          request,
        ),
      () =>
        db.batch([
          adult(u),
          guard(
            'EXISTS(SELECT 1 FROM so_topup_offers WHERE id=? AND enabled=1)',
            offer,
          ),
          sql(
            "INSERT INTO so_topups(id,user_id,offer,request,uzs,sb,state,expires) SELECT ?,?,id,?,uzs,sb,'pending',? FROM so_topup_offers WHERE id=?",
            order,
            u,
            request,
            now() + 1800,
            offer,
          ),
        ]),
      (row) => row.offer === offer,
    );
  }
}
