import {checkAccess,limit,number,str} from './common.mjs';
const groups={
 users:{scope:'owner',sql:"SELECT (SELECT COUNT(*) FROM users) AS total,(SELECT COUNT(*) FROM sessions WHERE datetime(expires_at)>datetime('now')) AS activeSessions"},
 catalog:{scope:'catalog.write',sql:`SELECT
 (SELECT COUNT(*) FROM so_catalog) AS live,
 (SELECT COUNT(*) FROM so_editions e WHERE e.state='draft' AND e.revision=(SELECT MAX(x.revision) FROM so_editions x WHERE x.product=e.product)) AS drafts,
 (SELECT COUNT(*) FROM so_catalog WHERE price=0) AS free,
 (SELECT COUNT(*) FROM so_catalog WHERE price>0) AS paid,
 (SELECT COUNT(*) FROM so_catalog c JOIN so_packages p ON p.digest=c.package_digest WHERE p.runtime='windows.exe/1') AS windows,
 (SELECT COUNT(*) FROM so_catalog c JOIN so_external_products x ON x.product=c.product AND x.revision=c.revision) AS external,
 (SELECT COUNT(*) FROM so_catalog c JOIN so_product_media m ON m.product=c.product AND m.revision=c.revision) AS media,
 (SELECT COUNT(*) FROM so_packages) AS packages`},
 finance:{scope:'finance.manage',sql:`SELECT
 (SELECT COUNT(*) FROM so_receipts r JOIN orders o ON o.id=r.order_id WHERE o.created_at>=datetime('now','-30 days')) AS purchases,
 (SELECT COUNT(*) FROM so_refunds WHERE created>=datetime('now','-30 days')) AS refunds,
 COALESCE(SUM(CASE WHEN kind='topup' THEN real_sb ELSE 0 END),0) AS topup,
 COALESCE(SUM(CASE WHEN kind='purchase' THEN -real_sb ELSE 0 END),0) AS spentPaid,
 COALESCE(SUM(CASE WHEN kind='purchase' THEN -bonus_sb ELSE 0 END),0) AS spentBonus,
 COALESCE(SUM(CASE WHEN kind='refund' THEN real_sb+bonus_sb ELSE 0 END),0) AS returned,
 COALESCE(SUM(CASE WHEN kind='promo' THEN bonus_sb ELSE 0 END),0) AS promo
 FROM so_ledger WHERE created>=datetime('now','-30 days')`},
 support:{scope:'support.manage',sql:`SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN status='OPEN' THEN 1 ELSE 0 END),0) AS open FROM support_tickets`},
 audit:{scope:'platform.audit',sql:`SELECT COUNT(*) AS events FROM so_ops WHERE created>=datetime('now','-30 days')`}
};
export async function ownerOverview(c){
 if(c.method==='GET'&&c.path==='owner/users'){
  await checkAccess(c,'owner');
  await limit(c.db,'owner-users:'+c.user.id,30,60);
  const offset=number(Number(c.url.searchParams.get('offset')||0),0,1000000),q=str(c.url.searchParams.get('q')||'',0,80).toLowerCase();
  const rows=await c.db.all("SELECT u.id,u.name,u.email,u.role,EXISTS(SELECT 1 FROM so_children ch WHERE ch.user_id=u.id) AS child,(SELECT COUNT(*) FROM sessions s WHERE s.user_id=u.id AND datetime(s.expires_at)>datetime('now')) AS sessions FROM users u WHERE ?='' OR instr(lower(u.name),?)>0 OR instr(lower(coalesce(u.email,'')),?)>0 OR instr(lower(u.id),?)>0 ORDER BY u.id LIMIT 51 OFFSET ?",q,q,q,q,offset);
  return {items:rows.slice(0,50),more:rows.length>50,offset};
 }
 if(c.method==='GET'&&c.path==='owner/system'){
  await checkAccess(c,'owner');
  await limit(c.db,'owner-system:'+c.user.id,12,60);
  const row=await c.db.first("SELECT COUNT(*) AS sessions FROM sessions WHERE datetime(expires_at)>datetime('now')");
  return {database:'ready',zeroCost:!!c.config?.zeroCost,sessions:row.sessions,paymentMode:c.config?.click?.mode||'disabled'};
 }
 const match=/^owner\/overview\/(catalog|finance|support|audit|users)$/.exec(c.path);
 if(!match||c.method!=='GET')return;
 const group=groups[match[1]];
 await checkAccess(c,group.scope);
 await limit(c.db,'owner-overview:'+c.user.id+':'+match[1],12,60);
 const metrics=await c.db.first(group.sql);
 return {group:match[1],metrics,asOf:new Date().toISOString(),period:match[1]==='finance'||match[1]==='audit'?'30d':'current'};
}
