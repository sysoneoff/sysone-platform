import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {isSectionRoute,sectionMotion,homeDownloadVisible} from '../../public/project-one/platform/section-layout.mjs';
test('sections use the minimal shell and reduced-motion compatible entrance',()=>{
 for(const route of ['profile','windows-download','owner','settings','wallet','cloud','achievements','downloads','ticket','guide','store','product','support','devices','notifications','search','family','plans'])assert.equal(isSectionRoute(route),true);
 for(const route of ['home','apps','games','library','welcome','profiles','signin',''])assert.equal(isSectionRoute(route),false);
 assert.equal(sectionMotion('home','home'),null);assert.equal(sectionMotion('home','profile',true),null);
 const motion=sectionMotion('home','profile');assert.equal(motion.exit[1].opacity,0);assert.equal(motion.enter[0].transform,'translate3d(0px,6px,0)');assert.equal(motion.exitOptions.duration+motion.enterOptions.duration,180);
});
test('Windows download is browser Home only and full pages replace old modals',()=>{
 assert.equal(homeDownloadVisible('home',true),true);assert.equal(homeDownloadVisible('home',false),false);
 for(const route of ['welcome','profiles','signin','owner','apps','library'])assert.equal(homeDownloadVisible(route,true),false);
 const read=n=>readFileSync(new URL('../../public/project-one/platform/'+n,import.meta.url),'utf8');
 assert.match(read('index.html'),/id="sectionNav"/);
 assert.match(read('app.mjs'),/document.startViewTransition\(async/);
 assert.match(read('app.mjs'),/crossfadeRoute\(id,fullPlan,rail,main,commitRoute/);
 assert.doesNotMatch(read('app.mjs'),/welcomeDownloadOffer/);
 assert.doesNotMatch(read('profile-menu.mjs'),/sheet\('Hisob va profil'/);
 const download=read('launcher-download.mjs');
 const entry=download.slice(download.indexOf('export function launcherDownloadButton'));
 assert.match(entry,/options.go\('windows-download'\)/);
 assert.doesNotMatch(entry,/sheet\(/);
 assert.equal((download.match(/\bsheet\(/g)||[]).length,1);
 assert.match(download,/function details\(\)\{\s*sheet\('SysOne · Reliz ma’lumotlari'/);
 assert.match(download,/btn\('Batafsil ma’lumot',details/);
});

test('Windows download presents one transparent original brand mark, not a stretched raster banner',()=>{
 const page=readFileSync(new URL('../../public/project-one/platform/launcher-download.mjs',import.meta.url),'utf8');
 const css=readFileSync(new URL('../../public/project-one/platform/platform.css',import.meta.url),'utf8');
 const hash=readFileSync(new URL('../../public/project-one/platform/shell-hashes.js',import.meta.url),'utf8');
 assert.equal((page.match(/assets\/brand\/symbol\.svg/g)||[]).length,1);
 assert.doesNotMatch(page,/launcherPreviewImage|assets\/brand\/original\.webp/);
 assert.match(css,/\.windowsDownloadPage \.launcherReleaseBrand\{[^}]*border:0;background:transparent/);
 assert.match(css,/\.windowsDownloadPage \.launcherReleaseBrand img\{[^}]*object-fit:contain/);
 assert.match(hash,/"\.\.\/assets\/brand\/symbol\.svg":"[a-f0-9]{64}"/);
});
