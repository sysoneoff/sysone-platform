// Actual browser regression against isolated platform HTTP / SQLite.
import assert from 'node:assert/strict';
import {mkdtemp,rm,readdir,readFile,mkdir} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {serve} from '../../tools/platform/local.mjs';
const dir=await mkdtemp(path.join(os.tmpdir(),'sysone-orbit-'));
const mailDir=path.join(dir,'mail');await mkdir(mailDir,{recursive:true});
const server=await serve({dir,port:0,mailDir});
let browser;
try{
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
 for(const [width,height] of [[1920,1080],[1440,900],[1280,720],[390,844],[320,568]]){
  const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce',serviceWorkers:'block'});
  page.setDefaultTimeout(120000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(server.url+'/project-one/platform/index.html');
  await page.locator('#boot').waitFor({state:'hidden',timeout:120000}).catch(async e=>{console.error('BOOT',width,await page.locator('#bootStatus').textContent(),errors);throw e;});
  await page.getByRole('heading',{name:'Hisobga kirish'}).waitFor();
  assert.ok(!(await page.locator('.authPanel').innerText()).split('\n').some(line=>line.trim()==='null'),'auth has no raw null text');
  await page.getByRole('button',{name:'Ro‘yxatdan o‘tish',exact:true}).click();
  assert.equal(await page.locator('body').getAttribute('data-aura-auth-mode'),'register');
  assert.ok(!(await page.locator('.authPanel').innerText()).split('\n').some(line=>line.trim()==='null'),'registration has no raw null text');
  await page.getByRole('button',{name:'Mehmon sifatida davom etish'}).click();
  await page.waitForFunction(()=>document.body.dataset.auraRoute==='home');
  const geometry=()=>page.evaluate(()=>{const header=document.querySelector('.workspace>header'),p=document.querySelector('#page');return [header.getBoundingClientRect().height,p.getBoundingClientRect().x,p.getBoundingClientRect().width]});
  const stable=await geometry(),edge=page.locator('#auraDockEdge');
  assert.equal(await page.locator('#navigation').evaluate(n=>n.inert),true,'closed navigation is not focusable');
  assert.equal(await edge.evaluate(n=>getComputedStyle(n).backgroundColor),'rgba(0, 0, 0, 0)','edge has no fill');
  assert.equal(await edge.evaluate(n=>getComputedStyle(n).borderLeftWidth),'0px','edge has no border');
  assert.equal(await edge.locator('.auraEdgeGlyph').evaluate(n=>getComputedStyle(n).visibility),'visible');
  const check=async(label)=>{
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,label+' page overflow '+width);
   assert.equal(await edge.getAttribute('aria-expanded'),'false',label+' dock closed');
   assert.equal(await page.locator('#page').isVisible(),true,label+' content');
   assert.equal(await page.evaluate(()=>document.querySelector('#page').getBoundingClientRect().height>80),true,label+' content height');
   assert.deepEqual(await geometry(),stable,label+' geometry');
   console.log('PASS',width,height,label);
  };
  await check('home');
  const cardRects=await page.locator('.tile').evaluateAll(nodes=>nodes.map(n=>({rect:n.getBoundingClientRect().toJSON(),opacity:Number(getComputedStyle(n).opacity)})));
  assert.ok(cardRects.length>=3,'system cards rendered');
  for(const c of cardRects)assert.ok(c.rect.width>20&&c.rect.height>20&&c.rect.top<height&&c.rect.bottom>0&&c.opacity>0,'card has visible geometry');
  assert.equal(await page.locator('.auraGreeting,.auraTileIndex,.homeSpaces').count(),0,'home has no greeting, card numbers or spaces selector');
  if(process.env.SIGNAL_SCREENSHOTS)await page.screenshot({path:process.env.SIGNAL_SCREENSHOTS+'/workspace-'+width+'.png'});
  for(const route of ['store','library','settings','support','home']){
   await edge.click({position:{x:24,y:35}});
   await page.waitForFunction(()=>document.body.dataset.auraDockOpen==='true');
   assert.equal(await page.locator('#navigation').evaluate(n=>n.inert),false,'open navigation is keyboard accessible');
   assert.equal(await edge.locator('.auraEdgeGlyph').evaluate(n=>getComputedStyle(n).visibility),'hidden','open navigation hides cue');
   await page.locator('[data-route-key="'+route+'"]').click();
   await page.waitForFunction(r=>document.body.dataset.auraRoute===r,route);
   await page.waitForFunction(()=>!document.querySelector('.routePending:not([hidden])'));
   await check(route);
  }
  await edge.click({position:{x:24,y:35}});await page.keyboard.press('Escape');assert.equal(await edge.getAttribute('aria-expanded'),'false');
  // Exercise the actual signed-in first-run path; guest-only tests missed the overlay.
  await page.goto(server.url+'/project-one/platform/index.html?view=signin');
  await page.locator('#boot').waitFor({state:'hidden'});
  await page.getByRole('button',{name:'Email orqali davom etish'}).click();
  await page.getByLabel('Email',{exact:true}).fill('halo-'+width+'@example.test');
  await page.getByLabel('Profil nomi').fill('AURA Layout QA');
  const beforeMail=new Set(await readdir(mailDir));
  await page.getByRole('button',{name:'Kod yuborish'}).click();
  await page.getByLabel('Tasdiqlash kodi').waitFor();
  const message=(await readdir(mailDir)).find(x=>!beforeMail.has(x));
  assert.ok(message,'QA email generated');
  await page.getByLabel('Tasdiqlash kodi').fill(JSON.parse(await readFile(path.join(mailDir,message),'utf8')).code);
  await page.getByRole('button',{name:'Tasdiqlash',exact:true}).click();
  const tip=page.locator('#auraDockTip');await tip.waitFor();
  assert.equal(await page.locator('.auraGreeting,.auraTileIndex,.homeSpaces').count(),0,'authenticated home is equally minimal');
  const bounds=await tip.evaluate(n=>{const box=n.getBoundingClientRect();return {box:[box.x,box.y,box.right,box.bottom],children:[...n.children].map(c=>{const b=c.getBoundingClientRect();return [b.left,b.top,b.right,b.bottom]})};});
  assert.ok(bounds.box[0]>=0&&bounds.box[1]>=0&&bounds.box[2]<=width+1&&bounds.box[3]<=height+1,'tip in viewport');
  for(const [x,y,r,b] of bounds.children)assert.ok(x>=bounds.box[0]&&y>=bounds.box[1]&&r<=bounds.box[2]+1&&b<=bounds.box[3]+1,'all tip copy contained');
  await tip.getByRole('button',{name:'Tushundim'}).click();
  assert.equal(await tip.count(),0);
  await edge.click({position:{x:24,y:35}});await page.waitForFunction(()=>document.body.dataset.auraDockOpen==='true');
  const navLayout=await page.locator('#navigation').evaluate(n=>({height:n.getBoundingClientRect().height,box:getComputedStyle(n).backgroundColor,blur:getComputedStyle(n,'::before').backdropFilter,labels:[...n.querySelectorAll('.auraNavLabel')].map(x=>({width:x.clientWidth,scroll:x.scrollWidth,left:x.getBoundingClientRect().left}))}));
  console.log('HALO dock geometry',width,height,JSON.stringify(navLayout));
  assert.ok(navLayout.height>=height-2,'dock full height');
  assert.equal(navLayout.box,'rgba(0, 0, 0, 0)');
  assert.ok(navLayout.blur.includes('blur('));
  for(const l of navLayout.labels)assert.ok(l.scroll<=l.width+1,'nav text untruncated');
  await page.keyboard.press('Escape');
  await page.keyboard.press('F8');
  await page.locator('#commandDock[open]').waitFor();
  assert.ok((await page.locator('#commandDock').evaluate(n=>getComputedStyle(n,'::backdrop').backdropFilter)).includes('blur('),'control center backdrop blur');
  const frame=await page.locator('#commandDock').evaluate(n=>{const s=getComputedStyle(n);return {fill:s.backgroundColor,image:s.backgroundImage,border:s.borderTopWidth,shadow:s.boxShadow};});
  assert.deepEqual(frame,{fill:'rgba(0, 0, 0, 0)',image:'none',border:'0px',shadow:'none'},'no command center outer card');
  const audio=page.locator('#commandDock').getByRole('button',{name:'Ovoz',exact:true});
  await audio.hover();
  await page.locator('#dockPanel').getByLabel('Ovoz balandligi').waitFor();
  await page.locator('#dockPanel').getByLabel('Ovoz balandligi').focus();
  assert.equal(await page.locator('#dockPanel').isVisible(),true,'hover controls remain interactive');
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'Profil',exact:true}).click();
  await page.locator('#page.profilePage .accountActionGrid').waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'profile no horizontal overflow');
  await page.locator('#page.profilePage .accountAction').first().waitFor();
  assert.equal(await page.locator('.auraWallGem').evaluate(n=>getComputedStyle(n).transform),'none','crystal does not rotate');
  console.log('PASS authenticated hint containment, dock blur, hover controls and profile',width,height);
  assert.deepEqual(errors,[],'uncaught browser errors');
  await page.close();
 }

 // Do not let animation hide cards while a slow GPU is compositing the entrance.
 const liveMotion=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'no-preference',serviceWorkers:'block'});
 await liveMotion.goto(server.url+'/project-one/platform/index.html?view=home');
 await liveMotion.locator('#boot').waitFor({state:'hidden'});
 if(await liveMotion.getByRole('button',{name:'Mehmon sifatida davom etish'}).isVisible())await liveMotion.getByRole('button',{name:'Mehmon sifatida davom etish'}).click();
 await liveMotion.locator('.tile.active').waitFor({state:'visible'});
 assert.equal(await liveMotion.locator('.auraEdgeGlyph').evaluate(n=>getComputedStyle(n).animationName),'auraEdgeInvite','closed cue animates with full motion');
 const animationFrames=await liveMotion.evaluate(async()=>{
  const snapshots=[];
  for(let i=0;i<12;i++){await new Promise(requestAnimationFrame);snapshots.push([...document.querySelectorAll('.tile')].map(n=>({opacity:Number(getComputedStyle(n).opacity),width:n.getBoundingClientRect().width,height:n.getBoundingClientRect().height})));}
  return snapshots;
 });
 assert.ok(animationFrames.every(f=>f.length>=3&&f.every(x=>x.opacity>0&&x.width>20&&x.height>20)),'all cards remain painted in entrance frames');
 console.log('PASS full-motion 1366x768 cards never hidden');
 await liveMotion.close();
 // Fixture-only Store: isolated browser intercept, no real products or account writes.
 const storefront=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'no-preference',serviceWorkers:'block'});
 const art='https://raw.githubusercontent.com/sysoneoff/qa-media/'+ 'a'.repeat(40)+'/';
 const items=[{product:'qa-game',name:'QA Game',kind:'GAME',about:'Fixture',price:0,runtime:'windows.exe/1',media:{cover:art+'a.png',banner:art+'banner-a.png',foreground:art+'front.png'}},{product:'qa-app',name:'QA App',kind:'SOFTWARE',about:'Fixture',price:0,runtime:'web/1',media:{cover:art+'b.png',banner:art+'banner-b.png'}}];
 await storefront.route('**/api/v1/catalog',r=>r.fulfill({contentType:'application/json',body:JSON.stringify({items})}));
 const testArt=await readFile(new URL('../../public/project-one/platform/assets/rest.png',import.meta.url));
 await storefront.route(art+'*',r=>r.fulfill({contentType:'image/png',body:testArt}));
 await storefront.goto(server.url+'/project-one/platform/index.html?view=home');
 await storefront.locator('#boot').waitFor({state:'hidden'});
 if(await storefront.getByRole('button',{name:'Mehmon sifatida davom etish'}).isVisible())await storefront.getByRole('button',{name:'Mehmon sifatida davom etish'}).click();
 await storefront.locator('[data-rail-key="system:store"]').click();
 await storefront.locator('.storeCard[data-product-key="qa-game"]').waitFor();
 const card=storefront.locator('.storeCard[data-product-key="qa-game"]');
 await card.hover();
 await storefront.waitForFunction(()=>document.querySelector('.auraWallBanner img')?.src.endsWith('banner-a.png'));
 await storefront.waitForFunction(()=>getComputedStyle(document.querySelector('.storeCardForeground')).transform!=='none');
 assert.ok(await card.locator('.storeCardForeground').isVisible());
 assert.ok(await storefront.locator('.auraWallBanner img').evaluate(n=>getComputedStyle(n).filter.includes('blur(')));
 await storefront.locator('.storeCard[data-product-key="qa-app"]').focus();
 await storefront.waitForFunction(()=>document.querySelector('.auraWallBanner img')?.src.endsWith('banner-b.png'));
 await storefront.setViewportSize({width:390,height:844});
 assert.ok(await storefront.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'showroom mobile overflow');
 await storefront.close();
 console.log('PASS Showroom hover/focus, foreground layer, blurred selected banner and mobile width');
}finally{await browser?.close();await server.close();await rm(dir,{recursive:true,force:true});}
