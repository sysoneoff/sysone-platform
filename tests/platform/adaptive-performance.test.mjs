import test from 'node:test';
import assert from 'node:assert/strict';
import {initialQuality,frameSample,nextQuality} from '../../public/project-one/platform/adaptive-performance.mjs';
import {normalizePrefs,effectiveDevicePrefs,PRESETS} from '../../public/project-one/platform/settings-prefs.mjs';
test('Auto uses conservative hardware hints without guessing unknown hardware',()=>{
 assert.equal(initialQuality({cores:2,memory:16}),'eco');assert.equal(initialQuality({cores:8,memory:2}),'eco');assert.equal(initialQuality({cores:8,memory:24}),'balanced');assert.equal(initialQuality({}),'balanced');
 assert.equal(normalizePrefs({quality:'auto'}).quality,'auto');assert.equal(normalizePrefs({quality:'invalid'}).quality,'balanced');
});
test('two slow windows reduce quality; four healthy windows restore it',()=>{
 const slow=frameSample(Array(48).fill(40)),good=frameSample(Array(48).fill(16.7));
 let s={quality:'balanced',bad:0,good:0};s=nextQuality(s,slow);assert.equal(s.quality,'balanced');s=nextQuality(s,slow);assert.equal(s.quality,'eco');
 for(let i=0;i<3;i++)s=nextQuality(s,good);assert.equal(s.quality,'eco');s=nextQuality(s,good);assert.equal(s.quality,'balanced');
 assert.equal(nextQuality(s,good,'eco').quality,'eco');assert.equal(frameSample([16,17]),null);assert.equal(nextQuality({...s,bad:1},null).bad,0);
});
test('manual preferences are not overridden by automatic policy',()=>{
 const p=normalizePrefs({quality:'custom',particles:true,blur:24,light:65});assert.equal(effectiveDevicePrefs(p).blur,24);assert.equal(effectiveDevicePrefs(p).effectiveQuality,'custom');
 const auto=normalizePrefs({quality:'auto',blur:24,volume:33});const effective=effectiveDevicePrefs(auto);assert.equal(effective.blur,PRESETS.balanced.blur);assert.equal(effective.volume,33);assert.equal(auto.blur,24);
});
