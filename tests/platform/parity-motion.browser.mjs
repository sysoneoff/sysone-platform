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
   window.__qaNativeMorphs=0;
   if(typeof document.startViewTransition==='function'){
     const start=document.startViewTransition.bind(document);
     document.startViewTransition=function(...args){window.__qaNativeMorphs++;return start(...args);};
   }
   window.__qaParticleDraws=0;
   const clear=CanvasRenderingContext2D.prototype.clearRect;
   CanvasRenderingContext2D.prototype.clearRect=function(...args){
     if(this.canvas.id==='particles')window.__qaParticleDraws++;
     return clear.apply(this,args);
   };
   const animate=Element.prototype.animate;
   Element.prototype.animate=function(frames,options){
     const a=animate.call(this,frames,options);
     if(this.classList.contains('workspace')){
       window.__qaMotion.push({frames,options,routeMotion:document.body.dataset.routeMotion});
       if(window.__qaHoldEntrance&&frames[0]?.opacity===0){a.pause();a.currentTime=options.duration*.45;}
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
 const settled=()=>page.waitForFunction(()=>document.body.dataset.routeMotion!=='true'&&document.querySelector('.workspace').getAnimations().length===0);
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
   await page.evaluate(()=>{window.__qaMotion.length=0;window.__qaHoldEntrance=true;});
   await source.click();
   await page.waitForFunction(()=>document.body.dataset.route==='store');
   await page.waitForFunction(()=>window.__qaMotion.some(x=>x.frames[0].opacity===0));
   const visual=await page.evaluate(()=>{
     const ws=document.querySelector('.workspace'),style=getComputedStyle(ws);
     const m=new DOMMatrixReadOnly(style.transform);
     return {plans:window.__qaMotion,opacity:Number(style.opacity),scaleX:m.a,scaleY:m.d,
       translateY:m.f,width:ws.getBoundingClientRect().width,layoutWidth:ws.offsetWidth,
       clip:style.clipPath,wall:getComputedStyle(document.querySelector('#wall')).visibility,
       morphs:window.__qaNativeMorphs};
   });
   console.log('console motion mid-frame',JSON.stringify(visual));
   assert.equal(visual.morphs,0);
   assert.ok(visual.opacity>0&&visual.opacity<1,'screen enters with a smooth fade');
   assert.equal(visual.scaleX,1);assert.equal(visual.scaleY,1);
   assert.ok(visual.translateY>0&&visual.translateY<12,'screen gently slides into place');
   assert.ok(Math.abs(visual.width-visual.layoutWidth)<2,'full size remains constant');
   assert.equal(visual.clip,'none');assert.equal(visual.wall,'visible');
   assert.equal(visual.plans[0].options.duration+visual.plans.at(-1).options.duration,280);
   console.log('PASS full-size console fade, persistent wallpaper, no crop',width,height);
   await page.evaluate(()=>{window.__qaHoldEntrance=false;for(const a of document.querySelector('.workspace').getAnimations())a.play();});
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
 await page.evaluate(()=>{window.__qaMotion.length=0;});
 await source.click();
 await page.waitForFunction(()=>document.body.dataset.route==='store');
 assert.equal(await page.locator('.workspace').evaluate(n=>n.getAnimations().length),0);
 assert.equal(await page.evaluate(()=>window.__qaMotion.length),0);
 assert.equal(await page.evaluate(()=>window.__qaNativeMorphs),0);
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
