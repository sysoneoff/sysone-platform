import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=n=>readFileSync(new URL('../../public/project-one/platform/'+n,import.meta.url),'utf8');
test('Store redesign preserves real data, offline gate, filtering and bounded pagination',()=>{
 const s=read('store.mjs');
 assert.match(s,/api\('catalog'\)/);assert.match(s,/if\(!items.length\)\{[\s\S]*?storeEmptyStage[\s\S]*?return root;/);
 assert.match(s,/data.offline\?\[\]:state.lib.map/);
 assert.match(s,/filterCatalog\(items,filters,owned\)/);
 assert.match(s,/rows.slice\(0,limit\)/);
 assert.match(s,/showcase.hidden=!!/);
 assert.match(s,/go\('product',\{product:p.product\}\)/);
 assert.match(s,/storeBrowseBar/);assert.match(s,/storeSpotlightNav/);
});
test('Store layout hides filtered showcase and adapts to narrow screens without new animated effects',()=>{
 const c=read('platform.css');const start=c.indexOf('/* UI-003 — Store:');
 const end=c.indexOf('/* UI-004 — OPEN:',start+1);
 assert.ok(start>=0 && end>start,'Editorial CSS region must be bounded');
 const layer=c.slice(start,end);
 assert.match(layer,/\.storeShowcase\[hidden\]\{display:none\}/);
 assert.match(layer,/max-width:650px/);
 assert.match(layer,/repeat\(2,minmax\(0,1fr\)\)/);
 assert.doesNotMatch(layer,/@keyframes|animation:.*infinite|backdrop-filter:blur|url\(/);
});

test('Single spotlight does not append a literal null and desktop filters stay compact',()=>{
 const s=read('store.mjs');
 assert.match(s,/showcase\.append\(heroBody\);if\(spotlights\.length>1\)showcase\.append\(dots\);drawHero\(\);/);
 assert.doesNotMatch(s,/showcase\.append\([^;]*:null\)/);
 const c=read('platform.css');
 assert.match(c,/#page \.storeObsidian \.storeFilters > :is\(select,button\)\{width:auto;flex:0 1 auto;min-width:0;max-width:100%\}/);
 assert.match(c,/#page \.storeObsidian \.storeFilters > select\{flex:1 1 130px;min-width:0\}/);
});

test('Store visual refinement keeps artwork separate, compact controls and motion gates',()=>{
 const s=read('store.mjs'),c=read('platform.css');
 assert.ok(s.includes("revealStore(heroBody,220)"));assert.ok(s.includes("revealStore(grid,180)"));
 assert.ok(s.includes("motionReduced()||document.body.dataset.quality==='eco'"));
 assert.ok(s.includes("storeAnimations.get(node)?.cancel()"));
 assert.ok(s.includes("runtimeBadge(p.runtime)"));
 const layer=c.slice(c.indexOf('/* UI-005 — Store and Library artwork:'));
 assert.ok(layer.includes('grid-template-areas:"copy art"'));assert.ok(layer.includes('object-fit:contain'));
 assert.ok(layer.includes('border-radius:var(--product-card-radius)!important'));
 assert.ok(layer.includes('body:is(.reduced,[data-quality=eco])'));
 assert.ok(layer.includes('max-width:650px'));
});
