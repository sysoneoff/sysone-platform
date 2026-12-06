import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {localDB} from '../../tools/platform/local-db.mjs';
import {gameAchievements} from '../../tools/platform/game-achievements.mjs';
test('achievement progress is monotonic and unlock and notification are idempotent',async()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'so-achievement-')),db=localDB(dir);
 try{
 db.conn.exec("INSERT INTO users(id,name,role) VALUES('owner','Owner','OWNER'),('player','Player','USER'),('other','Other','USER'); INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES('owner-s','owner','h1',datetime('now','+1 hour')),('player-s','player','h2',datetime('now','+1 hour')),('other-s','other','h3',datetime('now','+1 hour')); INSERT INTO so_stepups VALUES('owner-s',unixepoch()+600); INSERT INTO products(id,slug,name) VALUES('game','game','Game'); INSERT INTO so_editions(product,revision,name,about,kind,price,state,author) VALUES('game',1,'Game','','GAME',0,'live','owner'); INSERT INTO entitlements(id,user_id,product_id) VALUES('ent','player','game');");
 const owner={id:'owner',session:'owner-s'},player={id:'player',session:'player-s'},other={id:'other',session:'other-s'};
 const c={db,config:{},url:new URL('https://example.invalid'),method:'POST'};
 const def={...c,path:'owner/game-achievements',b:{product:'game',achievement:'first',title:'First',description:'Finish',target:5,xp:10,hidden:true}};
 await assert.rejects(()=>gameAchievements({...def,user:player}));
 await gameAchievements({...def,user:owner});
 await assert.rejects(()=>gameAchievements({...def,user:owner}));
 const report=(progress,user=player)=>gameAchievements({...c,user,path:'game-achievements/report',b:{account:user.id,product:'game',achievement:'first',progress}});
 const read=(user=player)=>gameAchievements({...c,user,method:'GET',path:'game-achievements'});
 assert.equal((await read()).items[0].achievement,undefined);
 await assert.rejects(()=>report(5,other));
 await assert.rejects(()=>report(6));
 await report(3);await report(2);await report(5);await report(5);
 const result=await read();assert.equal(result.items[0].progress,5);assert.equal(result.summary.xp,10);assert.equal(result.summary.unlocked,1);
 assert.equal((await read(other)).summary.xp,0);
 assert.equal((await db.first("SELECT COUNT(*) AS n FROM notifications WHERE user_id='player' AND type='achievement.unlocked'")).n,1);
 db.conn.exec("UPDATE entitlements SET status='REVOKED' WHERE id='ent'");await assert.rejects(()=>report(5));
 assert.equal((await read()).summary.xp,10);
 }finally{db.conn.close();rmSync(dir,{recursive:true,force:true});}
});
