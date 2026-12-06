import test from 'node:test';
import assert from 'node:assert/strict';
import {targetInput,targetPolicy,DEDICATED_AT} from '../../tools/platform/distribution-manager.mjs';
import {selectTarget} from '../../tools/platform/distribution.mjs';
const g=1024**3,t={repository:'SysOne/Repo',label:'Shared',capacityBytes:32*g,usedBytes:10*g,products:2,dedicated:false,enabled:true};
test('registry validates capacity and one product per dedicated target',()=>{assert.equal(targetInput(t).repository,'sysone/repo');for(const patch of [{repository:'https://github.com/a/b'},{usedBytes:33*g},{capacityBytes:0},{dedicated:true},{enabled:1}])assert.throws(()=>targetInput({...t,...patch}));});
test('policy exports enabled targets and separates shared from dedicated',()=>{const rows=[{repository:'a/shared',capacity_bytes:32*g,used_bytes:10*g,products:2,dedicated:0,enabled:1},{repository:'a/dedicated',capacity_bytes:64*g,used_bytes:0,products:0,dedicated:1,enabled:1},{repository:'a/disabled',capacity_bytes:64*g,used_bytes:0,products:0,dedicated:1,enabled:0}];const p=targetPolicy(rows);assert.equal(p.dedicatedAtBytes,DEDICATED_AT);assert.equal(p.targets.length,2);assert.equal(selectTarget(7*g,p).repository,'a/shared');assert.equal(selectTarget(8*g,p).repository,'a/dedicated');assert.equal(selectTarget(64*g,{...p,targets:p.targets.map(t=>({...t,capacityBytes:63*g}))}),null);});
