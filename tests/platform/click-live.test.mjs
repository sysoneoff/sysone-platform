import test from 'node:test';import assert from 'node:assert/strict';
import {liveClick,sandboxClick,clickCheckout,clickMode} from '../../tools/platform/billing.mjs';
test('live CLICK is explicit and pinned; sandbox requires an isolated deployment',()=>{
 const env={SYSONE_CLICK_MODE:'live',SYSONE_CLICK_SERVICE:'12',SYSONE_CLICK_MERCHANT:'34',SYSONE_CLICK_USER:'56',SYSONE_CLICK_SECRET:'fixture-only-secret'};
 assert.equal(liveClick(env),null);assert.equal(clickMode({}), 'disabled');
 const live=liveClick({...env,SYSONE_CLICK_LIVE_ENABLED:'1'});assert.equal(live.mode,'live');
 const sandbox={...env,SYSONE_CLICK_MODE:'sandbox',SYSONE_CLICK_SANDBOX_API:'https://sandbox.click.uz/v2/merchant/'};
 assert.equal(sandboxClick(sandbox),null);assert.equal(sandboxClick({...sandbox,SYSONE_CLICK_ISOLATED_SANDBOX:'1'}).mode,'sandbox');
 const order={id:'live-12345678-1234-1234-1234-123456789abc',uzs:1000,state:'pending'};
 const url=new URL(clickCheckout(live,order));assert.equal(url.origin,'https://my.click.uz');assert.equal(url.pathname,'/services/pay');assert.equal(url.searchParams.get('amount'),'1000.00');assert.equal(url.searchParams.get('transaction_param'),order.id);assert.equal(url.searchParams.get('return_url'),'https://sysone.top/');assert.ok(!url.href.includes(env.SYSONE_CLICK_SECRET));
 assert.equal(clickCheckout(live,{...order,state:'paid'}),null);assert.equal(clickCheckout(live,{...order,id:'sandbox-order'}),null);
});
