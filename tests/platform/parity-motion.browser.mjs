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
 const settled=()=>page.waitForFunction(()=>document.querySelector('.workspace').getAnimations().length===0);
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
   await page.evaluate(()=>window.__qaMotion.length=0);
   await source.click();
   await page.waitForFunction(()=>document.body.dataset.route==='store');
   assert.ok(await page.evaluate(()=>window.__qaMotion.some(a=>a.routeMotion==='true'&&a.options.duration===420&&a.frames.some(f=>f.clipPath?.startsWith('inset(')))));
   // Escape during expansion reverses the currently visible clip instead of queueing.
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
   console.log('PASS fluid expand, mid-flight Back, source focus',width,height);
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
 await page.evaluate(()=>window.__qaMotion.length=0);
 await source.click();
 await page.waitForFunction(()=>document.body.dataset.route==='store');
 assert.equal(await page.locator('.workspace').evaluate(n=>n.getAnimations().length),0);
 assert.equal(await page.evaluate(()=>window.__qaMotion.length),0);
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
