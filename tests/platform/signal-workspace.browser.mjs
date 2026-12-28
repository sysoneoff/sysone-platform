// Actual browser regression against isolated platform HTTP / SQLite.
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {serve} from '../../tools/platform/local.mjs';
const dir=await mkdtemp(path.join(os.tmpdir(),'sysone-orbit-'));
const server=await serve({dir,port:0});
let browser;
try{
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
 for(const [width,height] of [[1440,900],[1280,720],[390,844],[320,568]]){
  const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce',serviceWorkers:'block'});
  page.setDefaultTimeout(120000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(server.url+'/project-one/platform/index.html');
  await page.locator('#boot').waitFor({state:'hidden',timeout:120000}).catch(async e=>{console.error('BOOT',width,await page.locator('#bootStatus').textContent(),errors);throw e;});
  await page.getByRole('heading',{name:'Hisobga kirish'}).waitFor();
  await page.getByRole('button',{name:'Ro‘yxatdan o‘tish',exact:true}).click();
  assert.equal(await page.locator('body').getAttribute('data-aura-auth-mode'),'register');
  await page.getByRole('button',{name:'Mehmon sifatida davom etish'}).click();
  await page.waitForFunction(()=>document.body.dataset.auraRoute==='home');
  const geometry=()=>page.evaluate(()=>{const header=document.querySelector('.workspace>header'),p=document.querySelector('#page');return [header.getBoundingClientRect().height,p.getBoundingClientRect().x,p.getBoundingClientRect().width]});
  const stable=await geometry(),edge=page.locator('#auraDockEdge');
  assert.equal(await page.locator('#navigation').evaluate(n=>n.inert),true,'closed navigation is not focusable');
  const check=async(label)=>{
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,label+' page overflow '+width);
   assert.equal(await edge.getAttribute('aria-expanded'),'false',label+' dock closed');
   assert.equal(await page.locator('#page').isVisible(),true,label+' content');
   assert.equal(await page.evaluate(()=>document.querySelector('#page').getBoundingClientRect().height>80),true,label+' content height');
   assert.deepEqual(await geometry(),stable,label+' geometry');
   console.log('PASS',width,height,label);
  };
  await check('home');
  if(process.env.SIGNAL_SCREENSHOTS)await page.screenshot({path:process.env.SIGNAL_SCREENSHOTS+'/workspace-'+width+'.png'});
  for(const route of ['store','library','settings','support','home']){
   await edge.click();
   await page.waitForFunction(()=>document.body.dataset.auraDockOpen==='true');
   assert.equal(await page.locator('#navigation').evaluate(n=>n.inert),false,'open navigation is keyboard accessible');
   await page.locator('[data-route-key="'+route+'"]').click();
   await page.waitForFunction(r=>document.body.dataset.auraRoute===r,route);
   await page.waitForFunction(()=>!document.querySelector('.routePending:not([hidden])'));
   await check(route);
  }
  await edge.click();await page.keyboard.press('Escape');assert.equal(await edge.getAttribute('aria-expanded'),'false');
  assert.deepEqual(errors,[],'uncaught browser errors');
  await page.close();
 }
}finally{await browser?.close();await server.close();await rm(dir,{recursive:true,force:true});}
