// Isolated real Chromium layout regression, no login or remote server required.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
const css=await readFile(new URL('../../public/project-one/platform/platform.css',import.meta.url),'utf8');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
try{
 const page=await browser.newPage();
 for(const width of [1649,1366,768,390]){
  await page.setViewportSize({width,height:900});
  await page.setContent('<style>'+css+'</style><main id="page"><section class="pane"><div class="list" id="list"><button class="primary" id="support">Murojaat ochish</button><form class="controls"><label>Mavzu<input id="input"></label><button type="submit" class="primary" id="submit">Yuborish</button></form><button class="fullWidthAction" id="wide">Intentional full width</button></div><div class="storageMetric" id="metric"><button id="storage">Tahrirlash</button></div><div class="publisherEntries"><button class="publisherEntry" id="entry">Product entry</button></div></section></main>');
  const sizes=await page.evaluate(()=>Object.fromEntries(['list','support','submit','wide','input','metric','storage','entry'].map(id=>[id,document.getElementById(id).getBoundingClientRect().width])));
  for(const id of ['support','submit','storage'])assert.ok(sizes[id]<sizes.list*.85,JSON.stringify({width,id,sizes}));
  assert.ok(Math.abs(sizes.wide-sizes.list)<2);
  assert.ok(Math.abs(sizes.input-sizes.list)<2);
  assert.ok(Math.abs(sizes.entry-sizes.list)<2);
  console.log('PASS',width,sizes);
 }
}finally{await browser.close();}
