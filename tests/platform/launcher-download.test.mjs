import test from 'node:test';
import assert from 'node:assert/strict';
import {releaseInfo} from '../../public/project-one/platform/launcher-download.mjs';
const now=1800000000,m={schema:1,channel:'stable',version:'1.0.4',repository:'sysoneoff/launcher-releases',bytes:100,sha256:'a'.repeat(64),issued:now,expires:now+3600};
test('bounded release metadata and derived URL',()=>{assert.equal(releaseInfo(m,now).url,'https://github.com/sysoneoff/launcher-releases/releases/download/launcher-v1.0.4/SysOneSetup.exe');for(const patch of [{repository:'evil.example/a/b'},{version:'../x'},{expires:now},{bytes:0},{channel:'test'},{sha256:'bad'}])assert.throws(()=>releaseInfo({...m,...patch},now));});

import {readFileSync} from 'node:fs';
test('download center keeps Android roadmap separate from verified Windows download',()=>{
 const page=readFileSync(new URL('../../public/project-one/platform/launcher-download.mjs',import.meta.url),'utf8');
 assert.match(page,/SysOne for Android/);assert.match(page,/APK hali mavjud emas/);assert.match(page,/EARLY ACCESS/);assert.match(page,/href:r.url/);assert.doesNotMatch(page,/previewTiles|launcherPreviewInterface/);assert.doesNotMatch(page,/href:[^,]*\.apk/);
});

test('Download center puts the verified action before release details and other platforms',()=>{
 const page=readFileSync(new URL('../../public/project-one/platform/launcher-download.mjs',import.meta.url),'utf8');
 const css=readFileSync(new URL('../../public/project-one/platform/platform.css',import.meta.url),'utf8');
 assert.match(page,/downloadEditorial downloadCentered/);
 assert.match(page,/actions,meta,[\s\S]*?class:'downloadPrimary'/);
 assert.ok(page.indexOf("class:'downloadPrimary'")<page.indexOf("class:'downloadPlatforms'"));
 assert.match(css,/downloadCentered \.downloadHero\{[\s\S]*?align-items:center;justify-content:center;text-align:center/);
 assert.match(css,/downloadCentered \.launcherReleaseActions\{display:flex;justify-content:center/);
 assert.match(page,/const r=await availableLauncher\(\)/);
});
