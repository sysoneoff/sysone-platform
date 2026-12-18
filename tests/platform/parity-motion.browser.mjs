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
   window.__qaShared=[];
   window.__qaHoldShared=false;
   const start=document.startViewTransition.bind(document);
   document.startViewTransition=function(callback){
     const transition=start(callback);
     const direction=document.documentElement.dataset.sharedMotion;
     const duration=parseFloat(document.documentElement.style.getPropertyValue('--so-shared-ms'));
     void transition.ready.then(()=>{
       const animations=document.getAnimations().filter(a=>a.effect?.pseudoElement?.startsWith('::view-transition')||/^(so-vt-|-ua-view-transition)/.test(a.animationName||''));
       if(window.__qaHoldShared){for(const a of animations){a.pause();a.currentTime=duration*.42;}}
       window.__qaShared.push({direction,duration,animations:animations.map(a=>({name:a.animationName,pseudo:a.effect?.pseudoElement,frames:a.effect?.getKeyframes()}))});
     },()=>{});
     return transition;
   };
   window.__qaParticleDraws=0;
   const clear=CanvasRenderingContext2D.prototype.clearRect;
   CanvasRenderingContext2D.prototype.clearRect=function(...args){
     if(this.canvas.id==='particles')window.__qaParticleDraws++;
     return clear.apply(this,args);
   };
   const animate=Element.prototype.animate;
   Element.prototype.animate=function(frames,options){
     if(this.classList.contains('workspace'))window.__qaMotion.push({frames,options,routeMotion:document.body.dataset.routeMotion});
     return animate.call(this,frames,options);
   };
 });
 const page=await ctx.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(server.url+'/project-one/platform/index.html?view=home');
 await page.locator('#boot').waitFor({state:'hidden'});
 await page.locator('.tile.active').waitFor();
 assert.equal(await page.locator('#boot img').getAttribute('src'),'./assets/rest.png');
 const route=()=>page.evaluate(()=>document.body.dataset.route);
 const settled=()=>page.waitForFunction(()=>!document.documentElement.dataset.sharedMotion&&document.body.dataset.routeMotion!=='true'&&document.querySelector('.workspace').getAnimations().length===0);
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
   const sourceBox=await source.boundingBox();
   await page.evaluate(()=>{window.__qaMotion.length=0;window.__qaShared.length=0;window.__qaHoldShared=true;});
   await source.click();
   await page.waitForFunction(()=>document.body.dataset.route==='store');
   await page.waitForFunction(()=>window.__qaShared.length>0);
   const visual=await page.evaluate(()=>{
     const root=document.documentElement;
     const style=p=>getComputedStyle(root,p);
     return {plan:window.__qaShared[0],oldBlur:style('::view-transition-old(root)').filter,
       newRootOpacity:Number(style('::view-transition-new(root)').opacity),
       contentOpacity:Number(style('::view-transition-new(so-fluid-card)').opacity),
       groupWidth:parseFloat(style('::view-transition-group(so-fluid-card)').width),
       clip:getComputedStyle(document.querySelector('.workspace')).clipPath};
   });
   assert.equal(visual.plan.direction,'open');assert.equal(visual.plan.duration,420);
   assert.match(visual.oldBlur,/blur\(10px\)/);
   console.log("shared motion mid-frame",JSON.stringify(visual));
   assert.equal(visual.newRootOpacity,0);
   assert.ok(visual.contentOpacity>0&&visual.contentOpacity<1,'content cross-fades inside the expanding card');
   assert.ok(visual.groupWidth>sourceBox.width&&visual.groupWidth<width,'shared surface is between card and full window');
   assert.equal(visual.clip,'none');
   console.log('PASS mid-frame card geometry, blurred original Home, deferred content',width,height,Math.round(visual.groupWidth),visual.oldBlur);
   await page.evaluate(()=>{window.__qaHoldShared=false;for(const a of document.getAnimations()){if(a.effect?.pseudoElement?.startsWith('::view-transition')||/^(so-vt-|-ua-view-transition)/.test(a.animationName||''))a.play();}});
   // Escape during expansion reverses the active shared surface or cancels safely.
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
   console.log('PASS shared surface, mid-flight Back, source focus',width,height);
 }
 // Supersede slow data and route animations; latest request wins, never leaves inert shell.
 await page.evaluate(async()=>{
   const {go}=await import('/project-one/platform/app.mjs');
   await Promise.all([go('store'),go('support'),go('library'),go('home')]);
 });
 assert.equal(await route(),'home');
 await settled();
 assert.equal(await page.locator('.workspace').evaluate(n=>n.inert),false);
 // Resize during expansion must clear clip and leave navigable destination.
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
 await page.evaluate(()=>{window.__qaMotion.length=0;window.__qaShared.length=0;});
 await source.click();
 await page.waitForFunction(()=>document.body.dataset.route==='store');
 assert.equal(await page.locator('.workspace').evaluate(n=>n.getAnimations().length),0);
 assert.equal(await page.evaluate(()=>window.__qaMotion.length),0);
 assert.equal(await page.evaluate(()=>window.__qaShared.length),0);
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
