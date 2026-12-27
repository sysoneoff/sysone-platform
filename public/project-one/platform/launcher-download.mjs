import {el,btn,glyph,sheet} from './ui.mjs';
import {approvedAndroidRelease} from './android-release.mjs';
export function releaseInfo(m,now=Math.floor(Date.now()/1000),channel='stable'){
 if(!m||m.schema!==1||!['stable','early-access'].includes(channel)||m.channel!==channel||typeof m.version!=='string'||! /^(0|[1-9][0-9]{0,3})\.(0|[1-9][0-9]{0,3})\.(0|[1-9][0-9]{0,3})$/.test(m.version)||typeof m.repository!=='string'||! /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}$/.test(m.repository)||m.repository.endsWith('.')||!Number.isSafeInteger(m.bytes)||m.bytes<1||m.bytes>512*1024*1024||typeof m.sha256!=='string'||! /^[a-f0-9]{64}$/.test(m.sha256)||!Number.isSafeInteger(m.issued)||!Number.isSafeInteger(m.expires)||m.issued<1||m.issued>now+300||m.expires<=m.issued||m.expires-m.issued>30*86400)throw Error('invalid_release');
 if(channel==='early-access'&&(m.repository!=='sysoneoff/sysone-platform'||!/^1\.1\.[1-9][0-9]{0,3}$/.test(m.version)))throw Error('invalid_early_access');
 if(m.expires<=now)throw Error('release_expired');
 return {channel,version:m.version,bytes:m.bytes,sha256:m.sha256,expires:m.expires,url:'https://github.com/'+m.repository+'/releases/download/launcher-v'+m.version+'/SysOneSetup.exe'};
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
let pending=null,cached=null,until=0,offered=false,releaseProblem='unavailable';
export async function availableLauncher(){
 if(!webDownloadVisible())return null;
 if(Date.now()<until&&(!cached||cached.expires>Date.now()/1000))return cached;
 if(!pending)pending=(async()=>{
  try{
   const k=await smallJSON('update-key.json');
   if(typeof k.modulus!=='string'||typeof k.exponent!=='string')throw Error('invalid_signature');
   const key=await crypto.subtle.importKey('jwk',{kty:'RSA',n:b64url(k.modulus),e:b64url(k.exponent),alg:'RS256',ext:true},{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
   if(key.algorithm.modulusLength<3072)throw Error('invalid_signature');
   async function checked(file,channel){
    const e=await smallJSON(file);
    if(typeof e.manifest!=='string'||e.manifest.length>8192||typeof e.signature!=='string'||e.signature.length>2048)throw Error('invalid_signature');
    const raw=bytes(e.manifest);
    if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,bytes(e.signature),raw))throw Error('invalid_signature');
    return releaseInfo(JSON.parse(new TextDecoder().decode(raw)),Math.floor(Date.now()/1000),channel);
   }
   // Manual Early Access is distinct from the compatibility stable updater; a missing or invalid offer never overrides stable.
   try{cached=await checked('early-access.json','early-access');}catch{cached=await checked('stable.json','stable');}
   releaseProblem=null;
  }catch(error){cached=null;releaseProblem=error?.message==='release_expired'?'expired':'unavailable';}until=Date.now()+60000;return cached;
 })().finally(()=>pending=null);
 return pending;
}
export function launcherDownloadPanel(options={}){
 const info=el('p',{role:'status',class:'launcherReleaseStatus'},'Reliz tekshirilmoqda…');
 const actions=el('div',{class:'launcherReleaseActions'}),meta=el('p',{class:'downloadReleaseLine'});
 let release=null,platform=/Android/i.test(globalThis.navigator?.userAgent||'')?'android':'windows',generation=0;
 function details(){
  sheet('SysOne · Reliz ma’lumotlari',
   el('p',{},info.textContent),
   release?el('p',{},meta.textContent):null,
   el('h3',{},'Tizim talablari va o‘rnatish'),
   el('p',{},platform==='android'?'Android 9 yoki yangiroq. APK faylni yuklab, tizim ruxsati bilan o‘rnating.':'Windows 10 yoki 11 (x64), Microsoft Edge WebView2 Runtime. Installerni ishga tushiring va SysOne hisobingizga kiring.'),
   release?el('div',{class:'downloadChecksumSlot'},el('h3',{},'SHA-256'),el('code',{},release.sha256)):null,
   platform==='android'&&release?el('div',{class:'downloadChecksumSlot'},el('h3',{},'APK sertifikati SHA-256'),el('code',{},release.certificateSha256)):null,
   el('h3',{},'SysOne Web'),
   el('p',{},'Brauzerga mos mahsulotlardan hozir foydalanish mumkin.'));
 }
 const title=el('h2',{class:'downloadCenterTitle'});
 const windows=btn('Windows',()=>select('windows'),{'aria-pressed':'false'});
 const android=btn('Android',()=>select('android'),{'aria-pressed':'false'});
 const tabs=el('div',{class:'launcherReleaseActions','aria-label':'Platforma'},windows,android,typeof options.go==='function'?btn('Web',()=>options.go('home')):null);
 const root=el('section',{class:'launcherDownloadPanel downloadEditorial downloadCentered'},
  el('div',{class:'downloadHero','aria-label':'SysOne Download Center'},
   el('div',{class:'launcherReleaseBrand'},el('img',{src:'../assets/brand/symbol.svg',alt:'',decoding:'async'})),
   title,
   el('p',{class:'downloadCenterSubtitle'},'O‘yinlar va dasturlar. Bitta platformada.'),
   actions,meta,
   el('p',{class:'downloadAccess'},'EARLY ACCESS'),
   info,tabs,
   btn('Batafsil ma’lumot',details,{class:'downloadDetailsAction'})));
 function select(next){platform=next;return load();}
 async function load(){
  const request=++generation;
  title.textContent=platform==='android'?'SysOne for Android':'SysOne for Windows';
  windows.setAttribute('aria-pressed',String(platform==='windows'));android.setAttribute('aria-pressed',String(platform==='android'));
  release=null;info.textContent='Reliz tekshirilmoqda…';info.dataset.status='checking';meta.textContent='';actions.replaceChildren();
  if(platform==='android'){
   const r=await approvedAndroidRelease(smallJSON);
   if(request!==generation)return;
   if(!r){info.dataset.status='unavailable';info.textContent='Android relizi hali tasdiqlangan ommaviy yuklama sifatida mavjud emas.';actions.append(btn('Qayta tekshirish',load));return;}
   release=r;meta.textContent='Versiya '+r.version+' · '+(r.bytes/1048576).toFixed(1)+' MiB · Android 9+';
   actions.append(el('a',{class:'launcherDownloadLink',href:r.url,rel:'noopener noreferrer'},'Android uchun yuklab olish',glyph('right')));
   info.dataset.status='available';info.textContent='Tasdiqlangan APK. SHA-256 va sertifikat ma’lumotlari batafsil bo‘limda.';
   return;
  }
  const r=await availableLauncher();
  if(request!==generation)return;
  if(!r){info.dataset.status='unavailable';info.textContent=releaseProblem==='expired'?'Windows relizining xavfsizlik tasdig‘i muddati tugagan. Yangilangan relizni kuting.':'Tasdiqlangan installer mavjud emas yoki relizni tekshirib bo‘lmadi.';actions.append(btn('Qayta tekshirish',()=>{until=0;return load();}));return;}
  release=r;
  meta.textContent='Versiya '+r.version+' · '+(r.bytes/1048576).toFixed(1)+' MiB · Windows x64';
  actions.append(el('a',{class:'launcherDownloadLink',href:r.url,rel:'noopener noreferrer'},glyph('pc'),'Windows uchun yuklab olish',glyph('right')));
  info.dataset.status='available';info.textContent=r.channel==='early-access'?'Early Access: imzolangan yuklama. Alohida o‘rnating; eski launcher va saqlanmalar o‘zgarmaydi. Authenticode imzosi mavjud emas.':'Manifest tasdiqlangan. Windows yakuniy sinovi va Authenticode imzosi hali mavjud emas.';
 }
 load().catch(()=>{});return root;
}
export function launcherDownloadButton(options={}){return webDownloadVisible()&&typeof options.go==='function'?btn([glyph('pc'),el('span',{},options.compact?'Download':'Download for Windows')],()=>options.go('windows-download'),{class:'launcherDownloadButton',title:'Download Center',...options.attrs}):null;}
