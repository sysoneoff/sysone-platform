// Real local backend, real shell modules and browser; no fake production statistics.
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,rm,readFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';
import {hash} from '../../tools/platform/common.mjs';
const root=path.resolve(process.env.SYSONE_UI_ROOT||'.');
const baseline=process.env.SYSONE_UI_BASELINE==='1';
const output=path.resolve(process.env.SYSONE_QA_OUTPUT||'ui-evidence');
const {serve}=await import(pathToFileURL(path.join(root,'tools/platform/local.mjs')).href);
const dir=await mkdtemp(path.join(os.tmpdir(),'sysone-console3-'));
await mkdir(output,{recursive:true});
const server=await serve({dir,port:0});
let browser;
try{
 for(const [u,r] of [['ui-owner','OWNER'],['ui-admin','USER']]){
  await server.db.batch([
   ['INSERT INTO users(id,name,role) VALUES(?,?,?)',u,u,r],
   ["INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES(?,?,?,datetime('now','+1 hour'))",u+'-session',u,hash(u+'-token')]
  ]);
 }
 await server.db.batch([['INSERT INTO so_stepups VALUES(?,unixepoch()+3600)','ui-owner-session'],['INSERT INTO so_grants VALUES(?,?,?)','ui-admin','catalog.write','ui-owner']]);
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 const context=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce'});
 await context.addCookies([{name:'sysone_session',value:'ui-owner-token',url:server.url,httpOnly:true,sameSite:'Lax'}]);
 const page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.setDefaultTimeout(15000);
 const url=server.url+'/project-one/platform/index.html';
 const open=async(view,selector)=>{await page.goto(url+'?view='+view);await page.locator(selector).first().waitFor({state:'visible'});await page.locator('#boot').waitFor({state:'hidden'});};
 const check=async(name,width,height)=>{
  await page.setViewportSize({width,height});
  await page.screenshot({path:path.join(output,name+'-'+width+'.png')});
  const dimensions=await page.evaluate(()=>{const p=document.querySelector('#page');return {document:document.documentElement.scrollWidth,viewport:innerWidth,page:p.scrollWidth,client:p.clientWidth};});
  if(!baseline){assert.ok(dimensions.document<=dimensions.viewport+2,JSON.stringify({name,width,dimensions}));assert.ok(dimensions.page<=dimensions.client+2,JSON.stringify({name,width,dimensions}));}
  console.log('CAPTURE',name,width,JSON.stringify(dimensions));
 };
 await page.setViewportSize({width:1366,height:768});
 for(const [view,selector] of [['home','.tile.active'],['library','#page .libraryPanel, #page .libraryHeading, #page .empty'],['store','#page .storeShell, #page .storeEmptyStage'],['settings','.settingsShell'],['support','#page .pane'],['owner','.ownerV2']]){
  await open(view,selector);
  if(view==='owner'){
   await page.locator('.ownerMetricGroup').first().waitFor();
   if(!baseline){assert.ok(await page.locator('.ownerV3NavGroup').count()>=3);assert.ok(await page.locator('.ownerV3OverviewActions button').count()>0);}
  }
  for(const [w,h] of [[1366,768],[1920,1080],[390,844]])await check(view,w,h);
  if(view==='owner'){
   await page.setViewportSize({width:1366,height:768});
   await page.locator('.ownerV2Rail').getByRole('button',{name:'Adminlar',exact:true}).click();
   await page.getByRole('heading',{name:'Tayinlangan adminlar',exact:true}).waitFor();
   if(!baseline)assert.equal(await page.locator('.ownerV3AdminGrid').count(),1);
   await check('admins',1366,768);await check('admins',390,844);
   await page.setViewportSize({width:1366,height:768});
   await page.locator('.ownerV2Rail').getByRole('button',{name:'Mahsulotlar',exact:true}).click();
   if(!baseline){
    await page.locator('.ownerV3Subnav').getByRole('button',{name:'Mahsulotlar va nashr',exact:true}).click();
    await page.locator('.publisher').waitFor();
    await check('publisher',1366,768);
   }
  }
 }
 assert.deepEqual(errors,[]);
 await context.close();
 const delegate=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce',viewport:{width:1366,height:768}});
 await delegate.addCookies([{name:'sysone_session',value:'ui-admin-token',url:server.url,httpOnly:true,sameSite:'Lax'}]);
 const admin=await delegate.newPage();
 await admin.goto(url+'?view=owner');
 const rail=admin.locator('.ownerV2Rail');
 await rail.waitFor();
 assert.equal(await rail.getByRole('button',{name:'Adminlar',exact:true}).count(),0);
 assert.equal(await rail.getByRole('button',{name:'Moliya',exact:true}).count(),0);
 assert.equal(await rail.getByRole('button',{name:'Mahsulotlar',exact:true}).count(),1);
 await admin.screenshot({path:path.join(output,'delegated-admin.png')});
 await delegate.close();
 if(!baseline){
  // Verify actual computed cascade rather than just checking that CSS contains a declaration.
  const fixture=await browser.newPage({viewport:{width:1366,height:768}});
  const css=await readFile(path.join(root,'public/project-one/platform/platform.css'),'utf8');
  await fixture.setContent('<style>'+css+'</style><main id="page"><section class="sectionArticle"><div class="actions"><button id="primary" class="primary">Play</button><button id="secondary">Repair</button></div><nav class="settingsNav"><button id="nav" class="settingsNavItem">Network</button></nav></section></main>');
  await fixture.evaluate(()=>{document.body.dataset.quality='quality';document.documentElement.style.setProperty('--glass-blur','8px');});
  const computed=id=>fixture.locator('#'+id).evaluate(e=>{const s=getComputedStyle(e);return {border:s.borderTopWidth,radius:s.borderTopLeftRadius,background:s.backgroundColor,blur:s.backdropFilter,width:e.getBoundingClientRect().width};});
  const p=await computed('primary'),q=await computed('secondary'),n=await computed('nav');
  assert.equal(p.border,'1px',JSON.stringify(p));assert.equal(p.radius,'8px');assert.equal(p.blur,'blur(6px)');
  assert.equal(q.border,'1px',JSON.stringify(q));assert.equal(q.radius,'8px');assert.notEqual(q.background,'rgba(0, 0, 0, 0)');
  assert.equal(n.border,'0px',JSON.stringify(n));
  assert.ok(p.width<200&&q.width<200,JSON.stringify({p,q}));
  await fixture.locator('#secondary').hover();assert.equal((await computed('secondary')).blur,'blur(6px)');
  await fixture.screenshot({path:path.join(output,'minimal-glass-buttons.png')});
  await fixture.evaluate(()=>{document.body.dataset.quality='eco';});
  assert.equal((await computed('primary')).blur,'none');assert.equal((await computed('secondary')).blur,'none');
  await fixture.close();
  console.log('PASS compact semantic glass, open navigation, hover blur and Eco fallback');
 }
 console.log('PASS real Owner/Admin scope visibility and responsive shell captures');
}finally{await browser?.close();await server.close();await rm(dir,{recursive:true,force:true});}
