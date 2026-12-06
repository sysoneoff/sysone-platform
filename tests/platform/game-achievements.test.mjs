import test from 'node:test';
import assert from 'node:assert/strict';
import {definition,reportInput,redactAchievement,gameAchievements} from '../../tools/platform/game-achievements.mjs';
const d={product:'game',achievement:'first',title:'First',description:'Finish first level',target:5,xp:10,hidden:true};
test('achievement definitions are bounded and hidden metadata is redacted',()=>{
 assert.equal(definition(d).hidden,1);
 for(const patch of [{target:0},{xp:-1},{xp:10001},{hidden:1},{achievement:'../bad'}])assert.throws(()=>definition({...d,...patch}));
 assert.throws(()=>reportInput({...d,progress:1.5}));
 assert.throws(()=>reportInput({...d,progress:0}));
 assert.equal(redactAchievement({...d,progress:4}).achievement,undefined);
 assert.equal(redactAchievement({...d,progress:4}).description,undefined);
 assert.equal(redactAchievement({...d,progress:5,unlocked:'date'}).title,'First');
});
test('reports cannot use another account or skip login',async()=>{
 const c={path:'game-achievements/report',method:'POST',b:{...d,progress:5,account:'other'},user:{id:'player',session:'session'}};
 await assert.rejects(()=>gameAchievements(c),/account_changed/);
 await assert.rejects(()=>gameAchievements({...c,user:null}),/login_required/);
});
