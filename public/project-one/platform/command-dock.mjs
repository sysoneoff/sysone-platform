import { $, state, el, btn, glyph, tr, api, fmt } from './ui.mjs';
import { cue } from './sound.mjs';
export function dockShortcut(e) {
  return e.key==='F8'&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.isComposing&&!e.defaultPrevented;
}
export function dockMove(index,delta,count){return count>0?(index+delta+count)%count:0;}
export function dockModules(signed,owner,runtime){
  if(runtime)return ['return','audio','network'];
  return ['home','store','library','multiplayer','audio','network','downloads',...(signed?['notifications','wallet','family','plans']:[]),'settings','profile','support',...(signed&&owner?['owner']:[]),'power'];
}
const copy={
 uz:{return:'Mahsulotga qaytish',audio:'Ovoz',network:'Tarmoq',downloads:'Yuklamalar',multiplayer:'Multiplayer',profile:'Profil',power:'Chiqish',notifications:'Bildirishnomalar',online:'Serverga ulanish mavjud',offline:'Serverga ulanib bo‘lmadi',checking:'Tekshirilmoqda…',check:'Qayta tekshirish',mute:'Launcher ovozini o‘chirish',unmute:'Launcher ovozini yoqish',muted:'Ovoz o‘chiq',audible:'Ovoz yoqilgan',motion:'Harakatni kamaytirish',fullMotion:'Animatsiyalarni yoqish',close:'Yopish',signout:'Hisobdan chiqish',confirm:'Hisobdan chiqishni tasdiqlang',downloadInfo:'Mahsulotlarni kutubxonadan boshqaring. Yuklash navbati hali ulanmagan.',multiInfo:'Lobby va takliflar uchun EOS Runtime integratsiyasi kerak. Hozircha umumiy lobby faol emas.',powerInfo:'Kirish ekraniga qaytish. Qurilma o‘chirilmaydi.',localAudio:'Faqat Launcher tovushlari. O‘yin va Windows ovozi o‘zgarmaydi.',guestSettings:'Mahalliy sozlamalar',select:'Tanlash',failed:'Amal bajarilmadi.'},
 en:{return:'Return to product',audio:'Audio',network:'Network',downloads:'Downloads',multiplayer:'Multiplayer',profile:'Profile',power:'Exit',notifications:'Notifications',online:'Server reachable',offline:'Server unavailable',checking:'Checking…',check:'Check again',mute:'Mute Launcher',unmute:'Unmute Launcher',muted:'Muted',audible:'Sound on',motion:'Reduce motion',fullMotion:'Enable animations',close:'Close',signout:'Sign out',confirm:'Confirm sign out',downloadInfo:'Manage products in Library. Download queue is not connected yet.',multiInfo:'Lobbies and invites require EOS runtime integration. Shared lobbies are not active yet.',powerInfo:'Return to welcome. The device stays on.',localAudio:'Launcher sounds only; game and Windows audio are unchanged.',guestSettings:'Local settings',select:'Select',failed:'Action failed.'},
 ru:{return:'Вернуться в приложение',audio:'Звук',network:'Сеть',downloads:'Загрузки',multiplayer:'Мультиплеер',profile:'Профиль',power:'Выход',notifications:'Уведомления',online:'Сервер доступен',offline:'Сервер недоступен',checking:'Проверка…',check:'Проверить снова',mute:'Выключить звук лаунчера',unmute:'Включить звук лаунчера',muted:'Без звука',audible:'Звук включён',motion:'Уменьшить движение',fullMotion:'Включить анимации',close:'Закрыть',signout:'Выйти из аккаунта',confirm:'Подтвердите выход',downloadInfo:'Управляйте продуктами в библиотеке. Очередь загрузок пока не подключена.',multiInfo:'Для лобби и приглашений нужна интеграция EOS. Общие лобби пока недоступны.',powerInfo:'Вернуться на экран приветствия. Устройство не выключается.',localAudio:'Только звук лаунчера; звук игры и Windows не меняется.',guestSettings:'Локальные настройки',select:'Выбор',failed:'Не удалось выполнить действие.'}
};
const icons={return:'left',home:'home',store:'store',library:'library',multiplayer:'games',audio:'sound',network:'browser',downloads:'collection',notifications:'history',wallet:'stack',family:'profile',plans:'grid',settings:'settings',profile:'profile',support:'info',owner:'studio',power:'exit'};
let dialog,panel,rail,status,previous,selected='home',epoch=0,request=0,actions,entries=[],buttons=[],selection=0;
const word=k=>copy[state.locale]?.[k]||copy.uz[k]||tr(k);
const signed=()=>Boolean(state.me?.profile);
const muted=()=>Boolean(state.pref.mute)||localStorage.getItem('so-mute')==='1';
const motion=()=>Boolean(state.pref.motion)||document.body.classList.contains('reduced');
export const dockOpen=()=>Boolean(dialog?.open);
function action(label,fn,attrs={}){return btn(label,async()=>{try{await fn();}catch{if(dockOpen())status.textContent=word('failed');}},{class:'dockAction',...attrs});}
function go(route){closeDock(false);return actions.go(route);}
export function closeDock(restore=true){
  if(!dockOpen())return;
  const target=previous;epoch++;request++;dialog.close();
  if(restore&&target?.isConnected&&!target.closest('[inert]'))target.focus({preventScroll:true});
}
function initialize(){
  if(dialog)return;
  status=el('div',{class:'dockStatus',role:'status','aria-live':'polite'});
  panel=el('section',{class:'dockPanel',id:'dockPanel','aria-labelledby':'dockModuleTitle'});
  rail=el('div',{class:'dockRail',role:'group',ariaLabel:tr('center')});
  dialog=el('dialog',{id:'commandDock','aria-labelledby':'dockTitle'},
    el('div',{class:'dockTop'},el('div',{class:'dockIdentity'},el('img',{src:'../assets/brand/white.svg',alt:''}),el('div',{},el('span',{class:'dockKicker'},'SYSONE / COMMAND DOCK'),el('h2',{id:'dockTitle'},tr('center')))),action(glyph('close'),()=>closeDock(),{class:'dockClose',ariaLabel:word('close')})),
    panel,status,rail,el('div',{class:'dockFooter'},el('span',{},el('kbd',{},'← →'),' ',word('select'),' · ',el('kbd',{},'Enter'),' ',tr('open')),el('span',{},el('kbd',{},'F8'),' / ',el('kbd',{},'Esc'),' ',word('close'))));
  document.body.append(dialog);
  dialog.addEventListener('cancel',e=>{e.preventDefault();closeDock();});
  dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeDock();}});
  dialog.addEventListener('keydown',e=>{
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeDock();return;}
    if(e.target.closest('.dockRail')&&['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){
      e.preventDefault();e.stopPropagation();select(e.key==='Home'?0:e.key==='End'?entries.length-1:dockMove(selection,e.key==='ArrowRight'?1:-1,entries.length),true);
    }
  });
  let wheel=0,last=0;
  rail.addEventListener('wheel',e=>{
    if(e.ctrlKey||e.metaKey||e.defaultPrevented)return;
    const d=Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY;if(!d)return;
    e.preventDefault();const now=performance.now();if(now-last>180||Math.sign(wheel)!==Math.sign(d))wheel=0;
    wheel+=d*(e.deltaMode===1?16:e.deltaMode===2?rail.clientWidth:1);last=now;
    if(Math.abs(wheel)>=40){select(dockMove(selection,Math.sign(wheel),entries.length),true);wheel=0;}
  },{passive:false});
}
function renderPanel(){
  const key=entries[selection],session=epoch,ticket=++request;
  status.textContent='';
  const heading=el('h3',{id:'dockModuleTitle'},word(key)),detail=el('p',{class:'dockDetail'}),body=el('div',{class:'dockActions'});
  panel.replaceChildren(el('div',{class:'dockPanelIcon'},glyph(icons[key])),el('div',{class:'dockPanelText'},heading,detail,body));
  const current=()=>dockOpen()&&epoch===session&&request===ticket;
  const link=(route=key,label=tr('open'))=>body.append(action([label,glyph('arrow')],()=>go(route),{class:'dockAction primaryDockAction'}));
  async function pref(name,value){
    const account=state.me?.profile?.id;
    if(account)await api('settings',{[name]:value});
    if(account!==state.me?.profile?.id)return;
    state.pref[name]=value;localStorage.setItem(name==='mute'?'so-mute':'so-motion',value?'1':'0');
    if(name==='motion')document.body.classList.toggle('reduced',value);
    if(name==='mute'&&$('#music'))$('#music').muted=value;
    if(current()){renderPanel();panel.querySelector('button')?.focus({preventScroll:true});}
  }
  switch(key){
    case 'return':detail.textContent=word('return');body.append(action(tr('back'),()=>closeDock()));break;
    case 'audio':detail.textContent=(muted()?word('muted'):word('audible'))+' · '+word('localAudio');body.append(action([glyph(muted()?'mute':'sound'),word(muted()?'unmute':'mute')],()=>pref('mute',!muted())));break;
    case 'network':{
      async function check(){if(!current())return;detail.textContent=word('checking');delete detail.dataset.connection;try{await api('health',undefined,{signal:AbortSignal.timeout(5000)});if(current()){detail.textContent=word('online');detail.dataset.connection='online';}}catch{if(current()){detail.textContent=word('offline');detail.dataset.connection='offline';}}}
      body.append(action(word('check'),check));void check();break;
    }
    case 'multiplayer':detail.textContent=word('multiInfo');link('games');break;
    case 'downloads':detail.textContent=word('downloadInfo');link('library',tr('library'));break;
    case 'wallet':detail.textContent='SysOne Bucks';link();api('wallet').then(w=>{if(current())detail.textContent=fmt(w.paid+w.bonus)+' SB';}).catch(()=>{if(current())detail.textContent=word('failed');});break;
    case 'notifications':detail.textContent=word('checking');link();api('notifications').then(n=>{if(current())detail.textContent=String(n.unread??0)+' · '+word('notifications');}).catch(()=>{if(current())detail.textContent=word('failed');});break;
    case 'profile':detail.textContent=state.me?.profile?.name||tr('guest');link(signed()?'profiles':'signin',signed()?tr('welcome'):tr('signin'));break;
    case 'settings':detail.textContent=signed()?tr('settings'):word('guestSettings');body.append(action(word(motion()?'fullMotion':'motion'),()=>pref('motion',!motion())));if(signed())link();break;
    case 'power':detail.textContent=word('powerInfo');body.append(action(tr('back'),()=>go('welcome')));if(signed())body.append(action(word('signout'),()=>{detail.textContent=word('confirm');body.replaceChildren(action(word('signout'),async()=>{await api('auth/logout',{});await actions.afterLogout();await go('welcome');}),action(word('close'),()=>renderPanel()));body.querySelector('button')?.focus();}));break;
    default:detail.textContent=key==='library'&&!signed()?tr('signin'):key==='owner'?'Owner Center':word(key);link(key==='library'&&!signed()?'signin':key);break;
  }
  if(!document.body.classList.contains('reduced')&&!matchMedia('(prefers-reduced-motion: reduce)').matches)panel.animate?.([{opacity:.35,transform:'translateY(7px)',filter:'blur(3px)'},{opacity:1,transform:'none',filter:'none'}],{duration:180,easing:'ease-out'});
}
function select(index,focus=false){
  selection=Math.max(0,Math.min(entries.length-1,index));selected=entries[selection];
  buttons.forEach((b,i)=>{b.setAttribute('aria-pressed',String(i===selection));b.tabIndex=i===selection?0:-1;});
  if(focus)buttons[selection]?.focus({preventScroll:true});
  buttons[selection]?.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});renderPanel();
}
export function moveDock(delta){if(dockOpen())select(dockMove(selection,delta,entries.length),true);}
export function toggleDock(callbacks){
  if(dockOpen()){closeDock();return;}
  if(document.body.classList.contains('booting')||!$('#boot').hidden||$('#sheet').open)return;
  actions=callbacks;initialize();previous=document.activeElement;epoch++;
  entries=dockModules(signed(),Boolean(state.me?.scopes?.length),Boolean($('#productRuntime')));
  $('#dockTitle').textContent=tr('center');rail.setAttribute('aria-label',tr('center'));
  buttons=entries.map((k,i)=>btn([glyph(icons[k]),el('span',{},word(k))],()=>{if(selection===i)panel.querySelector('button')?.focus({preventScroll:true});else select(i,true);},{class:'dockItem',ariaLabel:word(k),'aria-controls':'dockPanel'}));
  rail.replaceChildren(...buttons);dialog.showModal();select(Math.max(0,entries.indexOf(selected)),true);cue('open');
}
