import { DEFAULT, clone, assetUrl, validate } from './model.mjs';
import { iconMarkup } from './icons.mjs';
import * as db from './persistence.mjs';
import { makeStudio } from './studio.mjs';

const $ = (s) => document.querySelector(s);
const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const attr = esc;
const cssUrl = (u) => 'url("' + u.replace(/["\\\n\r]/g, '') + '")';
const state = {
  design: clone(DEFAULT),
  revision: 0,
  owner: db.standalone && !globalThis.SYSONE_RELEASE,
  serverProfile: null,
  route: 'home',
  selected: 'million',
  layer: '',
  filter: 'all',
  q: '',
  editing: false,
  offline: false,
};
let profileBag;
try {
  profileBag = JSON.parse(localStorage.getItem('sysone.one.profiles'));
} catch {}
if (!profileBag?.items?.length)
  profileBag = {
    active: 'local',
    items: [{ id: 'local', name: '', favorites: [], reduce: false, mute: false }],
  };
const profile = () =>
  profileBag.items.find((p) => p.id === profileBag.active) || profileBag.items[0];
const saveProfiles = () => {
  try {
    localStorage.setItem('sysone.one.profiles', JSON.stringify(profileBag));
  } catch {
    toast('Profil bu seans davomida saqlanadi.');
  }
};
const design = () => state.design;
const getName = () => state.serverProfile?.name || profile().name || design().copy.guest;
const all = () => design().products.filter((p) => p.visible);
const chosen = () => all().find((p) => p.id === state.selected) || all()[0];
const icon = (n) =>
  design().icons[n]
    ? '<img alt="" class="custom-ico" src="' + attr(assetUrl(design().icons[n])) + '">'
    : iconMarkup(n);
const btn = (key, label, glyph, cls = '') =>
  '<button type="button" class="button ' +
  cls +
  '" data-act="' +
  attr(key) +
  '">' +
  (glyph ? icon(glyph) : '') +
  '<span>' +
  esc(label) +
  '</span></button>';
const iconBtn = (act, label, n) =>
  '<button class="icon-btn" data-act="' +
  act +
  '" aria-label="' +
  attr(label) +
  '" title="' +
  attr(label) +
  '">' +
  icon(n) +
  '</button>';
const navLabel = (id) =>
  design().nav.find((n) => n.id === id)?.label ||
  design().pages.find((p) => p.id === id)?.title ||
  id;
let toastTimer;
function toast(s) {
  $('#toast').textContent = s;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($('#toast').textContent = ''), 3600);
}
function updateClock() {
  const c = $('.clock');
  if (c)
    c.textContent = new Intl.DateTimeFormat('uz-UZ', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date());
}
let lastHostIcon = '';
async function updateNativeIcon(url) {
  if (!window.chrome?.webview || url === lastHostIcon) return;
  lastHostIcon = url;
  try {
    const im = new Image();
    im.src = url;
    await im.decode();
    if (lastHostIcon !== url) return;
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const scale = 64 / Math.max(im.naturalWidth, im.naturalHeight);
    const w = im.naturalWidth * scale,
      h = im.naturalHeight * scale;
    c.getContext('2d').drawImage(im, (64 - w) / 2, (64 - h) / 2, w, h);
    window.chrome.webview.postMessage({ kind: 'brand-icon', png: c.toDataURL('image/png') });
  } catch {}
}
function applyTheme() {
  const d = design(),
    t = d.theme,
    root = document.documentElement;
  for (const k of ['canvas', 'surface', 'ink', 'muted', 'accent', 'focus'])
    root.style.setProperty('--' + k, t[k]);
  root.style.setProperty('--shade', t.shade / 100);
  root.style.setProperty('--ui', t.scale / 100);
  root.style.setProperty('--radius', t.radius + 'px');
  root.style.setProperty('--speed', t.motion + 'ms');
  root.style.setProperty(
    '--font',
    {
      system: 'system-ui,"Segoe UI",sans-serif',
      humanist: '"Trebuchet MS",Candara,sans-serif',
      mono: 'ui-monospace,Consolas,monospace',
    }[t.font],
  );
  root.style.setProperty(
    '--display',
    {
      wide: '"Arial Black",Arial,sans-serif',
      condensed: '"Arial Narrow","Liberation Sans Narrow",Impact,sans-serif',
      serif: 'Georgia,"Times New Roman",serif',
    }[t.titleFont],
  );
  $('#shell').dataset.density = d.layout.density;
  $('#shell').dataset.tiles = d.layout.tiles;
  $('#shell').dataset.align = d.layout.align;
  $('#app-icon').href = assetUrl(d.brand.icon);
  updateNativeIcon($('#app-icon').href);
  document.title = d.brand.name + ' · ' + d.brand.line;
  document.querySelector('meta[name=theme-color]').content = t.canvas;
  document.body.classList.toggle('reduced', profile().reduce || t.motion === 0);
}
function decorateWall(p) {
  const d = design(),
    w = $('#wall'),
    l = d.layout;
  const fixed = l.wallMode === 'fixed';
  const wall = fixed ? l.wallpaper : l.wallMode === 'product' ? p.wallpaper : '';
  w.classList.toggle('abstract', !wall);
  if (wall) {
    w.style.backgroundImage = cssUrl(assetUrl(wall));
    return;
  }
  w.style.backgroundImage =
    l.wallMode === 'plain'
      ? 'none'
      : 'radial-gradient(ellipse at 77% 40%, ' +
        p.accent +
        '75,transparent 54%),repeating-radial-gradient(ellipse at 110% 130%, transparent 0 7.4%, ' +
        p.accent +
        '30 7.5% 7.7%, transparent 7.8% 10%),linear-gradient(125deg,var(--canvas) 26%, var(--surface) 78%)';
}
function nav() {
  return (
    '<nav class="nav" aria-label="Asosiy navigatsiya">' +
    design()
      .nav.filter((n) => n.visible)
      .map(
        (n) =>
          '<button class="navtab ' +
          (state.route === n.id ? 'active' : '') +
          '" data-route="' +
          n.id +
          '" ' +
          (state.route === n.id ? 'aria-current="page"' : '') +
          '>' +
          icon(n.icon) +
          esc(n.label) +
          '</button>',
      )
      .join('') +
    '</nav>'
  );
}
const platforms = { pc: 'PC', browser: 'Browser', mobile: 'Mobile' };
function badges(p) {
  return p.platforms
    .map((x) => icon(x) + '<span>' + platforms[x] + '</span>')
    .join('<i class="sep"></i>');
}
function rail() {
  return (
    '<div class="rail-wrap"><div class="rail" role="group" aria-label="' +
    attr(design().copy.products) +
    '">' +
    all()
      .map((p) => {
        const is = p.id === chosen().id,
          label = badges(p) || esc(p.release || p.availability);
        return (
          '<button class="tile ' +
          (is ? 'active' : '') +
          '" data-select="' +
          p.id +
          '" aria-label="' +
          attr(p.name) +
          '" aria-pressed="' +
          is +
          '" style="--artTint:' +
          p.accent +
          '"><span class="cover"><img alt="" draggable="false" src="' +
          attr(assetUrl(p.cover)) +
          '">' +
          (p.id === 'million' ||
          !['asset:mizon', 'asset:nizom', 'asset:bilim', 'asset:testlab'].includes(p.cover)
            ? '<span class="cover-letter">' + esc(p.name) + '</span>'
            : '') +
          '</span>' +
          (design().layout.meta ? '<span class="cover-label">' + label + '</span>' : '') +
          '</button>'
        );
      })
      .join('') +
    '</div></div>'
  );
}
function facts(p) {
  const c = design().copy,
    values = [
      [c.category, p.category],
      [
        p.people ? c.players : c.platform,
        p.people || p.platforms.map((a) => platforms[a]).join(' / ') || p.release,
      ],
      [c.availability, p.availability],
    ];
  return (
    '<div class="feature-meta">' +
    values
      .filter((x) => x[1])
      .map(
        (x) =>
          '<div class="meta-single"><small>' +
          esc(x[0]) +
          '</small><strong>' +
          esc(x[1]) +
          '</strong></div>',
      )
      .join('') +
    '</div>'
  );
}
function hero(p) {
  const c = design().copy,
    fav = profile().favorites.includes(p.id),
    text = p.name === 'MILLION PIECES' ? '<span>MILLION</span><span>PIECES</span>' : esc(p.name);
  return (
    '<article class="hero"><div class="hero-tag"><i class="signal"></i>' +
    esc(p.eyebrow) +
    '</div><h1>' +
    text +
    '</h1><p class="hero-desc">' +
    esc(p.description) +
    '</p><div class="actions">' +
    design()
      .layout.actions.map((key, i) => {
        const a = {
          details: [c.details, 'diagonal'],
          favorite: [fav ? c.saved : c.favorite, 'heart'],
          search: [c.search, 'search'],
          library: [navLabel('library'), 'library'],
          center: [c.center, 'stack'],
        }[key];
        return btn(
          key,
          a[0],
          a[1],
          i === 0 ? 'primary' : key === 'favorite' && fav ? 'picked' : '',
        );
      })
      .join('') +
    '</div></article>'
  );
}
function productRows(items) {
  return (
    '<div class="list">' +
    items
      .map(
        (p) =>
          '<button class="product-row" data-details="' +
          p.id +
          '"><img alt="" src="' +
          attr(assetUrl(p.cover)) +
          '"><span><b>' +
          esc(p.name) +
          '</b><small>' +
          esc(p.category) +
          '</small></span><span class="row-end"><small>' +
          esc(p.availability) +
          '</small>' +
          icon('right') +
          '</span></button>',
      )
      .join('') +
    '</div>'
  );
}
function routeBody() {
  const d = design(),
    c = d.copy,
    page = d.pages.find((p) => p.id === state.route);
  if (page)
    return (
      '<section class="section-page custom-page"><h1>' +
      esc(page.title) +
      '</h1>' +
      page.blocks
        .map((b) =>
          b.type === 'heading'
            ? '<h2>' + esc(b.value) + '</h2>'
            : b.type === 'text'
              ? '<p>' + esc(b.value) + '</p>'
              : b.type === 'image'
                ? '<img alt="' + attr(b.label) + '" src="' + attr(assetUrl(b.value)) + '">'
                : '<button class="button" data-route="' +
                  attr(b.value) +
                  '">' +
                  esc(b.label || navLabel(b.value)) +
                  icon('arrow') +
                  '</button>',
        )
        .join('') +
      '</section>'
    );
  let items = all();
  if (state.route === 'library') items = items.filter((p) => profile().favorites.includes(p.id));
  if (state.route === 'games' || state.route === 'apps')
    items = items.filter((p) => p.kind === (state.route === 'games' ? 'game' : 'app'));
  return (
    '<section class="section-page"><div class="sub-head"><div><p class="eyebrow">' +
    esc(state.route === 'library' ? c.collection : c.catalog) +
    '</p><h1>' +
    esc(navLabel(state.route)) +
    '</h1></div><span class="count">' +
    String(items.length).padStart(2, '0') +
    ' / ' +
    String(all().length).padStart(2, '0') +
    '</span></div>' +
    (items.length
      ? productRows(items)
      : '<div class="empty"><strong>' +
        esc(state.route === 'library' ? c.emptyLibrary : c.nothing) +
        '</strong><p class="hint">' +
        esc(state.route === 'library' ? c.emptyHint : '') +
        '</p></div>') +
    '</section>'
  );
}
function render(opts = {}) {
  const d = design(),
    c = d.copy,
    p = chosen();
  if (!p) return;
  state.selected = p.id;
  if (
    !d.nav.some((n) => n.id === state.route && n.visible) &&
    !d.pages.some((pg) => pg.id === state.route) &&
    !['store', 'library', 'apps', 'games'].includes(state.route)
  )
    state.route = 'home';
  const before = $('.rail')?.scrollLeft || 0;
  applyTheme();
  decorateWall(p);
  const wordImage =
    d.brand.wordmark &&
    (d.brand.wordmark !== 'asset:wordmark' || d.brand.name.toUpperCase() === 'SYSONE');
  const mast = $('#mast');
  mast.hidden = !d.layout.header;
  mast.innerHTML =
    '<div class="identity"><button class="brand" data-route="home" aria-label="' +
    attr(d.brand.name) +
    '"><img class="brand-symbol" alt="" src="' +
    attr(assetUrl(d.brand.logo)) +
    '"><span class="wordmark">' +
    (wordImage
      ? '<img class="brand-word" alt="" src="' +
        attr(assetUrl(d.brand.wordmark)) +
        '"><span class="visually-hidden">' +
        esc(d.brand.name) +
        '</span>'
      : esc(d.brand.name)) +
    '</span></button>' +
    (d.brand.line ? '<span class="brandline">' + esc(d.brand.line) + '</span>' : '') +
    '</div><div class="sys-tools">' +
    iconBtn('search', c.search, 'search') +
    iconBtn('center', c.center, 'stack') +
    (state.owner ? iconBtn('studio', c.studio, 'studio') : '') +
    '<button class="header-user" data-act="profile" aria-label="' +
    attr(c.profile) +
    '"><span class="avatar">' +
    esc(getName().slice(0, 1).toLocaleUpperCase()) +
    '</span><span class="who">' +
    esc(getName()) +
    '</span></button><time class="clock"></time></div>';
  updateClock();
  if (state.route === 'home') {
    const blocks = { navigation: nav, rail, hero: () => hero(p), facts: () => facts(p) };
    $('#main').innerHTML = d.layout.blocks
      .filter((x) => !d.layout.hidden.includes(x))
      .map((k) => blocks[k]())
      .join('');
  } else $('#main').innerHTML = nav() + routeBody();
  const foot = $('#foot');
  foot.hidden = !d.layout.footer;
  const ix = all().findIndex((v) => v.id === p.id) + 1,
    n = all().length;
  const pager =
    state.route === 'home'
      ? '<div class="pager" aria-label="' +
        attr(c.position) +
        '"><button aria-label="Oldingi mahsulot" class="circle-btn" data-act="prev">' +
        icon('left') +
        '</button><span>' +
        String(ix).padStart(2, '0') +
        ' / ' +
        String(n).padStart(2, '0') +
        '</span><span class="mini-rule"><i style="--progress:' +
        (ix / n) * 100 +
        '%"></i></span><button aria-label="Keyingi mahsulot" class="circle-btn" data-act="next">' +
        icon('right') +
        '</button></div>'
      : '';
  foot.innerHTML =
    '<div class="foot-keys"><span class="keyset"><kbd>←</kbd><kbd>→</kbd>' +
    esc(c.select) +
    '</span><span class="keyset"><kbd>Enter</kbd>' +
    esc(c.open) +
    '</span><button class="center-link" data-act="center"><kbd>C</kbd>' +
    esc(c.center) +
    '</button></div>' +
    pager;
  if ($('.rail')) {
    $('.rail').scrollLeft = before;
    if (opts.reveal)
      $('.tile.active')?.scrollIntoView({
        block: 'nearest',
        inline: 'nearest',
        behavior: 'instant',
      });
  }
}
let edition = clone(DEFAULT),
  studio,
  restoreFocus = null,
  game = null,
  resumeGame = false;
function closeLayer() {
  state.layer = '';
  $('#layer').innerHTML = '';
  document.body.classList.remove('has-layer');
  $('#shell').inert = false;
  if (!state.editing && restoreFocus?.isConnected) restoreFocus.focus({ preventScroll: true });
  restoreFocus = null;
}
function go(id) {
  closeLayer();
  state.route = id;
  render({ reveal: true });
  $('#main h1')?.setAttribute('tabindex', '-1');
}
function select(id, focus = false) {
  if (!all().some((p) => p.id === id)) return;
  state.selected = id;
  render({ reveal: true });
  if (focus) $('.tile.active')?.focus({ preventScroll: true });
}
function next(dir) {
  const list = all(),
    i = list.findIndex((p) => p.id === state.selected);
  select(list[(i + dir + list.length) % list.length].id);
}
function favorite() {
  const id = chosen().id,
    arr = profile().favorites;
  if (arr.includes(id)) profile().favorites = arr.filter((v) => v !== id);
  else arr.push(id);
  saveProfiles();
  render();
  if (state.layer === 'details') openLayer('details');
}
function heading(label, eyebrow = '') {
  return (
    '<div class="sheet-head"><div>' +
    (eyebrow ? '<p class="eyebrow">' + esc(eyebrow) + '</p>' : '') +
    '<h2 id="layer-title">' +
    esc(label) +
    '</h2></div>' +
    iconBtn('close', design().copy.close, 'close') +
    '</div>'
  );
}
function searchResults() {
  const q = state.q.trim().toLocaleLowerCase();
  const found = all().filter((p) =>
    (p.name + ' ' + p.category + ' ' + p.description).toLocaleLowerCase().includes(q),
  );
  return found.length
    ? productRows(found)
    : '<p class="hint">' + esc(design().copy.nothing) + '</p>';
}
function boardMarkup() {
  return (
    '<div class="board" aria-label="Mozaika">' +
    game.pieces
      .map(
        (n, k) =>
          '<button data-piece="' +
          k +
          '" class="piece ' +
          (game.sel === k ? 'selected' : '') +
          '" aria-label="Bo‘lak ' +
          (n + 1) +
          '" style="background-image:' +
          attr(cssUrl(assetUrl(chosen().cover))) +
          ';background-position:' +
          (n % 3) * 50 +
          '% ' +
          Math.floor(n / 3) * 50 +
          '%"><span>' +
          (n + 1) +
          '</span></button>',
      )
      .join('') +
    '</div><p class="hint" aria-live="polite">' +
    (game.pieces.every((n, i) => n === i)
      ? 'Mozaika yig‘ildi.'
      : 'Ikki bo‘lakni tanlab, o‘rnini almashtiring.') +
    ' · ' +
    game.moves +
    ' yurish</p>' +
    btn('restart', 'Qayta aralashtirish', 'history')
  );
}
function gameStart() {
  const a = Array.from({ length: 9 }, (_, i) => i);
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  if (a.every((n, i) => n === i)) [a[0], a[1]] = [a[1], a[0]];
  game = { pieces: a, sel: null, moves: 0 };
  openLayer('game');
}
function openLayer(id) {
  if (id === 'center') resumeGame = state.layer === 'game';
  if (!state.layer) restoreFocus = document.activeElement;
  const d = design(),
    c = d.copy,
    p = chosen();
  state.layer = id;
  let html = '';
  if (id === 'details')
    html =
      heading(p.name, p.eyebrow) +
      '<p class="description">' +
      esc(p.description) +
      '</p>' +
      facts(p) +
      (p.release ? '<p class="hint">' + esc(p.release) + '</p>' : '') +
      '<div class="actions">' +
      (p.id === 'million' ? btn('game', 'Mozaika eskizini sinash', 'play', 'primary') : '') +
      btn('favorite', profile().favorites.includes(p.id) ? c.saved : c.favorite, 'heart') +
      '</div>';
  if (id === 'search')
    html =
      heading(c.search) +
      '<input type="search" id="search-field" aria-label="' +
      attr(c.search) +
      '" placeholder="Mahsulot nomi…" value="' +
      attr(state.q) +
      '"><div class="search-results">' +
      searchResults() +
      '</div>';
  if (id === 'center') {
    const choices = {
      search: [c.search, 'search'],
      library: [navLabel('library'), 'library'],
      preferences: [c.personal, 'settings'],
      intro: [c.replay, 'play'],
    };
    const shorts = [...d.layout.shortcuts, ...(state.owner ? ['studio'] : []), 'home'];
    if (resumeGame) {
      shorts.unshift('resume-game');
      choices['resume-game'] = ['Mozaikaga qaytish', 'play'];
    }
    choices.studio = [c.studio, 'studio'];
    choices.home = [navLabel('home'), 'home'];
    if (window.chrome?.webview) {
      shorts.push('window-mode', 'close-window');
      choices['window-mode'] = ['Oyna rejimi', 'system'];
      choices['close-window'] = ['Launcherdan chiqish', 'exit'];
    }
    html =
      heading(c.center, d.brand.name) +
      '<div class="controls-list">' +
      shorts
        .map(
          (q) =>
            '<button class="control-item" data-act="' +
            q +
            '">' +
            icon(choices[q][1]) +
            esc(choices[q][0]) +
            '</button>',
        )
        .join('') +
      '</div>';
  }
  if (id === 'preferences')
    html =
      heading(c.personal) +
      '<label><input type="checkbox" id="pref-motion" ' +
      (profile().reduce ? 'checked' : '') +
      '>' +
      esc(c.motion) +
      '</label><label><input type="checkbox" id="pref-sound" ' +
      (profile().mute ? 'checked' : '') +
      '>Intro ovozini o‘chirish</label>' +
      btn('intro', c.replay, 'play');
  if (id === 'profile')
    html =
      heading(getName(), state.serverProfile ? 'SYSONE ID' : c.local) +
      (state.serverProfile
        ? '<p class="hint">SysOne hisobingiz ulangan.</p>'
        : '<div class="profile-list">' +
          profileBag.items
            .filter((p) => !p.id.startsWith('account-'))
            .map(
              (p) =>
                '<button class="product-row" data-switch="' +
                attr(p.id) +
                '">' +
                icon('profile') +
                esc(p.name || c.guest) +
                (p.id === profileBag.active ? icon('check') : '') +
                '</button>',
            )
            .join('') +
          '</div><form id="add-prof"><label>Yangi mahalliy profil <input required class="field small-input" name="name" maxlength="30" autocomplete="off"></label><button class="button">' +
          icon('plus') +
          'Profil qo‘shish</button></form>');
  if (id === 'game')
    html = heading('Mozaika eskizi', p.name) + '<div id="gameboard">' + boardMarkup() + '</div>';
  $('#layer').innerHTML =
    '<div class="scrim"><section role="dialog" aria-modal="true" aria-labelledby="layer-title" class="sheet ' +
    (id === 'center' ? 'center-sheet' : '') +
    '">' +
    html +
    '</section></div>';
  document.body.classList.add('has-layer');
  $('#shell').inert = true;
  (id === 'search' ? $('#search-field') : $('.sheet button'))?.focus({ preventScroll: true });
}
let bootTimer, bootReturn, bootSound;
function closeBoot() {
  clearTimeout(bootTimer);
  const b = $('#boot');
  b.querySelector('video')?.pause();
  if (bootSound) {
    bootSound.pause();
    bootSound = null;
  }
  b.hidden = true;
  b.innerHTML = '';
  $('#shell').inert = !!state.layer;
  if (bootReturn?.isConnected) bootReturn.focus({ preventScroll: true });
  bootReturn = null;
}
function boot(manual = false) {
  const d = design(),
    b = d.boot,
    c = d.copy;
  if (b.mode === 'off') {
    if (manual) toast('Bu dizaynda intro o‘chirilgan.');
    return;
  }
  if (
    !manual &&
    (profile().reduce ||
      matchMedia('(prefers-reduced-motion: reduce)').matches ||
      b.frequency === 'manual')
  )
    return;
  try {
    if (!manual && b.frequency === 'session' && sessionStorage.getItem('sysone.booted')) return;
    sessionStorage.setItem('sysone.booted', '1');
  } catch {}
  const el = $('#boot'),
    playSound = b.sound && !profile().mute;
  bootReturn = document.activeElement;
  el.hidden = false;
  $('#shell').inert = true;
  const symbolic = b.mode === 'symbol';
  const url = symbolic ? '' : assetUrl(b.mode === 'custom' ? b.video : 'asset:' + b.mode);
  el.innerHTML =
    (symbolic
      ? '<div class="boot-brand"><img alt="" src="' +
        attr(assetUrl(d.brand.logo)) +
        '"><strong>' +
        esc(d.brand.name) +
        '</strong></div>'
      : '<video class="boot-video" playsinline preload="auto"></video>') +
    '<span class="boot-status"></span><div class="boot-tools"><button class="button" id="boot-audio">' +
    icon('sound') +
    esc(c.audio) +
    '</button><button class="button" id="boot-skip">' +
    esc(c.skip) +
    icon('right') +
    '</button></div>';
  $('#boot-skip').onclick = closeBoot;
  $('#boot-skip').focus({ preventScroll: true });
  const vid = el.querySelector('video');
  const status = el.querySelector('.boot-status');
  if (symbolic) {
    if (b.audio) {
      bootSound = new Audio(assetUrl(b.audio));
      bootSound.volume = 0.65;
      if (playSound) bootSound.play().catch(() => {});
    }
    $('#boot-audio').onclick = () => {
      if (bootSound) {
        if (bootSound.paused) bootSound.play().catch(() => {});
        else bootSound.pause();
      }
    };
    bootTimer = setTimeout(closeBoot, 3000);
  } else {
    vid.src = url;
    vid.muted = !playSound;
    vid.onended = closeBoot;
    vid.onerror = () => {
      status.textContent = 'Video ochilmadi.';
      clearTimeout(bootTimer);
      bootTimer = setTimeout(closeBoot, 1400);
    };
    vid.play().catch(() => {
      vid.muted = true;
      vid.play().catch(() => {
        status.textContent = 'Videoni ko‘rish uchun bosing.';
      });
    });
    $('#boot-audio').onclick = () => {
      vid.muted = !vid.muted;
      vid.play().catch(() => {});
      $('#boot-audio').setAttribute('aria-pressed', String(!vid.muted));
    };
    bootTimer = setTimeout(() => {
      if (vid.readyState < 2) {
        status.textContent = 'Intro tayyorlanmadi.';
        setTimeout(() => {
          if (!el.hidden && el.contains(vid)) closeBoot();
        }, 1000);
      }
    }, 6000);
  }
}
function dispatch(act) {
  if (['window-mode', 'close-window'].includes(act) && window.chrome?.webview) {
    window.chrome.webview.postMessage({ kind: act });
    return closeLayer();
  }
  if (act === 'prev' || act === 'next') return next(act === 'prev' ? -1 : 1);
  if (act === 'resume-game' || (act === 'close' && state.layer === 'center' && resumeGame)) {
    resumeGame = false;
    return openLayer('game');
  }
  if (act === 'close') return closeLayer();
  if (act === 'favorite') return favorite();
  if (act === 'home' || act === 'library') return go(act);
  if (act === 'studio') {
    closeLayer();
    return studio.open();
  }
  if (act === 'intro') {
    closeLayer();
    return boot(true);
  }
  if (act === 'game' || act === 'restart') return gameStart();
  if (['details', 'center', 'search', 'profile', 'preferences'].includes(act)) {
    if (act === 'search') state.q = '';
    return openLayer(act);
  }
}
document.addEventListener('click', (e) => {
  if (e.target.closest('#studio,#boot,#edit-return')) return;
  const el = e.target.closest('button');
  if (!el) {
    if (e.target.classList.contains('scrim')) closeLayer();
    return;
  }
  if (el.dataset.act) return dispatch(el.dataset.act);
  if (el.dataset.route) return go(el.dataset.route);
  if (el.dataset.select) return select(el.dataset.select, true);
  if (el.dataset.details) {
    select(el.dataset.details);
    return openLayer('details');
  }
  if (
    el.dataset.switch &&
    !state.serverProfile &&
    !el.dataset.switch.startsWith('account-') &&
    profileBag.items.some((p) => p.id === el.dataset.switch)
  ) {
    profileBag.active = el.dataset.switch;
    saveProfiles();
    closeLayer();
    render();
    return;
  }
  if (el.dataset.piece != null && game) {
    const k = +el.dataset.piece;
    if (game.sel === null) game.sel = k;
    else {
      if (game.sel !== k) {
        [game.pieces[k], game.pieces[game.sel]] = [game.pieces[game.sel], game.pieces[k]];
        game.moves++;
      }
      game.sel = null;
    }
    $('#gameboard').innerHTML = boardMarkup();
    $('#gameboard [data-piece="' + k + '"]')?.focus();
  }
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'search-field') {
    state.q = e.target.value;
    $('.search-results').innerHTML = searchResults();
  }
});
document.addEventListener('change', (e) => {
  if (e.target.id === 'pref-motion' || e.target.id === 'pref-sound') {
    profile()[e.target.id === 'pref-motion' ? 'reduce' : 'mute'] = e.target.checked;
    saveProfiles();
    applyTheme();
  }
});
document.addEventListener('submit', (e) => {
  if (e.target.id === 'add-prof') {
    e.preventDefault();
    const name = new FormData(e.target).get('name').trim().slice(0, 30);
    if (!name) return;
    const id = crypto.randomUUID();
    profileBag.items.push({ id, name, reduce: false, mute: false, favorites: [] });
    profileBag.active = id;
    saveProfiles();
    closeLayer();
    render();
  }
});
function navigateFocus(dir) {
  const root = !$('#boot').hidden
    ? $('#boot')
    : state.layer
      ? $('.sheet')
      : state.editing && !$('#studio').hidden
        ? $('#studio')
        : $('#shell');
  const sels =
    'button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled])';
  const els = [...root.querySelectorAll(sels)].filter(
    (x) => x.getClientRects().length && x.offsetWidth,
  );
  const old = document.activeElement,
    box = old?.getBoundingClientRect();
  if (!box || !els.includes(old)) {
    els[0]?.focus();
    return;
  }
  const cx = (r) => r.x + r.width / 2,
    cy = (r) => r.y + r.height / 2;
  const a = els
    .filter((x) => x !== old)
    .map((x) => {
      const r = x.getBoundingClientRect(),
        dx = cx(r) - cx(box),
        dy = cy(r) - cy(box),
        h = dir === 'left' || dir === 'right',
        along = h ? dx : dy,
        cross = h ? dy : dx,
        sign = dir === 'left' || dir === 'up' ? -1 : 1;
      return { x, forward: along * sign, score: Math.abs(along) + Math.abs(cross) * 3 };
    })
    .filter((x) => x.forward > 3)
    .sort((a, b) => a.score - b.score);
  a[0]?.x.focus();
}
document.addEventListener('keydown', (e) => {
  if (!$('#boot').hidden) {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeBoot();
    }
    return;
  }
  if (state.editing && !$('#studio').hidden) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    if (state.layer) dispatch('close');
    else if (state.editing) studio.show();
    else if (state.route !== 'home') go('home');
    else openLayer('center');
    return;
  }
  if (e.target.matches('input,textarea,select')) return;
  if (e.key === 'Tab' && state.layer) {
    const els = [...$('.sheet').querySelectorAll('button,input,select')];
    if (e.shiftKey && document.activeElement === els[0]) {
      e.preventDefault();
      els.at(-1)?.focus();
    } else if (!e.shiftKey && document.activeElement === els.at(-1)) {
      e.preventDefault();
      els[0]?.focus();
    }
    return;
  }
  if (e.key.toLowerCase() === 'c') {
    e.preventDefault();
    state.layer === 'center' ? dispatch('close') : openLayer('center');
    return;
  }
  if (e.key === '/') {
    e.preventDefault();
    dispatch('search');
    return;
  }
  if (e.key.startsWith('Arrow')) {
    e.preventDefault();
    const d = e.key.slice(5).toLowerCase();
    if (
      !state.layer &&
      state.route === 'home' &&
      ['left', 'right'].includes(d) &&
      (document.activeElement === document.body || document.activeElement.closest('.rail'))
    ) {
      next(d === 'left' ? -1 : 1);
      $('.tile.active')?.focus({ preventScroll: true });
    } else navigateFocus(d);
  }
  if (
    e.key === 'Enter' &&
    (!document.activeElement ||
      document.activeElement === document.body ||
      document.activeElement.closest('.tile')) &&
    !state.layer
  ) {
    e.preventDefault();
    openLayer('details');
  }
});
let gpFrame = 0,
  gpPrev = [],
  gpLast = 0;
function gamepadFrame(now) {
  let pad;
  try {
    pad = Array.from(navigator.getGamepads?.() || []).find(Boolean);
  } catch {}
  if (!pad) {
    gpFrame = 0;
    gpPrev = [];
    return;
  }
  const pressed = (i) => pad.buttons[i]?.pressed;
  const dirs = [
    pressed(14) || pad.axes[0] < -0.6,
    pressed(15) || pad.axes[0] > 0.6,
    pressed(12) || pad.axes[1] < -0.6,
    pressed(13) || pad.axes[1] > 0.6,
  ];
  const buttons = [pressed(0), pressed(1), pressed(9), ...dirs];
  buttons.forEach((v, i) => {
    if (!v || (gpPrev[i] && (i < 3 || now - gpLast < 210))) return;
    if (i === 0) {
      if (
        !state.layer &&
        !state.editing &&
        $('#boot').hidden &&
        (document.activeElement === document.body ||
          document.activeElement?.closest('.tile.active'))
      )
        openLayer('details');
      else document.activeElement?.click();
    } else if (i === 1) {
      if (!$('#boot').hidden) closeBoot();
      else if (state.layer) dispatch('close');
      else if (state.editing) studio.show();
      else go('home');
    } else if (i === 2 && !state.editing && $('#boot').hidden) {
      state.layer === 'center' ? dispatch('close') : openLayer('center');
    } else if (i >= 3) {
      gpLast = now;
      const dir = ['left', 'right', 'up', 'down'][i - 3];
      if (
        !state.editing &&
        !state.layer &&
        state.route === 'home' &&
        $('#boot').hidden &&
        (document.activeElement === document.body || document.activeElement.closest('.tile')) &&
        i < 5
      ) {
        next(i === 3 ? -1 : 1);
        $('.tile.active')?.focus();
      } else navigateFocus(dir);
    }
  });
  gpPrev = buttons;
  gpFrame = requestAnimationFrame(gamepadFrame);
}
function gamepadStart() {
  if (!gpFrame && !document.hidden) gpFrame = requestAnimationFrame(gamepadFrame);
}
window.addEventListener('gamepadconnected', gamepadStart);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    cancelAnimationFrame(gpFrame);
    gpFrame = 0;
  } else gamepadStart();
});
async function sync(initial = false) {
  if (state.editing) return;
  try {
    const r = await db.readEdition();
    if (state.editing) return;
    if(initial && !db.standalone && location.pathname==='/project-one/index.html' && (location.hash!=='#studio'||!r.owner) && !location.hash.startsWith('#owner=')) {
      const active=await fetch('/api/v1/health',{cache:'no-store'}).catch(()=>null);
      if(active?.ok && active.headers.get('content-type')?.includes('application/json')) {location.replace('/project-one/platform/index.html');return;}
    }
    edition = clone(validate(r.design, { inline: db.standalone }));
    state.design = edition;
    state.revision = r.revision;
    state.owner = r.owner === true;
    state.serverProfile = r.profile || null;
    state.offline = false;
    if (r.profile?.id) {
      const id = 'account-' + r.profile.id;
      if (!profileBag.items.some((p) => p.id === id))
        profileBag.items.push({
          id,
          name: r.profile.name || '',
          reduce: false,
          mute: false,
          favorites: [],
        });
      profileBag.active = id;
      saveProfiles();
    } else if (profileBag.active.startsWith('account-')) {
      profileBag.active = 'local';
      saveProfiles();
    }
  } catch {
    if (!db.standalone) {
      const cached = await db.get('cached-edition').catch(() => null);
      if (cached?.design) {
        edition = clone(validate(cached.design));
        state.design = edition;
        state.revision = cached.revision;
      }
      state.owner = false;
      state.offline = true;
      if (initial) toast('Mahalliy dizayn ochildi.');
    }
  }
  render();
  if (initial) {
    if (location.hash === '#studio' && state.owner) {
      await studio.open();
      return;
    }
    boot();
  }
}
studio = makeStudio({
  state,
  esc,
  icon,
  toast,
  render,
  boot: () => boot(true),
  getPublished: () => clone(edition),
  commit: (r, notify = true) => {
    edition = clone(r.design);
    state.revision = r.revision;
    try {
      if (notify) channel?.postMessage('edition');
    } catch {}
  },
  restore: () => {
    state.design = clone(edition);
    render();
  },
  go,
});
const channel =
  typeof BroadcastChannel === 'function' ? new BroadcastChannel('sysone-one-edition') : null;
if (channel)
  channel.onmessage = () => {
    if (!state.editing) sync();
  };
window.addEventListener('focus', () => {
  if (!state.editing && $('#boot').hidden) sync();
});
async function start() {
  const key = /^#key=([a-f0-9]{64})$/.exec(location.hash);
  if (key && !db.standalone) {
    history.replaceState(null, '', location.pathname + location.search);
    try {
      const r = await fetch('/owner-session', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: key[1] }),
      });
      if (r.ok) history.replaceState(null, '', location.pathname + '#studio');
      else toast('Bir martalik Owner havolasi ishlatilgan.');
    } catch {
      toast('Owner seansi ochilmadi.');
    }
  }
  await sync(true);
}
render();
start();
setInterval(updateClock, 30000);
gamepadStart();
