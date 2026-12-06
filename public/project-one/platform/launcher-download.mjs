import {el,btn,sheet,close,glyph} from './ui.mjs';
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
function feature(icon,title,description){return el('article',{class:'launcherFeature'},el('span',{class:'launcherFeatureIcon'},glyph(icon)),el('div',{},el('strong',{},title),el('p',{},description)));}
export function launcherDownloadPanel(){
 const root=el('section',{class:'launcherDownloadPanel'},
  el('div',{class:'launcherReleaseHero'},el('div',{class:'launcherReleaseBrand'},el('img',{src:'../assets/brand/white.svg',alt:''})),el('div',{},el('span',{class:'launcherReleaseEyebrow'},'SYSONE · PROJECT ONE'),el('h2',{},'SYSONE for Windows'),el('p',{},'O‘yin va dasturlar uchun desktop platforma.'))),
  el('div',{class:'launcherReleaseChips'},el('span',{},'Windows 10 / 11'),el('span',{},'x64'),el('span',{},'EXE installer')),
  el('div',{class:'launcherFeatureGrid'},feature('games','Mahalliy o‘yinlar','O‘yinlarni yuklab oling va Launcher orqali ishga tushiring.'),feature('collection','Download Manager','Yuklama navbati, pauza, davom ettirish va fayl tekshiruvi.'),feature('history','Yangilanishlar','Imzolangan relizlar va mavjud fayllardan qayta foydalanish.'),feature('library','Yagona kutubxona','Sotib olingan mahsulotlarni hisobingiz orqali boshqaring.'))
 );
 const info=el('p',{role:'status',class:'launcherReleaseStatus'},'Rasmiy reliz tekshirilmoqda…'),actions=el('div',{class:'launcherReleaseActions'}),meta=el('div',{class:'launcherReleaseMeta'});root.append(el('section',{class:'launcherReleaseCard'},el('h3',{},'Rasmiy Windows relizi'),info,meta,actions),el('details',{class:'launcherInstallGuide'},el('summary',{},'O‘rnatish va moslik'),el('ol',{},el('li',{},'Windows x64 va Microsoft Edge WebView2 Runtime mavjudligini tekshiring.'),el('li',{},'Rasmiy SysOneSetup.exe faylini yuklab oling va o‘rnating.'),el('li',{},'SysOne hisobingizga kiring. O‘yinlarni kutubxonadan o‘rnating.')),el('p',{class:'muted'},'Har bir o‘yin uchun tizim talablari alohida. Linux brauzerda Web versiyadan foydalaning.')));
 async function load(){
  info.textContent='Rasmiy reliz tekshirilmoqda…';info.dataset.status='checking';actions.replaceChildren();meta.replaceChildren();const r=await availableLauncher();
  if(!r){info.dataset.status='unavailable';info.textContent='Tasdiqlangan installer hozircha mavjud emas yoki relizni tekshirib bo‘lmadi.';actions.append(btn('Qayta tekshirish',()=>{until=0;return load();}),el('span',{class:'muted'},'Web versiyadan foydalanishingiz mumkin.'));return;}
  info.dataset.status='available';info.textContent='Imzolangan reliz tasdiqlandi';
  meta.append(el('div',{},el('small',{},'Versiya'),el('strong',{},r.version)),el('div',{},el('small',{},'Installer hajmi'),el('strong',{},(r.bytes/1048576).toFixed(1)+' MiB')));
  actions.append(el('a',{class:'launcherDownloadLink',href:r.url,rel:'noopener noreferrer'},glyph('pc'),'Download for Windows'),el('details',{class:'launcherChecksum'},el('summary',{},'SHA-256'),el('code',{},r.sha256)));
 }
 load().catch(()=>{});return root;
}
export function openLauncherDownload(){if(webDownloadVisible())sheet('Windows Launcher',launcherDownloadPanel(),el('div',{class:'launcherDialogFooter'},btn('Web versiyada davom etish',close)));}
export function launcherDownloadButton(options={}){return webDownloadVisible()?btn([glyph('pc'),el('span',{},options.compact?'Windows':'Download for Windows')],openLauncherDownload,{class:'launcherDownloadButton',title:'Windows Launcher',...options.attrs}):null;}
export function welcomeDownloadOffer(container){
 if(!webDownloadVisible())return;
 const holder=el('aside',{class:'welcomeDownload'},launcherDownloadButton());container.append(holder);
 if(offered)return;offered=true;
 try{if(sessionStorage.getItem('so-launcher-offer-dismissed')==='1')return;}catch{}
 availableLauncher().then(r=>{
  if(!r||!holder.isConnected)return;
  const dismiss=()=>{try{sessionStorage.setItem('so-launcher-offer-dismissed','1');}catch{}holder.replaceChildren(launcherDownloadButton());};
  holder.replaceChildren(el('div',{class:'welcomeDownloadOffer'},el('strong',{},'SysOne Windows Launcher'),el('p',{},'O‘yinlarni yuklab oling va kompyuteringizda o‘ynang.'),el('a',{class:'launcherDownloadLink',href:r.url,rel:'noopener noreferrer'},'Download for Windows'),btn('Web versiyada davom etish',dismiss),btn('×',dismiss,{class:'downloadDismiss',ariaLabel:'Taklifni yopish'})));
 }).catch(()=>{});
}
