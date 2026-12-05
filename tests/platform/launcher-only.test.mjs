import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
test('Legacy Next pages route only into the Launcher; legal documents stay public',()=>{
 const layout=read('app/layout.tsx');
 assert.doesNotMatch(layout,/components\/(Header|Footer|AIAssistant|PWARegister)|sysone\.uz/);
 for(const route of ["about","account","ai","case-studies","contact","control-center","docs","games","games/[slug]","labs","login","marketplace","pricing","products","products/[slug]","resources","solutions","status","support"])assert.match(read('app/'+route+'/page.tsx'),/redirect\("\/project-one\/platform\/\?view=/);
 assert.match(read('app/legal/privacy/page.tsx'),/SYSONE Launcher Privacy Policy/);
 assert.doesNotMatch(read('public/sw.js'),/addEventListener\("fetch"/);
 assert.match(read('public/sw.js'),/registration\.unregister/);
});
test('Boot keeps workspace hidden until initialization and has recovery status',()=>{
 const html=read('public/project-one/platform/index.html');
 assert.match(html,/body\.booting \.workspace\{visibility:hidden\}/);
 assert.match(html,/<body class="booting">/);
 assert.match(read('public/project-one/platform/design.mjs'),/classList\.remove\('booting'\)/);
 assert.match(read('public/project-one/platform/boot-watch.js'),/Qayta urinish/);
});
