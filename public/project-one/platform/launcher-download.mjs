import {el,btn,glyph} from './ui.mjs';
export function releaseInfo(m,now=Math.floor(Date.now()/1000)){
 if(!m||m.schema!==1||m.channel!=='stable'||typeof m.version!=='string'||! /^(0|[1-9][0-9]{0,3})\.(0|[1-9][0-9]{0,3})\.(0|[1-9][0-9]{0,3})$/.test(m.version)||typeof m.repository!=='string'||! /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}$/.test(m.repository)||m.repository.endsWith('.')||!Number.isSafeInteger(m.bytes)||m.bytes<1||m.bytes>512*1024*1024||typeof m.sha256!=='string'||! /^[a-f0-9]{64}$/.test(m.sha256)||!Number.isSafeInteger(m.issued)||!Number.isSafeInteger(m.expires)||m.issued<1||m.issued>now+300||m.expires<=now||m.expires<=m.issued||m.expires-m.issued>30*86400)throw Error('invalid_release');
 return {version:m.version,bytes:m.bytes,sha256:m.sha256,expires:m.expires,url:'https://github.com/'+m.repository+'/releases/download/launcher-v'+m.version+'/SysOneSetup.exe'};
}
export function webDownloadVisible(){return !globalThis.window?.chrome?.webview&&!globalThis.window?.__SYSONE_DESKTOP_LOCAL__;}
const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const b64url=s=>s.replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
async function smallJSON(file){
 const r=await fetch('/project-one/updates/'+file,{credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6000)});
 if(!r.ok)throw Error('release_unavailable');
 const reader=r.body.getReader(),chunks=[];let n=0;
 try{while(true){const {value,done}=await reader.read();if(done)break;n+=value.length;if(n>16384){await reader.cancel();throw Error('release_too_large');}chunks.push(value);}}finally{reader.releaseLock();}
 const raw=new Uint8Array(n);let pos=0;for(const chunk of chunks){raw.set(chunk,pos);pos+=chunk.length;}return JSON.parse(new TextDecoder().decode(raw));
}
let pending=null,cached=null,until=0,offered=false;
export async function availableLauncher(){
 if(!webDownloadVisible())return null;
 if(Date.now()<until&&(!cached||cached.expires>Date.now()/1000))return cached;
 if(!pending)pending=(async()=>{
  try{
   const [e,k]=await Promise.all([smallJSON('stable.json'),smallJSON('update-key.json')]);
   if(typeof e.manifest!=='string'||e.manifest.length>8192||typeof e.signature!=='string'||e.signature.length>2048||typeof k.modulus!=='string'||typeof k.exponent!=='string')throw Error('invalid_signature');
   const raw=bytes(e.manifest),key=await crypto.subtle.importKey('jwk',{kty:'RSA',n:b64url(k.modulus),e:b64url(k.exponent),alg:'RS256',ext:true},{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
   if(key.algorithm.modulusLength<3072||!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,bytes(e.signature),raw))throw Error('invalid_signature');
   cached=releaseInfo(JSON.parse(new TextDecoder().decode(raw)));
  }catch{cached=null;}until=Date.now()+60000;return cached;
 })().finally(()=>pending=null);
 return pending;
}
export function launcherDownloadPanel(){
 const info=el('p',{role:'status',class:'launcherReleaseStatus'},'Reliz tekshirilmoqda…');
 const actions=el('div',{class:'launcherReleaseActions'}),meta=el('p',{class:'downloadReleaseLine'});
 const checksum=el('div',{class:'downloadChecksumSlot'});
 const root=el('section',{class:'launcherDownloadPanel downloadEditorial'},
  el('div',{class:'downloadMasthead'},el('div',{class:'launcherReleaseBrand'},el('img',{src:'../assets/brand/symbol.svg',alt:'',decoding:'async'})),el('span',{},'SYSONE / PROJECT ONE'),el('span',{class:'downloadMastheadEnd'},'YUKLAB OLISH')),
  el('div',{class:'downloadHero'},
   el('div',{class:'downloadHeadline'},el('span',{class:'downloadEyebrow'},'WINDOWS · DESKTOP'),el('h2',{},'O‘yinlar va dasturlar.',el('br'),'Bitta platformada.'),el('p',{},'SysOne hisobingiz, kutubxonangiz va mahsulotlaringiz — barchasi bir joyda.')),
   el('section',{class:'downloadPrimary','aria-label':'Windows Launcher'},
    el('div',{class:'downloadPlatformLabel'},glyph('pc'),el('span',{},'SysOne for Windows'),el('span',{class:'downloadAccess'},'EARLY ACCESS')),
    meta,actions,info,
    el('details',{class:'launcherInstallGuide'},el('summary',{},'Tizim talablari va o‘rnatish'),el('p',{},'Windows 10 yoki 11 (x64), Microsoft Edge WebView2 Runtime. Installerni ishga tushiring va SysOne hisobingizga kiring.')),checksum)),
  el('div',{class:'downloadPlatforms'},
    el('section',{class:'downloadAndroid'},el('span',{class:'downloadEyebrow'},'MOBILE / ANDROID'),el('h3',{},'SysOne for Android'),el('p',{},'Mobil ilovalar va o‘yinlar do‘koni. Xarid qiling, yuklab oling va Android orqali o‘rnating.'),el('span',{class:'downloadComing'},'Ishlab chiqish rejasida · APK hali mavjud emas')),
    el('section',{class:'downloadWeb'},el('span',{class:'downloadEyebrow'},'WEB / BROWSER'),el('h3',{},'SysOne Web'),el('p',{},'Brauzerda ishlashga mos mahsulotlardan shu platformaning o‘zida foydalaning.'),el('span',{class:'downloadWebStatus'},'Hozir foydalanish mumkin'))),
  el('footer',{class:'downloadFootnote'},'Bitta SysOne hisobi. Har bir mahsulot uchun mos qurilma va tizim talablari alohida.'));
 async function load(){
  info.textContent='Reliz tekshirilmoqda…';info.dataset.status='checking';meta.textContent='';actions.replaceChildren();checksum.replaceChildren();
  const r=await availableLauncher();
  if(!r){info.dataset.status='unavailable';info.textContent='Tasdiqlangan installer mavjud emas yoki relizni tekshirib bo‘lmadi.';actions.append(btn('Qayta tekshirish',()=>{until=0;return load();}));return;}
  meta.textContent='Versiya '+r.version+' · '+(r.bytes/1048576).toFixed(1)+' MiB · Windows x64';
  actions.append(el('a',{class:'launcherDownloadLink',href:r.url,rel:'noopener noreferrer'},glyph('pc'),'Windows uchun yuklab olish'));
  info.dataset.status='available';info.textContent='Sinov relizi. Manifest imzosi tasdiqlangan; Windows qurilmalaridagi yakuniy sinovlar va Authenticode imzosi hali mavjud emas.';
  checksum.append(el('details',{class:'launcherChecksum'},el('summary',{},'Fayl yaxlitligi · SHA-256'),el('code',{},r.sha256)));
 }
 load().catch(()=>{});return root;
}
export function launcherDownloadButton(options={}){return webDownloadVisible()&&typeof options.go==='function'?btn([glyph('pc'),el('span',{},options.compact?'Download':'Download for Windows')],()=>options.go('windows-download'),{class:'launcherDownloadButton',title:'Windows Launcher',...options.attrs}):null;}
