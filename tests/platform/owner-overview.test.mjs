import test from 'node:test';
import assert from 'node:assert/strict';
import {ownerOverview} from '../../tools/platform/owner-overview.mjs';
import {dashboardMetrics} from '../../public/project-one/platform/owner-dashboard.mjs';
test('owner overview checks MFA and scope before aggregate queries',async()=>{
 let reads=0;
 const c={path:'owner/overview/finance',method:'GET',user:{id:'delegate',session:'session'},db:{batch:async()=>{throw Error('denied');},first:async()=>{reads++;return {};}}};
 await assert.rejects(()=>ownerOverview(c),e=>e.status===403);
 assert.equal(reads,0);
 assert.equal(await ownerOverview({...c,path:'owner/overview/private'}),undefined);
});
test('dashboard never invents missing statistics',()=>{
 const data=dashboardMetrics('finance',{group:'finance',metrics:{purchases:0,topup:123,spentPaid:-1}});
 assert.equal(data.find(x=>x.key==='purchases').value,0);
 assert.equal(data.find(x=>x.key==='topup').value,123);
 assert.equal(data.find(x=>x.key==='spentPaid').value,null);
 assert.equal(data.find(x=>x.key==='refunds').value,null);
 assert.deepEqual(dashboardMetrics('finance',{group:'audit',metrics:{}}),[]);
});
