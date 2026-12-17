import test from 'node:test';
import assert from 'node:assert/strict';
import {dockAction,dockModules} from '../../public/project-one/platform/command-dock.mjs';
test('Dock opens navigation destinations directly and keeps only real quick controls inline',()=>{
 for(const key of ['home','store','wallet','notifications','owner'])assert.deepEqual(dockAction(key,true),{type:'route',route:key});
 assert.deepEqual(dockAction('profile',false),{type:'route',route:'signin'});
 assert.deepEqual(dockAction('downloads',true),{type:'route',route:'downloads'});
 for(const key of ['audio','network','settings','power','multiplayer'])assert.deepEqual(dockAction(key,true),{type:'quick',key});
});
test('Runtime dock never navigates away from an active product',()=>{
 for(const key of dockModules(true,true,true))assert.ok(['close','quick'].includes(dockAction(key,true,true).type));
 assert.equal(dockAction('settings',true,true).type,'none');
 assert.equal(dockAction('owner',true,true).type,'none');
});

test('Parity actions use the existing editor and achievement route without leaving a live runtime',()=>{
 assert.deepEqual(dockAction('spaces',true),{type:'spaces'});
 assert.deepEqual(dockAction('switcher',false),{type:'quick',key:'switcher'});
 assert.deepEqual(dockAction('achievements',true),{type:'route',route:'achievements'});
 assert.deepEqual(dockAction('achievements',false),{type:'route',route:'signin'});
 for(const key of ['spaces','switcher','achievements'])assert.equal(dockAction(key,true,true).type,'none');
});
