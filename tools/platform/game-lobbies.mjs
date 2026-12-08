import {asUser,owned,family,guard,sql,id,uuid,limit,fail,active} from './common.mjs';
const login=(c)=>guard("EXISTS(SELECT 1 FROM sessions WHERE id=? AND user_id=? AND datetime(expires_at)>datetime('now'))",c.user.session,c.user.id);
const current=(p,config,edition)=>guard("EXISTS(SELECT 1 FROM so_multiplayer_products m JOIN so_catalog g ON g.product=m.product WHERE m.product=? AND NOT EXISTS(SELECT 1 FROM so_game_integrations i WHERE i.product=m.product) AND m.enabled=1 AND m.revision=? AND g.revision=? AND g.kind='GAME')",p,config,edition);
const liveHost="EXISTS(SELECT 1 FROM sessions s WHERE s.id=l.host_session AND datetime(s.expires_at)>datetime('now'))";
const eligible="EXISTS(SELECT 1 FROM sessions s WHERE s.id=n.session_id AND s.user_id=n.user_id AND datetime(s.expires_at)>datetime('now')) AND EXISTS(SELECT 1 FROM entitlements e WHERE e.user_id=n.user_id AND e.product_id=l.product AND "+active+") AND (NOT EXISTS(SELECT 1 FROM so_children WHERE user_id=n.user_id) OR EXISTS(SELECT 1 FROM so_approvals WHERE child=n.user_id AND product=l.product AND purpose='launch' AND amount=0 AND state='approved' AND expires>unixepoch()))";
export async function gameLobbies(c){
 if(!c.path.startsWith('multiplayer/lobby/'))return;
 if(c.method!=='POST')fail(405,'method_not_allowed');
 if(!c.config.gameLobbies)fail(503,'lobby_service_disabled');
 const u=asUser(c),s=c.user.session,{db,b}=c,action=c.path.slice('multiplayer/lobby/'.length);
 if(!['create','join','status','ready','start','leave'].includes(action))fail(404,'route_missing');
 const allowed=action==='create'?['product']:action==='ready'?['lobby','ready']:['lobby'];
 if(Object.keys(b).some(k=>!allowed.includes(k)))fail(400,'invalid_lobby_request');
 await limit(db,'game-lobby:'+u,30,60);
 if(action==='create'){
  const p=id(b.product),row=await db.first("SELECT m.revision,m.max_players,g.revision AS edition FROM so_multiplayer_products m JOIN so_catalog g ON g.product=m.product WHERE m.product=? AND NOT EXISTS(SELECT 1 FROM so_game_integrations i WHERE i.product=m.product) AND m.enabled=1 AND g.kind='GAME'",p);
  if(!row)fail(404,'multiplayer_not_configured');
  const l=uuid();
  await db.batch([login(c),owned(u,p),family(u,p,'launch',0),current(p,row.revision,row.edition),
   sql('DELETE FROM so_game_lobbies WHERE expires<=unixepoch()'),
   guard('NOT EXISTS(SELECT 1 FROM so_game_lobby_members WHERE session_id=?)',s),
   sql("INSERT INTO so_game_lobbies VALUES(?,?,?,?,?,?,unixepoch()+1800,'waiting')",l,p,s,row.revision,row.edition,row.max_players),
   sql('INSERT INTO so_game_lobby_members(lobby,session_id,user_id) VALUES(?,?,?)',l,s,u)]);
  return {lobby:l,product:p,capacity:row.max_players,state:'waiting',transportReady:false};
 }
 const l=id(b.lobby);
 if(action==='leave'){
  await db.batch([login(c),guard('EXISTS(SELECT 1 FROM so_game_lobby_members WHERE lobby=? AND session_id=? AND user_id=?)',l,s,u),
   sql('DELETE FROM so_game_lobbies WHERE id=? AND host_session=?',l,s),
   sql('DELETE FROM so_game_lobby_members WHERE lobby=? AND session_id=? AND user_id=?',l,s,u)]);
  return {left:true};
 }
 const row=await db.first('SELECT * FROM so_game_lobbies l WHERE id=? AND expires>unixepoch() AND '+liveHost,l);
 if(!row)fail(404,'lobby_unavailable');
 const base=[login(c),owned(u,row.product),family(u,row.product,'launch',0),current(row.product,row.config_revision,row.catalog_revision),
  guard('EXISTS(SELECT 1 FROM so_game_lobbies l WHERE l.id=? AND l.expires>unixepoch() AND '+liveHost+')',l),
  guard('EXISTS(SELECT 1 FROM so_game_lobbies l JOIN so_game_lobby_members n ON n.lobby=l.id AND n.session_id=l.host_session WHERE l.id=? AND '+eligible+')',l)];
 const member=guard('EXISTS(SELECT 1 FROM so_game_lobby_members WHERE lobby=? AND session_id=? AND user_id=?)',l,s,u);
 const waiting=guard("EXISTS(SELECT 1 FROM so_game_lobbies WHERE id=? AND state='waiting')",l);
 if(action==='join'){
  await db.batch([...base,waiting,guard('(SELECT COUNT(*) FROM so_game_lobby_members WHERE lobby=?)<(SELECT capacity FROM so_game_lobbies WHERE id=?)',l,l),
   sql('INSERT INTO so_game_lobby_members(lobby,session_id,user_id) VALUES(?,?,?)',l,s,u)]);
  return {joined:true,lobby:l,product:row.product};
 }
 if(action==='ready'){
  if(typeof b.ready!=='boolean')fail(400,'invalid_ready');
  await db.batch([...base,member,waiting,sql('UPDATE so_game_lobby_members SET ready=? WHERE lobby=? AND session_id=?',Number(b.ready),l,s)]);
  return {ready:b.ready};
 }
 if(action==='start'){
  await db.batch([...base,member,waiting,guard('EXISTS(SELECT 1 FROM so_game_lobbies WHERE id=? AND host_session=?)',l,s),
   guard('(SELECT COUNT(*) FROM so_game_lobby_members WHERE lobby=?)>=2 AND NOT EXISTS(SELECT 1 FROM so_game_lobby_members n JOIN so_game_lobbies l ON l.id=n.lobby WHERE l.id=? AND (n.ready=0 OR NOT ('+eligible+')))',l,l),
   sql("UPDATE so_game_lobbies SET state='started' WHERE id=?",l)]);
  return {state:'started',transportReady:false};
 }
 await db.batch([...base,member]);
 const status=await db.first("SELECT l.product,l.capacity,l.state,l.expires,l.host_session=n.session_id AS host,n.ready,(SELECT COUNT(*) FROM so_game_lobby_members WHERE lobby=l.id) AS members,(SELECT COUNT(*) FROM so_game_lobby_members WHERE lobby=l.id AND ready=1) AS readyCount FROM so_game_lobbies l JOIN so_game_lobby_members n ON n.lobby=l.id WHERE l.id=? AND n.session_id=? AND n.user_id=? AND l.expires>unixepoch()",l,s,u);
 if(!status)fail(404,'lobby_unavailable');
 return {...status,host:Boolean(status.host),ready:Boolean(status.ready),lobby:l,transportReady:false};
}
