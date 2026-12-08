import {access,checkAccess,asUser,guard,sql,audit,id,number,choice,str,fail,owned,family,limit} from './common.mjs';
const eosFields=['eosOwnership','eosProductId','sandboxId','deploymentId','clientId'];
const baseFields=['product','base','legacyBase','developerType','developerName','mode','provider','enabled'];
const mpFields=['protocol','maxPlayers'];
export function integrationSpec(b){
 if(!b||typeof b!=='object'||Array.isArray(b))fail(400,'invalid_game_integration');
 const mode=choice(b.mode,['singleplayer','multiplayer','both']),provider=choice(b.provider,['none','eos','custom']);
 if((mode==='singleplayer')!==(provider==='none')||typeof b.enabled!=='boolean'||(provider==='none'&&b.enabled))fail(400,'invalid_game_integration');
 const allowed=[...baseFields,...(provider==='none'?[]:mpFields),...(provider==='eos'?eosFields:[])];
 if(Object.keys(b).some(k=>!allowed.includes(k)))fail(400,'invalid_game_integration');
 const developerType=choice(b.developerType,['sysone','external']),developerName=str(b.developerName,1,80);
 if(/[\u0000-\u001f\u007f]/.test(developerName)||(developerType==='sysone'&&developerName!=='SysOne'))fail(400,'invalid_developer_name');
 const v={product:id(b.product),base:number(b.base,0,2147483646),legacyBase:number(b.legacyBase,0,2147483647),developerType,developerName,mode,provider,enabled:b.enabled,eosOwnership:null,eosProductId:null,sandboxId:null,deploymentId:null,clientId:null,protocol:null,maxPlayers:null};
 if(provider!=='none'){
  if(typeof b.protocol!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(b.protocol))fail(400,'invalid_protocol');
  v.protocol=b.protocol;v.maxPlayers=number(b.maxPlayers,2,64);
 }
 if(provider==='eos'){
  v.eosOwnership=choice(b.eosOwnership,['sysone','external']);
  for(const k of eosFields.slice(1)){
   if(typeof b[k]!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_-]{7,127}$/.test(b[k]))fail(400,'invalid_eos_identifier');
   v[k]=b[k];
  }
 }
 return v;
}
export function integrationConfig(r){
 const result={product:r.product,revision:r.revision,developerType:r.developer_type,developerName:r.developer_name,mode:r.mode,provider:r.provider,enabled:!!r.enabled,transport:'game-managed',runtimeVerified:false,status:'configured'};
 if(r.provider!=='none'){result.protocol=r.protocol;result.maxPlayers=r.max_players;}
 if(r.provider==='eos')Object.assign(result,{eosOwnership:r.eos_ownership,eosProductId:r.eos_product_id,sandboxId:r.sandbox_id,deploymentId:r.deployment_id,clientId:r.client_id});
 return result;
}
export const explicitMissing=p=>guard('NOT EXISTS(SELECT 1 FROM so_game_integrations WHERE product=?)',p);
export const explicitCurrent=(p,r)=>guard('EXISTS(SELECT 1 FROM so_game_integrations WHERE product=? AND revision=?)',p,r);
export const eosAvailable=(p,e,d,table)=>guard("NOT EXISTS(SELECT 1 FROM "+table+" WHERE product<>? AND (lower(eos_product_id)=lower(?) OR lower(deployment_id)=lower(?)))",p,e,d);
export async function saveIntegration(c){
 await checkAccess(c,'catalog.write');
 if(c.method!=='POST')fail(405,'method_not_allowed');
 const v=integrationSpec(c.b),u=asUser(c),p=v.product;
 const ops=[access(c,'catalog.write'),guard("EXISTS(SELECT 1 FROM so_catalog WHERE product=? AND kind='GAME')",p),
 guard('COALESCE((SELECT revision FROM so_game_integrations WHERE product=?),0)=?',p,v.base),
 guard('COALESCE((SELECT revision FROM so_multiplayer_products WHERE product=?),0)=?',p,v.legacyBase)];
 if(v.provider==='eos')ops.push(eosAvailable(p,v.eosProductId,v.deploymentId,'so_multiplayer_products'),eosAvailable(p,v.eosProductId,v.deploymentId,'so_game_integrations'));
 ops.push(sql('INSERT INTO so_game_integrations(product,developer_type,developer_name,mode,provider,eos_ownership,eos_product_id,sandbox_id,deployment_id,client_id,protocol,max_players,enabled,revision,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(product) DO UPDATE SET developer_type=excluded.developer_type,developer_name=excluded.developer_name,mode=excluded.mode,provider=excluded.provider,eos_ownership=excluded.eos_ownership,eos_product_id=excluded.eos_product_id,sandbox_id=excluded.sandbox_id,deployment_id=excluded.deployment_id,client_id=excluded.client_id,protocol=excluded.protocol,max_players=excluded.max_players,enabled=excluded.enabled,revision=excluded.revision,updated_by=excluded.updated_by,updated=CURRENT_TIMESTAMP',p,v.developerType,v.developerName,v.mode,v.provider,v.eosOwnership,v.eosProductId,v.sandboxId,v.deploymentId,v.clientId,v.protocol,v.maxPlayers,+v.enabled,v.base+1,u),
 // Existing platform-coordinated lobbies cannot survive migration to game-managed transport.
 sql('DELETE FROM so_game_lobbies WHERE product=?',p),audit(u,'game.integration',p));
 await c.db.batch(ops);
 return {product:p,revision:v.base+1,mode:v.mode,provider:v.provider,runtimeVerified:false};
}
export async function readExplicit(c,p,configOnly){
 const row=await c.db.first("SELECT i.*,g.revision AS catalog_revision,g.kind FROM so_game_integrations i JOIN so_catalog g ON g.product=i.product WHERE i.product=?",p);
 if(!row)return null;
 if(row.kind!=='GAME')return null;
 const u=asUser(c);
 await c.db.batch([owned(u,p),family(u,p,'launch',0),guard("EXISTS(SELECT 1 FROM sessions WHERE id=? AND user_id=? AND datetime(expires_at)>datetime('now'))",c.user.session,u),explicitCurrent(p,row.revision),guard("EXISTS(SELECT 1 FROM so_catalog WHERE product=? AND revision=? AND kind='GAME')",p,row.catalog_revision)]);
 if(configOnly){if(!row.enabled||row.provider==='none')fail(404,'multiplayer_not_configured');return integrationConfig(row);}
 return {product:p,mode:row.mode,provider:row.provider,multiplayerEnabled:!!row.enabled,lobbyEnabled:false,transportReady:false,transport:'game-managed'};
}

 // Read-only snapshot for the currently launched product. No provider tokens or server keys.
export async function runtimeIntegration(c){
 if(c.method!=='POST')fail(405,'method_not_allowed');
 const u=asUser(c),b=c.b,p=id(b.product);
 if(Object.keys(b).some(k=>!['product','account'].includes(k)))fail(400,'invalid_game_integration');
 if(b.account!==u)fail(403,'account_changed');
 await limit(c.db,'game-integration:'+u,30,60);
 const row=await c.db.first("SELECT g.kind,g.revision AS catalog_revision,i.*,m.revision AS legacy_revision FROM so_catalog g LEFT JOIN so_game_integrations i ON i.product=g.product LEFT JOIN so_multiplayer_products m ON m.product=g.product WHERE g.product=?",p);
 if(!row)fail(404,'product_missing');
 await c.db.batch([owned(u,p),family(u,p,'launch',0),
 guard("EXISTS(SELECT 1 FROM sessions WHERE id=? AND user_id=? AND datetime(expires_at)>datetime('now'))",c.user.session,u),
 guard("EXISTS(SELECT 1 FROM so_catalog WHERE product=? AND revision=? AND kind=?)",p,row.catalog_revision,row.kind),
 row.revision?explicitCurrent(p,row.revision):explicitMissing(p),
 guard("COALESCE((SELECT revision FROM so_multiplayer_products WHERE product=?),0)=?",p,row.legacy_revision||0)]);
 const result={product:p,revision:0,mode:row.kind!=='GAME'?'not_applicable':row.legacy_revision?'multiplayer':'singleplayer',provider:row.kind==='GAME'&&row.legacy_revision?'eos':'none',enabled:false,status:row.kind!=='GAME'?'not_applicable':row.legacy_revision?'legacy':'default',transport:'game-managed',runtimeVerified:false};
 if(row.kind!=='GAME'||!row.revision)return result;
 Object.assign(result,{revision:row.revision,mode:row.mode,provider:row.provider,enabled:!!row.enabled,status:'configured'});
 if(result.enabled){
  Object.assign(result,{protocol:row.protocol,maxPlayers:row.max_players});
  if(row.provider==='eos')Object.assign(result,{eosOwnership:row.eos_ownership,eosProductId:row.eos_product_id,sandboxId:row.sandbox_id,deploymentId:row.deployment_id,clientId:row.client_id});
 }
 return result;
}
