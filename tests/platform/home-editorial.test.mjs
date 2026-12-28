import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=n=>readFileSync(new URL('../../public/project-one/platform/'+n,import.meta.url),'utf8');
const a=read('app.mjs'),c=read('platform.css');
const h=a.slice(a.indexOf('function home('),a.indexOf('function selectedRailKey('));
test('Home editorial stage stays connected to the real selection and existing activation',()=>{
 assert.match(h,/const eligible = homeProducts\(account\?state\.lib:\[\], inventory\.account === account \? inventory\.ids : \[\], filter, Boolean\(window\.chrome\?\.webview\)\)/);
 assert.match(h,/const products = eligible/);
 assert.doesNotMatch(h,/auraGreeting|auraTileIndex|class:'homeSpaces'|selectSpace\(eligible/);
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

test('Home system rail excludes Smart Hub; diagnostics remain available',()=>{
 const keys=['store','support','library'];
 let previous=-1;
 for(const key of keys){const i=h.indexOf("{k:'"+key+"'");assert.ok(i>previous);previous=i;}
 assert.ok(h.indexOf('...products.map')>previous);
 const homeOnly=h.slice(0,h.indexOf('async function smartHub()'));
 assert.doesNotMatch(homeOnly,/\{k:'hub'|btn\('Xizmat holati'/);
 assert.match(a,/else if\(name==='hub'\)node=await smartHub\(\)/);
 const hub=a.slice(a.indexOf('async function smartHub()'),a.indexOf('function selectedRailKey()'));
 assert.match(hub,/await warmCatalog\(\)/);
 assert.match(hub,/catalog\.offline/);
 assert.match(hub,/activeAccount\(\)===account/);
 assert.match(hub,/state\.serviceIssues\?\.includes\('library'\)/);
 assert.doesNotMatch(hub,/deviceMemory|hardwareConcurrency|navigator\.storage\.estimate/);
});

test('Crystal wallpaper is decorative, persistent across routes and honors motion/artwork preferences',()=>{
 const html=read('index.html'),aura=read('aura.css');
 assert.match(html,/class="auraWallpaper" aria-hidden="true"/);
 assert.match(a,/dataset\.auraWallpaper = 'true'/);
 assert.match(a,/dataset\.auraRoute = name/);
 assert.match(html,/id="auraDockEdge"[^>]*aria-controls="navigation"/);
 assert.match(aura,/\.auraGemStage\{[^}]*transition:transform/);
 assert.match(aura,/data-aura-dock-open=true/);
 assert.match(aura,/\.auraWallpaper\{display:none;[^}]*pointer-events:none/);
 assert.match(aura,/\[data-aura-wallpaper=true\]:not\(\[data-hide-home-artwork=true\]\) \.auraWallpaper\{display:block\}/);
 assert.match(aura,/prefers-reduced-motion:reduce/);
 assert.match(aura,/data-quality=eco[^}]*animation:none/);
 assert.match(aura,/@keyframes auraCrystalShine/);
});
