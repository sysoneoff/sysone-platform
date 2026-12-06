import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../../public/project-one/'+p,import.meta.url),'utf8');
test('Welcome retains original logo and a clean isolated circular control',()=>{
 const css=read('platform/platform.css'),app=read('platform/app.mjs'),svg=read('assets/brand/white.svg');
 assert.match(app,/class:'continueOrb'/);
 assert.match(app,/src:'\.\.\/assets\/brand\/white\.svg'/);
 assert.doesNotMatch(svg,/<line\b|<rect\b/);
 const fix=css.slice(css.indexOf('/* Welcome: one clean circular control.'));
 assert.match(fix,/isolation:isolate/);
 assert.match(fix,/background:#18181b/);
 assert.match(fix,/::after\s*\{\s*content:none;\s*display:none;\s*animation:none/);
 assert.match(fix,/:focus-visible\s*\{\s*outline:2px solid var\(--focus\)/);
 assert.match(css,/left:calc\(50% - var\(--entry-orb\)\/2\)/);
});
