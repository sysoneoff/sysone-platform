// Local accounting reconciliation only. Never queries CLICK or changes balances.
export async function paymentReconciliation(db,offset=0){
 const rows=await db.all(`SELECT t.id,t.state,t.expires,t.uzs,t.sb,t.provider_tx,t.prepare_id,
  p.order_id AS prepare_order,p.amount AS prepare_amount,
  c.order_id AS complete_order,c.amount AS complete_amount,
  l.id AS ledger_id,l.user_id AS ledger_user,t.user_id AS expected_user,
  l.real_sb,l.bonus_sb
  FROM (SELECT rowid AS sequence,* FROM so_topups ORDER BY rowid DESC LIMIT 50 OFFSET ?) t
  LEFT JOIN so_payment_events p ON p.provider_tx=t.provider_tx AND p.action=0
  LEFT JOIN so_payment_events c ON c.provider_tx=t.provider_tx AND c.action=1
  LEFT JOIN so_ledger l ON l.kind='topup' AND l.ref=t.id
  ORDER BY t.sequence DESC`,offset);
 const at=Math.floor(Date.now()/1000);
 const items=[];
 for(const r of rows){
  const issues=[];
  const prepare=r.prepare_order===r.id&&r.prepare_amount===r.uzs;
  const complete=r.complete_order===r.id&&r.complete_amount===r.uzs;
  const credited=r.ledger_id!=null&&r.ledger_user===r.expected_user&&r.real_sb===r.sb&&r.bonus_sb===0;
  if(['prepared','paid'].includes(r.state)&&(!r.provider_tx||!Number.isSafeInteger(r.prepare_id)||r.prepare_id<1||!prepare))issues.push('prepare_mismatch');
  if(r.state==='paid'&&!complete)issues.push('complete_mismatch');
  if(r.state==='paid'&&!credited)issues.push('ledger_mismatch');
  if(r.state!=='paid'&&r.ledger_id!=null)issues.push('unexpected_credit');
  if(r.state!=='paid'&&r.complete_order!=null)issues.push('unexpected_complete');
  if(r.state==='pending'&&(r.provider_tx!=null||r.prepare_id!=null))issues.push('unexpected_prepare');
  if(r.state==='prepared'&&r.expires<=at)issues.push('expired_prepared');
  if(issues.length)items.push({id:r.id,state:r.state,uzs:r.uzs,sb:r.sb,issues});
 }
 return {scope:'local_page',providerVerified:false,checked:rows.length,offset,items};
}
