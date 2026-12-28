// Real Next production build against read-only fixture: checks loading, filtering, links, error and retry.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright-core';
const port=3489,base='http://127.0.0.1:'+port;
const next=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{stdio:'inherit'});
let browser;
try{
 for(let i=0;i<60;i++){try{if((await fetch(base)).ok)break;}catch{}await new Promise(r=>setTimeout(r,500));}
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
 const fixture={items:[{product:'qa-game',name:'QA Game',kind:'GAME',about:'Isolated test fixture',price:0,revision:2,runtime:'windows.exe/1'},{product:'qa-app',name:'QA App',kind:'SOFTWARE',about:'Isolated test fixture',price:0,runtime:'web/1'}]};
 for(const [width,height] of [[1440,900],[390,844],[320,568]]){
  const page=await browser.newPage({viewport:{width,height},serviceWorkers:'block',reducedMotion:'reduce'});page.setDefaultTimeout(90000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  let fail=false;
  await page.route('**/api/v1/catalog',r=>r.fulfill({status:fail?503:200,contentType:'application/json',body:JSON.stringify(fail?{}:fixture)}));
  await page.route('**/api/v1/me',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({profile:null})}));
  await page.goto(base);await page.locator('#catalog').getByRole('heading',{name:'QA Game'}).waitFor();
  assert.ok(await page.locator('#catalog').getByRole('heading',{name:'QA App'}).isVisible());
  assert.ok(await page.locator('[data-aura-diamond] img').evaluate(i=>i.complete&&i.naturalWidth>0));
  await page.getByRole('button',{name:'Animatsiyalar: yoqilgan'}).click();assert.equal(await page.locator('[data-aura-motion]').getAttribute('data-aura-motion'),'off');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow');
  if(process.env.SIGNAL_SCREENSHOTS)await page.screenshot({path:process.env.SIGNAL_SCREENSHOTS+'/storefront-'+width+'.png',fullPage:true});
  await page.getByRole('button',{name:'O‘yinlar',exact:true}).click();assert.equal(await page.locator('#catalog').getByRole('heading',{name:'QA App'}).count(),0);
  await page.getByRole('searchbox').fill('missing');await page.getByText('Mos mahsulot topilmadi.').waitFor();await page.getByRole('searchbox').fill('');
  await page.getByRole('link',{name:'Batafsil',exact:true}).click();await page.locator('#catalog').getByRole('heading',{name:'QA Game'}).waitFor();assert.equal(new URL(page.url()).pathname,'/products/qa-game');
  const link=await page.getByRole('link',{name:'Store’da ochish'}).getAttribute('href');assert.equal(link,'/project-one/platform/?view=product&product=qa-game');
  await page.goto(base+'/marketplace');
  await page.locator('#catalog').getByRole('heading',{name:'QA Game'}).waitFor();
  await page.unroute('**/api/v1/catalog');
  await page.route('**/api/v1/catalog',r=>r.fulfill({status:fail?503:200,contentType:'application/json',body:JSON.stringify(fail?{}:fixture)}));
  fail=true;await page.reload();await page.getByText('Katalogga ulanishning imkoni bo‘lmadi.').waitFor();fail=false;await page.getByRole('button',{name:'Qayta urinish'}).click();await page.locator('#catalog').getByRole('heading',{name:'QA Game'}).waitFor();
  await page.unroute('**/api/v1/me');await page.route('**/api/v1/me',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({profile:{id:'fixture-only',name:'QA'}})}));
  await page.goto(base+'/welcome');await page.locator('[data-aura-diamond]').waitFor();assert.equal(new URL(page.url()).pathname,'/welcome');
  await page.goto(base);await page.waitForURL(u=>u.pathname.replace(/\/$/,'')==='/project-one/platform'&&u.searchParams.get('view')==='home');
  assert.deepEqual(errors,[]);console.log('PASS storefront',width,height,'filter/search/detail/retry');await page.close();
 }
}finally{await browser?.close();next.kill();}
