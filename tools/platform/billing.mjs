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
  limit,
} from './common.mjs';
import { idempotent } from './commerce.mjs';
import { paymentReconciliation } from './payment-reconciliation.mjs';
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
export const clickMode=config=>['sandbox','live'].includes(config.click?.mode)?config.click.mode:'disabled';
const liveOrder=id=>typeof id==='string'&&/^live-[a-f0-9-]{36}$/.test(id);
const modeMatches=(id,mode)=>mode==='live'?liveOrder(id):mode==='sandbox'&&!liveOrder(id);
export function clickCheckout(provider,order){
 if(provider?.mode!=='live'||!liveOrder(order.id)||!['pending','prepared'].includes(order.state))return null;
 if(!/^\d{1,18}$/.test(provider.serviceId)||!/^\d{1,18}$/.test(provider.merchantId)||!Number.isSafeInteger(order.uzs)||order.uzs<1)throw Error('invalid_checkout');
 const u=new URL('https://my.click.uz/services/pay');
 u.search=new URLSearchParams({service_id:provider.serviceId,merchant_id:provider.merchantId,amount:order.uzs.toFixed(2),transaction_param:order.id,return_url:'https://sysone.top/'});
 return u.href;
}
const withCheckout=(config,row)=>({...row,checkout:clickCheckout(config.click,row)});
export async function clickEvent(c) {
  const { config, db, b: v } = c,
    provider = config.click;
  if (clickMode(config)==='disabled')
    fail(503, 'merchant_unavailable');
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
  if (!order||!modeMatches(order.id,provider.mode)) return res(-5, 'Order missing');
  if (order.uzs !== Number(v.amount)) return res(-2, 'Incorrect amount');
  if (order.provider_tx && order.provider_tx !== v.click_trans_id)
    return res(-4, 'Other transaction');
  if (v.action === '1' && String(order.prepare_id) !== v.merchant_prepare_id)
    return res(-6, 'Prepare missing');
  if (!/^-?\d{1,8}$/.test(v.error)) return res(-8, 'Invalid request');
  if (order.state === 'paid' && v.error !== '0') return res(-4, 'Already paid');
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
  // The error field is not included in the Shop signature. No cancellation
  // mutation based solely on an unsigned error value.
  if (Number(v.error) < 0) return res(-9, 'Cancelled');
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
  let confirmed=false;
  try { confirmed=(await provider.confirm(v,order))===true; } catch {}
  if (!confirmed) return res(-7, 'Provider confirmation pending');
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
    env.SYSONE_CLICK_MODE !== 'sandbox' || env.SYSONE_CLICK_ISOLATED_SANDBOX !== '1' ||
    !env.SYSONE_CLICK_SERVICE ||
    !env.SYSONE_CLICK_SECRET ||
    !env.SYSONE_CLICK_USER ||
    !env.SYSONE_CLICK_SANDBOX_API
  )
    return null;
  let endpoint;
  try { endpoint = new URL(env.SYSONE_CLICK_SANDBOX_API); } catch { return null; }
  if (
    endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.port || endpoint.search || endpoint.hash || !endpoint.pathname.endsWith('/') ||
    !/^\d{1,18}$/.test(env.SYSONE_CLICK_SERVICE) ||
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
// Keep the current candidate response contract explicit and reject implicit JS coercion.
const exactProviderId=v=>typeof v==='string'&&/^\d{1,18}$/.test(v)?v:Number.isSafeInteger(v)&&v>0?String(v):null;
export function merchantStatusMatches(data,v,order){
 if(!data||typeof data!=='object'||Array.isArray(data)||data.error_code!==0||
    (data.payment_status!==2&&data.payment_status!=='2')||
    typeof v.click_paydoc_id!=='string'||!/^\d{1,18}$/.test(v.click_paydoc_id)||
    exactProviderId(data.payment_id)!==v.click_paydoc_id||
    typeof data.merchant_trans_id!=='string'||data.merchant_trans_id!==order.id||
    !Number.isSafeInteger(order.uzs)||order.uzs<1)return false;
 const amount=data.amount;
 return (typeof amount==='number'&&Number.isSafeInteger(amount)||typeof amount==='string'&&/^\d{1,12}(?:\.0{1,2})?$/.test(amount))&&Number(amount)===order.uzs;
}
async function boundedMerchantJSON(r){
 if(!r.ok||!r.body||!/^application\/json(?:\s*;|$)/i.test(r.headers.get('content-type')||''))return null;
 const reader=r.body.getReader(),chunks=[];let size=0;
 try{
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>32768){await reader.cancel();return null;}chunks.push(value);}
 }finally{reader.releaseLock();}
 const raw=new Uint8Array(size);let pos=0;for(const chunk of chunks){raw.set(chunk,pos);pos+=chunk.byteLength;}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
}
// Candidate live adapter: exact production origin, independent merchant lookup,
// explicit operator opt-in, and no fallback to sandbox. No merchant data logged.
// Structural configuration checks only; never disclose credential values.
export function clickReadiness(env){
 const numeric=v=>typeof v==='string'&&/^\d{1,18}$/.test(v);
 const checks={
  liveMode:env.SYSONE_CLICK_MODE==='live',
  liveEnabled:env.SYSONE_CLICK_LIVE_ENABLED==='1',
  contractAttested:env.SYSONE_CLICK_CONTRACT_VERIFIED==='1',
  notSandbox:env.SYSONE_CLICK_ISOLATED_SANDBOX!=='1',
  serviceConfigured:numeric(env.SYSONE_CLICK_SERVICE),
  merchantConfigured:numeric(env.SYSONE_CLICK_MERCHANT),
  userConfigured:numeric(env.SYSONE_CLICK_USER),
  secretConfigured:typeof env.SYSONE_CLICK_SECRET==='string'&&env.SYSONE_CLICK_SECRET.length>=16
 };
 return {checks,configured:Object.values(checks).every(Boolean),providerVerified:false};
}
export function liveClick(env){
 if(!clickReadiness(env).configured)return null;
 const serviceId=env.SYSONE_CLICK_SERVICE,merchantId=env.SYSONE_CLICK_MERCHANT,secret=env.SYSONE_CLICK_SECRET;
 return {mode:'live',serviceId,merchantId,secret,confirm:async(v,order)=>{
  if(!/^\d{1,18}$/.test(v.click_paydoc_id)||!liveOrder(order.id))return false;
  const time=now().toString(),auth=env.SYSONE_CLICK_USER+':'+createHash('sha1').update(time+secret).digest('hex')+':'+time;
  const r=await fetch('https://api.click.uz/v2/merchant/payment/status/'+serviceId+'/'+v.click_paydoc_id,{headers:{Auth:auth,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(8000)});
  try{return merchantStatusMatches(await boundedMerchantJSON(r),v,order);}catch{return false;}
 }};
}
const topupProjection = "id,offer,uzs,sb,CASE WHEN state IN ('pending','prepared') AND expires<=unixepoch() THEN 'expired' ELSE state END AS state,expires";
export async function billing(c) {
  const { path, method, b, db, config } = c;
  if (path === 'billing/click' && method === 'POST') return clickEvent(c);
  if(path==='topups' && method==='GET'){
    const u=asUser(c);
    return {mode:clickMode(config),items:await db.all('SELECT '+topupProjection+' FROM so_topups WHERE user_id=? ORDER BY rowid DESC LIMIT 100',u)};
  }
  if(path.startsWith('topups/')&&method==='GET'){
    const u=asUser(c),order=id(path.slice('topups/'.length));
    const result=await db.first('SELECT '+topupProjection+' FROM so_topups WHERE user_id=? AND id=?',u,order);
    if(!result)fail(404,'topup_missing');
    return withCheckout(config,result);
  }
  if(path==='owner/billing'&&method==='GET'){
    await checkAccess(c,'finance.manage');
    const offset=number(Number(c.url.searchParams.get('offset')||0),0,1000000);
    return {
      mode:clickMode(config),
      readiness:config.clickReadiness?{
        ...config.clickReadiness,
        sandboxOrdersPresent:!!await db.first("SELECT 1 AS present FROM so_topups WHERE id NOT LIKE 'live-%' LIMIT 1"),
        enabledOfferPresent:!!await db.first("SELECT 1 AS present FROM so_topup_offers WHERE enabled=1 LIMIT 1")
      }:null,
      reconciliation:await paymentReconciliation(db,offset),
      offers:await db.all('SELECT id,uzs,sb,enabled FROM so_topup_offers ORDER BY uzs LIMIT 100'),
      totals:await db.all("SELECT state,COUNT(*) AS count,COALESCE(SUM(uzs),0) AS uzs,COALESCE(SUM(sb),0) AS sb FROM (SELECT "+topupProjection+" FROM so_topups) GROUP BY state"),
      items:await db.all('SELECT '+topupProjection+' FROM so_topups ORDER BY rowid DESC LIMIT 50 OFFSET ?',offset),
    };
  }
  if(path==='owner/offer-status'&&method==='POST'){
    await checkAccess(c,'finance.manage');
    const offer=id(b.id);
    if(typeof b.enabled!=='boolean')fail(400,'invalid_option');
    await db.batch([access(c,'finance.manage'),guard('EXISTS(SELECT 1 FROM so_topup_offers WHERE id=?)',offer),sql('UPDATE so_topup_offers SET enabled=? WHERE id=?',b.enabled?1:0,offer),audit(c.user.id,'offer.status',offer)]);
    return {id:offer,enabled:b.enabled};
  }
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
    const mode=clickMode(config);
    if (mode==='disabled') fail(503, 'merchant_unavailable');
    // Do not mix test and real credits in one database, including legacy sandbox orders.
    if(await db.first(mode==='live'?"SELECT id FROM so_topups WHERE id NOT LIKE 'live-%' LIMIT 1":"SELECT id FROM so_topups WHERE id LIKE 'live-%' LIMIT 1"))fail(503,'payment_database_isolation_required');
    const offer = id(b.offer),
      request = key(b.key),
      order = (mode==='live'?'live-':'')+uuid();
    await limit(db,'topup:'+u,20,60);
    const result=await idempotent(
      () =>
        db.first(
          'SELECT '+topupProjection+' FROM so_topups WHERE user_id=? AND request=?',
          u,
          request,
        ),
      () =>
        db.batch([
          adult(u),
          guard(mode==='live'?"NOT EXISTS(SELECT 1 FROM so_topups WHERE id NOT LIKE 'live-%')":"NOT EXISTS(SELECT 1 FROM so_topups WHERE id LIKE 'live-%')"),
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
      (row) => row.offer === offer&&modeMatches(row.id,mode),
    );
    return withCheckout(config,result);
  }
}
