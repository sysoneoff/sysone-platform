import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {isSectionRoute,sectionMotion,homeDownloadVisible} from '../../public/project-one/platform/section-layout.mjs';
test('sections use the minimal shell and reduced-motion compatible entrance',()=>{
 for(const route of ['profile','windows-download','owner','settings','wallet','cloud','achievements','downloads','ticket','guide','store','product','support','devices','notifications','search','family','plans'])assert.equal(isSectionRoute(route),true);
 for(const route of ['home','apps','games','library','welcome','profiles','signin',''])assert.equal(isSectionRoute(route),false);
 assert.equal(sectionMotion('home','home'),null);assert.equal(sectionMotion('home','profile',true),null);
 const motion=sectionMotion('home','profile');assert.equal(motion.exit[1].opacity,0);assert.equal(motion.enter[0].transform,'translateX(-24px)');assert.equal(motion.enterOptions.duration,230);
});
test('Windows download is browser Home only and full pages replace old modals',()=>{
 assert.equal(homeDownloadVisible('home',true),true);assert.equal(homeDownloadVisible('home',false),false);
 for(const route of ['welcome','profiles','signin','owner','apps','library'])assert.equal(homeDownloadVisible(route,true),false);
 const read=n=>readFileSync(new URL('../../public/project-one/platform/'+n,import.meta.url),'utf8');
 assert.match(read('index.html'),/id="sectionNav"/);
 assert.match(read('app.mjs'),/surface.animate\(plan.exit/);
 assert.doesNotMatch(read('app.mjs'),/welcomeDownloadOffer/);
 assert.doesNotMatch(read('profile-menu.mjs'),/sheet\('Hisob va profil'/);
 assert.doesNotMatch(read('launcher-download.mjs'),/sheet\(/);
 assert.match(read('launcher-download.mjs'),/options.go\('windows-download'\)/);
});
