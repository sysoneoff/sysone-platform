import {asUser,access,checkAccess,owned,family,guard,audit,sql,id,number,limit,fail} from './common.mjs';

import {integrationConfig,saveIntegration,readExplicit,explicitMissing,eosAvailable,runtimeIntegration} from './game-integrations.mjs';

const fields=['product','base','eosProductId','sandboxId','deploymentId','clientId','protocol','maxPlayers','enabled'];
export function multiplayerSpec(b) {
  if (!b || typeof b!=='object' || Array.isArray(b) || Object.keys(b).some(k=>!fields.includes(k))) fail(400,'invalid_multiplayer_configuration');
  const identifier=x=>{
    if(typeof x!=='string'||! /^(?:[A-Za-z0-9][A-Za-z0-9_-]{7,127})$/.test(x)) fail(400,'invalid_eos_identifier');
    return x;
  };
  if(typeof b.enabled!=='boolean'||typeof b.protocol!=='string'||! /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(b.protocol)) fail(400,'invalid_multiplayer_configuration');
  return {product:id(b.product),base:number(b.base,0,2147483646),eosProductId:identifier(b.eosProductId),sandboxId:identifier(b.sandboxId),deploymentId:identifier(b.deploymentId),clientId:identifier(b.clientId),protocol:b.protocol,maxPlayers:number(b.maxPlayers,2,64),enabled:b.enabled};
}
function publicConfig(r) {
  return {product:r.product,revision:r.revision,provider:'eos',transport:'listen-server-p2p',eosProductId:r.eos_product_id,sandboxId:r.sandbox_id,deploymentId:r.deployment_id,clientId:r.client_id,protocol:r.protocol,maxPlayers:r.max_players,enabled:Boolean(r.enabled),status:'configured',runtimeVerified:false};
}
export async function multiplayer(c) {
  const {path,method,db,b}=c;
  if(path==='multiplayer/integration')return runtimeIntegration(c);
  if(path==='owner/game-integration')return saveIntegration(c);
  if(path==='owner/multiplayer') {
    await checkAccess(c,'catalog.write');
    if(method==='GET') {
      const rows=await db.all("SELECT g.product,g.name,m.eos_product_id,m.sandbox_id,m.deployment_id,m.client_id,m.protocol,m.max_players,m.enabled,m.revision FROM so_catalog g LEFT JOIN so_multiplayer_products m ON m.product=g.product WHERE g.kind='GAME' ORDER BY g.name");
      const explicit=new Map((await db.all("SELECT i.* FROM so_game_integrations i JOIN so_catalog g ON g.product=i.product WHERE g.kind='GAME'")).map(r=>[r.product,r]));
      return {provider:'eos',items:rows.map(r=>{
        const i=explicit.get(r.product),integration=i?integrationConfig(i):null;
        return {product:r.product,name:r.name,mode:integration?.mode||(r.revision?'multiplayer':'singleplayer'),configuration:integration?(integration.provider==='none'?null:integration):(r.revision?publicConfig(r):null),integration,legacyRevision:r.revision||0};
      }),runtimeVerified:false};
    }
    if(method!=='POST') fail(405,'method_not_allowed');
    const v=multiplayerSpec(b),u=asUser(c);
    await db.batch([
      access(c,'catalog.write'),
      explicitMissing(v.product),eosAvailable(v.product,v.eosProductId,v.deploymentId,'so_game_integrations'),
      guard("EXISTS(SELECT 1 FROM so_catalog WHERE product=? AND kind='GAME')",v.product),
      guard('COALESCE((SELECT revision FROM so_multiplayer_products WHERE product=?),0)=?',v.product,v.base),
      sql('INSERT INTO so_multiplayer_products(product,eos_product_id,sandbox_id,deployment_id,client_id,protocol,max_players,enabled,revision,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(product) DO UPDATE SET eos_product_id=excluded.eos_product_id,sandbox_id=excluded.sandbox_id,deployment_id=excluded.deployment_id,client_id=excluded.client_id,protocol=excluded.protocol,max_players=excluded.max_players,enabled=excluded.enabled,revision=excluded.revision,updated_by=excluded.updated_by,updated=CURRENT_TIMESTAMP',v.product,v.eosProductId,v.sandboxId,v.deploymentId,v.clientId,v.protocol,v.maxPlayers,Number(v.enabled),v.base+1,u),
      audit(u,'multiplayer.configure',v.product)
    ]);
    return {product:v.product,revision:v.base+1,status:'configured',runtimeVerified:false};
  }
  if(path==='multiplayer/mode') {
    if(method!=='POST')fail(405,'method_not_allowed');
    const u=asUser(c),p=id(b.product);
    await limit(db,'multiplayer-mode:'+u,30,60);
    const explicit=await readExplicit(c,p,false);if(explicit)return explicit;
    const row=await db.first("SELECT g.revision,g.kind,m.revision AS config_revision,m.enabled FROM so_catalog g LEFT JOIN so_multiplayer_products m ON m.product=g.product WHERE g.product=?",p);
    if(!row)fail(404,'product_missing');
    await db.batch([explicitMissing(p),owned(u,p),family(u,p,'launch',0),guard("EXISTS(SELECT 1 FROM sessions WHERE id=? AND user_id=? AND datetime(expires_at)>datetime('now'))",c.user.session,u),guard("EXISTS(SELECT 1 FROM so_catalog g LEFT JOIN so_multiplayer_products m ON m.product=g.product WHERE g.product=? AND g.revision=? AND COALESCE(m.revision,0)=?)",p,row.revision,row.config_revision??0)]);
    return {product:p,mode:row.kind!=='GAME'?'not_applicable':row.config_revision?'multiplayer':'singleplayer',multiplayerEnabled:row.kind==='GAME'&&Boolean(row.enabled),lobbyEnabled:row.kind==='GAME'&&Boolean(row.enabled)&&!!c.config.gameLobbies,transportReady:false};
  }
  if(path==='multiplayer/config') {
    if(method!=='POST') fail(405,'method_not_allowed');
    const u=asUser(c),p=id(b.product);
    await limit(db,'multiplayer-config:'+u,30,60);
    const explicit=await readExplicit(c,p,true);if(explicit)return explicit;
    const row=await db.first("SELECT m.* FROM so_multiplayer_products m JOIN so_catalog g ON g.product=m.product WHERE m.product=? AND m.enabled=1 AND g.kind='GAME'",p);
    if(!row) fail(404,'multiplayer_not_configured');
    await db.batch([
      explicitMissing(p),owned(u,p),family(u,p,'launch',0),
      guard("EXISTS(SELECT 1 FROM sessions WHERE id=? AND user_id=? AND datetime(expires_at)>datetime('now'))",c.user.session,u),
      guard("EXISTS(SELECT 1 FROM so_multiplayer_products m JOIN so_catalog g ON g.product=m.product WHERE m.product=? AND m.revision=? AND m.enabled=1 AND g.kind='GAME')",p,row.revision)
    ]);
    return publicConfig(row);
  }
}
