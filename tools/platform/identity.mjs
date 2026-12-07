import {
  asUser,
  secret,
  open,
  totp,
  eq,
  fail,
  uuid,
  token,
  hash,
  now,
  guard,
  sql,
  limit,
  key,
  str,
  choice,
  id,
  json,
  cookie,
  scopes,
  access,
  audit,
} from './common.mjs';
import { passwordAvailable } from './passwords.mjs';
export async function identity(c) {
  const { method, path, b, db, user, config, request } = c;
  if (method === 'POST' && path === 'auth/email') {
    if (!config.sendMail) fail(503, 'mail_unavailable');
    const email = str(b.email, 3, 254).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'invalid_email');
    await limit(db, 'mail:' + email, 5, 900);
    await limit(db, 'mail-ip:' + c.peer, 18, 900);
    const value = token(),
      digest = hash(value);
    await db.batch([
      sql(
        'DELETE FROM so_challenges WHERE expires<=unixepoch() OR email=?',
        email,
      ),
      sql(
        'INSERT INTO so_challenges VALUES(?,?,?,?,?)',
        digest,
        email,
        str(b.name || email.split('@')[0], 1, 80),
        b.child === true ? 1 : 0,
        now() + 600,
      ),
    ]);
    try {
      await config.sendMail(email, value);
    } catch {
      await db.batch([sql('DELETE FROM so_challenges WHERE digest=?', digest)]);
      fail(503, 'mail_delivery_failed');
    }
    return { sent: true };
  }
  if (method === 'POST' && path === 'auth/verify') {
    await limit(db, 'verify:' + c.peer, 40, 600);
    const digest = hash(str(b.code, 20, 100)),
      challenge = await db.first(
        'SELECT * FROM so_challenges WHERE digest=? AND expires>unixepoch()',
        digest,
      );
    if (!challenge) fail(401, 'code_expired');
    const rows = await db.all(
      'SELECT id FROM users WHERE lower(email)=?',
      challenge.email,
    );
    if (rows.length > 1) fail(409, 'account_review_required');
    const uid = rows[0]?.id || uuid(),
      raw = token(),
      sid = uuid(),
      ttl = 3600 * 12;
    const statements = [
      guard(
        'EXISTS(SELECT 1 FROM so_challenges WHERE digest=? AND expires>unixepoch())',
        digest,
      ),
    ];
    if (!rows.length)
      statements.push(
        sql(
          'INSERT INTO users(id,email,name) VALUES(?,?,?)',
          uid,
          challenge.email,
          challenge.name,
        ),
      );
    if (challenge.child)
      statements.push(
        sql('INSERT OR IGNORE INTO so_children(user_id) VALUES(?)', uid),
      );
    statements.push(
      sql('DELETE FROM so_challenges WHERE digest=?', digest),
      sql(
        'INSERT INTO sessions(id,user_id,token_hash,expires_at,device_label) VALUES(?,?,?,?,?)',
        sid,
        uid,
        hash(raw),
        new Date((now() + ttl) * 1000).toISOString(),
        c.device,
      ),
    );
    statements.push(
      sql('INSERT INTO so_email_proofs VALUES(?,?)', sid, now() + 600),
    );
    await db.batch(statements);
    return json({ authenticated: true }, 200, {
      'set-cookie': cookie(request, raw, ttl),
    });
  }
  if (method === 'GET' && path === 'me') {
    if (!user)
      return {
        profile: null,
        scopes: [],
        password: passwordAvailable(),
        mail: !!config.sendMail,
        oauth: config.oauth || [],
        localStaging: !!config.localStaging,
      };
    const grants = await db.all(
      'SELECT scope FROM so_grants WHERE user_id=?',
      user.id,
    );
    const step = await db.first(
      'SELECT until_time FROM so_stepups WHERE session_id=? AND until_time>unixepoch()',
      user.session,
    );
    const child = await db.first(
      'SELECT guardian FROM so_children WHERE user_id=?',
      user.id,
    );
    return {
      profile: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        child: !!child,
      },
      scopes:
        child ? [] : user.role === 'OWNER'
          ? ['owner', ...scopes]
          : [
              ...new Set([
                ...grants.map((g) => g.scope),
                ...(user.id === config.ownerId ? ['design.publish'] : []),
              ]),
            ],
      elevated: !child && !!step,
      password: passwordAvailable(),
      mail: !!config.sendMail,
      oauth: config.oauth || [],
      localStaging: !!config.localStaging,
    };
  }
  if (method === 'POST' && path === 'auth/logout') {
    asUser(c);
    await db.batch([sql('DELETE FROM sessions WHERE id=?', user.session)]);
    return json({ signedOut: true }, 200, {
      'set-cookie': cookie(request, '', 0),
    });
  }
  if (method === 'POST' && path === 'auth/step-up') {
    const u = asUser(c);
    await limit(db, 'mfa:' + u, 8, 300);
    if(typeof b.code!=='string'||!/^\d{6}$/.test(b.code))fail(403,'invalid_factor');
    const row = await db.first('SELECT * FROM so_factors WHERE user_id=?', u);
    if (!row) fail(403, 'factor_not_enrolled');
    const seed = open(secret(config), row.secret, 'factor:' + u);
    const step = Math.floor(now() / 30);
    let matched;
    for (const t of [step - 1, step, step + 1])
      if (t > row.last_step && eq(totp(seed, t), b.code)) matched = t;
    if (matched === undefined) fail(403, 'invalid_factor');
    await db.batch([
      guard(
        'EXISTS(SELECT 1 FROM so_factors WHERE user_id=? AND last_step<?) AND EXISTS(SELECT 1 FROM sessions WHERE id=? AND user_id=? AND datetime(expires_at)>datetime(\'now\')) AND NOT EXISTS(SELECT 1 FROM so_children WHERE user_id=?)',
        u,
        matched,
        user.session,
        u,
        u,
      ),
      sql('UPDATE so_factors SET last_step=? WHERE user_id=?', matched, u),
      sql(
        'INSERT INTO so_stepups VALUES(?,?) ON CONFLICT(session_id) DO UPDATE SET until_time=excluded.until_time',
        user.session,
        now() + 600,
      ),
      audit(u, 'auth.step-up', user.session),
    ]);
    return { elevated: true };
  }
  if (path === 'devices' && method === 'GET') {
    const u = asUser(c);
    return {
      items: await db.all(
        "SELECT id,device_label,expires_at,id=? AS current FROM sessions WHERE user_id=? AND datetime(expires_at)>datetime('now')",
        user.session,
        u,
      ),
    };
  }
  if (path === 'devices/revoke' && method === 'POST') {
    const u = asUser(c);
    await db.batch([
      guard(
        'EXISTS(SELECT 1 FROM sessions WHERE user_id=? AND id=?)',
        u,
        id(b.id),
      ),
      sql('DELETE FROM sessions WHERE user_id=? AND id=?', u, b.id),
      audit(u, 'session.revoke', b.id),
    ]);
    return { revoked: true };
  }
  if (path === 'settings/profile') {
    const u=asUser(c);
    if (method==='POST') {
      if (!b || typeof b!=='object' || Array.isArray(b) || Object.keys(b).length!==1 || !Object.hasOwn(b,'name')) fail(400,'invalid_setting');
      const name=str(b.name,1,80);
      if (/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(name)) fail(400,'invalid_text');
      await limit(db,'profile-name:'+u,10,3600);
      await db.batch([sql('UPDATE users SET name=?,updated_at=CURRENT_TIMESTAMP WHERE id=?',name,u),audit(u,'profile.rename',u)]);
    } else if(method!=='GET') fail(405,'method_not_allowed');
    const profile=await db.first('SELECT id,name,email,created_at FROM users WHERE id=?',u);
    const accounts=await db.all('SELECT DISTINCT provider FROM auth_accounts WHERE user_id=? ORDER BY provider',u);
    const factor=await db.first('SELECT user_id FROM so_factors WHERE user_id=?',u);
    return {profile,providers:accounts.map(a=>a.provider),factorEnrolled:!!factor};
  }
  if (path === 'settings') {
    const u = asUser(c);
    await db.batch([
      sql('INSERT OR IGNORE INTO so_preferences(user_id) VALUES(?)', u),
    ]);
    if (method === 'POST') {
      const fields = [
        'motion',
        'contrast',
        'mute',
        'dnd',
        'locale',
      ];
      const set = Object.keys(b);
      if (!set.length || set.some((f) => !fields.includes(f)))
        fail(400, 'invalid_setting');
      const vals = set.map((f) =>
        f === 'locale'
          ? choice(b[f], ['uz', 'uz-Cyrl', 'ru', 'en'])
          : choice(b[f], [false, true])
            ? 1
            : 0,
      );
      const statements = [
        sql(
          'UPDATE so_preferences SET ' +
            set.map((f) => f + '=?').join(',') +
            ' WHERE user_id=?',
          ...vals,
          u,
        ),
      ];
      await db.batch(statements);
    }
    if (method === 'GET' || method === 'POST')
      return db.first(
        'SELECT locale,motion,contrast,mute,dnd FROM so_preferences WHERE user_id=?',
        u,
      );
  }
}
