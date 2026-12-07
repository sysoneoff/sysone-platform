import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=n=>readFileSync(new URL('../../public/project-one/platform/'+n,import.meta.url),'utf8');
const a=read('app.mjs'),c=read('platform.css');
const h=a.slice(a.indexOf('function home('),a.indexOf('function selectedRailKey('));
test('Home editorial stage stays connected to the real selection and existing activation',()=>{
 assert.match(h,/homeProducts\(state.lib/);
 assert.match(h,/el\('div',\{class:'railViewport'\},mask,prev,next\), hero/);
 assert.doesNotMatch(h,/homeRailHeader|homePosition|Sizning platformangiz/);
 assert.match(h,/title.textContent = x.title/);
 assert.match(h,/category.textContent=x.product/);
 assert.match(h,/showWallpaper\(x.product/);
 assert.match(h,/carouselOffset\(mask.clientWidth, active.offsetWidth, active.offsetLeft\)/);
 assert.match(h,/consoleRow.style.setProperty\('--home-anchor',anchor\+'px'\)/);
 assert.match(h,/return x.product \? detail\(x.product,go\) : go\(x.k\)/);
 assert.match(h,/prev.disabled=i===0;next.disabled=i===items.length-1/);
});
test('Home layout has bounded short-screen rules and no new animated effects',()=>{
 const start=c.indexOf('/* UI-002 — Home editorial composition.');
 const end=c.indexOf('/* UI-003 — Store:',start+1);
 assert.ok(start>=0 && end>start,'Editorial CSS region must be bounded');
 const layer=c.slice(start,end);
 assert.match(layer,/max-height:520px/);
 assert.match(layer,/max-height:360px/);
 assert.match(layer,/homeAction:focus-visible/);
 assert.doesNotMatch(layer,/homeRailHeader|homePosition/);
 assert.doesNotMatch(layer,/@keyframes|backdrop-filter:blur|url\(/);
});
