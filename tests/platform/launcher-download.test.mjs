import test from 'node:test';
import assert from 'node:assert/strict';
import {releaseInfo} from '../../public/project-one/platform/launcher-download.mjs';
const now=1800000000,m={schema:1,channel:'stable',version:'1.0.4',repository:'sysoneoff/launcher-releases',bytes:100,sha256:'a'.repeat(64),issued:now,expires:now+3600};
test('bounded release metadata and derived URL',()=>{assert.equal(releaseInfo(m,now).url,'https://github.com/sysoneoff/launcher-releases/releases/download/launcher-v1.0.4/SysOneSetup.exe');for(const patch of [{repository:'evil.example/a/b'},{version:'../x'},{expires:now},{bytes:0},{channel:'test'},{sha256:'bad'}])assert.throws(()=>releaseInfo({...m,...patch},now));});

import {readFileSync} from 'node:fs';
test('download center keeps Android approval separate from verified Windows download',()=>{
 const page=readFileSync(new URL('../../public/project-one/platform/launcher-download.mjs',import.meta.url),'utf8');
 assert.match(page,/SysOne for Android/);assert.match(page,/approvedAndroidRelease\(smallJSON\)/);assert.match(page,/Android relizi hali tasdiqlangan ommaviy yuklama sifatida mavjud emas/);assert.match(page,/EARLY ACCESS/);assert.match(page,/href:r.url/);assert.doesNotMatch(page,/previewTiles|launcherPreviewInterface/);assert.doesNotMatch(page,/href:[^,]*\.apk/);
});

test('Download center keeps the action centered in a single screen and moves extended information to a dialog',()=>{
 const page=readFileSync(new URL('../../public/project-one/platform/launcher-download.mjs',import.meta.url),'utf8');
 const css=readFileSync(new URL('../../public/project-one/platform/platform.css',import.meta.url),'utf8');
 const layer=css.slice(css.indexOf('/* Download Center — single-screen'));
 assert.match(page,/downloadEditorial downloadCentered/);
 assert.match(page,/actions,meta,/);
 assert.match(page,/sheet\('SysOne · Reliz ma’lumotlari'/);
 assert.match(page,/btn\('Batafsil ma’lumot',details/);
 assert.match(layer,/#page.windowsDownloadPage\{[^}]*place-items:center;[^}]*overflow:hidden/);
 assert.match(layer,/downloadCentered .downloadHero\{[^}]*width:100%;[^}]*gap:0!important/);
 assert.match(layer,/downloadCentered .launcherReleaseActions\{display:flex;justify-content:center/);
 assert.match(page,/const r=await availableLauncher\(\)/);
});

test('Glass download CTA is scoped to the verified link and disabled in Eco mode',()=>{
 const css=readFileSync(new URL('../../public/project-one/platform/platform.css',import.meta.url),'utf8');
 const start=css.indexOf('/* Download CTA —'),end=css.indexOf('/* UI-006',start);
 assert.ok(start>=0&&end>start);
 const layer=css.slice(start,end);
 // The following shared refinement is a separate layer; keep CTA selectors and blur rules scoped.
 const refinement=css.slice(end);
 const ctaRules=[...refinement.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m=>m[1].includes('launcherDownloadLink'));
 assert.ok(ctaRules.length>0);
 for(const rule of ctaRules){
   assert.ok(rule[1].includes('#page.windowsDownloadPage .downloadCentered .launcherReleaseActions>a.launcherDownloadLink'));
   assert.doesNotMatch(rule[2],/backdrop-filter|text-decoration|border-radius/);
 }
 const selectors=[...layer.matchAll(/^\s*body[^\n{]+\{/gm)].map(m=>m[0]);
 assert.ok(selectors.length>=5);
 assert.ok(selectors.every(s=>s.includes('#page.windowsDownloadPage .downloadCentered .launcherReleaseActions>a.launcherDownloadLink')));
 assert.match(layer,/border-radius:12px!important/);
 assert.match(layer,/backdrop-filter:blur\(min\(var\(--glass-blur,8px\),12px\)\)/);
 assert.match(layer,/data-quality=eco[^{}]*\{[^}]*backdrop-filter:none!important/);
 assert.match(layer,/prefers-reduced-transparency:reduce/);
 assert.doesNotMatch(layer,/@keyframes|text-decoration:underline/);
});

import {ANDROID_CANDIDATE,ANDROID_URL,androidReleaseInfo,approvedAndroidRelease} from '../../public/project-one/platform/android-release.mjs';
test('Android download rejects absent, altered or unapproved candidate metadata',async()=>{
 const approved={...ANDROID_CANDIDATE,publishedAt:'2026-12-07T00:00:00.000Z'};
 assert.equal(androidReleaseInfo(approved,Date.parse('2026-12-07T01:00:00Z')).url,ANDROID_URL);
 for(const patch of [{bytes:1},{version:'0.4.2'},{repository:'evil/other'},{sha256:'a'.repeat(64)},{certificateSha256:'b'.repeat(64)},{releaseId:0},{commit:'wrong'},{url:'https://example.com'},{publishedAt:'invalid'}])assert.throws(()=>androidReleaseInfo({...approved,...patch},Date.parse('2026-12-07T01:00:00Z')));
 assert.equal(await approvedAndroidRelease(async()=>{throw Error('missing')}),null);
 assert.equal(await approvedAndroidRelease(async()=>({})),null);
});

test('expired Windows manifest is identified without making the installer available',()=>{
 assert.throws(()=>releaseInfo({...m,issued:now-3600,expires:now},now),/release_expired/);
 assert.throws(()=>releaseInfo({...m,issued:now,expires:now},now),/invalid_release/);
});

test('manual Early Access has a separate signed channel and repository; cannot be treated as stable',()=>{
 const early={...m,version:'1.1.207',channel:'early-access',repository:'sysoneoff/sysone-platform'};
 assert.equal(releaseInfo(early,now,'early-access').channel,'early-access');
 assert.throws(()=>releaseInfo(early,now));
 assert.throws(()=>releaseInfo({...early,repository:'other/repo'},now,'early-access'));
 assert.throws(()=>releaseInfo({...early,version:'1.0.4'},now,'early-access'));
 assert.throws(()=>releaseInfo({...early,issued:now-3600,expires:now},now,'early-access'));
});
