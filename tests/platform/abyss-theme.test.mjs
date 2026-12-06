import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read=n=>readFileSync(new URL('../../public/project-one/platform/'+n,import.meta.url),'utf8');
test('Abyss background uses two animated monochrome gradient layers with motion opt-out',()=>{
 const css=read('platform.css').split('/* ABYSS')[1];
 assert.match(css,/background-color:#050507/);
 assert.match(css,/animation:abyssRays 24s/);
 assert.match(css,/animation:abyssGlow 31s/);
 assert.match(css,/prefers-reduced-motion:reduce/);
 assert.match(css,/animation-play-state:paused/);
 assert.match(css,/data-route="signin".*#particles \{display:none\}/);
 assert.match(read('scene.mjs'),/dataset\.scenePaused = String\(pausedScene\(\)\)/);
});
test('Smoke glass auth keeps live provider links and the two account modes',()=>{
 const s=read('screens.mjs'),css=read('platform.css');
 assert.match(s,/providers\.includes\(provider\)/);
 assert.match(s,/href:'\/api\/auth\/'\+provider/);
 assert.match(s,/\['register','Ro‘yxatdan o‘tish'\]/);
 assert.match(s,/state\.me\?\.mail/);
 assert.match(s,/state\.me\?\.password/);
 assert.match(css,/width:min\(100%,360px\)/);
 assert.match(css,/backdrop-filter:blur\(22px\)/);
});
