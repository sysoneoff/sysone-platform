import { configuration } from '../../tools/platform/service.mjs';
import test from 'node:test';import assert from 'node:assert/strict';
import {liveClick,sandboxClick,clickCheckout,clickMode,merchantStatusMatches,clickReadiness} from '../../tools/platform/billing.mjs';
test('live CLICK is explicit and pinned; sandbox requires an isolated deployment',()=>{
 const env={SYSONE_CLICK_MODE:'live',SYSONE_CLICK_SERVICE:'12',SYSONE_CLICK_MERCHANT:'34',SYSONE_CLICK_USER:'56',SYSONE_CLICK_SECRET:'fixture-only-secret'};
 assert.equal(liveClick(env),null);assert.equal(clickMode({}), 'disabled');
 assert.equal(liveClick({...env,SYSONE_CLICK_LIVE_ENABLED:'1'}),null);
 const verified={...env,SYSONE_CLICK_LIVE_ENABLED:'1',SYSONE_CLICK_CONTRACT_VERIFIED:'1'};
 const deployed=configuration(verified);
 assert.equal(deployed.click,null);
 assert.equal(deployed.clickReadiness.configured,false);
 assert.equal(deployed.clickReadiness.liveLocked,true);
 assert.equal(liveClick({...verified,SYSONE_CLICK_ISOLATED_SANDBOX:'1'}),null);
 const live=liveClick(verified);assert.equal(live.mode,'live');
 const sandbox={...env,SYSONE_CLICK_MODE:'sandbox',SYSONE_CLICK_SANDBOX_API:'https://sandbox.click.uz/v2/merchant/'};
 assert.equal(sandboxClick(sandbox),null);assert.equal(sandboxClick({...sandbox,SYSONE_CLICK_ISOLATED_SANDBOX:'1'}).mode,'sandbox');
 const order={id:'live-12345678-1234-1234-1234-123456789abc',uzs:1000,state:'pending'};
 const url=new URL(clickCheckout(live,order));assert.equal(url.origin,'https://my.click.uz');assert.equal(url.pathname,'/services/pay');assert.equal(url.searchParams.get('amount'),'1000.00');assert.equal(url.searchParams.get('transaction_param'),order.id);assert.equal(url.searchParams.get('return_url'),'https://sysone.top/');assert.ok(!url.href.includes(env.SYSONE_CLICK_SECRET));
 assert.equal(clickCheckout(live,{...order,state:'paid'}),null);assert.equal(clickCheckout(live,{...order,id:'sandbox-order'}),null);
});

test('Merchant confirmation rejects coercion, mismatched identities and malformed responses',()=>{
 const v={click_paydoc_id:'123'},order={id:'live-12345678-1234-1234-1234-123456789abc',uzs:1000};
 const good={error_code:0,payment_status:2,payment_id:123,merchant_trans_id:order.id,amount:'1000.00'};
 assert.equal(merchantStatusMatches(good,v,order),true);
 assert.equal(merchantStatusMatches({...good,payment_status:'2',payment_id:'123',amount:1000},v,order),true);
 for(const patch of [{payment_status:[2]},{payment_status:'02'},{error_code:'0'},{amount:[1000]},{amount:'1e3'},{amount:' 1000'},{amount:999},{payment_id:[123]},{payment_id:'124'},{merchant_trans_id:'other'},{merchant_trans_id:[order.id]}])assert.equal(merchantStatusMatches({...good,...patch},v,order),false);
 assert.equal(merchantStatusMatches(null,v,order),false);
});

test('Merchant readiness is structural, redacts all credentials and shares the live gate',()=>{
 const env={SYSONE_CLICK_MODE:'live',SYSONE_CLICK_LIVE_ENABLED:'1',SYSONE_CLICK_CONTRACT_VERIFIED:'1',SYSONE_CLICK_SERVICE:'123456789012',SYSONE_CLICK_MERCHANT:'234567890123',SYSONE_CLICK_USER:'345678901234',SYSONE_CLICK_SECRET:'fixture-readiness-secret'};
 const good=clickReadiness(env);
 assert.equal(good.configured,true);assert.equal(good.providerVerified,false);
 assert.ok(Object.values(good.checks).every(v=>v===true));
 for(const k of ['SYSONE_CLICK_SERVICE','SYSONE_CLICK_MERCHANT','SYSONE_CLICK_USER','SYSONE_CLICK_SECRET'])assert.ok(!JSON.stringify(good).includes(env[k]));
 for(const patch of [{SYSONE_CLICK_MODE:'sandbox'},{SYSONE_CLICK_ISOLATED_SANDBOX:'1'},{SYSONE_CLICK_LIVE_ENABLED:'0'},{SYSONE_CLICK_CONTRACT_VERIFIED:'0'},{SYSONE_CLICK_SERVICE:123},{SYSONE_CLICK_MERCHANT:['123']},{SYSONE_CLICK_USER:'bad'},{SYSONE_CLICK_SECRET:'short'}]){
  assert.equal(clickReadiness({...env,...patch}).configured,false);
  assert.equal(liveClick({...env,...patch}),null);
 }
 assert.equal(clickReadiness({}).configured,false);
});
