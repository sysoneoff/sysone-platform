import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {uploadInput,poolEndpoints,MAX_SAVE} from '../../tools/platform/cloud-saves.mjs';
import {encryptSave,decryptSave} from '../../tools/platform/save-worker.mjs';
test('save upload bounds and configured endpoint mapping',()=>{
 const x={slot:'main',base:'',size:12,digest:'a'.repeat(64)};assert.equal(uploadInput(x).size,12);
 for(const p of [{size:0},{size:MAX_SAVE+1},{digest:'bad'},{base:'../x'}])assert.throws(()=>uploadInput({...x,...p}));
 const e=poolEndpoints(JSON.stringify({main:{bucket:'sysone-saves',origin:'https://save.example.com'},bad:{bucket:'sysone-saves',origin:'http://save.example.com'},path:{bucket:'sysone-saves',origin:'https://save.example.com/path'}}));assert.equal(e.main.bucket,'sysone-saves');assert.equal(e.bad,undefined);assert.equal(e.path,undefined);
});
test('save encryption binds account and revision',()=>{
 const plain=Buffer.from('fixture'),key=randomBytes(32),t={pool:'main',user_id:'u',product:'game',slot:'main',version:'v1',size:plain.length,digest:createHash('sha256').update(plain).digest('hex')};
 const wire=encryptSave(key,t,plain);assert.equal(wire.length,plain.length+28);assert.deepEqual(decryptSave(key,t,wire),plain);
 assert.throws(()=>decryptSave(key,{...t,user_id:'other'},wire));assert.throws(()=>decryptSave(randomBytes(32),t,wire));wire[wire.length-1]^=1;assert.throws(()=>decryptSave(key,t,wire));
});
