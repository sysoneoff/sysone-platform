import {MOTION_EASING,motionLevel,motionDuration,consoleRoutePlan,createMotionController} from './motion-engine.mjs';
import {profilePage} from './profile-menu.mjs';
import {galleryPage} from './gallery-page.mjs';
import {defaultSpaces,readSpaces,writeSpaces,selectSpace} from './spaces.mjs';
import {editSpaces} from './spaces-ui.mjs';
import {auditEvent,auditSnapshot} from './audit.mjs';
import {openExternalProduct,openWebProduct} from './runtime.mjs';
import {isSectionRoute,sectionMotion,homeDownloadVisible} from './section-layout.mjs';
import {sanitizeInstalledPackages,productUpdate} from './product-update.mjs';
import {launcherDownloadButton,launcherDownloadPanel,webDownloadVisible} from './launcher-download.mjs';
import {receiveDownload} from './downloads.mjs';
import {readMedia} from './product-media.mjs';
import {runtimeBadge,productKinds} from './store.mjs';
import {
  $,
  state,
  el,
  btn,
  empty,
  list,
  sheet,
  close,
  notify,
  tr,
  routeIcon,
  glyph,
  api,
  refresh,desktopLocal,warmCatalog,
} from './ui.mjs';
import { boot, loadDesign, loadLocalDesign, asset, showWallpaper, updateNativeIcon } from './design.mjs';
import { screen, detail, stopMusic } from './screens.mjs';
import { owner } from './owner.mjs';
import { cue } from './sound.mjs';
import {devicePrefs,applyDevicePrefs,setAdaptiveQuality,motionReduced,backspaceBack} from './settings-prefs.mjs';
import {startAdaptivePerformance} from './adaptive-performance.mjs';
import {routeSnapshot,recordRoute,previousRoute,railIndex,createBrowserBackBridge} from './navigation.mjs';
import { toggleDock, closeDock, dockOpen, dockShortcut, moveDock, desktopPowerAvailable, powerTitle } from './command-dock.mjs';
import { carouselOffset, startScene, homeProducts, wheelPixels, isConsoleRoute, libraryStatus, filterOwnedLibrary, shellBoxTransform, navigationMotion } from './scene.mjs';
const homeRoutes = new Set(['home','apps','games']);
let routeHistory=[], routeParams={}, historyAccount;
function activeAccount(){return state.me?.profile?.id||null;}
function backTarget(){return previousRoute(historyAccount===activeAccount()?routeHistory:[],state.route,routeParams);}
function back(){
  if(dockOpen()){closeDock();return;}
  if($('#sheet').open){close();return;}
  if(document.body.classList.contains('booting')||!$('#boot').hidden||$('#productRuntime'))return;
  const target=backTarget();if(!target){if(transitioning){routeMotion.cancel();cancelSharedMotion();setRouteTransition(false);}return;}
  return go(target.name,target.params,{back:true,backEntry:target,railKey:target.railKey,origin:target.motionOrigin});
}
// Browser chrome Back uses the same target, overlay priority and account checks as SYSONE Back.
const browserBack = !desktopLocal() && !window.chrome?.webview ? createBrowserBackBridge({
  history:window.history,events:window,
  canBack:()=>Boolean(backTarget()||dockOpen()||$('#sheet')?.open),
  onBack:back,
  onError:()=>console.warn('SYSONE browser history unavailable')
}) : null;
if(browserBack){
  // An actual pointer/keyboard interaction also covers direct links and root overlays.
  const sync=()=>queueMicrotask(()=>browserBack.sync());
  document.addEventListener('click',sync);
  document.addEventListener('keyup',sync);
}
let inventory = { account: null, ids: [], packages: {} }, inventoryRequest = 0;
function requestInventory() {
  const account = state.me?.profile?.id || null;
  if (inventory.account !== account) inventory = { account, ids: [], packages: {} };
  if (!window.chrome?.webview || !account) return;
  window.chrome.webview.postMessage({kind:'installed-inventory', request:String(++inventoryRequest)});
}
const retired = new Set(['friends', 'music']);
const brand = () => state.edition?.brand.name || 'SYSONE';
const info = {
  store: 'SysOne nashr qilgan o‘yin va dasturlarni ko‘ring.',
  library: 'Hisobingizga olingan mahsulotlar va o‘rnatish imkoniyatlari.',
  music: 'Qurilmangizdagi musiqalarni tanlang va navbat bilan tinglang.',
  support: 'Qo‘llanmalarni o‘qing yoki yordam xizmatiga murojaat qiling.',
  hub: 'Katalog, hisob va joriy brauzer holatini tekshiring.',
  search: 'Katalog va qo‘llanmalarni qidiring.',
  settings: 'Til, ovoz, harakat va maxfiylikni moslang.',
};
const meta = {
  store: 'SysOne Store',
  library: 'Shaxsiy to‘plam',
  music: 'Media',
  support: 'SysOne yordam xizmati',
  hub: 'SYSONE / SMART HUB',
};
const getNav = () => {
 const base=['home','store','library','games','apps','downloads','settings','support'].map(key=>({key}));
 const extra=(state.edition?.nav||[]).filter(n=>n.visible&&!retired.has(n.id)&&!base.some(x=>x.key===n.id)&&n.id!=='owner').map(n=>({key:n.id,label:n.label,icon:n.icon}));
 return [...base,...extra,...(state.me?.scopes?.length?[{key:'owner'}]:[])];
};
function label(k) {
  return k === 'gallery' ? 'Gallery' : k === 'hub' ? 'Smart Hub' : k === 'profile' ? 'Hisob va profil' : k === 'windows-download' ? 'Download Center' : k === 'guide' ? 'Qo‘llanma' : k === 'ticket' ? 'Murojaat' : k === 'downloads' ? 'Download Manager' : k === 'owner'
    ? (state.me?.scopes?.includes('owner')?'Owner Center':'Admin Center')
    : k === 'devices'
      ? 'Qurilmalar'
      : k === 'apps'
        ? 'Dasturlar'
        : k === 'games'
          ? 'O‘yinlar'
          : tr(k);
}
function profileMenu() {
 return go(state.me?.profile?'profile':'signin');
}
function center(initial=null) {
  if(transitioning)return;
  toggleDock({go,openSpaces:openSpacesFromDock,afterLogout:async()=>{stopMusic();state.index=0;await refresh();}},initial==='power'?'power':null);
}
document.addEventListener('sysone:control-center',center);
// Stable shell nodes retain focus and active-state transitions between screens.
const shellSelector = '[data-shell-key]';
let shellAnimations = [];
function shellLevel(){return motionLevel(document.body.dataset.quality,motionReduced());}
function shellReduced() {return shellLevel()==='off';}
function shellSnapshot() {
  return new Map([...document.querySelectorAll(shellSelector)].map(n=>[n.dataset.shellKey,n.getBoundingClientRect()]));
}
function animateShell(before) {
  shellAnimations.forEach(a=>a.cancel());
  shellAnimations = [];
  if (!before || shellReduced()) return;
  const plans=[];
  for (const node of document.querySelectorAll(shellSelector)) {
    const transform = shellBoxTransform(before.get(node.dataset.shellKey),node.getBoundingClientRect());
    if (!transform || typeof node.animate !== 'function') continue;
    plans.push({node,transform});
  }
  // Read all geometry before starting any animation. The workspace already animates
  // during route transitions, so do not add competing child layer promotions.
  const duration=motionDuration(shellLevel(),'focus');
  for (const {node,transform} of plans) {
    const {dx,dy} = transform;
    shellAnimations.push(node.animate([
      {transformOrigin:'0 0',transform:'translate('+dx+'px,'+dy+'px)'},
      {transformOrigin:'0 0',transform:'translate(0px,0px)'}
    ],{duration,easing:MOTION_EASING}));
  }
}
function shell(name) {
  const before = document.body.classList.contains('contrast')&&!transitioning&&!isSectionRoute(name)&&!shellReduced()?shellSnapshot():null;
  const t = $('#headerTools'), nav = $('#navigation'), footer = $('#footer'), sectionNav=$('#sectionNav');
  const profileName = state.me?.profile?.name || tr('guest');
  const navItems = getNav();
  const signature = JSON.stringify([state.locale,state.revision,profileName,Boolean(state.me?.localStaging),navItems]);
  const left = $('#homeBrand');
  left.dataset.shellKey = 'brand';
  if (shell.signature !== signature) {
    document.querySelector('.workspace>header > .topProfile')?.remove();
    $('#homeDownload')?.remove();
    const download=launcherDownloadButton({go,compact:true,attrs:{id:'homeDownload','data-shell-key':'windows-download'}});
    if(download)left.after(download);
    sectionNav.replaceChildren(btn([glyph('left'),tr('back')],back,{id:'sectionBack',class:'sectionNavButton',ariaLabel:tr('back'),title:tr('back')+' · Esc'}),btn(glyph('home'),()=>go('home'),{id:'sectionHome',class:'sectionNavButton',ariaLabel:tr('home'),title:tr('home')}));
    t.replaceChildren(
      ...(state.me?.localStaging ? [el('span',{class:'stageName'},'Mahalliy sinov')] : []),
      btn(glyph('search'),()=>go('search'),{ariaLabel:tr('search'),title:tr('search')+' · Ctrl+K','data-shell-key':'search'}),
      btn(glyph('studio'),center,{ariaLabel:tr('center'),title:tr('center'),'data-shell-key':'center'}),
      ...(desktopPowerAvailable()?[btn(glyph('power'),()=>center('power'),{ariaLabel:powerTitle(),title:powerTitle(),'data-shell-key':'power'})]:[]),
      btn([glyph('profile'),el('span',{class:'label'},profileName)],profileMenu,
        {ariaLabel:'Profil',class:'topProfile','data-shell-key':'profile'}),
      el('time',{class:'clock','data-shell-key':'clock'})
    );
    nav.replaceChildren(...navItems.map(n=>{
      const name=n.label || (n.key==='downloads'?'Yuklamalar':label(n.key));
      return btn([glyph(n.icon || routeIcon[n.key] || ({games:'games',apps:'apps',downloads:'download'})[n.key]),el('span',{class:'auraNavLabel'},name)],()=>go(n.key),
        {ariaLabel:name,title:name,'data-route-key':n.key,'data-shell-key':'nav:'+n.key});
    }));
    footer.replaceChildren(
      el('div',{class:'footerNav'},btn([glyph('left'),tr('back')],back,{id:'shellBack',class:'mouseNav',ariaLabel:tr('back'),title:tr('back')+' · Esc','data-shell-key':'footer-back'}),btn(glyph('home'),()=>go('home'),{id:'shellHome',class:'mouseNav',ariaLabel:tr('home'),title:tr('home'),'data-shell-key':'footer-home'})),
      el('span',{class:'hint','data-shell-key':'footer-hint'},el('kbd',{},'← →'),' Tanlash · Mouse scroll　',el('kbd',{},'Enter'),' Ochish'),
      btn([glyph('studio'),el('span',{},tr('center')),el('kbd',{'data-dock-shortcut':''},devicePrefs().shortcut)],center,{class:'mouseNav',title:tr('center'),'data-shell-key':'footer-center'})
    );
    shell.signature = signature;
  }
  const download=$('#homeDownload');
  if(download)download.hidden=!homeDownloadVisible(name,webDownloadVisible());
  const profile = document.querySelector('.workspace>header .topProfile');
  if (profile) {
    if (profile.parentElement !== t) t.insertBefore(profile,t.querySelector('.clock'));
  }
  for (const node of nav.querySelectorAll('[data-route-key]')) {
    const active = node.dataset.routeKey === name;
    node.classList.toggle('active',active);
    if (active) node.setAttribute('aria-current','page');
    else node.removeAttribute('aria-current');
  }
  const entry = ['welcome','profiles','signin'].includes(name);
  const section=isSectionRoute(name);
  document.body.dataset.sectionScreen=String(section);
  document.body.dataset.workspaceEntry=String(entry);
  sectionNav.hidden=!section;
  $('#sectionBack').disabled=!backTarget();
  document.body.dataset.route = isConsoleRoute(name) ? 'home' : name;
  document.body.dataset.auraWallpaper = 'true';
  document.body.dataset.auraRoute = name;
  document.body.dataset.shellSize = document.body.classList.contains('contrast')?(homeRoutes.has(name)?'compact':'expanded'):'expanded';
  resetAuraDock(entry);
  if(name==='home')maybeAuraTip();else {$('#auraDockTip')?.remove();auraTipAccount=null;}
  nav.hidden = entry;
  document.querySelector('.workspace>header').hidden = entry;
  // Keep visible mouse navigation even on entry and compact screens.
  footer.hidden = name==='welcome'||(section&&document.body.classList.contains('contrast'));
  $('#shellBack').hidden = !backTarget();
  $('#shellHome').hidden = name==='home'||(name==='settings'&&document.body.classList.contains('contrast'));
  footer.querySelector('[data-shell-key="footer-center"]').hidden=entry||name==='settings';
  footer.querySelector('.hint').hidden=!homeRoutes.has(name);
  const tick = () => {
    const clock = $('.clock');
    if (clock) clock.textContent = new Intl.DateTimeFormat(state.locale,{
      hour:'2-digit',minute:'2-digit',hour12:devicePrefs().clock==='12',
    }).format(new Date());
  };
  tick();
  if (!shell.timer) shell.timer = setInterval(tick,20000);
  if(!section)animateShell(before);else{shellAnimations.forEach(a=>a.cancel());shellAnimations=[];}
}
let homeOpening=false,nativeOpenTimer=0;
async function launchHomeProduct(p){
  if(homeOpening||$('#productRuntime'))return;
  const account=state.me?.profile?.id,owned=state.lib.find(x=>x.product===p.product);
  if(!account||!owned){auditEvent('home-launch-blocked');return go('signin');}
  const host=window.chrome?.webview;
  if(owned.runtime==='external/web'){
    homeOpening=true;auditEvent('home-launch-external');
    try{await openExternalProduct(owned.product);}finally{homeOpening=false;}
  }else if(!host&&owned.runtime==='web/1'){
    homeOpening=true;auditEvent('home-launch-web');
    try{await openWebProduct(owned.product);}finally{homeOpening=false;}
  }else if(host&&owned.installable&&inventory.account===account&&inventory.ids.includes(owned.product)){
    homeOpening=true;auditEvent('home-launch-native');
    try{host.postMessage({kind:'product',action:'open',product:owned.product});notify('Ishga tushirilmoqda…');nativeOpenTimer=setTimeout(()=>{homeOpening=false;},45000);}
    catch(error){homeOpening=false;throw error;}
  }else{auditEvent('home-launch-blocked');notify('Mahsulot o‘rnatilmagan yoki bu qurilmaga mos emas.');}
}
function openAudit(){
  if(window.chrome?.webview){window.chrome.webview.postMessage({kind:'audit-open'});return;}
  if($('#sheet').open)return;
  const box=el('textarea',{readOnly:true,ariaLabel:'Diagnostika loglari',rows:18,style:'width:100%;box-sizing:border-box;font-family:monospace;resize:vertical'});
  const refreshLog=()=>{box.value=auditSnapshot();box.scrollTop=box.scrollHeight;};
  const save=()=>{const url=URL.createObjectURL(new Blob([auditSnapshot()],{type:'text/plain'}));const a=el('a',{href:url,download:'sysone-audit.log'});a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
  sheet('SYSONE · Audit terminal',el('p',{},'Vaqtinchalik diagnostika. Maxfiy ma’lumotlar yozilmaydi.'),box,btn('Yangilash',refreshLog),btn('Logni yuklash',save));
  refreshLog();
  const timer=setInterval(()=>{if(!box.isConnected||!$('#sheet').open){clearInterval(timer);return;}if(document.activeElement!==box)refreshLog();},1000);
}
document.addEventListener('sysone:audit-open',openAudit);
window.addEventListener('error',()=>auditEvent('ui-error'));
window.addEventListener('unhandledrejection',()=>auditEvent('ui-rejection'));
auditEvent('shell-start');
let spacesAccount, homeSpaces=defaultSpaces();
function scopedSpaces(account){
  if(spacesAccount!==account){
    spacesAccount=account;
    try{homeSpaces=account?readSpaces(account,localStorage):defaultSpaces();}catch{homeSpaces=defaultSpaces();}
  }
  return homeSpaces;
}
async function openSpacesFromDock(){
  const account=activeAccount();
  if($('#productRuntime')||$('#sheet').open)return;
  if(state.route!=='home')await go('home');
  if(activeAccount()!==account||state.route!=='home'||$('#productRuntime')||$('#sheet').open)return;
  editCurrentSpaces();
}
function editCurrentSpaces(){
  const account=activeAccount(),layout=scopedSpaces(account);
  const current=()=>activeAccount()===account&&state.route==='home'&&spacesAccount===account&&!$('#productRuntime');
  if(!current())return;
  const eligible=homeProducts(account?state.lib:[],inventory.account===account?inventory.ids:[],'home',Boolean(window.chrome?.webview));
  editSpaces(layout,eligible,account,current,next=>{
    if(!current())return false;
    if(account){try{if(!writeSpaces(account,next,localStorage))return false;}catch{return false;}}
    homeSpaces=next;state.index=0;redrawConsole();return true;
  });
}
function home(main, filter = 'home', previousKey = null) {
  const account = state.me?.profile?.id || null;
  const eligible = homeProducts(account?state.lib:[], inventory.account === account ? inventory.ids : [], filter, Boolean(window.chrome?.webview));
  const layout=scopedSpaces(account);
  const products = filter==='home'?selectSpace(eligible,layout.spaces.find(s=>s.name===layout.active)):eligible;
  if(filter==='home'){
    const pick=el('select',{ariaLabel:'Active space'},layout.spaces.map(s=>el('option',{value:s.name},s.name)));
    pick.value=layout.active;
    const current=()=>activeAccount()===account&&state.route==='home'&&spacesAccount===account;
    function apply(next){
      if(!current())return false;
      if(account){try{if(!writeSpaces(account,next,localStorage))return false;}catch{return false;}}
      homeSpaces=next;
      state.index=0;
      redrawConsole();
      return true;
    }
    pick.addEventListener('change',()=>{
      if(!apply({...layout,active:pick.value})){pick.value=layout.active;notify('Space saqlanmadi.');}
      else main.querySelector('.homeSpaces select')?.focus({preventScroll:true});
    });
    main.append(el('div',{class:'homeSpaces'},pick,btn('Ish makonlari',editCurrentSpaces,{ariaLabel:'Manage spaces'})));
  }
  const items = [
    ...(filter === 'home' ? [
      {k:'store',title:label('store'),icon:'store'},
      {k:'support',title:label('support'),icon:'info'},
      {k:'library',title:label('library'),icon:'library'}
    ] : []),
    ...products.map(p => ({k:p.product,title:p.name,icon:p.kind === 'GAME' ? 'games' : 'apps',product:p})),
  ];
  if (!items.length) {
    showWallpaper();
    main.append(el('section',{class:'consoleEmpty'},
      el('h1',{},filter === 'games' ? 'O‘rnatilgan o‘yinlar yo‘q' : 'O‘rnatilgan dasturlar yo‘q'),
      el('p',{},state.me?.profile ? 'Kutubxonadan mahsulotni o‘rnating yoki do‘kondan tanlang.' : 'Mahsulotlarni ko‘rish uchun hisobingizga kiring.'),
      btn(state.me?.profile ? tr('library') : tr('signin'),()=>go(state.me?.profile ? 'library' : 'signin'),{class:'primary'}),
      btn(tr('store'),()=>go('store'))
    ));
    return;
  }
  const previousIndex = previousKey === null ? -1 : items.findIndex(x => (x.product ? 'product:' : 'system:') + x.k === previousKey);
  state.index = previousIndex >= 0 ? previousIndex : Math.max(0, Math.min(state.index, items.length - 1));
  const rail = el('div', { class:'rail', role:'group', ariaLabel:'Ish maydoni mahsulotlari' });
  const mask = el('div', { class:'rail-mask' }, rail);
  const title = el('h1', { class:'selectedTitle', 'aria-live':'polite' });
  const summary = el('div', { class:'selectionSummary' });
  const category = el('span',{class:'homeCategory'});
  const heroArt=el('div',{class:'auraHeroArt','aria-hidden':'true'});
  const hero = el('div',{class:'homeFeature'},heroArt,category,title,summary);
  // Use direct click listeners: async button wrappers would re-enable an endpoint arrow.
  const prev=el('button',{type:'button',class:'railArrow railPrev',ariaLabel:'Oldingi card',title:'Oldingi card'},glyph('left'));
  const next=el('button',{type:'button',class:'railArrow railNext',ariaLabel:'Keyingi card',title:'Keyingi card'},glyph('right'));
  prev.addEventListener('click',()=>state.move?.(-1));
  next.addEventListener('click',()=>state.move?.(1));
  const consoleRow = el('section', { class:'consoleRow homeEditorial' }, el('div',{class:'railViewport'},mask,prev,next), hero);
  main.append(consoleRow);
  if(filter==='home'){
    const personal=Boolean(state.me?.profile);
    const greeting=el('div',{class:'auraGreeting'},el('span',{},'SYSONE / AURA'),el('h2',{},personal?'Xush kelibsiz, '+state.me.profile.name:'Sizning raqamli makoningiz'));
    main.prepend(greeting);

  }
  const tiles = items.map((x,i) => {
    const tile = btn([
      el('span',{class:'auraTileIndex','aria-hidden':'true'},String(i+1).padStart(2,'0')),
      el('span',{class:'auraTileVisual','aria-hidden':'true'},glyph(x.icon)),
      el('span',{class:'auraTileCaption'},el('span',{class:'auraTileName'},x.title),el('span',{class:'auraTileArrow','aria-hidden':'true'},'↗'))
    ], () => {if(i!==state.index)select(i,true);return activate();}, {class:'tile',ariaLabel:x.title,title:x.title});
    tile.dataset.tone = String(i % 4);
    if (!x.product) tile.classList.add('systemTile');
    tile.dataset.railKey = (x.product ? 'product:' : 'system:') + x.k;
    const cover = x.product && (readMedia(x.product).cover || readMedia(x.product).icon || asset(state.edition?.products.find(p => p.id === x.k)?.cover));
    if (cover) {
      tile.classList.add('covered');
      tile.style.backgroundImage = 'linear-gradient(0deg,#06101ce6,transparent 65%),url("' + cover + '")';
    }
    tile.addEventListener('pointerenter',()=>{if(matchMedia('(hover:hover) and (pointer:fine)').matches&&state.index!==i)select(i,false);});
    tile.addEventListener('focus',()=>{if(state.index!==i)select(i,false);});
    rail.append(tile);
    return tile;
  });
  function activate() {
    const x = items[state.index];
    cue('confirm');
    return x.product ? launchHomeProduct(x.product) : go(x.k);
  }
  function position() {
    const active = tiles[state.index];
    if(document.body.classList.contains('contrast')){const {anchor,offset}=carouselOffset(mask.clientWidth,active.offsetWidth,active.offsetLeft);consoleRow.style.setProperty('--home-anchor',anchor+'px');rail.style.transform='translate3d('+offset+'px,0,0)';}else{consoleRow.style.setProperty('--home-anchor','0px');rail.style.transform='none';}
  }
  function select(i,focus=false) {
    if (i < 0 || i >= items.length) return;
    state.index = i;
    const x = items[i];
    tiles.forEach((t,j) => {
      t.classList.toggle('active',j===i);
      t.tabIndex = j===i ? 0 : -1;
      t.setAttribute('aria-pressed',String(j===i));
    });
    prev.disabled=i===0;next.disabled=i===items.length-1;
    title.textContent = x.title;
    const visual=x.product&&(readMedia(x.product).wallpaper||readMedia(x.product).banner||readMedia(x.product).cover);
    heroArt.style.backgroundImage=visual?'linear-gradient(90deg,#080d19 0%,#080d1980 40%,transparent 75%),url("'+visual+'")':'';
    heroArt.classList.toggle('hasArt',Boolean(visual));
    showWallpaper(x.product ? (readMedia(x.product).banner || readMedia(x.product).wallpaper || readMedia(x.product).cover || asset(state.edition?.products.find(p=>p.id===x.k)?.cover) || '') : '');
    category.textContent=x.product?(x.product.kind==='GAME'?'O‘YIN':'DASTUR')+' / '+(x.product.runtime==='windows.exe/1'?'WINDOWS':x.product.runtime==='web/1'||x.product.runtime==='external/web'?'WEB':'SYSONE'):(meta[x.k]||'SYSONE');
    summary.replaceChildren(...[el('span',{class:'homeDescription'},x.product?(x.product.about||''):(info[x.k]||'')),btn([x.product?'Ishga tushirish':x.k==='store'?'Store’ni ochish':x.k==='support'?'Yordam markazi':tr('open'),glyph('right')],activate,{class:'railOpen homeAction'}),x.product?btn('Batafsil',()=>detail(x.product,go)):null].filter(Boolean));
    position();
    if(focus) {tiles[i].focus({preventScroll:true});tiles[i].scrollIntoView({block:'nearest',inline:'nearest'});}
  }
  rail.style.transition='none';
  select(state.index);
  void rail.offsetWidth;
  rail.style.removeProperty('transition');
  state.move = dir => {
    const next = railIndex(state.index,dir,items.length);
    if(next !== state.index) { select(next,true); cue('focus'); }
  };
  state.resize = position;
  let touchX = null, touchY = null;
  mask.addEventListener('touchstart',e=>{ touchX=e.changedTouches[0].clientX; touchY=e.changedTouches[0].clientY; },{passive:true});
  mask.addEventListener('touchend',e=>{
    const dx=e.changedTouches[0].clientX-touchX,dy=e.changedTouches[0].clientY-touchY;
    if(touchX !== null && Math.abs(dx)>38 && Math.abs(dx)>Math.abs(dy)) state.move?.(dx<0?1:-1);
    touchX=touchY=null;
  },{passive:true});
}
// A browser Hub reports browser facts, never Windows disk, GPU or package trust.
async function smartHub(){
  const account=activeAccount();
  const catalog=await warmCatalog();
  const same=activeAccount()===account;
  const catalogText=Array.isArray(catalog?.items)?
    (catalog.offline?'Saqlangan katalog: ':'Nashr qilingan mahsulotlar: ')+catalog.items.length:'Katalog mavjud emas';
  const connection=state.online===true?'Server bilan aloqa tasdiqlangan':state.online===false?'Server bilan aloqa mavjud emas':'Server holati noma’lum';
  const ownership=!same||!account?'Hisobga kirish kerak':state.serviceIssues?.includes('library')?'Kutubxona holati tasdiqlanmagan':String(state.lib.length)+' ta mahsulot';
  const facts=[['Katalog',catalogText],['Ulanish',connection],['Kutubxona',ownership],
    ['Grafik rejim',devicePrefs().quality],['Native resurslar','Windows resurslari va imzo holati Native Launcher orqali tekshiriladi.']];
  return el('section',{class:'smartHubWeb'},el('div',{class:'smartHubFacts'},facts.map(([title,value])=>
    el('article',{class:'smartHubFact'},el('h2',{},title),el('p',{},value)))),
    el('div',{class:'spaceActions'},btn('Kutubxona',()=>go('library'),{class:'primary'}),btn('Control Center',()=>center()),btn('Yangilash',()=>go('hub'))));
}
function selectedRailKey() {
  return $('#page .consoleRow .tile.active')?.dataset.railKey || null;
}
let libraryFilters={query:'',filter:'all',order:'asc'};
function renderLibrary(main, preferredKey = null) {
  const panel = el('section',{class:'libraryPanel',ariaLabel:tr('library')});
  const account = state.me?.profile?.id;
  const owned = account ? state.lib : [];
  const ids = inventory.account === account ? inventory.ids : [];
  const nativeHost=Boolean(window.chrome?.webview);
  panel.append(el('div',{class:'libraryHeading'},
    el('h2',{},tr('library')),
    el('span',{class:'muted'},String(owned.length) + ' ta mahsulot'),...(account&&window.chrome?.webview?[btn('Yangilanishlarni tekshirish',async()=>{await refresh();if(state.route==='library')await go('library');})]:[])));
  if (!account || !owned.length) {
    panel.append(empty(account ? 'Kutubxonangiz hozircha bo‘sh' : 'Hisobga kirish kerak',
      account ? 'Do‘kondan olingan mahsulotlaringiz shu yerda ko‘rinadi.' : 'Shaxsiy mahsulotlaringizni ko‘rish uchun hisobga kiring.'),
      btn(account ? tr('store') : tr('signin'),()=>go(account ? 'store' : 'signin'),{class:'primary'}));
  } else {
    const query=el('input',{type:'search',maxLength:120,value:libraryFilters.query,placeholder:'Mahsulotlarni qidirish',ariaLabel:'Kutubxonadan qidirish'});
    const options=nativeHost?[['all','Barcha mahsulotlar'],['installed','O‘rnatilgan'],['not-installed','O‘rnatilmagan']]:
      [['all','Barcha mahsulotlar'],['browser','Brauzerga mos'],['windows','Windows’ga mos']];
    const filter=el('select',{ariaLabel:nativeHost?'O‘rnatish holati':'Platforma'},options.map(([value,text])=>el('option',{value},text)));
    const sort=el('select',{ariaLabel:'Nom bo‘yicha saralash'},el('option',{value:'asc'},'Nom A–Z'),el('option',{value:'desc'},'Nom Z–A'));
    filter.value=options.some(([value])=>value===libraryFilters.filter)?libraryFilters.filter:'all';
    sort.value=libraryFilters.order;
    const count=el('span',{class:'muted',role:'status','aria-live':'polite'});
    const grid = el('div',{class:'libraryGrid',role:'group',ariaLabel:'Kutubxona mahsulotlari'});
    const title=el('h3',{class:'libraryPreviewTitle'}),meta=el('div',{class:'libraryPreviewMeta'}),description=el('p',{class:'libraryPreviewDescription'});
    const preview=el('section',{class:'libraryPreview',ariaLabel:'Tanlangan mahsulot'},el('span',{class:'storeKicker'},'TANLANGAN MAHSULOT'),title,meta,description);
    const cards=[],entries=[];
    let selected=null;
    const open=btn(['Mahsulotni ko‘rish',glyph('right')],()=>selected&&detail(selected,go),{class:'primary libraryPreviewAction'});
    preview.append(open);
    function selectProduct(i){
      const entry=entries[i];if(!entry)return;
      selected=entry.p;
      cards.forEach((card,j)=>card.setAttribute('aria-pressed',String(i===j)));
      title.textContent=entry.p.name;
      meta.replaceChildren(el('span',{},productKinds[entry.p.kind]||entry.p.kind),runtimeBadge(entry.p.runtime),el('span',{class:'libraryStatus','data-status':entry.update?'update':entry.status},entry.badge));
      description.textContent=entry.p.about||'';description.hidden=!description.textContent;
      const media=readMedia(entry.p);showWallpaper(media.banner||media.wallpaper||media.cover||'');
    }
    function draw(preferred=selected?.product){
      if(activeAccount()!==account)return;
      libraryFilters={query:query.value,filter:filter.value,order:sort.value};
      const visible=filterOwnedLibrary(owned,libraryFilters,ids,nativeHost);
      selected=null;cards.length=0;entries.length=0;grid.replaceChildren();
      count.textContent=visible.length+' / '+owned.length+' ta mahsulot';
      preview.hidden=!visible.length;
      if(!visible.length){showWallpaper();grid.append(empty('Mahsulot topilmadi','Qidiruv yoki filtrlarni o‘zgartiring.'));return;}
      for (const p of visible) {
      const status = libraryStatus(p,ids,Boolean(window.chrome?.webview));
      const update=status==='installed'&&inventory.account===account&&productUpdate(p,inventory.packages[p.product]);
      const badge = update?'Yangilanish mavjud':{web:'Web',installed:'O‘rnatilgan','not-installed':'O‘rnatilmagan',unavailable:'Nashr mavjud emas'}[status];
      const art = el('span',{class:'libraryArt'},glyph(p.kind === 'GAME' ? 'games' : 'apps'));
      const cover = readMedia(p).cover || readMedia(p).icon || asset(state.edition?.products.find(x=>x.id===p.product)?.cover);
      if (cover) {
        art.classList.add('hasCover');
        art.style.backgroundImage = 'url("' + cover + '")';
      }
      const i=entries.length;entries.push({p,status,update,badge});
      const card=btn([art,el('strong',{},p.name),runtimeBadge(p.runtime),el('small',{class:'libraryStatus','data-status':update?'update':status},badge)],()=>{selectProduct(i);},{class:'libraryCard',ariaLabel:p.name+' · '+badge,'aria-pressed':'false','data-product-key':p.product,title:p.name});
      card.addEventListener('focus',()=>selectProduct(i));
      card.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();detail(p,go);}});
      cards.push(card);grid.append(card);
    }
      selectProduct(Math.max(0,visible.findIndex(p=>p.product===preferred)));
    }
    query.addEventListener('input',()=>draw());
    filter.addEventListener('change',()=>draw());
    sort.addEventListener('change',()=>draw());
    const reset=btn('Filtrlarni tiklash',()=>{query.value='';filter.value='all';sort.value='asc';draw();});
    panel.append(el('div',{class:'libraryFilters'},query,filter,sort,reset,count));
    if(!nativeHost)panel.append(el('p',{class:'muted libraryPlatformNote'},'Windows paketlarining o‘rnatilgan holati faqat Launcher orqali tekshiriladi.'));
    panel.append(el('div',{class:'libraryCollection'},grid,preview));
    draw(preferredKey);
  }
  main.append(panel);
}
function welcome(main) {
  const start = btn(el('img',{src:'../assets/brand/white.svg',alt:brand()}),()=>{
    cue('confirm');
    go('profiles');
  },{class:'continueOrb',ariaLabel:'Davom etish'});
  main.append(el('section',{class:'entryScreen'},
    el('p',{class:'entryPrompt'},'Davom etish uchun SysOne tugmasini bosing'),
    start,
    el('span',{class:'entryHint'},'Click / Enter / A')
  ));
  start.focus({preventScroll:true});
}
function profiles(main) {
  const p = state.me?.profile;
  const choices = p ? [[p.name,'profile',()=>go('home')]]
    : [[tr('signin'),'profile',()=>go('signin')],[tr('guest'),'home',()=>go('home')]];
  const row = el('div',{class:'profileRow'});
  const buttons=choices.map(([name,icon,action])=>btn([el('span',{class:'profileOrb'},glyph(icon)),el('span',{},name)],()=>{cue('profile');return action()},{class:'roundProfile'}));
  row.append(...buttons);
  main.append(el('section',{class:'entryScreen profilesScreen'},el('h1',{},tr('welcome')),row));
  buttons[0]?.focus({preventScroll:true});
  state.move = dir => {
    const index=buttons.indexOf(document.activeElement);
    buttons[Math.max(0,Math.min(buttons.length-1,index+dir))]?.focus({preventScroll:true});
  };
}
let lastHomeKey = null;
let transitioning = false, inventoryDirty = false;
function setRouteTransition(active){
  transitioning=active;
  const value=String(active);
  if(document.body.dataset.routeMotion!==value)document.body.dataset.routeMotion=value;
}
const routeMotion=createMotionController();
// Keep only source identity in route history for keyboard/controller focus restoration.
function sourceFor(name,params){
  const page=$('#page'),rail=page.querySelector('.tile.active');
  if(homeRoutes.has(state.route)&&rail){
    const expected=name==='product'?'product:'+params.product:'system:'+name;
    if(rail.dataset.railKey===expected)return rail;
  }
  if(name==='product'){
    const cards=[...page.querySelectorAll('[data-product-key]')];
    const focused=document.activeElement?.closest?.('[data-product-key]');
    if(focused&&focused.dataset.productKey===params.product&&page.contains(focused))return focused;
    return cards.find(n=>n.dataset.productKey===params.product);
  }
  return null;
}
function captureOrigin(name,params){
  const node=sourceFor(name,params);
  return node?{key:node.dataset.railKey||node.dataset.productKey,to:name,account:activeAccount()}:null;
}
function findSource(origin,main){
  if(!origin||origin.account!==activeAccount())return null;
  return [...main.querySelectorAll('[data-rail-key],[data-product-key]')].find(n=>(n.dataset.railKey||n.dataset.productKey)===origin.key)||null;
}
function restoreSource(origin,main){
  const node=findSource(origin,main);
  if(!node||!node.isConnected||node.getBoundingClientRect().width<2)return false;
  if(!node.dataset.railKey)node.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
  node.focus({preventScroll:true});return true;
}
// A native View Transition retains the previous *whole screen* while the
// destination renders. No tile is named, scaled, or clipped. Console tabs
// name only the page so the persistent header, navigation and wallpaper stay put.
let routeView=null;
function clearRouteView(session){
  if(routeView!==session)return;
  routeView=null;
  const root=document.documentElement;
  delete root.dataset.consoleTransition;
  root.style.removeProperty('--so-route-ms');
  root.style.removeProperty('--so-route-x');
  root.style.removeProperty('--so-route-y');
  session.main.style.removeProperty('view-transition-name');
}
function supersedeRouteView(){
  const session=routeView;
  if(!session)return;
  try{session.transition?.skipTransition();}catch{}
  clearRouteView(session);
}
async function crossfadeRoute(id,plan,rail,main,commitRoute){
  const session={main,transition:null};
  const root=document.documentElement;
  routeView=session;
  root.dataset.consoleTransition=rail?'rail':'screen';
  root.style.setProperty('--so-route-ms',plan.duration+'ms');
  root.style.setProperty('--so-route-x',plan.distance+'px');
  root.style.setProperty('--so-route-y','0px');
  if(rail)main.style.setProperty('view-transition-name','so-console-page');
  let render,committed=false;
  const apply=()=>{
    if(committed||!routeMotion.current(id))return;
    committed=true;render=commitRoute();void render.catch(()=>{});
  };
  try{
    session.transition=document.startViewTransition(async()=>{
      if(routeView!==session||!routeMotion.current(id))return;
      apply();
      // Finish fast data requests under the outgoing snapshot; slow requests
      // reveal the existing loading state instead of flashing an empty page.
      await Promise.race([render.catch(()=>{}),new Promise(r=>setTimeout(r,220))]);
    });
    void session.transition.ready.catch(()=>{});
    await session.transition.finished.catch(()=>{});
  }catch{/* unavailable or interrupted: commit below */}
  finally{clearRouteView(session);}
  apply();
  return {render};
}
function settleMotion(){
  routeMotion.settle();
  try{routeView?.transition?.skipTransition();}catch{}
  shellAnimations.forEach(a=>a.cancel());shellAnimations=[];
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)settleMotion();});
document.addEventListener('sysone:device-settings',settleMotion);
window.addEventListener('resize',settleMotion);
function redrawConsole() {
  if (!isConsoleRoute(state.route)) return;
  const main = $('#page'), key = selectedRailKey(), scroll = main.scrollTop;
  const focused = document.activeElement?.dataset.productKey;
  const selectedLibrary=main.querySelector('.libraryCard[aria-pressed="true"]')?.dataset.productKey;
  state.move = state.resize = null;
  main.replaceChildren();
  if (state.route === 'library') renderLibrary(main,selectedLibrary);
  else home(main,state.route,key);
  main.scrollTop = scroll;
  if (focused) [...main.querySelectorAll('.libraryCard')].find(n=>n.dataset.productKey===focused)?.focus({preventScroll:true});
}
export async function go(name, params = {}, navigation = {}) {
  if(dockOpen())await closeDock(false);
  if(retired.has(name))name='home';
  if(name==='windows-download'&&!webDownloadVisible())name='home';
  if(desktopLocal()&&(!state.route||document.body.classList.contains('booting')))return navigate(name,params,navigation);
  const main=$('#page'),workspace=$('.workspace'),from=state.route;
  const changedOwner=name==='owner'&&from==='owner'&&(routeParams.section||'')!==(params.section||'');
  const origin=!navigation.back?captureOrigin(name,params):null;
  const level=document.hidden?'off':shellLevel();
  const surface=workspace;
  const id=routeMotion.begin();
  supersedeRouteView();
  const fullPlan=from&&(from!==name||changedOwner)?
    (changedOwner?consoleRoutePlan(level,'drawer'):sectionMotion(from,name,false,level,navigation.back)||
      navigationMotion(from,name,main.clientWidth,false,level)||consoleRoutePlan(level,navigation.back?'routeClose':'routeOpen')):null;
  const animate=Boolean(fullPlan&&typeof surface.animate==='function'&&!document.body.classList.contains('booting'));
  setRouteTransition(animate);
  try {
    close();
    const commitRoute=()=>navigate(name,params,{...navigation,motionOrigin:origin});
    let render;
    if(animate&&typeof document.startViewTransition==='function'){
      const rail=isConsoleRoute(from)&&isConsoleRoute(name);
      ({render}=await crossfadeRoute(id,fullPlan,rail,main,commitRoute));
    }else{
      if(!routeMotion.current(id))return;
      render=commitRoute();
      if(animate&&!document.hidden&&shellLevel()!=='off'){
        // Compatibility fallback never fades the outgoing screen to black.
        const stable=level===shellLevel()?fullPlan:consoleRoutePlan(shellLevel(),'balanced');
        const target=isConsoleRoute(from)&&isConsoleRoute(name)?main:surface;
        const start=stable.enter[0].transform;
        await routeMotion.play(id,target,[{opacity:.86,transform:start},stable.enter[1]],{...stable.enterOptions,duration:stable.duration});
      }
    }
    if(routeMotion.current(id)){
      setRouteTransition(false);
      if(inventoryDirty){inventoryDirty=false;redrawConsole();}
    }
    await render;
    if(!routeMotion.current(id))return;
    if(navigation.back&&restoreSource(navigation.origin,main))return;
    if(navigation.back&&isConsoleRoute(state.route)){(main.querySelector('.tile.active,.libraryCard[aria-pressed="true"]')||main).focus({preventScroll:true});return;}
    if(state.route==='search')main.querySelector('#auraGlobalSearch')?.focus({preventScroll:true});
    else if(isSectionRoute(state.route))main.focus({preventScroll:true});
    else if(state.route==='profiles')main.querySelector('.roundProfile')?.focus({preventScroll:true});
    else if(state.route==='welcome')main.querySelector('.continueOrb')?.focus({preventScroll:true});
    else if(state.route==='signin')main.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
  } finally {
    if(routeMotion.current(id)){
      setRouteTransition(false);
      if(inventoryDirty){inventoryDirty=false;redrawConsole();}
    }
  }
}
async function navigate(name, params = {}, navigation = {}) {
  const from = state.route;
  const account=activeAccount();
  const current=routeSnapshot(from,{...routeParams,...(from==='settings'?{section:$('#page .settingsShell')?.dataset.section||routeParams.section}:{}),...(from==='signin'?{mode:$('#page .authPanel')?.dataset.mode||routeParams.mode}:{})},selectedRailKey());
  if(current&&navigation.motionOrigin)current.motionOrigin=navigation.motionOrigin;
  if(navigation.back&&historyAccount===account&&routeHistory.at(-1)===navigation.backEntry)routeHistory.pop();
  routeHistory=recordRoute(routeHistory,current,name,{accountChanged:historyAccount!==account,back:!!navigation.back,nextParams:params});
  if(historyAccount!==account)libraryFilters={query:'',filter:'all',order:'asc'};
  scopedSpaces(account);
  historyAccount=account;routeParams=params;
  if (homeRoutes.has(from) && name === 'library') lastHomeKey = selectedRailKey();
  const previousKey = navigation.railKey || (from === 'library' && homeRoutes.has(name) ? lastHomeKey : null);
  if (isConsoleRoute(name) && from !== name) state.index = 0;
  showWallpaper();
  close();
  const load = ++state.sequence;
  state.route = name;
  auditEvent('navigation');
  browserBack?.sync();
  state.move = null;
  state.resize = null;
  shell(name);
  const main = $('#page');
  main.className =
    name === 'profile' ? 'profilePage' : name === 'windows-download' ? 'windowsDownloadPage' : name === 'downloads' ? 'downloadsPage' : name === 'store' ? 'storePage' : name === 'product' ? 'storeDetailPage' : name === 'owner' ? 'ownerPage' : name === 'settings' ? 'settingsPage' : name === 'signin' ? 'authPage' : name === 'library' ? 'home consoleHome consoleLibrary' : homeRoutes.has(name) ? 'home consoleHome' : ['welcome','profiles'].includes(name) ? 'welcomePage' : '';
  main.replaceChildren();
  main.scrollTop = 0;
  if (isConsoleRoute(name)) {
    requestInventory();
    if (name === 'library') renderLibrary(main,navigation.back?navigation.origin?.key:null);
    else home(main,name,previousKey);
    return;
  }
  if (name === 'welcome') {
    welcome(main);
    return;
  }
  if (name === 'profiles') { profiles(main); return; }
  if (name === 'signin') {
    const pending=el('div',{role:'status',class:'routePending'},el('span',{class:'routeSpinner','aria-hidden':'true'}),el('span',{},'Ma’lumotlar yangilanmoqda…'));
    main.append(pending);
    try {
      const node=await screen(name,go,params);
      if(load!==state.sequence)return;
      pending.remove();main.append(node);
      if(!transitioning)node.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
    } catch {
      pending.remove();
      if(load===state.sequence)main.append(el('section',{class:'authPanel'},empty('Kirish oynasi yuklanmadi'),btn('Qayta urinish',()=>go('signin'))));
    }
    return;
  }
  const custom = ['profile','windows-download','guide','ticket','settings','owner','store','product','downloads','achievements','cloud','hub','gallery'].includes(name)?null:state.edition?.pages.find((x) => x.id === name);
  const ownerTitle={storage:'Server Storage Manager',achievements:'Achievement Manager',distribution:'Distribution Server Manager','design-history':'Dizayn nashrlari','legacy-catalog':'Katalog nashrlari',multiplayer:'Multiplayer',tickets:'Murojaatlar',audit:'Audit jurnali',admins:'Adminlar'};
  const title =
    (name==='owner'&&ownerTitle[params.section]) || custom?.title || getNav().find((n) => n.key === name)?.label || label(name);
  const head = el(
    'div',
    { class: 'pageHead' },
    el(
      'div',
      {},
      el(
        'span',
        { class: 'eyebrow' },
        brand() + ' / ' + (state.edition?.brand.line || 'Project One'),
      ),
      el('h1', {}, title),
    ),
  );
  if(!['store','product','downloads','windows-download'].includes(name)&&(name!=='owner'||!['design','publisher'].includes(params.section)))main.append(head);
  const loading = el('div',{role:'status',class:'routePending',hidden:true},el('span',{class:'routeSpinner','aria-hidden':'true'}),el('span',{},'Ma’lumotlar yangilanmoqda…'));
  main.append(loading);
  const loadingTimer=setTimeout(()=>{if(load===state.sequence)loading.hidden=false;},180);
  try {
    let node;
    if(name==='profile')node=profilePage(go,async()=>{await api('auth/logout',{});stopMusic();state.index=0;await refresh();await go('welcome');});
    else if(name==='windows-download')node=launcherDownloadPanel({go});
    else if(name==='hub')node=await smartHub();
    else if(name==='gallery')node=await galleryPage(go);
    else if (custom) {
      node = list(
        ...custom.blocks.map((b) =>
          b.type === 'image'
            ? el('img', { src: asset(b.value), alt: custom.title })
            : el(b.type === 'heading' ? 'h2' : 'p', {}, b.value),
        ),
      );
    } else
      node =
        name === 'owner' ? await owner(go,params) : await screen(name, go, params);
    if (load !== state.sequence) return;
    loading.remove();
    if(name==='owner'&&node?.classList.contains('ownerVerification')){
      main.classList.add('ownerVerificationPage');
      head.remove();
    }
    if(name==='owner'&&node?.classList.contains('ownerV2')){main.classList.add('ownerV2Page');head.remove();}
    main.append(
      el('section', { class: 'pane' }, node || empty('Bo‘lim topilmadi')),
    );
  } catch (error) {
    if (load !== state.sequence) return;
    loading.remove();
    main.append(
      list(
        empty('Ma’lumotni olib bo‘lmadi', error.message),
        btn('Qayta urinish', () => go(name, params)),
      ),
    );
  }finally{clearTimeout(loadingTimer);}
}
$('#homeBrand').onclick = () => go('home');
const auraEdge=$('#auraDockEdge'),auraNav=$('#navigation');
let auraDockPinned=false,auraDockSuppressed=false,auraTipAccount=null;
function setAuraDock(open){
  if(!auraEdge||!auraNav)return;
  const active=Boolean(open)&&document.body.dataset.workspaceEntry!=='true';
  document.body.dataset.auraDockOpen=String(active);
  auraEdge.setAttribute('aria-expanded',String(active));
  auraEdge.setAttribute('aria-label',active?'Navigatsiyani yopish':'Navigatsiyani ochish');
  // Keep keyboard navigation reachable via the explicit edge button.
  if(!active&&auraNav.contains(document.activeElement)&&!auraEdge.hidden)auraEdge.focus({preventScroll:true});
  auraNav.inert=!active&&!document.body.classList.contains('contrast');
}
function resetAuraDock(entry){
  if(!auraEdge||!auraNav)return;
  auraDockPinned=false;auraDockSuppressed=false;auraEdge.hidden=entry;
  setAuraDock(false);
  if(document.body.classList.contains('contrast'))auraNav.inert=false;
}
function maybeAuraTip(){
  const account=activeAccount();if(!account||auraTipAccount===account||document.body.classList.contains('contrast'))return;
  const k='sysone-aura-dock-tip:'+account;try{if(localStorage.getItem(k))return;}catch{}
  auraTipAccount=account;const previous=$('#auraDockTip');previous?.remove();
  const tip=el('div',{id:'auraDockTip',role:'note',class:'auraDockTip',ariaLabel:'Navigatsiya bo‘yicha yo‘riqnoma'},el('strong',{},'Navigatsiya chap tomonda'),el('p',{},'Sichqonchani chap chetga olib boring yoki navigatsiya tugmasini bosing. Klaviaturada Tab orqali ham ochish mumkin.'),btn('Tushundim',()=>{try{localStorage.setItem(k,'1');}catch{}tip.remove();auraEdge.focus();}));
  document.body.append(tip);
}
auraEdge.addEventListener('pointerenter',()=>{if(!auraDockSuppressed&&matchMedia('(hover:hover) and (pointer:fine)').matches)setAuraDock(true);});
auraEdge.addEventListener('pointerleave',()=>{auraDockSuppressed=false;});
auraEdge.addEventListener('click',()=>{auraDockPinned=!auraDockPinned;setAuraDock(auraDockPinned);if(auraDockPinned)auraNav.querySelector('[aria-current=page],button')?.focus({preventScroll:true});});
document.addEventListener('pointermove',event=>{
 if(!matchMedia('(hover:hover) and (pointer:fine)').matches||auraDockPinned||auraEdge.hidden)return;
 if(event.clientX>24)auraDockSuppressed=false;
 if(event.clientX<=16&&!auraDockSuppressed)setAuraDock(true);
 else if(!auraNav.contains(event.target)&&!auraEdge.contains(event.target)&&!auraNav.contains(document.activeElement))setAuraDock(false);
},{passive:true});
document.addEventListener('focusin',event=>{if(auraNav.contains(event.target))setAuraDock(true);else if(!auraEdge.contains(event.target)&&!auraDockPinned)setAuraDock(false);});
document.addEventListener('click',event=>{if(auraDockPinned&&!auraNav.contains(event.target)&&!auraEdge.contains(event.target)){auraDockPinned=false;setAuraDock(false);}},true);
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&document.body.dataset.auraDockOpen==='true'&&!dockOpen()&&!$('#sheet').open){event.preventDefault();event.stopImmediatePropagation();auraDockPinned=false;auraDockSuppressed=true;setAuraDock(false);auraEdge.focus();}},true);
document.addEventListener('sysone:device-settings',()=>{if(document.body.classList.contains('contrast')){auraNav.inert=false;}else setAuraDock(document.body.dataset.auraDockOpen==='true');});

$('#sheetClose').onclick = close;
document.addEventListener('keydown', (e) => {
  if(e.key==='F9'){e.preventDefault();if(!e.repeat)openAudit();return;}
  if((e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&e.key.toLowerCase()==='k'
    &&!transitioning&&!document.body.classList.contains('booting')&&$('#boot').hidden
    &&!dockOpen()&&!$('#sheet').open&&!$('#productRuntime')
    &&!e.target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])')){
    e.preventDefault();if(!e.repeat){if(state.route==='search')$('#auraGlobalSearch')?.focus();else go('search');}return;
  }
  if (dockShortcut(e,devicePrefs().shortcut)) {
    if (transitioning || document.body.classList.contains('booting') || !$('#boot').hidden || $('#sheet').open ||
        e.target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])')) return;
    e.preventDefault();
    if(!e.repeat)center();
    return;
  }
  if (dockOpen() || $('#sheet').open || $('#productRuntime') || e.target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])'))
    return;
  if(transitioning){
    if(e.key==='Escape'||backspaceBack(e,devicePrefs())){e.preventDefault();back();}
    return;
  }
  if (state.route === 'library' && e.target.closest?.('.libraryPanel') && ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) {
    const cards = [...document.querySelectorAll('.libraryCard')];
    const i = cards.indexOf(document.activeElement);
    if (i >= 0) {
      const cols = Math.max(1,cards.filter(card=>card.offsetTop===cards[0].offsetTop).length);
      const step = {ArrowLeft:-1,ArrowRight:1,ArrowUp:-cols,ArrowDown:cols}[e.key];
      if (e.key==='ArrowUp' && i<cols) $('#navigation [aria-current="page"]')?.focus({preventScroll:true});
      else cards[Math.max(0,Math.min(cards.length-1,i+step))]?.focus();
      e.preventDefault();
    }
    return;
  }
  if (state.route==='library' && e.key==='ArrowDown' && e.target.closest?.('#navigation')) {
    const first = $('.libraryCard') || $('.libraryPanel button');
    if (first) { e.preventDefault(); first.focus(); }
    return;
  }
  if(e.key==='Enter'&&homeRoutes.has(state.route)&&(document.activeElement===document.body||document.activeElement===$('#page')||e.target?.closest?.('.tile'))){
    e.preventDefault();if(!e.repeat){const tile=e.target?.closest?.('.tile')||$('.tile.active');tile?.click();}return;
  }
  if (state.move && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
    e.preventDefault();
    state.move(e.key === 'ArrowLeft' ? -1 : 1);
  }
  if ((e.key==='Escape'||backspaceBack(e,devicePrefs()))&&backTarget()){e.preventDefault();back();}
});
window.addEventListener('resize', () => state.resize?.());
let wheelTotal = 0, wheelTime = 0, wheelStep = -Infinity, wheelRoute = '';
$('#page').addEventListener('wheel', e => {
  if (dockOpen() || transitioning || !homeRoutes.has(state.route) || !state.move || $('#sheet').open ||
      document.querySelector('#productRuntime') || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
  const delta = wheelPixels(e.deltaX,e.deltaY,e.deltaMode,$('#page').clientHeight);
  if (!delta) return;
  if(!document.body.classList.contains('contrast') && Math.abs(e.deltaY)>=Math.abs(e.deltaX))return;
  e.preventDefault();
  const now = performance.now();
  if (wheelRoute !== state.route || now-wheelTime > 180 || Math.sign(delta) !== Math.sign(wheelTotal)) wheelTotal = 0;
  wheelRoute = state.route;
  wheelTime = now;
  wheelTotal += delta * devicePrefs().wheel / 100;
  if (Math.abs(wheelTotal) >= 32 && now-wheelStep >= 100) {
    state.move(Math.sign(wheelTotal));
    wheelTotal = 0;
    wheelStep = now;
  }
},{passive:false});

window.chrome?.webview?.addEventListener('message', (e) => {
  const d = e.data;
  if(d?.kind==='download-error')auditEvent('download-error');
  if(d?.kind==='download-finished')auditEvent('download-finished');
  if(receiveDownload(d))return;
  if(d?.kind==='launcher-update-available'&&typeof d.version==='string'&&/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(d.version)){notify('SysOne '+d.version+' mavjud.');let offer=document.querySelector('#sysoneUpdateOffer');if(!offer){offer=el('aside',{id:'sysoneUpdateOffer',role:'status',style:'position:fixed;right:20px;top:84px;z-index:80;max-width:320px;padding:14px;background:#17202c;border:1px solid #ffffff30;border-radius:12px'});document.body.append(offer);}offer.replaceChildren(el('p',{},'SysOne '+d.version+' yangilanishi mavjud.'),btn('Update',()=>window.chrome.webview.postMessage({kind:'launcher-update'})),btn('Keyinroq',()=>offer.remove()));return;}
  if(d?.kind==='download-finished'){if(d.account===state.me?.profile?.id){requestInventory();notify('Mahsulot o‘rnatildi.');cue('installed');}return;}
  if (d?.kind === 'installed-inventory') {
    if (d.request !== String(inventoryRequest) || d.account !== state.me?.profile?.id || !Array.isArray(d.ids)) return;
    const ids = [...new Set(d.ids.filter(x=>typeof x==='string'))].sort();
    const packages=sanitizeInstalledPackages(d.packages,ids);
    const changed = inventory.account !== d.account || JSON.stringify(inventory.ids) !== JSON.stringify(ids)||JSON.stringify(inventory.packages)!==JSON.stringify(packages);
    inventory = {account:d.account, ids,packages};
    if (changed && isConsoleRoute(state.route)) {
      if (transitioning) inventoryDirty = true;
      else redrawConsole();
    }
    return;
  }
  if(d?.kind==='download-progress' && Number.isFinite(d.done) && Number.isFinite(d.total) && d.total>0){
    const percent=Math.min(100,Math.floor(d.done/d.total*100));
    if(percent!==window.__soDownloadPercent){window.__soDownloadPercent=percent;notify('Yuklanmoqda · '+percent+'%');}
    return;
  }
  if (d?.kind === 'product-result') {
    auditEvent(d.ok?'product-result-ok':'product-result-failed');
    if(d.action==='open'){clearTimeout(nativeOpenTimer);homeOpening=false;}
    window.__soDownloadPercent=-1;
    if (d.ok && ['install','uninstall','rollback'].includes(d.action)) requestInventory();
    notify(d.ok ? 'Launcher amali yakunlandi.' : d.error);
    cue(d.ok ? 'installed' : 'error');
  }
});
let lastButtons = [];
function pad() {
  const gp = navigator.getGamepads?.()[0];
  if (gp) {
    const vals = [
      gp.buttons[14]?.pressed || gp.axes[0] < -0.65,
      gp.buttons[15]?.pressed || gp.axes[0] > 0.65,
      gp.buttons[0]?.pressed,
      gp.buttons[1]?.pressed,
      gp.buttons[9]?.pressed,
    ];
    vals.forEach((on, i) => {
      if (!on || lastButtons[i]) return;
      if(transitioning){if(i===3)back();return;}
      if(dockOpen()) {
        if(i<2)moveDock(i?1:-1);
        else if(i===2)document.activeElement?.click();
        else closeDock();
        return;
      }
      if($('#productRuntime')||!$('#boot').hidden)return;
      const inSheet = $('#sheet').open;
      if (i < 2) {
        if (state.move && !inSheet && !document.activeElement?.closest('.libraryPanel')) state.move(i ? 1 : -1);
        else {
          const choices = [
            ...(inSheet ? $('#sheet') : document).querySelectorAll(
              'button:not([disabled]),input,select,textarea,a[href]',
            ),
          ].filter((x) => x.offsetParent !== null);
          const index = choices.indexOf(document.activeElement);
          choices[
            (index + (i ? 1 : -1) + choices.length) % choices.length
          ]?.focus();
        }
      } else if (i === 2) {
        if (
          !inSheet &&
          isConsoleRoute(state.route) && state.move &&
          (document.activeElement===document.body||document.activeElement===$('#page'))
        )
          $('.tile.active')?.click();
        else document.activeElement?.click();
      } else if (i === 3) {
        if (inSheet) close();
        else back();
      } else center();
    });
    lastButtons = vals;
  }
  requestAnimationFrame(pad);
}
window.addEventListener(
  'gamepadconnected',
  () => {
    if (!pad.live) {
      pad.live = true;
      pad();
    }
  },
  { once: true },
);
applyDevicePrefs();
document.addEventListener('sysone:device-settings',()=>{state.resize?.();const c=$('.clock');if(c)c.textContent=new Intl.DateTimeFormat(state.locale,{hour:'2-digit',minute:'2-digit',hour12:devicePrefs().clock==='12'}).format(new Date());});
document.body.dataset.scenePaused='true';
startAdaptivePerformance({prefs:devicePrefs,apply:setAdaptiveQuality});
let desktopSync=null;
async function syncDesktop(){
  if(desktopSync)return desktopSync;
  const task=(async()=>{
    await Promise.allSettled([loadDesign(),warmCatalog(),refresh()]);
    if(!state.online)notify('Onlayn xizmatlar mavjud emas. Internetni tekshiring.');
    else if(state.serviceIssues?.length)notify('Ayrim xizmatlar vaqtincha mavjud emas.');
    if(['welcome','profiles'].includes(state.route)){await go(state.route,routeParams,{back:true});}
    else if(isConsoleRoute(state.route)){shell(state.route);redrawConsole();}
    else shell(state.route);
    updateNativeIcon();
  })();
  desktopSync=task;try{await task;}finally{if(desktopSync===task)desktopSync=null;}
}
if(desktopLocal()){
  document.documentElement.dataset.desktopLocal='true';loadLocalDesign();
  await boot(async()=>{await go('welcome');});
  syncDesktop().catch(error=>console.warn('SysOne sync',error));
}else await boot(async () => {
  await Promise.all([
    loadDesign(),
    refresh().catch(error => {
      console.warn('SysOne identity service unavailable',error);
      state.online = false;
      state.me = null;
      state.lib=[];
    }),
  ]);
updateNativeIcon();
if (!state.online) {
  await go('welcome');
  notify('Internet mavjud emas. Mehmon rejimida saqlangan katalogni ko‘rishingiz mumkin.');
} else {
  const url=new URL(location.href), auth=url.searchParams.get('auth');
  if (auth?.startsWith('epic-') || auth?.startsWith('google-')) {
    url.searchParams.delete('auth');history.replaceState(null,'',url);
    const success=auth==='epic-success'||auth==='google-success';
    await go(success && state.me?.profile ? 'home' : 'signin',{auth:success?auth.replace('-success','-session'):auth});
  } else {
    const requested=url.searchParams.get('view');
    const allowed=new Set(['home','store','library','apps','games','signin','settings','owner','support','windows-download','product','downloads','profile']);
    const requestedSection=url.searchParams.get('section');
    const product=url.searchParams.get('product');
    const validProduct=requested==='product'&&typeof product==='string'&&/^[A-Za-z0-9][\w-]{0,95}$/.test(product);
    const section=requested==='owner'&&['design','publisher'].includes(requestedSection)?requestedSection:undefined;
    if(requested){url.searchParams.delete('view');url.searchParams.delete('section');url.searchParams.delete('product');history.replaceState(null,'',url);}
    await go(allowed.has(requested)&&(requested!=='product'||validProduct)?requested:(state.me?.profile?'home':'signin'),validProduct?{product}:section?{section}:{});
  }
  if(state.serviceIssues?.length)notify('Ayrim xizmatlar vaqtincha mavjud emas: '+state.serviceIssues.join(', ')+'. Keyin qayta urinib ko‘ring.');
}
});

if (!desktopLocal() && 'serviceWorker' in navigator) {
  const prepareCache=()=>{(async()=>{
    for(const r of await navigator.serviceWorker.getRegistrations()){
      const worker=r.active||r.waiting||r.installing;
      if(r.scope===location.origin+'/' && worker && new URL(worker.scriptURL).pathname==='/sw.js')await r.unregister();
    }
    if('caches' in window)for(const name of await caches.keys())if(name.startsWith('sysone-public-'))await caches.delete(name);
  })().catch(()=>{}).finally(()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));};
  const idle=()=>{if('requestIdleCallback' in window)window.requestIdleCallback(prepareCache,{timeout:5000});else setTimeout(prepareCache,1500);};
  if(document.readyState==='complete')idle();else window.addEventListener('load',idle,{once:true});
}
let noticeUser = null,
  latestNotification = null,
  notificationPending = false;
async function pollActivity() {
  const user = state.me?.profile?.id;
  if (
    !user ||
    document.hidden ||
    !state.online ||
    notificationPending ||
    document.querySelector('#productRuntime')
  )
    return;
  notificationPending=true;
  try {
    const n = (await api('notifications',undefined,{signal:AbortSignal.timeout(8000)})).items[0];
    if (user !== state.me?.profile?.id) return;
    if (
      user === noticeUser &&
      n &&
      latestNotification &&
      n.id !== latestNotification &&
      !state.pref.dnd &&
      !n.read_at
    ) {
      notify(n.title);
      cue('notice');
    }
    noticeUser = user;
    latestNotification = n?.id || null;
  } catch {} finally {notificationPending=false;}
}
setInterval(pollActivity, 60000);
window.addEventListener('online', () => {
  if(desktopLocal())syncDesktop().catch(()=>{});
  else if (!state.online) location.reload();
  else if(['store','product'].includes(state.route))go(state.route,routeParams,{back:true}).catch(()=>{});
});

// AURA pulse follows only fine mouse input, leaves native cursor and keyboard intact.
if(!desktopLocal()&&!window.chrome?.webview&&matchMedia('(pointer:fine) and (hover:hover)').matches){
 const pulse=el('div',{class:'auraPulse','aria-hidden':'true'});document.body.append(pulse);
 let raf=0,x=0,y=0;
 const clear=()=>pulse.dataset.active='false';
 document.addEventListener('pointermove',e=>{
  if(e.pointerType!=='mouse'||motionReduced()||document.body.dataset.quality==='eco'||document.body.classList.contains('contrast')){clear();return;}
  if(devicePrefs().auraCursor===false){clear();return;}
  x=e.clientX;y=e.clientY;pulse.dataset.active='true';pulse.dataset.action=String(e.target instanceof Element&&!!e.target.closest('button,a'));
  if(!raf)raf=requestAnimationFrame(()=>{pulse.style.transform='translate3d('+x+'px,'+y+'px,0)';raf=0;});
 },{passive:true});
 document.documentElement.addEventListener('pointerleave',clear);window.addEventListener('blur',clear);
 document.addEventListener('pointerdown',()=>pulse.dataset.press='true');document.addEventListener('pointerup',()=>pulse.dataset.press='false');
 document.addEventListener('sysone:device-settings',clear);
}

