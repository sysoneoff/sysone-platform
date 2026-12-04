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
  refresh,
} from './ui.mjs';
import { boot, loadDesign, asset, showWallpaper, updateNativeIcon } from './design.mjs';
import { screen, detail, stopMusic } from './screens.mjs';
import { owner } from './owner.mjs';
import { cue } from './sound.mjs';
import { carouselOffset, startScene, homeProducts, wheelPixels } from './scene.mjs';
const homeRoutes = new Set(['home','apps','games']);
let inventory = { account: null, ids: [] }, inventoryRequest = 0;
function requestInventory() {
  const account = state.me?.profile?.id || null;
  if (inventory.account !== account) inventory = { account, ids: [] };
  if (!window.chrome?.webview || !account) return;
  window.chrome.webview.postMessage({kind:'installed-inventory', request:String(++inventoryRequest)});
}
const retired = new Set(['friends', 'achievements', 'cloud', 'music']);
const brand = () => state.edition?.brand.name || 'SYSONE';
const info = {
  store: 'SysOne nashr qilgan o‘yin va dasturlarni ko‘ring.',
  library: 'Hisobingizga olingan mahsulotlar va o‘rnatish imkoniyatlari.',
  music: 'Qurilmangizdagi musiqalarni tanlang va navbat bilan tinglang.',
  support: 'Qo‘llanmalarni o‘qing yoki yordam xizmatiga murojaat qiling.',
  search: 'Katalog va qo‘llanmalarni qidiring.',
  settings: 'Til, ovoz, harakat va maxfiylikni moslang.',
};
const meta = {
  store: 'SysOne Store',
  library: 'Shaxsiy to‘plam',
  music: 'Media',
  support: 'SysOne yordam xizmati',
};
const getNav = () =>
  state.edition
    ? state.edition.nav
        .filter((n) => n.visible && !retired.has(n.id) && n.id !== 'store')
        .map((n) => ({ key: n.id, label: n.label, icon: n.icon }))
    : ['home', 'library', 'apps', 'games'].map((key) => ({ key }));
function label(k) {
  return k === 'owner'
    ? 'Owner Center'
    : k === 'devices'
      ? 'Qurilmalar'
      : k === 'apps'
        ? 'Dasturlar'
        : k === 'games'
          ? 'O‘yinlar'
          : tr(k);
}
function profileMenu() {
  if (!state.me?.profile) return go('signin');
  const p = state.me.profile;
  sheet(
    p.name,
    el('p', {}, p.email || p.id),
    el('p', { class: 'muted' }, 'ID · ' + p.id),
    btn(tr('settings'), () => go('settings')),
    btn('Hisobdan chiqish', async () => {
      await api('auth/logout', {});
      stopMusic();
      state.index = 0;
      await refresh();
      await go('welcome');
    }),
  );
}
function center() {
  cue('open');
  const allowed = state.me?.profile
    ? [
        'wallet',
        'notifications',
        'family',
        'plans',
        'settings',
        'support',
      ]
    : ['store', 'search', 'support', 'signin'];
  if (state.me?.scopes?.length) allowed.unshift('owner');
  sheet(
    tr('center'),
    el(
      'div',
      { class: 'toolsGrid' },
      allowed.map((k) => btn([glyph(routeIcon[k]), label(k)], () => go(k))),
    ),
  );
}
function shell(name) {
  const t = $('#headerTools');
  document.querySelector('header > .topProfile')?.remove();
  t.replaceChildren(
    ...(state.me?.localStaging
      ? [el('span', { class: 'stageName' }, 'Mahalliy sinov')]
      : []),
    btn(glyph('search'), () => go('search'), { ariaLabel: tr('search') }),
    btn(glyph('studio'), center, { ariaLabel: tr('center') }),
    btn(
      [
        glyph('profile'),
        el('span', { class: 'label' }, state.me?.profile?.name || tr('guest')),
      ],
      profileMenu,
      { ariaLabel: 'Profil', class: 'topProfile' },
    ),
    el('time', { class: 'clock' }),
  );
  const left = $('#homeBrand');
  if (homeRoutes.has(name)) left.after(t.querySelector('.topProfile'));
  const tick = () => {
    const clock = $('.clock');
    if (clock)
      clock.textContent = new Intl.DateTimeFormat(state.locale, {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(new Date());
  };
  tick();
  if (!shell.timer) shell.timer = setInterval(tick, 20000);
  const nav = $('#navigation');
  nav.replaceChildren(
    ...getNav().map((n) =>
      btn(
        [glyph(n.icon || routeIcon[n.key]), n.label || label(n.key)],
        () => go(n.key),
        {
          class: name === n.key ? 'active' : '',
          'aria-current': name === n.key ? 'page' : null,
        },
      ),
    ),
  );
  const entry = ['welcome', 'profiles'].includes(name);
  document.body.dataset.route = homeRoutes.has(name) ? 'home' : name;
  nav.hidden =
    entry ||
    name === 'signin' ||
    (homeRoutes.has(name) && state.edition?.layout.hidden.includes('navigation'));
  document.querySelector('header').hidden =
    entry || (homeRoutes.has(name) && state.edition?.layout.header === false);
  $('#footer').hidden =
    entry || (homeRoutes.has(name) && state.edition?.layout.footer === false);
  $('#footer').replaceChildren(
    el(
      'span',
      { class: 'hint' },
      el('kbd', {}, '← →'),
      ' Tanlash · Mouse scroll　',
      el('kbd', {}, 'Enter'),
      ' Ochish',
    ),
    btn([el('kbd', {}, 'Ctrl K'), ' ' + tr('center')], center),
  );
}
function home(main, filter = 'home') {
  const account = state.me?.profile?.id || null;
  const products = homeProducts(state.lib, inventory.account === account ? inventory.ids : [], filter, Boolean(window.chrome?.webview));
  const items = [
    ...(filter === 'home' ? [{k:'store',title:label('store'),icon:'store'}] : []),
    ...products.map(p => ({k:p.product,title:p.name,icon:p.kind === 'GAME' ? 'games' : 'apps',product:p})),
    ...(filter === 'home' ? [{k:'support',title:label('support'),icon:'info'}] : []),
  ];
  showWallpaper();
  if (!items.length) {
    main.append(el('section',{class:'consoleEmpty'},
      el('h1',{},filter === 'games' ? 'O‘rnatilgan o‘yinlar yo‘q' : 'O‘rnatilgan dasturlar yo‘q'),
      el('p',{},state.me?.profile ? 'Kutubxonadan mahsulotni o‘rnating yoki do‘kondan tanlang.' : 'Mahsulotlarni ko‘rish uchun hisobingizga kiring.'),
      btn(state.me?.profile ? tr('library') : tr('signin'),()=>go(state.me?.profile ? 'library' : 'signin'),{class:'primary'}),
      btn(tr('store'),()=>go('store'))
    ));
    return;
  }
  state.index = Math.max(0, Math.min(state.index, items.length - 1));
  const rail = el('div', { class:'rail', role:'group', ariaLabel:'Karusel' });
  const mask = el('div', { class:'rail-mask' }, rail);
  const title = el('h1', { class:'selectedTitle', 'aria-live':'polite' });
  const summary = el('div', { class:'selectionSummary' });
  const consoleRow = el('section', { class:'consoleRow' }, title, mask, summary);
  main.append(consoleRow);
  showWallpaper();
  const tiles = items.map((x,i) => {
    const tile = btn([glyph(x.icon), el('span',{},x.title)], () => i === state.index ? activate() : select(i,true), {class:'tile',ariaLabel:x.title});
    tile.dataset.tone = String(i % 4);
    const cover = x.product && asset(state.edition?.products.find(p => p.id === x.k)?.cover);
    if (cover) {
      tile.classList.add('covered');
      tile.style.backgroundImage = 'linear-gradient(0deg,#06101ce6,transparent 65%),url("' + cover + '")';
    }
    rail.append(tile);
    return tile;
  });
  function activate() {
    const x = items[state.index];
    cue('confirm');
    return x.product ? detail(x.product,go) : go(x.k);
  }
  function position() {
    const active = tiles[state.index];
    const {anchor,offset} = carouselOffset(mask.clientWidth, active.offsetWidth, active.offsetLeft);
    title.style.left = anchor + 'px';
    summary.style.paddingLeft = anchor + 'px';
    rail.style.transform = 'translate3d(' + offset + 'px,0,0)';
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
    title.textContent = x.title;
    summary.replaceChildren(el('span',{}, x.product ? (x.product.about || '') : (info[x.k] || '')),btn(tr('open'),activate,{class:'railOpen'}));
    position();
    if(focus) tiles[i].focus({preventScroll:true});
  }
  select(state.index);
  state.move = dir => {
    const next = Math.max(0,Math.min(items.length-1,state.index+dir));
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
function welcome(main) {
  const start = btn(el('img',{src:$('#brandLogo').src,alt:brand()}),()=>{
    cue('confirm');
    go('profiles');
  },{class:'continueOrb',ariaLabel:'Davom etish'});
  main.append(el('section',{class:'entryScreen'},
    el('p',{class:'entryPrompt'},'Davom etish uchun SysOne tugmasini bosing'),
    start,
    el('span',{class:'entryHint'},'Enter / A')
  ));
  start.focus({preventScroll:true});
}
function profiles(main) {
  const p = state.me?.profile;
  const choices = p ? [[p.name,'profile',()=>go('home')],['Hisobni boshqarish','settings',()=>go('settings')]]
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
export async function go(name, params = {}) {
  if (retired.has(name)) name = 'home';
  if (homeRoutes.has(name) && state.route !== name) state.index = 0;
  if (!homeRoutes.has(name)) showWallpaper();
  close();
  const load = ++state.sequence;
  state.route = name;
  state.move = null;
  state.resize = null;
  shell(name);
  const main = $('#page');
  main.className =
    homeRoutes.has(name) ? 'home consoleHome' : ['welcome','profiles'].includes(name) ? 'welcomePage' : '';
  main.replaceChildren();
  main.scrollTop = 0;
  if (homeRoutes.has(name)) {
    requestInventory();
    home(main, name);
    return;
  }
  if (name === 'welcome') {
    welcome(main);
    return;
  }
  if (name === 'profiles') { profiles(main); return; }
  const custom = state.edition?.pages.find((x) => x.id === name);
  const title =
    custom?.title || getNav().find((n) => n.key === name)?.label || label(name);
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
  main.append(head);
  const loading = el('p', { role: 'status', class: 'muted' }, 'Yuklanmoqda…');
  main.append(loading);
  try {
    let node;
    if (custom) {
      node = list(
        ...custom.blocks.map((b) =>
          b.type === 'image'
            ? el('img', { src: asset(b.value), alt: custom.title })
            : el(b.type === 'heading' ? 'h2' : 'p', {}, b.value),
        ),
      );
    } else
      node =
        name === 'owner' ? await owner(go) : await screen(name, go, params);
    if (load !== state.sequence) return;
    loading.remove();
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
  }
}
$('#homeBrand').onclick = () => go('home');
$('#sheetClose').onclick = close;
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if ($('#sheet').open) close();
    else center();
    return;
  }
  if ($('#sheet').open || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName))
    return;
  if (state.move && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
    e.preventDefault();
    state.move(e.key === 'ArrowLeft' ? -1 : 1);
  }
  if (e.key === 'Escape' && state.route === 'profiles') go('welcome');
  else if (e.key === 'Escape' && state.route !== 'home' && state.route !== 'welcome') go('home');
});
window.addEventListener('resize', () => state.resize?.());
let wheelTotal = 0, wheelTime = 0, wheelStep = -Infinity, wheelRoute = '';
$('#page').addEventListener('wheel', e => {
  if (!homeRoutes.has(state.route) || !state.move || $('#sheet').open ||
      document.querySelector('#productRuntime') || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
  const delta = wheelPixels(e.deltaX,e.deltaY,e.deltaMode,$('#page').clientHeight);
  if (!delta) return;
  e.preventDefault();
  const now = performance.now();
  if (wheelRoute !== state.route || now-wheelTime > 180 || Math.sign(delta) !== Math.sign(wheelTotal)) wheelTotal = 0;
  wheelRoute = state.route;
  wheelTime = now;
  wheelTotal += delta;
  if (Math.abs(wheelTotal) >= 32 && now-wheelStep >= 100) {
    state.move(Math.sign(wheelTotal));
    wheelTotal = 0;
    wheelStep = now;
  }
},{passive:false});

window.chrome?.webview?.addEventListener('message', (e) => {
  const d = e.data;
  if (d?.kind === 'installed-inventory') {
    if (d.request !== String(inventoryRequest) || d.account !== state.me?.profile?.id || !Array.isArray(d.ids)) return;
    const ids = [...new Set(d.ids.filter(x=>typeof x==='string'))].sort();
    const changed = inventory.account !== d.account || JSON.stringify(inventory.ids) !== JSON.stringify(ids);
    inventory = {account:d.account, ids};
    if (changed && homeRoutes.has(state.route)) {
      const main = $('#page');
      state.move = state.resize = null;
      main.replaceChildren();
      home(main,state.route);
    }
    return;
  }
  if (d?.kind === 'product-result') {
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
      const inSheet = $('#sheet').open;
      if (i < 2) {
        if (state.move && !inSheet) state.move(i ? 1 : -1);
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
          homeRoutes.has(state.route) && state.move &&
          !document.activeElement?.classList.contains('tile')
        )
          $('.tile.active')?.click();
        else document.activeElement?.click();
      } else if (i === 3) {
        if (inSheet) close();
        else if (state.route === 'profiles') go('welcome');
        else if (state.route !== 'welcome') go('home');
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
startScene($('#particles'));
await boot(async () => {
  await Promise.all([
    loadDesign(),
    refresh().catch(() => {
      state.online = false;
      state.me = null;
    }),
  ]);
updateNativeIcon();
if (!state.online) {
  shell('welcome');
  $('#page').append(
    list(
      empty(
        'Platformaga ulanib bo‘lmadi',
        'Internet yoki mahalliy server ulanishini tekshiring.',
      ),
      btn('Qayta ulanish', () => location.reload()),
    ),
  );
} else await go('welcome');
});

if ('serviceWorker' in navigator)
  navigator.serviceWorker.register('./sw.js').catch(() => {});
let noticeUser = null,
  latestNotification = null;
async function pollActivity() {
  const user = state.me?.profile?.id;
  if (
    !user ||
    document.hidden ||
    !state.online ||
    document.querySelector('#productRuntime')
  )
    return;
  try {
    const n = (await api('notifications')).items[0];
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
  } catch {}
}
setInterval(pollActivity, 15000);
window.addEventListener('online', () => {
  if (!state.online) location.reload();
});
