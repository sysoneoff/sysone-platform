import test from 'node:test';
import assert from 'node:assert/strict';
import {routeSnapshot,recordRoute,previousRoute,railIndex} from '../../public/project-one/platform/navigation.mjs';
test('Back restores actual previous screen and settings section without copying auth errors',()=>{
 const home=routeSnapshot('home',{},'product:p1'),settings=routeSnapshot('settings',{section:'audio',secret:'no'},null);
 let h=recordRoute([],home,'settings');h=recordRoute(h,settings,'devices');
 assert.deepEqual(previousRoute(h,'devices'),settings);assert.deepEqual(settings.params,{section:'audio'});
 h.pop();assert.deepEqual(recordRoute(h,routeSnapshot('devices'),'settings',{back:true}),[home]);
 assert.deepEqual(previousRoute(h,'settings'),home);assert.deepEqual(routeSnapshot('signin',{mode:'register',auth:'epic-token'}).params,{mode:'register'});
});
test('History is bounded, resets on home, logout or account change and ignores reloads',()=>{
 const h=[routeSnapshot('settings')];
 assert.deepEqual(recordRoute(h,routeSnapshot('wallet'),'welcome'),[]);
 assert.deepEqual(recordRoute(h,routeSnapshot('wallet'),'home'),[]);
 assert.deepEqual(recordRoute(h,routeSnapshot('wallet'),'devices',{accountChanged:true}),[]);
 assert.deepEqual(recordRoute(h,routeSnapshot('settings'),'settings'),h);
 let stack=[];for(let i=0;i<45;i++)stack=recordRoute(stack,routeSnapshot('settings'),'devices');assert.equal(stack.length,32);
 assert.equal(previousRoute([],'signin').name,'profiles');assert.equal(previousRoute([],'profiles').name,'welcome');assert.equal(previousRoute([],'wallet').name,'home');assert.equal(previousRoute([],'home'),null);
});
test('Mouse carousel arrows stop at endpoints',()=>{assert.equal(railIndex(0,-1,4),0);assert.equal(railIndex(3,1,4),3);assert.equal(railIndex(1,1,4),2);assert.equal(railIndex(0,1,0),0);});

test('every Owner subsection returns to Owner Center before leaving it',()=>{
 const home=routeSnapshot('home'),root=routeSnapshot('owner');
 for(const section of ['design','publisher','achievements','distribution','storage']){
  const params={section,product:'game-1'},sub=routeSnapshot('owner',params);
  let stack=recordRoute([],home,'owner');
  stack=recordRoute(stack,root,'owner',{nextParams:params});
  assert.deepEqual(stack,[home,root]);
  assert.equal(previousRoute(stack,'owner',params),root);
  assert.deepEqual(recordRoute(stack,sub,'owner',{nextParams:params}),stack);
  assert.deepEqual(recordRoute(stack,sub,'owner'),[home]);
  stack.pop();
  assert.deepEqual(recordRoute(stack,sub,'owner',{back:true}),[home]);
  assert.equal(previousRoute(stack,'owner'),home);
 }
});
test('Owner deep links and account resets preserve parent fallback without losing outside history',()=>{
 const home=routeSnapshot('home'),params={section:'achievements',product:'game-1',secret:'never'};
 assert.deepEqual(routeSnapshot('owner',params).params,{section:'achievements',product:'game-1'});
 assert.deepEqual(routeSnapshot('owner',{section:'untrusted',secret:'never'}).params,{});
 assert.deepEqual(routeSnapshot('owner',{section:'achievements',product:'../bad'}).params,{section:'achievements'});
 const history=[home],parent=previousRoute(history,'owner',params);
 assert.deepEqual(parent,routeSnapshot('owner'));assert.notEqual(parent,history.at(-1));
 assert.equal(previousRoute(history,'owner'),home);
 assert.deepEqual(previousRoute([],'owner',{section:'storage'}),routeSnapshot('owner'));
 assert.deepEqual(recordRoute(history,routeSnapshot('owner',params),'owner',{accountChanged:true}),[]);
 const nested=routeSnapshot('owner',params);
 assert.equal(previousRoute(recordRoute([home,routeSnapshot('owner')],nested,'devices'),'devices'),nested);
});

test('all additional Owner full pages and ticket reading preserve parent navigation',()=>{
 const home=routeSnapshot('home'),root=routeSnapshot('owner');
 for(const section of ['design-history','legacy-catalog','multiplayer','tickets','audit']){
  const params={section},sub=routeSnapshot('owner',params);
  assert.deepEqual(sub.params,params);
  const stack=recordRoute([home],root,'owner',{nextParams:params});
  assert.equal(previousRoute(stack,'owner',params),root);
 }
 const tickets=routeSnapshot('owner',{section:'tickets'});
 const detail=routeSnapshot('ticket',{id:'ticket-1',admin:true,secret:'never'});
 assert.deepEqual(detail.params,{id:'ticket-1',admin:true});
 assert.deepEqual(routeSnapshot('ticket',{id:'../bad',admin:true}).params,{});
 assert.equal(previousRoute(recordRoute([home,root],tickets,'ticket'),'ticket'),tickets);
 assert.deepEqual(routeSnapshot('guide',{id:'guide.first-steps'}).params,{id:'guide.first-steps'});
 assert.deepEqual(routeSnapshot('guide',{id:'guide.../bad'}).params,{});
});
