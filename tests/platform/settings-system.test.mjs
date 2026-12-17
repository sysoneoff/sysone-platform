import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizePrefs,DEFAULT_PREFS,PRESETS,isDockKey,backspaceBack} from '../../public/project-one/platform/settings-prefs.mjs';
import {settingsKeys,matchingSettings} from '../../public/project-one/platform/settings-page.mjs';
test('device prefs clamp ranges and reject arbitrary values',()=>{const p=normalizePrefs({scale:999,volume:-5,shortcut:'Ctrl+Tab',particleFPS:120,rays:'false',unknown:true});assert.equal(p.scale,125);assert.equal(p.volume,0);assert.equal(p.shortcut,'F8');assert.equal(p.particleFPS,30);assert.equal(p.rays,true);assert.ok(!('unknown'in p));assert.deepEqual(normalizePrefs(null),DEFAULT_PREFS);for(const x of Object.values(PRESETS))assert.equal(normalizePrefs(x).particleFPS,x.particleFPS);});
test('settings exposes eighteen unique categories and searches aliases',()=>{assert.equal(settingsKeys.length,18);assert.equal(new Set(settingsKeys).size,18);assert.ok(matchingSettings('F8').some(c=>c[0]==='controls'));assert.ok(matchingSettings('epic').some(c=>c[0]==='account'));assert.equal(matchingSettings('zzz-no-category').length,0);});
test('custom hotkey is opt-in, exact and non-global',()=>{assert.equal(isDockKey({key:'F8'}),true);assert.equal(isDockKey({key:'F8',ctrlKey:true}),false);assert.equal(isDockKey({code:'Space',ctrlKey:true,shiftKey:true},'Ctrl+Shift+Space'),true);assert.equal(isDockKey({code:'Space',ctrlKey:true,shiftKey:true,altKey:true},'Ctrl+Shift+Space'),false);assert.equal(isDockKey({key:'F8'},'Ctrl+Shift+Space'),false);});

test('Home preferences are device-local boolean choices with safe browser Backspace opt-in',()=>{
 const p=normalizePrefs({hideHomeArtwork:true,compactHomeTiles:true,largeHomeText:true,backspaceNavigation:true});
 for(const k of ['hideHomeArtwork','compactHomeTiles','largeHomeText','backspaceNavigation']){assert.equal(p[k],true);assert.equal(normalizePrefs({[k]:'true'})[k],false);}
 assert.equal(backspaceBack({key:'Backspace'},p),true);
 assert.equal(backspaceBack({key:'Backspace'},DEFAULT_PREFS),false);
 assert.equal(backspaceBack({key:'Backspace',target:{closest:()=>({})}},p),false);
 assert.equal(backspaceBack({key:'Backspace',altKey:true},p),false);
 assert.equal(backspaceBack({key:'Backspace'},p,true),false);
});
