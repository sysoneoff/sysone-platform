import { charge } from './commerce.mjs';
import { adult, guard, sql, event, uuid, asUser, id, fail } from './common.mjs';
export async function consent(c) {
  if (c.path !== 'memberships/renewal' || c.method !== 'POST') return;
  const u = asUser(c),
    period = id(c.b.period),
    enable = c.b.enabled === true;
  const checks = [
    guard(
      'EXISTS(SELECT 1 FROM so_memberships WHERE id=? AND user_id=? AND ends>unixepoch())',
      period,
      u,
    ),
  ];
  if (enable)
    checks.push(
      adult(u),
      guard(
        'EXISTS(SELECT 1 FROM so_memberships m JOIN so_plans p ON p.id=m.plan AND p.rev=m.rev WHERE m.id=? AND p.live=1 AND p.rev=(SELECT MAX(rev) FROM so_plans WHERE id=p.id))',
        period,
      ),
    );
  await c.db.batch([
    ...checks,
    sql(
      'UPDATE so_memberships SET renew=? WHERE id=? AND user_id=?',
      enable ? 1 : 0,
      period,
      u,
    ),
    ...event(
      u,
      enable ? 'renewal.enabled' : 'renewal.cancelled',
      uuid(),
      enable
        ? 'Avtomatik uzaytirish yoqildi'
        : 'Avtomatik uzaytirish o‘chirildi',
    ),
  ]);
  return { renew: enable };
}
export async function renewDue(db, limit = 25) {
  const rows = await db.all(
    'SELECT m.*,p.price,p.days,p.live,(SELECT MAX(rev) FROM so_plans WHERE id=m.plan) AS current_rev FROM so_memberships m JOIN so_plans p ON p.id=m.plan AND p.rev=m.rev WHERE m.renew=1 AND m.ends<=unixepoch() ORDER BY m.ends LIMIT ?',
    limit,
  );
  let renewed = 0,
    paused = 0;
  for (const r of rows) {
    const pause = async (reason) => {
      await db.batch([
        guard(
          'EXISTS(SELECT 1 FROM so_memberships WHERE id=? AND renew=1 AND ends<=unixepoch())',
          r.id,
        ),
        sql('UPDATE so_memberships SET renew=0 WHERE id=?', r.id),
        ...event(r.user_id, 'renewal.paused', r.id, reason),
      ]);
      paused++;
    };
    try {
      if (
        r.rev !== r.current_rev ||
        !r.live ||
        (await db.first(
          'SELECT 1 AS child FROM so_children WHERE user_id=?',
          r.user_id,
        ))
      ) {
        await pause('Uzaytirish uchun qayta tasdiqlash kerak');
        continue;
      }
      const period = uuid();
      await db.batch([
        adult(r.user_id),
        guard(
          'EXISTS(SELECT 1 FROM so_memberships WHERE id=? AND renew=1 AND ends<=unixepoch())',
          r.id,
        ),
        guard(
          'EXISTS(SELECT 1 FROM so_plans WHERE id=? AND rev=? AND live=1 AND rev=(SELECT MAX(rev) FROM so_plans WHERE id=?))',
          r.plan,
          r.rev,
          r.plan,
        ),
        guard(
          'NOT EXISTS(SELECT 1 FROM so_memberships WHERE user_id=? AND plan=? AND ends>unixepoch())',
          r.user_id,
          r.plan,
        ),
        sql('UPDATE so_memberships SET renew=0 WHERE id=?', r.id),
        sql(
          'INSERT INTO so_memberships(id,user_id,plan,rev,request,start,ends,renew) VALUES(?,?,?,?,?,unixepoch(),unixepoch()+?,1)',
          period,
          r.user_id,
          r.plan,
          r.rev,
          'renew-' + r.id,
          r.days * 86400,
        ),
        charge(r.user_id, r.price, 'membership', period),
        ...event(
          r.user_id,
          'membership.renewed',
          period,
          'A’zolik uzaytirildi',
        ),
      ]);
      renewed++;
    } catch (e) {
      const message = e.message + ' ' + e.cause?.message;
      if (message.includes('insufficient_sb')) {
        try {
          await pause('Uzaytirish uchun SB yetarli emas');
        } catch (err) {
          if (!/constraint/i.test(err.message)) throw err;
        }
      } else if (!/constraint/i.test(message)) throw e;
    }
  }
  return { selected: rows.length, renewed, paused };
}
