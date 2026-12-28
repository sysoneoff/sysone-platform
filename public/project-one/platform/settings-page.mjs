import {$,state,el,btn,glyph,tr,api,fmt,form,sheet,notify,refresh,changePreferences,fileDownload} from './ui.mjs';
import {DEFAULT_PREFS,PRESETS,devicePrefs,saveDevicePrefs,effectiveDevicePrefs,motionStatus} from './settings-prefs.mjs';
const categories=[
 ['account','profile','Hisob va profil','Account & profile','Аккаунт и профиль','avatar google epic email profil'],
 ['security','target','Xavfsizlik','Security','Безопасность','parol mfa 2fa session qurilma'],
 ['display','pc','Ekran','Display','Экран','fullscreen scale masshtab kontrast wallpaper compact home text artwork'],
 ['appearance','eye','Shaxsiylashtirish','Appearance','Оформление','fon nur card glass blur'],
 ['audio','sound','Ovoz','Audio','Звук','mute volume boot tovush'],
 ['controls','games','Boshqaruv','Controls','Управление','f8 klaviatura mouse controller backspace'],
 ['network','browser','Tarmoq','Network','Сеть','ping internet server'],
 ['multiplayer','games','Multiplayer','Multiplayer','Мультиплеер','eos epic lobby'],
 ['storage','collection','Xotira','Storage','Хранилище','disk cache kesh'],
 ['downloads','down','Yuklamalar','Downloads','Загрузки','update o‘rnatish tezlik'],
 ['performance','system','Unumdorlik','Performance','Производительность','fps auto eco balanced quality'],
 ['notifications','history','Bildirishnomalar','Notifications','Уведомления','dnd bezovta ovoz'],
 ['locale','clock','Til va hudud','Language & region','Язык и регион','uz ru en vaqt clock'],
 ['privacy','eye','Maxfiylik','Privacy','Конфиденциальность','data delete ma’lumot'],
 ['family','profile','Ota-ona nazorati','Family controls','Семейный контроль','bola farzand xarid'],
 ['wallet','stack','Kodni kiritish','Redeem Code','Активировать код','product key discount chegirma'],
 ['system','studio','Tizim','System','Система','version startup update'],
 ['support','info','Yordam','Support','Поддержка','diagnostika legal support']
];
export const settingsKeys=categories.map(x=>x[0]);
export function matchingSettings(query,locale='uz'){
 const q=String(query||'').trim().toLocaleLowerCase();
 return categories.filter(c=>!q||c.slice(2).join(' ').toLocaleLowerCase().includes(q));
}
const locales=[['uz','O‘zbekcha'],['uz-Cyrl','Ўзбекча'],['ru','Русский'],['en','English']];
const native=()=>Boolean(window.chrome?.webview);
const hasAccount=()=>Boolean(state.me?.profile);
const title=c=>c[state.locale==='en'?3:state.locale==='ru'?4:2];
export function settingsPage(go,params={}){
 const wrapper=el('section',{class:'settingsShell',ariaLabel:tr('settings')});
 const rail=el('nav',{class:'settingsNav',ariaLabel:tr('settings')});
 const content=el('section',{class:'settingsContent',id:'settingsContent',ariaLabel:tr('settings')});
 const status=el('p',{class:'settingsStatus',role:'status','aria-live':'polite'});
 const search=el('input',{type:'search',placeholder:'Sozlamalarni qidirish…',ariaLabel:'Sozlamalarni qidirish'});
 let selected=settingsKeys.includes(params.section)?params.section:'account',serial=0,saving=false;
 const p=()=>devicePrefs();
 const error=e=>{status.textContent=e?.message||'Sozlama saqlanmadi.';};
 function note(message){return el('p',{class:'settingsNote'},message);}
 function group(label,...rows){return el('section',{class:'settingsGroup'},el('h3',{},label),rows);}
 function row(label,description,control){return el('div',{class:'settingsRow'},el('div',{class:'settingsRowText'},el('strong',{},label),description?el('small',{},description):null),el('div',{class:'settingsControl'},control));}
 function value(label,v,desc=''){return row(label,desc,el('span',{class:'settingsValue'},String(v??'—')));}
 function action(label,desc,fn,text='Ochish'){return row(label,desc,btn(text,fn,{class:'settingsButton'}));}
 function link(label,desc,route){return action(label,desc,()=>go(route));}
 function href(label,desc,url){return row(label,desc,el('a',{class:'link settingsButton',href:url,target:'_blank',rel:'noopener noreferrer'},'Ochish ↗'));}
 function locked(label,desc){return row(label,desc,el('span',{class:'settingsUnavailable'},'Hali ulanmagan'));}
 function accountLink(label,desc,route){return hasAccount()?link(label,desc,route):action(label,'Hisob talab qilinadi',()=>go('signin'),tr('signin'));}
 async function commit(key,v,server=false){
  if(server){await changePreferences({[key]:v});if(key==='locale')await go('settings',{section:selected});}
  else saveDevicePrefs({[key]:v,...(['rays','particles','particleFPS','blur','light'].includes(key)?{quality:'custom'}:{})});
  status.textContent='Saqlandi';
  if(['motion','motionMode'].includes(key))render(selected);
 }
 function controlChange(n,fn,rollback){n.addEventListener('change',async()=>{
  if(saving){rollback?.();return;}saving=true;n.disabled=true;
  try{await fn();}catch(e){rollback?.();error(e);}finally{n.disabled=false;saving=false;}
 });return n;}
 function toggle(label,desc,key,server=false){
  const initial=!!(server?state.pref[key]:p()[key]);
  const n=el('input',{type:'checkbox',checked:initial,ariaLabel:label,class:'settingsToggle'});
  return row(label,desc,controlChange(n,()=>commit(key,n.checked,server),()=>{n.checked=!!(server?state.pref[key]:p()[key]);}));
 }
 function select(label,desc,key,options,server=false){
  const n=el('select',{ariaLabel:label},options.map(([k,v])=>el('option',{value:String(k)},v)));
  n.value=String(server?state.pref[key]:p()[key]);
  return row(label,desc,controlChange(n,()=>commit(key,typeof DEFAULT_PREFS[key]==='number'?Number(n.value):n.value,server),()=>{n.value=String(server?state.pref[key]:p()[key]);}));
 }
 function slider(label,desc,key,min,max,step=5,suffix='%'){
  const n=el('input',{type:'range',min,max,step,value:p()[key],ariaLabel:label}),out=el('output',{},String(n.value)+suffix);
  n.addEventListener('input',()=>out.textContent=n.value+suffix);
  return row(label,desc,el('div',{class:'settingsSlider'},controlChange(n,()=>commit(key,Number(n.value)),()=>{n.value=p()[key];out.textContent=n.value+suffix;}),out));
 }
 const current=t=>wrapper.isConnected&&t===serial;
 async function accountInfo(t,host,security=false){
  try{const d=await api('settings/profile');if(!current(t))return;
    host.replaceChildren(...(security?[value('Authenticator',''+(d.factorEnrolled?'Ro‘yxatga olingan':'Sozlanmagan'),'Mavjud step-up himoyasi; umumiy 2FA login hali ulanmagan.')]:[
      value('Profil nomi',d.profile.name),value('Email',d.profile.email||'Kiritilmagan'),value('Google',d.providers.includes('GOOGLE')?'Bog‘langan':'Bog‘lanmagan'),value('Epic Games',d.providers.includes('EPIC')?'Bog‘langan':'Bog‘lanmagan'),
      action('Profil nomini o‘zgartirish','Faqat o‘z hisobingiz',()=>sheet('Profil nomi',form([['name','Yangi nom','text',d.profile.name]],'Saqlash',async v=>{await api('settings/profile',v);await refresh();$('#sheet').close();await go('settings',{section:'account'});})), 'Tahrirlash')
    ]));}catch(e){if(current(t))host.replaceChildren(note('Hisob ma’lumotlarini olib bo‘lmadi.'),btn('Qayta urinish',()=>render(selected)));}
 }
 function reset(keys){return action('Standart qiymatlarni tiklash','Faqat ushbu qurilmadagi mazkur bo‘lim',()=>sheet('Standart sozlamalar',note('Tanlangan bo‘limning mahalliy sozlamalari tiklanadi.'),btn('Tasdiqlash',()=>{saveDevicePrefs(Object.fromEntries(keys.map(k=>[k,DEFAULT_PREFS[k]])));$('#sheet').close();render(selected);})), 'Tiklash');}
 function render(key){
  selected=key;wrapper.dataset.section=key;const t=++serial,c=categories.find(c=>c[0]===key);
  rail.querySelectorAll('button').forEach(b=>{const on=b.dataset.section===key;b.setAttribute('aria-current',on?'page':'false');});
  status.textContent='';const body=el('div',{class:'settingsBody'});
  content.replaceChildren(el('div',{class:'settingsHeading'},el('span',{class:'settingsHeadingIcon'},glyph(c[1])),el('div',{},el('h2',{},title(c)),el('p',{},'SYSONE / SETTINGS'))),status,body);
  let rows=[];
  switch(key){
   case 'account':{
    if(!hasAccount()){rows=[group('Hisob',accountLink('Hisobga kirish','Google yoki Epic','signin'))];break;}
    const host=el('div',{},note('Yuklanmoqda…'));
    rows=[group('Shaxsiy ma’lumotlar',host),group('Hisob boshqaruvi',value('Avatar',state.me.profile.name?.slice(0,1).toUpperCase()||'S','Profil bosh harfi'),locked('Avatar yuklash','Serverga rasm yuklash xizmati kerak.'),locked('Yangi login provayderini bog‘lash','Mavjud hisoblar avtomatik birlashtirilmaydi.'),link('Profil tanlash','Kirish ekraniga qaytish','profiles'),action('Hisobdan chiqish','Joriy sessiyani tugatish',()=>sheet('Hisobdan chiqish',note('Joriy seans tugatiladi.'),btn('Tasdiqlash',async()=>{await api('auth/logout',{});await refresh();await go('welcome');}))))];queueMicrotask(()=>accountInfo(t,host));break;
   }
   case 'security':{
    const host=el('div',{},note('Yuklanmoqda…'));
    rows=[group('Hisob himoyasi',hasAccount()?host:note('Hisobga kirish kerak.'),accountLink('Faol sessiyalar va qurilmalar','Sessiyalarni ko‘rish va tugatish','devices'),state.me?.password&&hasAccount()?action('Parol o‘rnatish yoki tiklash','Yaqinda email kodi bilan tasdiqlangan seans kerak.',()=>sheet('Parolni yangilash',form([['password','Yangi parol (kamida 12 belgi)','password']],'Saqlash',async v=>{await api('auth/password',v);await refresh();await go('welcome');}))):locked('Parol','Serverda parol autentifikatsiyasi hozir mavjud emas.'),locked('Kirish tarixi','Alohida kirish tarixi API kerak.'))];if(hasAccount())queueMicrotask(()=>accountInfo(t,host,true));break;
   }
   case 'display':rows=[group('Ekran rejimi',action('To‘liq ekran',native()?'Windows oyna rejimini almashtirish':'Brauzer fullscreen rejimi',async()=>{if(native())window.chrome.webview.postMessage({kind:'window-mode'});else if(document.fullscreenElement)await document.exitFullscreen();else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();else throw Error('Fullscreen qo‘llanmaydi.');},'Almashtirish'),slider('Interfeys masshtabi','Qurilmadagi UI o‘lchami','scale',85,125),toggle('Yuqori kontrast','Matn va elementlar kontrasti','contrast',true),reset(['scale'])),group('Home ko‘rinishi',toggle('Home fon rasmini yashirish','Mahsulot fon rasmini ko‘rsatmaslik','hideHomeArtwork'),toggle('Ixcham Home kartalari','Faqat Home karuselini kichraytirish','compactHomeTiles'),toggle('Home matnini kattalashtirish','Tanlangan mahsulot sarlavhasi va tavsifi','largeHomeText'),reset(['hideHomeArtwork','compactHomeTiles','largeHomeText']))];break;
   case 'appearance':rows=[group('ABYSS',toggle('Harakatlanuvchi nurlar','Suv ostidagi yorug‘lik animatsiyasi','rays'),slider('Yorug‘lik intensivligi','Fon yorqinligi','light',0,100),slider('Glass Blur','Shisha qatlam xiraligi','blur',0,26,2,' px'),slider('Card hajmi','Karusel kartalari','cards',80,115,5),toggle('Zarrachalar','Fon zarrachalarini ko‘rsatish','particles'),reset(['rays','light','blur','cards','particles','quality']))];break;
   case 'audio':rows=[group('Launcher ovozi',toggle('Ovozni o‘chirish','Faqat Launcher tovushlari','mute',true),slider('Ovoz balandligi','Launcher tovushlari','volume',0,100),toggle('Interfeys tovushlari','Tugma va navigatsiya','uiSound'),toggle('Boot ovozi','Kirish animatsiyasi','bootSound'),toggle('Bildirishnoma ovozi','Yangi bildirishnomalar','noticeSound'),reset(['volume','uiSound','bootSound','noticeSound'])),note('Windows va o‘yinlarning alohida ovozi o‘zgarmaydi.')];break;
   case 'controls':rows=[group('Klaviatura va sichqoncha',select('Control Center','Faqat Launcher fokusda bo‘lganda','shortcut',[['F8','F8'],['Ctrl+Shift+Space','Ctrl + Shift + Space']]),slider('Karusel sezgirligi','Sichqoncha roligi','wheel',50,200,10),value('Navigatsiya','← → / Enter / Esc'),value('Controller','D-pad / A / B / Start','Qurilma Gamepad API orqali ishlaydi.'),toggle('AURA kursor halqasi','Sichqoncha uchun yorug‘lik halqasi','auraCursor'),toggle('Backspace orqali qaytish','Ixtiyoriy; matn maydonlari va faol mahsulotga ta’sir qilmaydi','backspaceNavigation'),reset(['shortcut','wheel','backspaceNavigation','auraCursor'])),note('Alohida o‘yin oynalarida hotkey uchun Runtime integratsiyasi kerak.')];break;
   case 'network':{
    const out=el('span',{class:'settingsValue'},'Tekshirilmagan');
    async function check(){out.textContent='Tekshirilmoqda…';const start=performance.now();try{const d=await api('health',undefined,{signal:AbortSignal.timeout(8000)});if(d.database!=='ready')throw Error();out.textContent='Server faol · '+Math.round(performance.now()-start)+' ms';}catch{out.textContent='Serverga ulanib bo‘lmadi';}}
    rows=[group('Ulanish',value('Brauzer tarmog‘i',navigator.onLine?'Online':'Offline'),row('SYSONE API','HTTP so‘rov vaqti; ICMP ping emas',out),action('Ulanishni tekshirish','Mavjud API orqali',check,'Tekshirish')),note('Internet tezligini yoki NAT turini o‘lchamaydi.')];break;
   }
   case 'multiplayer':{
    const host=el('div',{},note(hasAccount()?'Hisob tekshirilmoqda…':'Avval hisobga kiring.'));
    rows=[group('Epic Online Services',host,value('Transport','Listen-server / P2P','Har o‘yin uchun EOS Runtime talab qilinadi.'),locked('Lobby va takliflar','EOS SDK o‘yin integratsiyasi yakunlanmagan.'),locked('Lobby maxfiyligi','O‘yin lobby tizimi boshqaradi.'),link('O‘yinlar','','games'))];if(hasAccount())queueMicrotask(async()=>{try{const d=await api('settings/profile');if(current(t))host.replaceChildren(value('Epic hisobi',d.providers.includes('EPIC')?'Bog‘langan':'Bog‘lanmagan'));}catch{if(current(t))host.replaceChildren(note('Hisobni tekshirib bo‘lmadi.'));}});break;
   }
   case 'storage':{
    const out=el('span',{class:'settingsValue'},'Tekshirilmagan');
    rows=[group('Mahalliy saqlash',row('Brauzer xotirasi','Sayt foydalanayotgan joy / brauzer kvotasi, fizik disk emas',out),action('Xotirani hisoblash','Storage Estimate API',async()=>{if(!navigator.storage?.estimate)throw Error('Brauzer qo‘llamaydi');const v=await navigator.storage.estimate();out.textContent=fmt(Math.round((v.usage||0)/1048576))+' MB / '+fmt(Math.round((v.quota||0)/1048576))+' MB';},'Hisoblash'),native()?action('O‘rnatish diskini tanlash','Windows Runtime',()=>window.chrome.webview.postMessage({kind:'storage'}),'Tanlash'):note('Disk boshqaruvi Windows Launcher’da mavjud.'),accountLink('Mahsulotlar','O‘rnatilgan va sotib olinganlar','library'),action('Launcher keshini yangilash','Faqat sysone-shell keshi; hisob va o‘yin ma’lumotlari saqlanadi.',()=>sheet('Keshni tozalash',note('Launcher resurslari qayta yuklanadi.'),btn('Tasdiqlash',async()=>{if(!('caches'in window))throw Error('Kesh API mavjud emas');for(const k of await caches.keys())if(k.startsWith('sysone-shell-'))await caches.delete(k);location.reload();})),'Tozalash'))];break;
   }
   case 'downloads':rows=[group('Mahsulotlarni boshqarish',accountLink('Kutubxona','O‘rnatish / yangilash / o‘chirish','library'),native()?action('O‘rnatish manzili','Windows Runtime',()=>window.chrome.webview.postMessage({kind:'storage'}),'Tanlash'):note('Mahalliy o‘rnatish faqat Windows EXE’da.'),locked('Yuklash tezligi chegarasi','Download Manager tezlik cheklovi hali ulanmagan.'),locked('Avtomatik yangilash','Runtime yangilash xizmati kerak.'))];break;
   case 'performance':rows=[group('Sifat profili',row('Auto / Eco / Balanced / Quality','Auto interfeys sekinlashganda fon effektlarini kamaytiradi. O‘yin FPS’i emas.',el('div',{class:'settingsPresets'},['auto',...Object.keys(PRESETS)].map(k=>btn(k[0].toUpperCase()+k.slice(1),()=>{saveDevicePrefs(k==='auto'?{quality:'auto'}:{...PRESETS[k],quality:k});render(key);},{'aria-pressed':String(p().quality===k)})))),value('Faol grafik profil',effectiveDevicePrefs(p()).effectiveQuality,'Auto holati bu bo‘lim qayta ochilganda yangilanadi.'),select('Zarrachalar FPS chegarasi','Butun o‘yin FPS’i emas','particleFPS',[[15,'15 FPS'],[30,'30 FPS'],[60,'60 FPS']]),select('Animatsiyalar rejimi','Tizim rejimi Windows/Linux sozlamasini hurmat qiladi. To‘liq rejim faqat SYSONE uchun tizim cheklovini bekor qiladi.','motionMode',[['system','Tizim bo‘yicha'],['full','To‘liq animatsiyalar']]),value('Tizim harakat sozlamasi',motionStatus(p()).systemReduced?'Kamaytirilgan':'Oddiy','Brauzer bildirgan holat.'),value('Faol animatsiyalar',({account:'O‘chiq — hisob sozlamasi',system:'O‘chiq — tizim sozlamasi',enabled:'Yoqilgan'})[motionStatus(p()).reason]+(effectiveDevicePrefs(p()).effectiveQuality==='eco'?' · Eco: fon effektlari cheklangan':''),'Quality va harakat sozlamasi mustaqil.'),toggle('Harakatni kamaytirish','Hisob bo‘yicha animatsiyalarni to‘xtatish; har qanday rejimdan ustun.','motion',true),toggle('Zarrachalar','Fon effektlari','particles'),reset(['rays','particles','particleFPS','blur','light','quality','motionMode']))];break;
   case 'notifications':rows=[group('Bildirishnoma',toggle('Bezovta qilmang','Launcher toast xabarlarini cheklash','dnd',true),toggle('Bildirishnoma ovozi','Launcher ovozi','noticeSound'),accountLink('Bildirishnomalar tarixi','Xabarlarni ko‘rish va o‘qilgan qilish','notifications'),locked('Xabar turi bo‘yicha filtr','Server notification preference API kerak.'))];break;
   case 'locale':rows=[group('Til va vaqt',select('Interfeys tili','Mavjud tarjimalar; barcha matnlar hali to‘liq tarjima qilinmagan','locale',locales,true),select('Vaqt formati','Launcher soati','clock',[['24','24 soat'],['12','12 soat']]),value('Vaqt mintaqasi',Intl.DateTimeFormat().resolvedOptions().timeZone,'Qurilma sozlamasidan olinadi'),reset(['clock']))];break;
   case 'privacy':rows=[group('Ma’lumotlar',href('Maxfiylik siyosati','','/legal/privacy'),href('Foydalanish shartlari','','/legal/terms'),href('Ma’lumotlarni ko‘rish yoki o‘chirish so‘rovi','Tasdiqlangan murojaat orqali','mailto:sysoneoff@gmail.com?subject=Privacy%20request'),locked('Profil ko‘rinishi','Umumiy ijtimoiy profil xizmati faol emas.'))];break;
   case 'family':rows=[group('Oila',accountLink('Oila va farzand profillari','Vasiy taklifi, xarid va ishga tushirish ruxsatlari','family'),value('Joriy profil',hasAccount()?(state.me.profile.child?'Farzand':'Oddiy hisob'):'Mehmon'),locked('O‘yin vaqti va yosh limiti','Runtime ijrosi hali ulanmagan.'))];break;
   case 'wallet':rows=[group('Kodni kiritish',accountLink('Product Key / Discount Key','Mahsulot yoki chegirma kodi','wallet'))];break;
   case 'system':rows=[group('Launcher haqida',value('Muhit',window.__SYSONE_DESKTOP_LOCAL__?'Windows · Local Shell':native()?'Windows · Staging':'Web Launcher'),value('UI','ABYSS'),value('Dizayn revision',state.revision),action('Yangilanishni tekshirish','Launcher nashri',async()=>{if(window.__SYSONE_DESKTOP_LOCAL__){window.chrome.webview.postMessage({kind:'launcher-update'});return;}if(!('serviceWorker'in navigator))throw Error('Service Worker mavjud emas');const r=await navigator.serviceWorker.getRegistration('./');if(!r)throw Error('Launcher keshi ro‘yxatga olinmagan');await r.update();status.textContent='Tekshirildi. Yangi resurslar bo‘lsa sahifani yangilang.';},'Tekshirish'),locked('Windows bilan ishga tushirish','Native startup boshqaruvi kerak.')),group('Qo‘shimcha',...(window.__SYSONE_DESKTOP_LOCAL__?[action('Fonda ishlatish','Yuklash davom etadi. Ctrl + Shift + M',()=>window.chrome.webview.postMessage({kind:'minimize-to-tray'}),'Treyga'),action('Launcherni yopish','Faol yuklama pauzaga o‘tadi',()=>window.chrome.webview.postMessage({kind:'close-window'}),'Chiqish')]:[]),action('Launcher sahifasini yangilash','Joriy sahifa qayta yuklanadi',()=>location.reload(),'Yangilash'))];break;
   case 'support':rows=[group('Yordam',link('Texnik yordam','Murojaatlar va qo‘llanmalar','support'),action('Diagnostika hisoboti','Token, email, hisob ID va shaxsiy ma’lumotlarsiz',async()=>{let health='unavailable';try{health=(await api('health')).database;}catch{}fileDownload('sysone-diagnostics.json',new Blob([JSON.stringify({time:new Date().toISOString(),host:native()?'windows':'web',health,online:navigator.onLine,screen:{width:innerWidth,height:innerHeight},revision:state.revision,devicePreferences:p()},null,2)],{type:'application/json'}));},'Yuklash'),href('Maxfiylik siyosati','','/legal/privacy'),href('Foydalanish shartlari','','/legal/terms'))];break;
  }
  body.append(...rows);content.scrollTop=0;
 }
 function renderRail(){
  const matched=matchingSettings(search.value,state.locale);
  rail.replaceChildren(...matched.map(c=>btn([glyph(c[1]),el('span',{},title(c)),glyph('right')],()=>render(c[0]),{class:'settingsNavItem','data-section':c[0],'aria-current':c[0]===selected?'page':'false'})));
  if(!matched.length)rail.append(note('Natija topilmadi.'));
 }
 search.addEventListener('input',renderRail);
 wrapper.append(el('aside',{class:'settingsSidebar'},el('div',{class:'settingsSearch'},glyph('search'),search),rail),content);
 renderRail();render(selected);return wrapper;
}
