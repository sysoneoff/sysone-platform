// Run against disposable local SQLite; no production network, credentials or data.
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {serve} from '../../tools/platform/local.mjs';
const dir=await mkdtemp(path.join(os.tmpdir(),'sysone-motion-'));
const server=await serve({dir,port:0});
let browser;
try{
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width:1366,height:768},reducedMotion:'no-preference'});
 await ctx.addInitScript(()=>{
   localStorage.setItem('so-device-settings-v1',JSON.stringify({quality:'quality',motionMode:'system'}));
   window.__qaMotion=[];
   window.__qaHoldEntrance=false;
   window.__qaViews=[];
   const start=document.startViewTransition.bind(document);
   document.startViewTransition=function(...args){
     const tr=start(...args),root=document.documentElement;
     const kind=root.dataset.consoleTransition,duration=parseFloat(root.style.getPropertyValue('--so-route-ms'));
     void tr.ready.then(()=>{
       const animations=document.getAnimations().filter(a=>a.animationName?.startsWith('so-console-'));
       if(window.__qaHoldEntrance){for(const a of animations){a.pause();a.currentTime=duration*.45;}}
       window.__qaViews.push({kind,duration,names:animations.map(a=>a.animationName)});
     },()=>{});
     return tr;
   };
   window.__qaParticleDraws=0;
   const clear=CanvasRenderingContext2D.prototype.clearRect;
   CanvasRenderingContext2D.prototype.clearRect=function(...args){
     if(this.canvas.id==='particles')window.__qaParticleDraws++;
     return clear.apply(this,args);
   };
   const animate=Element.prototype.animate;
   Element.prototype.animate=function(frames,options){
     const a=animate.call(this,frames,options);
     if(this.classList.contains('workspace')||this.id==='page'){
       window.__qaMotion.push({frames,options,routeMotion:document.body.dataset.routeMotion});
     }
     return a;
   };
 });
 const page=await ctx.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(server.url+'/project-one/platform/index.html?view=home');
 await page.locator('#boot').waitFor({state:'hidden'});
 await page.locator('.tile.active').waitFor();
 assert.equal(await page.locator('#boot img').getAttribute('src'),'./assets/rest.png');
 const route=()=>page.evaluate(()=>document.body.dataset.route);
 const settled=()=>page.waitForFunction(()=>document.body.dataset.routeMotion!=='true'&&!document.documentElement.dataset.consoleTransition&&document.querySelector('.workspace').getAnimations().length===0);
 const frozen=async()=>{
   await page.waitForFunction(()=>document.body.dataset.scenePaused==='true');
   const draws=await page.evaluate(()=>window.__qaParticleDraws);
   await page.waitForTimeout(220);
   assert.equal(await page.evaluate(()=>window.__qaParticleDraws),draws,'decorative canvas must not redraw while paused');
 };
 const resumed=async()=>{
   await page.waitForFunction(()=>document.body.dataset.scenePaused==='false');
   const draws=await page.evaluate(()=>window.__qaParticleDraws);
   await page.waitForFunction(n=>window.__qaParticleDraws>n,draws);
 };
 await resumed();
 const source=page.locator('[data-rail-key="system:store"]');
 for(const [width,height] of [[1366,768],[390,844]]){
   await page.setViewportSize({width,height});
   await page.evaluate(()=>{window.__qaMotion.length=0;window.__qaViews.length=0;window.__qaHoldEntrance=true;});
   await source.click();
   await page.waitForFunction(()=>document.body.dataset.route==='store');
   await page.waitForFunction(()=>window.__qaViews.length>0);
   const visual=await page.evaluate(()=>{
     const root=document.documentElement,w=document.querySelector('.workspace');
     const old=getComputedStyle(root,'::view-transition-old(root)'),next=getComputedStyle(root,'::view-transition-new(root)');
     const style=getComputedStyle(w);
     return {plan:window.__qaViews[0],oldOpacity:Number(old.opacity),newOpacity:Number(next.opacity),
       oldTransform:old.transform,newTransform:next.transform,clip:style.clipPath,width:w.offsetWidth,rootWidth:parseFloat(getComputedStyle(root,'::view-transition-group(root)').width),workspaceOpacity:Number(style.opacity)};
   });
   console.log('continuous screen mid-frame',JSON.stringify(visual));
   assert.equal(visual.plan.kind,'screen');assert.equal(visual.plan.duration,280);
   assert.equal(visual.oldOpacity,1,'old screen remains fully visible under incoming screen');
   assert.ok(visual.newOpacity>0&&visual.newOpacity<1,'new screen cross-fades over old');
   assert.equal(visual.oldTransform,'none');assert.equal(visual.newTransform,'none');
   assert.equal(visual.workspaceOpacity,1);assert.equal(visual.clip,'none');
   assert.ok(Math.abs(visual.rootWidth-width)<2,'root covers full viewport');
   console.log('PASS uninterrupted full-screen crossfade, no crop',width,height);
   await page.evaluate(()=>{window.__qaHoldEntrance=false;for(const a of document.getAnimations().filter(a=>a.animationName?.startsWith('so-console-')))a.play();});
   // Escape during the entrance cancels safely.
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>document.body.dataset.route==='home');
   await settled();
   assert.equal(await page.evaluate(()=>document.activeElement?.dataset.railKey),'system:store');
   await source.click();
   await page.waitForFunction(()=>document.body.dataset.route==='store');
   await settled();
   await frozen();
   await page.locator('#sectionBack').click();
   await page.waitForFunction(()=>document.body.dataset.route==='home');
   await settled();
   await resumed();
   assert.equal(await page.evaluate(()=>document.activeElement?.dataset.railKey),'system:store');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   console.log('PASS console entrance, mid-flight Back, source focus',width,height);
 }
 // A console tab transition moves only the content region for 180 ms.
 await page.evaluate(()=>{window.__qaViews.length=0;window.__qaHoldEntrance=true;});
 await page.locator('#navigation').getByRole('button',{name:'Kutubxona'}).click();
 await page.waitForFunction(()=>window.__qaViews.length>0);
 const horizontal=await page.evaluate(()=>{
   const root=document.documentElement,old=getComputedStyle(root,'::view-transition-old(so-console-page)'),next=getComputedStyle(root,'::view-transition-new(so-console-page)');
   return {plan:window.__qaViews[0],oldX:new DOMMatrixReadOnly(old.transform).m41,newX:new DOMMatrixReadOnly(next.transform).m41,
     oldOpacity:Number(old.opacity),newOpacity:Number(next.opacity),rootOld:Number(getComputedStyle(root,'::view-transition-old(root)').opacity),
     rootNew:Number(getComputedStyle(root,'::view-transition-new(root)').opacity),headerOpacity:Number(getComputedStyle(document.querySelector('.workspace>header')).opacity)};
 });
 console.log('continuous rail mid-frame',JSON.stringify(horizontal));
 assert.equal(horizontal.plan.kind,'rail');assert.equal(horizontal.plan.duration,180);
 assert.ok(horizontal.oldX<0&&horizontal.newX>0);
 assert.ok(horizontal.oldOpacity>0&&horizontal.newOpacity>0);
 assert.equal(horizontal.rootOld,0);assert.equal(horizontal.rootNew,1);assert.equal(horizontal.headerOpacity,1);
 await page.evaluate(()=>{window.__qaHoldEntrance=false;for(const a of document.getAnimations().filter(a=>a.animationName?.startsWith('so-console-')))a.play();});
 await settled();await page.locator('#navigation').getByRole('button',{name:'Bosh ekran'}).click();await settled();
 console.log('PASS 180ms horizontal rail with stable header and backdrop');
 // Slow data must reveal the bounded loading state under the retained old screen.
 await page.route('**/api/v1/catalog',async route=>{await new Promise(r=>setTimeout(r,750));await route.continue();});
 await page.evaluate(async()=>{const {invalidateCatalog}=await import('/project-one/platform/ui.mjs');invalidateCatalog();window.__qaViews.length=0;window.__qaHoldEntrance=true;});
 await source.click();
 await page.waitForFunction(()=>window.__qaViews.length>0);
 assert.equal(await page.locator('.routePending').isVisible(),true);
 assert.equal(await page.evaluate(()=>Number(getComputedStyle(document.documentElement,'::view-transition-old(root)').opacity)),1);
 await page.evaluate(()=>{window.__qaHoldEntrance=false;for(const a of document.getAnimations().filter(a=>a.animationName?.startsWith('so-console-')))a.play();});
 await page.locator('.storeShell').waitFor();
 await settled();
 await page.unroute('**/api/v1/catalog');
 await page.locator('#sectionBack').click();await settled();
 console.log('PASS delayed catalog keeps outgoing screen and reveals loading state');
 // Older browsers still avoid a fade-to-black or card morph.
 await page.evaluate(()=>{window.__qaSavedVT=document.startViewTransition;document.startViewTransition=undefined;window.__qaMotion.length=0;});
 await source.click();await page.waitForFunction(()=>document.body.dataset.route==='store');await settled();
 const fallback=await page.evaluate(()=>window.__qaMotion);
 assert.equal(fallback.length,1);assert.equal(fallback[0].frames[0].opacity,.86);
 await page.locator('#sectionBack').click();await settled();
 await page.evaluate(()=>{document.startViewTransition=window.__qaSavedVT;delete window.__qaSavedVT;});
 console.log('PASS older-browser compatibility without black-frame fade');
 // Supersede slow data and route animations; latest request wins, never leaves inert shell.
 await page.evaluate(async()=>{
   const {go}=await import('/project-one/platform/app.mjs');
   await Promise.all([go('store'),go('support'),go('library'),go('home')]);
 });
 assert.equal(await route(),'home');
 await settled();
 assert.equal(await page.locator('.workspace').evaluate(n=>n.inert),false);
 // Resize during entrance must settle motion and leave navigable destination.
 await source.click();
 await page.waitForFunction(()=>document.body.dataset.route==='store');
 await page.setViewportSize({width:1000,height:700});
 await settled();
 assert.equal(await page.locator('.workspace').evaluate(n=>n.style.getPropertyValue('view-transition-name')),'');
 assert.equal(await page.locator('.workspace').evaluate(n=>getComputedStyle(n).clipPath),'none');
 await page.locator('#sectionBack').click();
 await page.waitForFunction(()=>document.body.dataset.route==='home');
 await settled();
 console.log('PASS rapid navigation and resize');
 // Keep the moving glass surface smooth without changing its appearance or leaving
 // a paused scene behind after it closes.
 await page.keyboard.press('F8');
 await page.locator('#commandDock[open]').waitFor();
 assert.equal(await page.locator('#commandDock .dockContextCard').count(),4);
 await page.waitForFunction(()=>document.querySelector('#commandDock .dockContextCard:last-child .dockContextValue')?.textContent.trim().length>0);
 await frozen();
 await page.keyboard.press('Escape');
 await page.locator('#commandDock[open]').waitFor({state:'detached'});
 await resumed();
 console.log('PASS no invisible or glass-covered particle redraws; Home resumes');
 // Reduced-motion requests must not retain a WAAPI route animation.
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.waitForFunction(()=>document.body.classList.contains('reduced'));
 await page.evaluate(()=>{window.__qaMotion.length=0;window.__qaViews.length=0;});
 await source.click();
 await page.waitForFunction(()=>document.body.dataset.route==='store');
 assert.equal(await page.locator('.workspace').evaluate(n=>n.getAnimations().length),0);
 assert.equal(await page.evaluate(()=>window.__qaMotion.length),0);
 assert.equal(await page.evaluate(()=>window.__qaViews.length),0);
 await page.locator('#sectionBack').click();
 await page.waitForFunction(()=>document.body.dataset.route==='home');
 assert.equal(await page.evaluate(()=>document.activeElement?.dataset.railKey),'system:store');
 assert.deepEqual(errors,[]);
 console.log('PASS reduced motion, no uncaught browser errors');
 await ctx.close();
}finally{
 await browser?.close();
 await server.close();
 await rm(dir,{recursive:true,force:true});
}
