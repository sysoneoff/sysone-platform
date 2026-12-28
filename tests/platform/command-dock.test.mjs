import test from 'node:test';
import assert from 'node:assert/strict';
import {dockShortcut,dockMove,dockModules,dockIcon,dockContextKeys,desktopPowerAvailable,desktopPowerAction} from '../../public/project-one/platform/command-dock.mjs';
import {glyphs} from '../../public/project-one/icons.mjs';
test('F8 is unmodified and does not steal other shortcuts',()=>{assert.equal(dockShortcut({key:'F8'}),true);for(const k of ['F1','Tab','k'])assert.equal(dockShortcut({key:k}),false);for(const k of ['ctrlKey','shiftKey','altKey','metaKey','isComposing','defaultPrevented'])assert.equal(dockShortcut({key:'F8',[k]:true}),false);});
test('Dock wraps navigation and restricts account and product commands',()=>{assert.equal(dockMove(0,-1,5),4);assert.equal(dockMove(4,1,5),0);assert.equal(dockMove(0,1,0),0);assert.ok(!dockModules(false,true,false).includes('owner'));assert.ok(!dockModules(false,false,false).includes('wallet'));assert.ok(dockModules(true,true,false).includes('owner'));assert.ok(dockModules(true,false,false).includes('wallet'));assert.deepEqual(dockModules(true,true,true),['return','audio','network']);});

test('Control Center modules use distinct existing glyphs and matching meanings',()=>{
 for(const modules of [dockModules(false,false,false),dockModules(true,true,false),dockModules(true,true,true)]){
  const names=modules.map(dockIcon),paths=names.map(n=>glyphs[n]);
  assert.ok(paths.every(p=>typeof p==='string'&&p.length>0));
  assert.equal(new Set(names).size,modules.length);
  assert.equal(new Set(paths).size,modules.length);
 }
 for(const [key,name] of Object.entries({family:'family',profile:'profile',settings:'gear',owner:'adminShield',downloads:'download',network:'wifi',notifications:'bell',wallet:'wallet',plans:'membership'}))assert.equal(dockIcon(key),name);
});

test('desktop power commands only target the verified launcher; web never sends native commands',()=>{
 const sent=[],host={postMessage:m=>sent.push(m)};
 assert.equal(desktopPowerAvailable(host,true),true);
 assert.equal(desktopPowerAction('launcher-exit',host,false),false);
 assert.equal(desktopPowerAction('shutdown',host,true),false);
 assert.equal(desktopPowerAction('launcher-exit',null,true),false);
 assert.equal(desktopPowerAction('minimize-to-tray',host,true),true);
 assert.equal(desktopPowerAction('launcher-exit',host,true),true);
 assert.deepEqual(sent,[{kind:'minimize-to-tray'},{kind:'launcher-exit'}]);
 assert.equal(dockIcon('power'),'power');
});

test('Cross-platform dock exposes Switcher, excludes Spaces, with account-scoped Achievements',()=>{
 const guest=dockModules(false,false,false),signed=dockModules(true,false,false);
 assert.ok(guest.includes('switcher'));assert.ok(signed.includes('switcher'));assert.ok(!guest.includes('spaces')&&!signed.includes('spaces'));
 assert.ok(!guest.includes('achievements'));assert.ok(signed.includes('achievements'));
 assert.deepEqual(dockModules(true,true,true),['return','audio','network']);
});

test('Context cards mirror the four native groups without exposing navigation during a product session',()=>{
 assert.deepEqual(dockContextKeys(false),['switcher','downloads','audio','hub']);
 assert.deepEqual(dockContextKeys(true),[]);
});

test('Gallery is account-only and inaccessible during a live product',()=>{assert.ok(dockModules(true,false,false).includes('gallery'));assert.ok(!dockModules(false,false,false).includes('gallery'));assert.ok(!dockModules(true,true,true).includes('gallery'));});
