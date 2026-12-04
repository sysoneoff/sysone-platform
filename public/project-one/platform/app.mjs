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
        .filter((n) => n.visible && !retired.has(n.id))
        .map((n) => ({ key: n.id, label: n.label, icon: n.icon }))
    : ['home', 'store', 'library', 'apps', 'games'].map((key) => ({ key }));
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
      { ariaLabel: 'Profil' },
    ),
    el('time', { class: 'clock' }),
  );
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
  nav.hidden =
    name === 'welcome' ||
    name === 'signin' ||
    (name === 'home' && state.edition?.layout.hidden.includes('navigation'));
  document.querySelector('header').hidden =
    name === 'home' && state.edition?.layout.header === false;
  $('#footer').hidden =
    name === 'home' && state.edition?.layout.footer === false;
  $('#footer').replaceChildren(
    el(
      'span',
      { class: 'hint' },
      el('kbd', {}, '← →'),
      ' Tanlash　',
      el('kbd', {}, 'Enter'),
      ' Ochish',
    ),
    btn([el('kbd', {}, 'Ctrl K'), ' ' + tr('center')], center),
  );
}
function home(main) {
  const system = (state.edition?.experience?.tiles || ['store', 'library', 'support']).filter((k) => !retired.has(k));
  if (!system.length) system.push('store');
  const items = [
    ...state.lib.map((p) => ({
      k: p.product,
      title: p.name,
      icon: p.kind === 'GAME' ? 'games' : 'apps',
      product: p,
    })),
    ...system.map((k) => ({ k, title: label(k), icon: routeIcon[k] })),
  ];
  state.index = Math.max(0, Math.min(state.index, items.length - 1));
  const rail = el('div', {
      class: 'rail',
      role: 'group',
      ariaLabel: 'Karusel',
    }),
    hero = el('section', { class: 'hero', 'aria-live': 'polite' });
  const tiles = items.map((x, i) => {
    const n = btn(
      [glyph(x.icon), el('span', {}, x.title)],
      () => (i === state.index ? activate() : select(i, true)),
      { class: 'tile', ariaLabel: x.title },
    );
    n.dataset.tone = String(i % 4);
    const cover = x.product && asset(state.edition?.products.find((p) => p.id === x.k)?.cover);
    if (cover) {
      n.classList.add('covered');
      n.style.backgroundImage = 'linear-gradient(0deg,#06101cd9,transparent 72%),url("' + cover + '")';
    }
    rail.append(n);
    return n;
  });
  const mask = el('div', { class: 'rail-mask' }, rail),
    facts = el('div', { class: 'homeFacts' }),
    layout = state.edition?.layout;
  main.append(mask, hero, facts);
  if (state.me?.profile && layout?.meta !== false) {
    for (const [count, title, route] of [
      [state.lib.length, 'Kutubxona', 'library'],
      [state.facts?.unread, 'O‘qilmagan', 'notifications'],
      [state.facts?.balance, 'SB', 'wallet'],
    ])
      if (count > 0)
        facts.append(btn(String(count) + ' ' + title, () => go(route)));
  }
  for (const [key, node] of [
    ['rail', mask],
    ['hero', hero],
    ['facts', facts],
  ]) {
    node.hidden = !!layout?.hidden.includes(key);
    node.style.order = String(layout?.blocks.indexOf(key) ?? 0);
  }
  if (layout?.tiles === 'wide') main.classList.add('wideTiles');
  function activate() {
    const x = items[state.index];
    cue('confirm');
    return x.product ? detail(x.product, go) : go(x.k);
  }
  function select(i, focus = false) {
    state.index = i;
    const x = items[i];
    tiles.forEach((t, j) => {
      t.classList.toggle('active', j === i);
      t.tabIndex = j === i ? 0 : -1;
      t.setAttribute('aria-pressed', j === i ? 'true' : 'false');
    });
    const dx = tiles[i].offsetLeft - tiles[0].offsetLeft;
    rail.style.transform = 'translateX(-' + dx + 'px)';
    hero.replaceChildren(
      el(
        'span',
        { class: 'eyebrow' },
        x.product ? brand() : meta[x.k] || brand(),
      ),
      el('h1', {}, x.title),
      el('p', {}, x.product?.about || info[x.k] || ''),
      btn([glyph('arrow'), state.edition?.copy?.open || tr('open')], activate, {
        class: 'primary',
      }),
    );
    const product = x.product && state.edition?.products.find((v) => v.id === x.k);
    showWallpaper(state.edition?.layout.wallMode === 'product' ? product?.wallpaper || '' : '');
    if (focus) tiles[i].focus({ preventScroll: true });
  }
  select(state.index);
  state.move = (dir) => {
    select(Math.max(0, Math.min(items.length - 1, state.index + dir)), true);
    cue('focus');
  };
  state.resize = () => select(state.index);
}
function welcome(main) {
  main.append(
    el(
      'section',
      { class: 'welcome' },
      el('img', { class: 'mark', src: $('#brandLogo').src, alt: '' }),
      el(
        'span',
        { class: 'eyebrow' },
        state.edition?.brand.line || 'Project One',
      ),
      el('h1', {}, tr('welcome')),
      el(
        'p',
        {},
        'Kutubxona va Bucks hisobingizga SysOne ID orqali kiring.',
      ),
      el(
        'div',
        { class: 'actions' },
        btn([glyph('profile'), el('span', {}, tr('signin'))], () => go('signin'), { class: 'profileChoice primary' }),
        btn([glyph('home'), el('span', {}, 'Mehmon sifatida kirish')], () => go('home'), { class: 'profileChoice' }),
      ),
    ),
  );
}
export async function go(name, params = {}) {
  if (retired.has(name)) name = 'home';
  if (name !== 'home') showWallpaper();
  close();
  const load = ++state.sequence;
  state.route = name;
  state.move = null;
  state.resize = null;
  shell(name);
  const main = $('#page');
  main.className =
    name === 'home' ? 'home' : name === 'welcome' ? 'welcomePage' : '';
  main.replaceChildren();
  main.scrollTop = 0;
  if (name === 'home') {
    home(main);
    return;
  }
  if (name === 'welcome') {
    welcome(main);
    return;
  }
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
    } else if (['apps', 'games'].includes(name)) {
      const items = (await api('catalog')).items.filter(
        (x) => x.kind === (name === 'games' ? 'GAME' : 'SOFTWARE'),
      );
      node = items.length
        ? list(...items.map((x) => btn(x.name, () => detail(x, go))))
        : empty('Nashrlar yo‘q');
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
  if (e.key === 'Escape' && state.route !== 'home') go('home');
});
window.addEventListener('resize', () => state.resize?.());
window.chrome?.webview?.addEventListener('message', (e) => {
  const d = e.data;
  if (d?.kind === 'product-result') {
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
          state.move &&
          !document.activeElement?.classList.contains('tile')
        )
          $('.tile.active')?.click();
        else document.activeElement?.click();
      } else if (i === 3) {
        if (inSheet) close();
        else go('home');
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
} else await go(state.me?.profile ? 'home' : 'welcome');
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
