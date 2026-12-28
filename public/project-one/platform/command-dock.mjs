import {motionLevel,motionDuration} from './motion-engine.mjs';
import { $, state, el, btn, glyph, tr, api, fmt,changePreferences,desktopLocal,warmCatalog } from './ui.mjs';
import {devicePrefs,isDockKey,saveDevicePrefs,PRESETS,motionReduced} from './settings-prefs.mjs';
import { cue } from './sound.mjs';
import {downloadCommand,dockQueueSummary} from './downloads.mjs';
export function dockShortcut(e,shortcut='F8') {return isDockKey(e,shortcut);}
export function dockMove(index,delta,count){return count>0?(index+delta+count)%count:0;}
export function dockModules(signed,owner,runtime){
  if(runtime)return ['return','audio','network'];
  return ['home','store','library','switcher','spaces',...(signed?['achievements','gallery']:[]),'multiplayer','audio','network','downloads',...(signed?['notifications','wallet','family','plans']:[]),'settings','profile','support',...(signed&&owner?['owner']:[]),'power'];
}
const copy={
 uz:{return:'Mahsulotga qaytish',audio:'Ovoz',network:'Tarmoq',downloads:'Yuklamalar',multiplayer:'Multiplayer',profile:'Profil',power:'Chiqish',notifications:'Bildirishnomalar',online:'Serverga ulanish mavjud',offline:'Serverga ulanib bo‘lmadi',checking:'Tekshirilmoqda…',check:'Qayta tekshirish',mute:'Launcher ovozini o‘chirish',unmute:'Launcher ovozini yoqish',muted:'Ovoz o‘chiq',audible:'Ovoz yoqilgan',motion:'Harakatni kamaytirish',fullMotion:'Animatsiyalarni yoqish',close:'Yopish',signout:'Hisobdan chiqish',confirm:'Hisobdan chiqishni tasdiqlang',downloadInfo:'Yuklash navbati va o‘rnatish holati.',multiInfo:'Lobby va takliflar uchun EOS Runtime integratsiyasi kerak. Hozircha umumiy lobby faol emas.',powerInfo:'Kirish ekraniga qaytish. Qurilma o‘chirilmaydi.',localAudio:'Faqat Launcher tovushlari. O‘yin va Windows ovozi o‘zgarmaydi.',guestSettings:'Mahalliy sozlamalar',select:'Tanlash',failed:'Amal bajarilmadi.'},
 en:{return:'Return to product',audio:'Audio',network:'Network',downloads:'Downloads',multiplayer:'Multiplayer',profile:'Profile',power:'Exit',notifications:'Notifications',online:'Server reachable',offline:'Server unavailable',checking:'Checking…',check:'Check again',mute:'Mute Launcher',unmute:'Unmute Launcher',muted:'Muted',audible:'Sound on',motion:'Reduce motion',fullMotion:'Enable animations',close:'Close',signout:'Sign out',confirm:'Confirm sign out',downloadInfo:'Download queue and installation status.',multiInfo:'Lobbies and invites require EOS runtime integration. Shared lobbies are not active yet.',powerInfo:'Return to welcome. The device stays on.',localAudio:'Launcher sounds only; game and Windows audio are unchanged.',guestSettings:'Local settings',select:'Select',failed:'Action failed.'},
 ru:{return:'Вернуться в приложение',audio:'Звук',network:'Сеть',downloads:'Загрузки',multiplayer:'Мультиплеер',profile:'Профиль',power:'Выход',notifications:'Уведомления',online:'Сервер доступен',offline:'Сервер недоступен',checking:'Проверка…',check:'Проверить снова',mute:'Выключить звук лаунчера',unmute:'Включить звук лаунчера',muted:'Без звука',audible:'Звук включён',motion:'Уменьшить движение',fullMotion:'Включить анимации',close:'Закрыть',signout:'Выйти из аккаунта',confirm:'Подтвердите выход',downloadInfo:'Очередь загрузок и состояние установки.',multiInfo:'Для лобби и приглашений нужна интеграция EOS. Общие лобби пока недоступны.',powerInfo:'Вернуться на экран приветствия. Устройство не выключается.',localAudio:'Только звук лаунчера; звук игры и Windows не меняется.',guestSettings:'Локальные настройки',select:'Выбор',failed:'Не удалось выполнить действие.'}
};
const icons={return:'left',home:'home',store:'store',library:'library',switcher:'browser',spaces:'apps',achievements:'target',gallery:'collection',multiplayer:'games',audio:'sound',network:'wifi',downloads:'download',notifications:'bell',wallet:'wallet',family:'family',plans:'membership',settings:'gear',profile:'profile',support:'info',owner:'adminShield',power:'power'};
export const dockIcon=key=>icons[key];
// Native power actions are available only in the verified local desktop shell.
export function desktopPowerAvailable(host=globalThis.window?.chrome?.webview,local=desktopLocal()){
 return local===true&&typeof host?.postMessage==='function';
}
export function desktopPowerAction(kind,host=globalThis.window?.chrome?.webview,local=desktopLocal()){
 if(!desktopPowerAvailable(host,local)||!['launcher-exit','minimize-to-tray'].includes(kind))return false;
 host.postMessage({kind});return true;
}
const powerCopy={
 uz:{title:'Quvvat',off:'Turn off · Launcherni yopish',minimize:'Tray’ga minimallash',welcome:'Kirish ekraniga qaytish',info:'Faqat SysOne Launcher yopiladi. Windows o‘chirilmaydi va hisobdan chiqilmaydi.',confirm:'Launcherni butunlay yopasizmi?',cancel:'Bekor qilish'},
 'uz-Cyrl':{title:'Қувват',off:'Turn off · Лаунчерни ёпиш',minimize:'Трейга кичрайтириш',welcome:'Кириш экранига қайтиш',info:'Фақат SysOne Launcher ёпилади. Windows ўчирилмайди ва ҳисобдан чиқилмайди.',confirm:'Лаунчерни бутунлай ёпасизми?',cancel:'Бекор қилиш'},
 en:{title:'Power',off:'Turn off Launcher',minimize:'Minimize to tray',welcome:'Return to welcome',info:'Only SysOne Launcher closes. Windows stays on and you remain signed in.',confirm:'Close SysOne Launcher completely?',cancel:'Cancel'},
 ru:{title:'Питание',off:'Закрыть лаунчер',minimize:'Свернуть в трей',welcome:'На экран приветствия',info:'Закроется только SysOne Launcher. Windows и сеанс аккаунта сохранятся.',confirm:'Полностью закрыть SysOne Launcher?',cancel:'Отмена'}
};
const powerWord=k=>(powerCopy[state.locale]||powerCopy.uz)[k];
export const powerTitle=()=>powerWord('title');

// Route shortcuts activate immediately; quick controls expand inside the dock.
export function dockAction(key,signed,runtime=false){
  if(key==='return')return {type:'close'};
  if(runtime&&!['audio','network'].includes(key))return {type:'none'};
  if(['audio','network','settings','power','multiplayer','switcher'].includes(key))return {type:'quick',key};
  if(key==='spaces')return {type:'spaces'};
  if(['achievements','gallery'].includes(key)&&!signed)return {type:'route',route:'signin'};
  if(key==='downloads')return {type:'route',route:'downloads'};
  if(key==='profile')return {type:'route',route:signed?'profile':'signin'};
  if(key==='library'&&!signed)return {type:'route',route:'signin'};
  return {type:'route',route:key};
}
const descriptions={
 uz:{home:'Bosh ekranga qaytish',store:'O‘yin va dasturlar do‘koni',library:'Shaxsiy kutubxona',audio:'Launcher ovozi va balandligi',network:'Server bilan ulanish',downloads:'Mahsulot va yuklamalar',multiplayer:'EOS va multiplayer holati',notifications:'Bildirishnomalar',wallet:'Kodni kiritish',family:'Oila va farzand nazorati',plans:'A’zolik tariflari',settings:'Tezkor tizim sozlamalari',profile:'Hisob va profil',support:'Texnik yordam',owner:'Platformani boshqarish',power:'Chiqish va hisob boshqaruvi',return:'Mahsulotga qaytish',more:'Barcha sozlamalar',volume:'Ovoz balandligi',contrast:'Yuqori kontrast',dnd:'Bezovta qilmang',quality:'Fon sifati'},
 en:{home:'Return to Home',store:'Games and apps store',library:'Your library',audio:'Launcher sound and volume',network:'Server connectivity',downloads:'Products and downloads',multiplayer:'EOS and multiplayer status',notifications:'Notifications',wallet:'Redeem Code',family:'Family controls',plans:'Membership plans',settings:'Quick system settings',profile:'Account and profile',support:'Technical support',owner:'Manage the platform',power:'Exit and sign out',return:'Return to product',more:'All settings',volume:'Volume',contrast:'High contrast',dnd:'Do not disturb',quality:'Background quality'},
 ru:{home:'На главный экран',store:'Магазин игр и приложений',library:'Ваша библиотека',audio:'Звук и громкость лаунчера',network:'Связь с сервером',downloads:'Продукты и загрузки',multiplayer:'Состояние EOS и мультиплеера',notifications:'Уведомления',wallet:'Активировать код',family:'Семейный контроль',plans:'Тарифы подписки',settings:'Быстрые настройки',profile:'Аккаунт и профиль',support:'Техническая помощь',owner:'Управление платформой',power:'Выход и аккаунт',return:'Вернуться в приложение',more:'Все настройки',volume:'Громкость',contrast:'Высокий контраст',dnd:'Не беспокоить',quality:'Качество фона'}
};
let dialog,panel,rail,status,caption,contextCards,previous,selected='home',epoch=0,request=0,actions,entries=[],buttons=[],selection=0,quick=null,closing=null;
const parityCopy={
 uz:{gallery:'Gallery',galleryDesc:'Mahalliy rasm va videolar',switcher:'Switcher',spaces:'Spaces',achievements:'Yutuqlar',switcherDesc:'Joriy brauzer mahsuloti',spacesDesc:'Bosh ekran maydonlarini boshqarish',achievementsDesc:'Hisobingizdagi o‘yin yutuqlari',idle:'Bu brauzer oynasida faol mahsulot yo‘q. Boshqa oynalar va Windows jarayonlari bu yerda boshqarilmaydi.'},
 en:{gallery:'Gallery',galleryDesc:'Local images and videos',switcher:'Switcher',spaces:'Spaces',achievements:'Achievements',switcherDesc:'Current browser product',spacesDesc:'Manage Home spaces',achievementsDesc:'Your game achievements',idle:'No product is active in this browser tab. Other tabs and Windows processes are not managed here.'},
 ru:{gallery:'Галерея',galleryDesc:'Локальные изображения и видео',switcher:'Переключатель',spaces:'Пространства',achievements:'Достижения',switcherDesc:'Текущее приложение браузера',spacesDesc:'Управление пространствами',achievementsDesc:'Ваши игровые достижения',idle:'В этой вкладке нет активного приложения. Другие вкладки и процессы Windows здесь не управляются.'}
};
const parity=k=>(parityCopy[state.locale]||parityCopy.uz)[k];
const word=k=>k==='power'?powerTitle():parity(k)||copy[state.locale]?.[k]||copy.uz[k]||tr(k);
const desc=k=>parity(k+'Desc')||descriptions[state.locale]?.[k]||descriptions.uz[k]||word(k);
const signed=()=>Boolean(state.me?.profile);
const runtime=()=>Boolean($('#productRuntime'));
const reduced=motionReduced;
export const dockOpen=()=>Boolean(dialog?.open);
export function dockContextKeys(active){return active?[]:['switcher','downloads','audio','hub'];}
const contextText={
 uz:{session:'Joriy sessiya',queue:'Yuklash navbati',sound:'Ovoz sozlamalari',catalog:'Katalog holati',idle:'Faol mahsulot yo‘q',browser:'Brauzer yuklamalari bu yerda kuzatilmaydi',login:'Hisobga kirish kerak',pending:'Launcher javobi kutilmoqda',active:'faol',waiting:'navbatda',paused:'pauzada',last:'Oxirgi holat',loading:'Tekshirilmoqda…',unavailable:'Katalog mavjud emas',saved:'Saqlangan katalog',published:'nashr qilingan mahsulot',level:'Launcher ovozi'},
 en:{session:'Current session',queue:'Download queue',sound:'Sound preferences',catalog:'Catalog state',idle:'No active product',browser:'Browser downloads are not tracked here',login:'Sign in required',pending:'Waiting for Launcher',active:'active',waiting:'waiting',paused:'paused',last:'Last snapshot',loading:'Checking…',unavailable:'Catalog unavailable',saved:'Saved catalog',published:'published products',level:'Launcher volume'},
 ru:{session:'Текущий сеанс',queue:'Очередь загрузок',sound:'Настройки звука',catalog:'Состояние каталога',idle:'Нет активного продукта',browser:'Загрузки браузера здесь не отслеживаются',login:'Войдите в аккаунт',pending:'Ожидание лаунчера',active:'активно',waiting:'в очереди',paused:'на паузе',last:'Последнее состояние',loading:'Проверка…',unavailable:'Каталог недоступен',saved:'Сохранённый каталог',published:'опубликовано',level:'Громкость лаунчера'}
};
const ctxWord=k=>(contextText[state.locale]||contextText.uz)[k];
let contextCleanup=()=>{},hoverTimer=0;
function cancelHover(){clearTimeout(hoverTimer);hoverTimer=0;}
function renderContext(){
 contextCleanup();contextCleanup=()=>{};
 contextCards.replaceChildren();
 const keys=dockContextKeys(runtime());contextCards.hidden=!keys.length;
 if(!keys.length)return;
 const session=epoch,account=state.me?.profile?.id||null,since=Date.now();
 const current=()=>dockOpen()&&!closing&&epoch===session&&!runtime()&&(state.me?.profile?.id||null)===account;
 const values=new Map(),titles={switcher:'session',downloads:'queue',audio:'sound',hub:'catalog'};
 for(const key of keys){
  const value=el('span',{class:'dockContextValue'});values.set(key,value);
  contextCards.append(action([el('span',{class:'dockContextTitle'},ctxWord(titles[key])),value],()=>{
   if(!current())return;
   if(key==='hub')return go('hub');
   const index=entries.indexOf(key);if(index>=0)return activate(index);
  },{class:'dockAction dockContextCard',ariaLabel:ctxWord(titles[key])}));
 }
 const put=(key,value)=>{values.get(key).textContent=value;};
 put('switcher',ctxWord('idle'));
 put('audio',state.pref.mute?word('muted'):ctxWord('level')+' '+devicePrefs().volume+'%');
 put('hub',ctxWord('loading'));
 const native=desktopPowerAvailable();
 put('downloads',!native?ctxWord('browser'):!account?ctxWord('login'):ctxWord('pending'));
 if(native&&account){
  const update=()=>{
   if(!current())return;
   const q=dockQueueSummary(account,since);
   if(q)put('downloads',ctxWord('last')+': '+q.active+' '+ctxWord('active')+' · '+q.waiting+' '+ctxWord('waiting')+' · '+q.paused+' '+ctxWord('paused'));
  };
  document.addEventListener('sysone:downloads',update);
  contextCleanup=()=>document.removeEventListener('sysone:downloads',update);
  try{downloadCommand('snapshot');}catch{put('downloads',ctxWord('unavailable'));}
 }
 void warmCatalog().then(c=>{
  if(current())put('hub',Array.isArray(c?.items)?(c.offline?ctxWord('saved')+' · ':'')+c.items.length+' '+ctxWord('published'):ctxWord('unavailable'));
 });
}
function action(label,fn,attrs={}){
 return btn(label,async()=>{if(closing)return;try{await fn();}catch{if(dockOpen())status.textContent=word('failed');}},{class:'dockAction',...attrs});
}
async function go(route,params={}){await closeDock(false);return actions.go(route,params);}
export function closeDock(restore=true){
 if(closing)return closing;
 if(!dockOpen())return Promise.resolve();
 const target=previous;cancelHover();epoch++;request++;contextCleanup();contextCleanup=()=>{};contextCards.replaceChildren();
 function finish(){
   dialog.close();dialog.classList.remove('dockClosing');quick=null;panel.hidden=true;
   if(restore&&target?.isConnected&&!target.closest('[inert]'))target.focus({preventScroll:true});
 }
 if(reduced()){finish();return Promise.resolve();}
 dialog.classList.add('dockClosing');
 closing=new Promise(resolve=>{
   let timer;
   function done(){clearTimeout(timer);dialog.removeEventListener('animationend',end);dialog.removeEventListener('animationcancel',end);finish();closing=null;resolve();}
   function end(e){if(e.target===dialog&&['dockOut','dockBackdropOut'].includes(e.animationName))done();}
   dialog.addEventListener('animationend',end);dialog.addEventListener('animationcancel',end);timer=setTimeout(done,motionDuration(motionLevel(document.body.dataset.quality,reduced()),'glass')+100);
 });
 return closing;
}
function initialize(){
 if(dialog)return;
 status=el('div',{class:'dockStatus',role:'status','aria-live':'polite'});
 contextCards=el('div',{class:'dockContextCards',role:'group',ariaLabel:'Context cards',hidden:true});
 panel=el('section',{class:'dockPanel',id:'dockPanel',hidden:true,ariaLabel:desc('settings')});
 caption=el('p',{class:'dockCaption',id:'dockCaption','aria-live':'polite'});
 rail=el('div',{class:'dockRail',role:'group',ariaLabel:tr('center')});
 dialog=el('dialog',{id:'commandDock','aria-labelledby':'dockTitle'},
  el('div',{class:'dockTop'},el('h2',{id:'dockTitle'},tr('center')),action(glyph('close'),()=>closeDock(),{class:'dockClose',ariaLabel:word('close'),title:word('close')})),
  contextCards,panel,status,caption,
  el('div',{class:'dockRailWrap'},action(glyph('left'),()=>moveDock(-1),{class:'dockRailArrow',ariaLabel:'Oldingi bo‘lim'}),rail,action(glyph('right'),()=>moveDock(1),{class:'dockRailArrow',ariaLabel:'Keyingi bo‘lim'})),
  el('div',{class:'dockFooter'},el('span',{},el('kbd',{},'← →'),' · ',el('kbd',{},'Enter')),el('span',{},el('kbd',{'data-dock-shortcut':''},devicePrefs().shortcut),' / ',el('kbd',{},'Esc'),' ',word('close'))));
 document.body.append(dialog);
 dialog.addEventListener('cancel',e=>{e.preventDefault();closeDock();});
 dialog.addEventListener('click',e=>{if(e.target===dialog&&!closing){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeDock();}});
 dialog.addEventListener('keydown',e=>{
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeDock();return;}
  if(closing){e.preventDefault();e.stopPropagation();return;}
  if(e.target.closest('.dockRail')&&['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){
   e.preventDefault();e.stopPropagation();select(e.key==='Home'?0:e.key==='End'?entries.length-1:dockMove(selection,e.key==='ArrowRight'?1:-1,entries.length),true);
  }
  if(e.key==='ArrowUp'&&e.target.closest('.dockRail')&&!panel.hidden){e.preventDefault();panel.querySelector('button,input,select')?.focus();}
  if(e.key==='ArrowDown'&&e.target.closest('.dockPanel')&&e.target.tagName!=='SELECT'&&e.target.type!=='range'){e.preventDefault();buttons[selection]?.focus();}
 });
 let wheel=0,last=0;
 rail.addEventListener('wheel',e=>{
  if(closing||e.ctrlKey||e.metaKey||e.defaultPrevented)return;
  const d=Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY;if(!d)return;
  e.preventDefault();const now=performance.now();if(now-last>180||Math.sign(wheel)!==Math.sign(d))wheel=0;
  wheel+=d*(e.deltaMode===1?16:e.deltaMode===2?rail.clientWidth:1)*devicePrefs().wheel/100;last=now;
  if(Math.abs(wheel)>=40){moveDock(Math.sign(wheel));wheel=0;}
 },{passive:false});
}
function renderPanel(){
 const key=quick,session=epoch,ticket=++request;
 status.textContent='';panel.hidden=!key;
 contextCards.hidden=!!key||runtime();
 if(!key){panel.replaceChildren();return;}
 const detail=el('p',{class:'dockDetail'}),body=el('div',{class:'dockActions'});
 panel.setAttribute('aria-label',word(key));panel.replaceChildren(detail,body);
 const current=()=>dockOpen()&&!closing&&epoch===session&&ticket===request&&quick===key;
 const link=(route,label,params={})=>body.append(action([label,glyph('arrow')],()=>go(route,params),{class:'dockAction primaryDockAction'}));
 const full=section=>{if(!runtime())link('settings',desc('more'),{section});};
 function toggle(label,name){
  const n=el('input',{type:'checkbox',checked:!!state.pref[name],ariaLabel:label});
  n.addEventListener('change',async()=>{
   // Serialize preference writes from this panel to avoid stale response races.
   const controls=[...body.querySelectorAll('input,select,button')];controls.forEach(c=>c.disabled=true);
   try{await changePreferences({[name]:n.checked});if(current()&&!runtime()){const v=contextCards.querySelector('.dockContextCard:nth-child(3) .dockContextValue');if(v)v.textContent=state.pref.mute?word('muted'):ctxWord('level')+' '+devicePrefs().volume+'%';}}
   catch{n.checked=!!state.pref[name];if(current())status.textContent=word('failed');}
   finally{controls.forEach(c=>c.disabled=false);}
  });
  body.append(el('label',{class:'dockQuickToggle'},el('span',{},label),n));
 }
 function volume(){
  const n=el('input',{type:'range',min:0,max:100,step:5,value:devicePrefs().volume,ariaLabel:desc('volume')}),out=el('output',{},n.value+'%');
  n.addEventListener('input',()=>out.textContent=n.value+'%');
  n.addEventListener('change',()=>{try{saveDevicePrefs({volume:Number(n.value)});if(current()&&!runtime()){const v=contextCards.querySelector('.dockContextCard:nth-child(3) .dockContextValue');if(v)v.textContent=state.pref.mute?word('muted'):ctxWord('level')+' '+devicePrefs().volume+'%';}}catch{n.value=devicePrefs().volume;out.textContent=n.value+'%';if(current())status.textContent=word('failed');}});
  body.append(el('label',{class:'dockQuickVolume'},desc('volume'),n,out));
 }
 switch(key){
  case 'audio':detail.textContent=word('localAudio');toggle(word('mute'),'mute');volume();full('audio');break;
  case 'network':{
   async function check(){if(!current())return;detail.textContent=word('checking');delete detail.dataset.connection;try{const r=await api('health',undefined,{signal:AbortSignal.timeout(5000)});if(r.database!=='ready')throw Error();if(current()){detail.textContent=word('online');detail.dataset.connection='online';}}catch{if(current()){detail.textContent=word('offline');detail.dataset.connection='offline';}}}
   body.append(action(word('check'),check));full('network');void check();break;
  }
  case 'switcher':detail.textContent=parity('idle');break;
  case 'multiplayer':detail.textContent=word('multiInfo');full('multiplayer');break;
  case 'settings':{
   detail.textContent='';detail.hidden=true;
   toggle(word('mute'),'mute');toggle(word('motion'),'motion');toggle(desc('contrast'),'contrast');toggle(desc('dnd'),'dnd');
   const choice=el('select',{ariaLabel:desc('quality')},...['auto','eco','balanced','quality','custom'].map(k=>el('option',{value:k},k[0].toUpperCase()+k.slice(1))));
   choice.value=devicePrefs().quality;choice.addEventListener('change',()=>{try{if(Object.hasOwn(PRESETS,choice.value))saveDevicePrefs({...PRESETS[choice.value],quality:choice.value});else saveDevicePrefs({quality:choice.value==='auto'?'auto':'custom'});}catch{choice.value=devicePrefs().quality;if(current())status.textContent=word('failed');}});
   body.append(el('label',{class:'dockQuickToggle'},desc('quality'),choice));full('account');break;
  }
  case 'power':{
   const native=desktopPowerAvailable();
   detail.textContent=native?powerWord('info'):word('powerInfo');
   if(native){
    body.append(action([glyph('power'),powerWord('off')],()=>{
     detail.textContent=powerWord('confirm');
     body.replaceChildren(action([glyph('power'),powerWord('off')],async()=>{
      await closeDock(false);if(!desktopPowerAction('launcher-exit'))throw Error('Host unavailable');
     },{class:'dockAction dockPowerOff'}),action(powerWord('cancel'),()=>renderPanel()));
     // Default focus on cancel, never on the destructive action.
     body.lastElementChild?.focus();
    },{class:'dockAction dockPowerOff'}),action(powerWord('minimize'),async()=>{
     await closeDock(false);if(!desktopPowerAction('minimize-to-tray'))throw Error('Host unavailable');
    }));
   }
   body.append(action(powerWord('welcome'),()=>go('welcome')));
   if(signed())body.append(action(word('signout'),()=>{detail.textContent=word('confirm');body.replaceChildren(action(word('signout'),async()=>{await api('auth/logout',{});await actions.afterLogout();await go('welcome');}),action(word('close'),()=>renderPanel()));body.querySelector('button')?.focus();}));
   break;
  }
 }
 if(!reduced())panel.animate?.([{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'none'}],{duration:180,easing:'ease-out'});
}
function select(index,focus=false,scroll=true){
 if(closing||!entries.length)return;
 const next=Math.max(0,Math.min(entries.length-1,index));
 if(quick&&entries[next]!==quick){quick=null;renderPanel();}
 selection=next;selected=entries[selection];
 buttons.forEach((b,i)=>{b.setAttribute('aria-pressed',String(i===selection));b.tabIndex=i===selection?0:-1;if(dockAction(entries[i],signed(),runtime()).type==='quick')b.setAttribute('aria-expanded',String(quick===entries[i]));});
 caption.textContent=desc(selected);
 const active=buttons[selection];
 if(focus)active?.focus({preventScroll:true});
 // Scroll only the rail, with a gutter for the entire focus ring.
 if(active&&scroll){const b=active.getBoundingClientRect(),r=rail.getBoundingClientRect(),g=10;if(b.left<r.left+g)rail.scrollLeft+=b.left-r.left-g;else if(b.right>r.right-g)rail.scrollLeft+=b.right-r.right+g;}
}
async function activate(index){
 if(closing)return;
 select(index,true);
 const a=dockAction(entries[index],signed(),runtime());
 if(a.type==='close')return closeDock();
 if(a.type==='route')return go(a.route);
 if(a.type==='spaces'){
  const open=actions.openSpaces,account=state.me?.profile?.id||null;
  await closeDock(false);
  if(!runtime()&&(state.me?.profile?.id||null)===account)return open?.();
 }
 if(a.type==='quick'){if(quick===a.key){panel.querySelector('button,input,select')?.focus({preventScroll:true});return;}quick=a.key;renderPanel();select(index);}
}
export function moveDock(delta){if(dockOpen()&&!closing)select(dockMove(selection,delta,entries.length),true);}
export function toggleDock(callbacks,initial=null){
 if(closing)return;
 if(dockOpen()){closeDock();return;}
 if(document.body.classList.contains('booting')||!$('#boot').hidden||$('#sheet').open)return;
 actions=callbacks;initialize();previous=document.activeElement;epoch++;quick=null;renderPanel();
 entries=dockModules(signed(),Boolean(state.me?.scopes?.length),runtime());
 $('#dockTitle').textContent=tr('center');rail.setAttribute('aria-label',tr('center'));
 dialog.querySelector('[data-dock-shortcut]').textContent=devicePrefs().shortcut;
 buttons=entries.map((k,i)=>{
  const n=action([glyph(dockIcon(k)),el('span',{class:'dockItemLabel','aria-hidden':'true'},word(k))],()=>{cancelHover();return activate(i);},{class:'dockItem',ariaLabel:word(k),title:desc(k),'aria-describedby':'dockCaption'});
  if(dockAction(k,signed(),runtime()).type==='quick'){n.setAttribute('aria-controls','dockPanel');n.setAttribute('aria-expanded','false');}
  n.addEventListener('pointerenter',event=>{
   if(closing||event.pointerType!=='mouse')return;
   cancelHover();caption.textContent=desc(k);
   hoverTimer=setTimeout(()=>{
    if(!dockOpen()||closing||!n.matches(':hover'))return;
    const a=dockAction(k,signed(),runtime());
    // Never activate a route or an action on hover. Only reveal real controls.
    if(quick&&quick!==k){quick=null;renderPanel();}
    select(i,false,false);
    if(a.type==='quick'&&quick!==k){quick=k;renderPanel();select(i,false,false);}
   },220);
  });
  n.addEventListener('pointerleave',()=>{cancelHover();caption.textContent=desc(selected);});
  n.addEventListener('focus',()=>{if(!closing)caption.textContent=desc(k);});
  return n;
 });
 rail.replaceChildren(...buttons);dialog.showModal();renderContext();
 const initialIndex=entries.indexOf(initial);
 select(initialIndex>=0?initialIndex:Math.max(0,entries.indexOf(selected)),true);
 if(initialIndex>=0&&dockAction(initial,signed(),runtime()).type==='quick'){quick=initial;renderPanel();select(initialIndex);}
 cue('open');
}
