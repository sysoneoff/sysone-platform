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
