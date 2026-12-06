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
