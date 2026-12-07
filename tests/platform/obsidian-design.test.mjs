import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const read=n=>readFileSync(new URL('../../public/project-one/platform/'+n,import.meta.url),'utf8');
const css=read('platform.css'),layer=css.slice(css.indexOf('/* SYSONE UI 2.0 — OBSIDIAN.'));
test('Obsidian layer covers shared controls and existing launcher surfaces',()=>{
 for(const selector of ['.actions','.controls','#navigation','#sectionNav','.consoleRow','.storeCard','.storeProductHero','.settingsRow','.profileOrb','.accountAction','.ownerModule','.publisherRail','.storageMetric','.downloadCard','.balance','.authPanel','#commandDock','#sheet','.ownerVerification','.downloadEditorial'])assert.ok(layer.includes(selector),selector);
 assert.match(layer,/forced-colors: none/);
 assert.match(layer,/body:not\(\.contrast\)/);
 assert.doesNotMatch(layer,/@keyframes|animation:.*infinite|url\(/);
});
test('Obsidian bounds glass blur and keeps moving tiles and Eco overlays opaque',()=>{
 assert.match(layer,/--obsidian-blur:min\(var\(--glass-blur,12px\),16px\)/);
 assert.match(layer,/\.tile\.systemTile\{[^}]*backdrop-filter:none/);
 assert.match(layer,/body\[data-quality="eco"\][^{}]*\{[^}]*backdrop-filter:none/);
 assert.match(layer,/prefers-reduced-transparency:reduce/);
});
test('Obsidian CSS is included in verified shell assets',()=>{
 const hashes=JSON.parse(read('shell-hashes.js').match(/self\.SHELL_FILES=(.*);/)[1]);
 assert.equal(hashes['./platform.css'],createHash('sha256').update(css).digest('hex'));
});
