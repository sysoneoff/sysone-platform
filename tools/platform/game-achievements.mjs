import {asUser,owned,family,access,checkAccess,guard,sql,audit,limit,id,str,number,hash,fail,active} from './common.mjs';
const BASE='game-achievements',OWNER='owner/game-achievements';
export function definition(b){
 if(typeof b.hidden!=='boolean')fail(400,'invalid_hidden');
 return {product:id(b.product),achievement:id(b.achievement),title:str(b.title,1,100),description:str(b.description,1,500),target:number(b.target,1,1000000000),xp:number(b.xp,0,10000),hidden:+b.hidden};
}
export function reportInput(b){return {product:id(b.product),achievement:id(b.achievement),progress:number(b.progress,1,1000000000)};}
const sessionGuard=c=>guard("EXISTS(SELECT 1 FROM sessions WHERE id=? AND user_id=? AND datetime(expires_at)>datetime('now'))",c.user.session,c.user.id);
export function redactAchievement(row){
 if(row.hidden&&!row.unlocked)return {product:row.product,productName:row.productName,title:'Yashirin yutuq',hidden:true,unlocked:null};
 return {product:row.product,productName:row.productName,achievement:row.achievement,title:row.title,description:row.description,target:row.target,xp:row.xp,hidden:!!row.hidden,progress:row.progress||0,unlocked:row.unlocked||null};
}
export async function gameAchievements(c){
 const {db,path,method,b,url}=c;
 if(![BASE,BASE+'/report',OWNER].includes(path))return;
 const u=asUser(c);
 if(path===OWNER){
  await checkAccess(c,'catalog.write');
  if(method==='GET'){
   const product=id(url.searchParams.get('product'));
   return {items:await db.all('SELECT * FROM so_game_achievements WHERE product=? ORDER BY achievement LIMIT 100',product)};
  }
  if(method!=='POST')fail(405,'method_not_allowed');
  const d=definition(b);
  await limit(db,'achievement-definition:'+u,30,60);
  await db.batch([access(c,'catalog.write'),guard("EXISTS(SELECT 1 FROM products WHERE id=?)",d.product),guard('(SELECT COUNT(*) FROM so_game_achievements WHERE product=?)<100',d.product),sql('INSERT INTO so_game_achievements(product,achievement,title,description,target,xp,hidden) VALUES(?,?,?,?,?,?,?)',d.product,d.achievement,d.title,d.description,d.target,d.xp,d.hidden),audit(u,'achievement.define',d.product+'/'+d.achievement)]);
  return {created:true};
 }
 if(path===BASE+'/report'){
  if(method!=='POST')fail(405,'method_not_allowed');
  if(b.account!==u)fail(403,'account_changed');
  const d=reportInput(b);
  await limit(db,'achievement-report:'+u,60,60);
  const notification=hash(JSON.stringify(['game-achievement',u,d.product,d.achievement]));
  await db.batch([
   sessionGuard(c),owned(u,d.product),family(u,d.product,'launch',0),
   guard("EXISTS(SELECT 1 FROM so_catalog WHERE product=? AND kind='GAME')",d.product),
   guard('EXISTS(SELECT 1 FROM so_game_achievements WHERE product=? AND achievement=? AND target>=?)',d.product,d.achievement,d.progress),
   sql(`INSERT INTO so_game_progress(user_id,product,achievement,progress,unlocked)
    SELECT ?,product,achievement,?,CASE WHEN ?=target THEN CURRENT_TIMESTAMP ELSE NULL END FROM so_game_achievements WHERE product=? AND achievement=?
    ON CONFLICT(user_id,product,achievement) DO UPDATE SET progress=MAX(progress,excluded.progress),unlocked=COALESCE(unlocked,excluded.unlocked),updated=CURRENT_TIMESTAMP
    WHERE excluded.progress>progress`,u,d.progress,d.progress,d.product,d.achievement),
   sql(`INSERT OR IGNORE INTO notifications(id,user_id,type,title)
    SELECT ?,?,'achievement.unlocked',a.title FROM so_game_progress g JOIN so_game_achievements a USING(product,achievement)
    WHERE g.user_id=? AND g.product=? AND g.achievement=? AND g.unlocked IS NOT NULL`,notification,u,u,d.product,d.achievement)
  ]);
  return {accepted:true};
 }
 if(method!=='GET')fail(405,'method_not_allowed');
 const product=url.searchParams.get('product')||null;
 if(product!==null)id(product);
 const offset=number(Number(url.searchParams.get('offset')||0),0,1000000);
 const joins=` FROM so_game_achievements a JOIN products p ON p.id=a.product LEFT JOIN so_game_progress g ON g.product=a.product AND g.achievement=a.achievement AND g.user_id=?
 WHERE (? IS NULL OR a.product=?) AND (g.unlocked IS NOT NULL OR EXISTS(SELECT 1 FROM entitlements e WHERE e.user_id=? AND e.product_id=a.product AND ${active}))`;
 const args=[u,product,product,u];
 const rows=await db.all('SELECT a.*,p.name AS productName,g.progress,g.unlocked'+joins+' ORDER BY a.product,a.achievement LIMIT 41 OFFSET ?',...args,offset);
 const summary=await db.first('SELECT COUNT(*) AS total,COUNT(g.unlocked) AS unlocked,COALESCE(SUM(CASE WHEN g.unlocked IS NOT NULL THEN a.xp ELSE 0 END),0) AS xp'+joins,...args);
 return {items:rows.slice(0,40).map(redactAchievement),summary,next:rows.length>40?offset+40:null};
}
