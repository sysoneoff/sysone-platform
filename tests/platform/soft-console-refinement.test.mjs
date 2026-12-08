import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const css=readFileSync(new URL('../../public/project-one/platform/platform.css',import.meta.url),'utf8');
const layer=css.slice(css.indexOf('/* UI-006'));
test('soft console refinement keeps compact, accessible controls without new animation',()=>{
 assert.match(layer,/homeEditorial \.selectionSummary\{flex-direction:row;flex-wrap:wrap/);
 assert.match(layer,/border-radius:18px!important/);
 assert.match(layer,/forced-colors:none/);
 assert.match(layer,/data-quality=eco/);
 assert.match(layer,/prefers-reduced-transparency:reduce/);
 assert.doesNotMatch(layer,/@keyframes|url\(/);
});
