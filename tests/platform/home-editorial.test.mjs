import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=n=>readFileSync(new URL('../../public/project-one/platform/'+n,import.meta.url),'utf8');
const a=read('app.mjs'),c=read('platform.css');
const h=a.slice(a.indexOf('function home('),a.indexOf('function selectedRailKey('));
test('Home editorial stage stays connected to the real selection and existing activation',()=>{
 assert.match(h,/const eligible = homeProducts\(account\?state\.lib:\[\], inventory\.account === account \? inventory\.ids : \[\], filter, Boolean\(window\.chrome\?\.webview\)\)/);
 assert.match(h,/const products = filter==='home'\?selectSpace\(eligible,layout\.spaces\.find\(s=>s\.name===layout\.active\)\):eligible/);
 assert.match(h,/\.\.\.products\.map\(p => \(\{k:p\.product/);
 assert.match(h,/el\('div',\{class:'railViewport'\},mask,prev,next\), hero/);
 assert.doesNotMatch(h,/homeRailHeader|homePosition|Sizning platformangiz/);
 assert.match(h,/title.textContent = x.title/);
 assert.match(h,/category.textContent=x.product/);
 assert.match(h,/showWallpaper\(x.product/);
 assert.match(h,/carouselOffset\(mask.clientWidth,active.offsetWidth,active.offsetLeft\)/);
 assert.match(h,/rail.style.transform='none'/);
 assert.match(c,/homeEditorial \.rail\{display:grid/);
 assert.match(h,/return x.product \? launchHomeProduct\(x.product\) : go\(x.k\)/);
 assert.match(h,/btn\('Batafsil',\(\)=>detail\(x.product,go\)\)/);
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

test('Home system rail matches native order and Smart Hub uses actual browser facts',()=>{
 const keys=['store','support','library','hub'];
 let previous=-1;
 for(const key of keys){const i=h.indexOf("{k:'"+key+"'");assert.ok(i>previous);previous=i;}
 assert.ok(h.indexOf('...products.map')>previous);
 assert.match(a,/else if\(name==='hub'\)node=await smartHub\(\)/);
 const hub=a.slice(a.indexOf('async function smartHub()'),a.indexOf('function selectedRailKey()'));
 assert.match(hub,/await warmCatalog\(\)/);
 assert.match(hub,/catalog\.offline/);
 assert.match(hub,/activeAccount\(\)===account/);
 assert.match(hub,/state\.serviceIssues\?\.includes\('library'\)/);
 assert.doesNotMatch(hub,/deviceMemory|hardwareConcurrency|navigator\.storage\.estimate/);
});
