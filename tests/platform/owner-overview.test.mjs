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

import {studioNavigation} from '../../public/project-one/platform/owner-dashboard.mjs';
test('Owner V2 navigation exposes only session-authorized sections',()=>{const catalog=studioNavigation({scopes:['catalog.write','finance.manage'],elevated:false,profile:{id:'a'}}).map(n=>n[0]);assert.deepEqual(catalog,['overview','catalog','distribution']);assert.deepEqual(studioNavigation({scopes:['owner'],elevated:false,profile:{child:true}}),[]);const full=studioNavigation({scopes:['owner','catalog.write','finance.manage','support.manage','design.publish','platform.audit'],elevated:true,profile:{id:'o'}});assert.equal(full.length,12);});
test('Owner user directory and system status deny requests before private reads',async()=>{for(const path of ['owner/users','owner/system']){let reads=0;await assert.rejects(()=>ownerOverview({path,method:'GET',user:{id:'admin',session:'s'},db:{batch:async()=>{throw Error('denied')},first:async()=>{reads++},all:async()=>{reads++}}}),e=>e.status===403);assert.equal(reads,0);}});
