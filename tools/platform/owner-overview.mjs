import {checkAccess,limit} from './common.mjs';
const groups={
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
 const match=/^owner\/overview\/(catalog|finance|support|audit)$/.exec(c.path);
 if(!match||c.method!=='GET')return;
 const group=groups[match[1]];
 await checkAccess(c,group.scope);
 await limit(c.db,'owner-overview:'+c.user.id+':'+match[1],12,60);
 const metrics=await c.db.first(group.sql);
 return {group:match[1],metrics,asOf:new Date().toISOString(),period:match[1]==='finance'||match[1]==='audit'?'30d':'current'};
}
