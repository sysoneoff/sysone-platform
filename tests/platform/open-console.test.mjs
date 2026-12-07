import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=n=>readFileSync(new URL('../../public/project-one/platform/'+n,import.meta.url),'utf8');
const a=read('app.mjs'),c=read('platform.css'),o=c.slice(c.indexOf('/* UI-004 — OPEN:'));
test('Back uses left arrow and text; Home uses labelled icon in both navigation surfaces',()=>{
 assert.match(a,/btn\(\[glyph\('left'\),tr\('back'\)\],back,\{id:'sectionBack'/);
 assert.match(a,/btn\(glyph\('home'\),\(\)=>go\('home'\),\{id:'sectionHome'[^}]*ariaLabel:tr\('home'\)/);
 assert.match(a,/btn\(\[glyph\('left'\),tr\('back'\)\],back,\{id:'shellBack'/);
 assert.match(a,/btn\(glyph\('home'\),\(\)=>go\('home'\),\{id:'shellHome'[^}]*ariaLabel:tr\('home'\)/);
 assert.match(o,/sectionHome,#shellHome\)\[hidden\]\{display:none!important/);
});
test('Open surfaces cover actual modules and modal isolation, with bounded Home glass',()=>{
 for(const name of ['.settingsSidebar','.ownerStudioBody','.publisherMain','.downloadCard','.distributionTarget','.accountMetric','.achievementCard','.storagePool','.storeEmptyStage','.storeProductHero','.libraryCard','.authPanel','.ownerVerification','.dockPanel'])assert.ok(o.includes(name),name);
 assert.match(o,/background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important/);
 assert.match(o,/#sheet,#commandDock,\.productScreenshotDialog\)\{background:#111318!important/);
 assert.match(o,/tile\.active:not\(\.covered\)\{\s*backdrop-filter: blur\(min\(var\(--glass-blur,8px\),12px\)\)/);
 assert.match(o,/data-quality=eco/);assert.match(o,/prefers-reduced-transparency:reduce/);
 assert.match(o,/focus-visible\{outline:2px solid var\(--focus\)/);
 assert.doesNotMatch(o,/@keyframes|animation:.*infinite/);
});

test('Open commands and active navigation never add label underlines',()=>{
 assert.doesNotMatch(o,/text-decoration:\s*underline/);
 assert.match(o,/text-decoration:none!important/);
 assert.match(o,/#navigation button.active,\.storeCategories button\[aria-pressed=true\]\)\{\s*border-bottom:0!important/);
 assert.match(o,/font-weight:700;color:var\(--ink\)!important/);
 assert.match(o,/focus-visible\{outline:2px solid var\(--focus\)/);
});
