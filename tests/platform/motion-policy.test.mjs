import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {motionPolicy,normalizePrefs,effectiveDevicePrefs,PRESETS} from '../../public/project-one/platform/settings-prefs.mjs';
test('system reduced motion, explicit full motion and account override have deterministic precedence',()=>{
 assert.equal(motionPolicy('system',true,false).reason,'system');
 assert.equal(motionPolicy('system',false,false).reduced,false);
 assert.equal(motionPolicy('full',true,false).reduced,false);
 assert.equal(motionPolicy('full',false,false).reduced,false);
 assert.equal(motionPolicy('full',true,true).reason,'account');
 assert.equal(motionPolicy('full',false,true).reduced,true);
 assert.equal(motionPolicy('system',false,true).reduced,true);
 assert.equal(normalizePrefs({motionMode:'invalid'}).motionMode,'system');
 assert.equal(normalizePrefs({motionMode:'full'}).motionMode,'full');
 assert.equal(effectiveDevicePrefs(normalizePrefs({...PRESETS.quality,quality:'quality',motionMode:'full'})).particleFPS,60);
});
test('all motion engines share policy and CSS does not override explicit full mode',()=>{
 const read=n=>readFileSync(new URL('../../public/project-one/platform/'+n,import.meta.url),'utf8');
 for(const n of ['app.mjs','scene.mjs','design.mjs','command-dock.mjs','adaptive-performance.mjs']){
  assert.match(read(n),/motionReduced/);
  assert.doesNotMatch(read(n),/matchMedia\('\(prefers-reduced-motion: reduce\)'\)\.matches/);
 }
 const css=read('platform.css'),queries=[...css.matchAll(/@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g)];
 assert.ok(queries.length>=8);
 for(const q of queries)for(const rule of q[1].matchAll(/([^{}]+)\{[^{}]*\}/g))for(const selector of rule[1].split(','))assert.ok(selector.trim().startsWith('body:not([data-motion-mode="full"]) '));
 assert.match(css,/\.reduced \*, \.reduced \*::before, \.reduced \*::after/);
});
