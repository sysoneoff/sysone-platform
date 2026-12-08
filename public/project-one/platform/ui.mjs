import { glyphs } from '../icons.mjs';
import {auditEvent,apiAuditKind} from './audit.mjs';
import {createCatalogCache,isCatalogUnavailable} from './offline-catalog.mjs';
import {guestPrefs,saveGuestPrefs,applyAccountPrefs} from './settings-prefs.mjs';
export const $ = (s) => document.querySelector(s);
export const state = {
  me: null,
  pref: {},
  locale: 'uz',
  route: '',
  lib: [],
  index: 0,
  edition: null,
  revision: 0,
  sequence: 0,
  online: false,
};
const terms = {
  uz: [
    'Bosh ekran',
    'Do‘kon',
    'Kutubxona',
    'Qidiruv',
    'Sozlamalar',
    'Faollik',
    'Boshqaruv markazi',
    'Hisobga kirish',
    'Mehmon',
    'Ochish',
    'Yordam',
    'Hamyon',
    'Musiqa',
    'Yutuqlar',
    'Oila',
    'Xabarlar',
    'Saqlanmalar',
    'A’zolik',
    'Profilni tanlang',
    'Qaytish',
  ],
  'uz-Cyrl': [
    'Бош экран',
    'Дўкон',
    'Кутубхона',
    'Қидирув',
    'Созламалар',
    'Фаоллик',
    'Бошқарув маркази',
    'Ҳисобга кириш',
    'Меҳмон',
    'Очиш',
    'Ёрдам',
    'Ҳамён',
    'Мусиқа',
    'Ютуқлар',
    'Оила',
    'Хабарлар',
    'Сақланмалар',
    'Аъзолик',
    'Профилни танланг',
    'Қайтиш',
  ],
  ru: [
    'Главная',
    'Магазин',
    'Библиотека',
    'Поиск',
    'Настройки',
    'События',
    'Центр управления',
    'Войти',
    'Гость',
    'Открыть',
    'Помощь',
    'Кошелёк',
    'Музыка',
    'Достижения',
    'Семья',
    'Сообщения',
    'Сохранения',
    'Подписка',
    'Выберите профиль',
    'Назад',
  ],
  en: [
    'Home',
    'Store',
    'Library',
    'Search',
    'Settings',
    'Activity',
    'Control Center',
    'Sign in',
    'Guest',
    'Open',
    'Help',
    'Wallet',
    'Music',
    'Achievements',
    'Family',
    'Messages',
    'Saves',
    'Membership',
    'Choose a profile',
    'Back',
  ],
};
const names = [
  'home',
  'store',
  'library',
  'search',
  'settings',
  'notifications',
  'center',
  'signin',
  'guest',
  'open',
  'support',
  'wallet',
  'music',
  'achievements',
  'family',
  'friends',
  'cloud',
  'plans',
  'welcome',
  'back',
];
export const tr = (k) =>
  state.edition?.experience?.labels?.[state.locale]?.[k] ||
  terms[state.locale]?.[names.indexOf(k)] ||
  terms.uz[names.indexOf(k)] ||
  k;
export const routeIcon = {
  home: 'home',
  store: 'store',
  library: 'library',
  search: 'search',
  settings: 'settings',
  center: 'studio',
  signin: 'profile',
  welcome: 'profile',
  notifications: 'history',
  support: 'info',
  wallet: 'stack',
  music: 'sound',
  achievements: 'target',
  family: 'profile',
  friends: 'profile',
  cloud: 'collection',
  plans: 'grid',
  owner: 'studio',
  devices: 'pc',
  activity: 'history',
};
export function glyph(name) {
  const custom = state.edition?.icons?.[name];
  if (custom?.startsWith('media:')) {
    const img = document.createElement('img');
    img.className = 'glyph';
    img.alt = '';
    img.src = '/api/project-one/media/' + custom.slice(6);
    return img;
  }
  const ns = 'http://www.w3.org/2000/svg',
    svg = document.createElementNS(ns, 'svg'),
    p = document.createElementNS(ns, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'glyph');
  svg.setAttribute('aria-hidden', 'true');
  p.setAttribute('d', glyphs[name] || glyphs.grid);
  svg.append(p);
  return svg;
}
const reasons = {
  login_required: 'Avval hisobga kiring.',
  scope_or_mfa_required: 'Ushbu amal uchun vakolat va tasdiqlovchi kod kerak.',
  operation_conflict:
    'Amalga ruxsat berilmadi yoki ma’lumot o‘zgargan. Holatni yangilang.',
  insufficient_sb: 'SB yetarli emas.',
  mail_unavailable: 'Email orqali kirish hozir sozlanmagan.',
  mail_delivery_failed: 'Tasdiqlash xatini yetkazib bo‘lmadi.',
  code_expired: 'Kod yaroqsiz yoki muddati tugagan.',
  invalid_factor: 'Tasdiqlovchi kod yaroqsiz yoki avval ishlatilgan.',
  factor_not_enrolled: 'Akkaunt uchun ikkinchi faktor hali sozlanmagan.',
  quote_changed: 'Mahsulot narxi o‘zgardi. Do‘konni qayta oching.',
  try_later: 'So‘rovlar limiti tugadi. Keyinroq urinib ko‘ring.',
  merchant_sandbox_unavailable: 'To‘lov provayderi ulanmagan.',
  signed_package_required: 'Nashr qilish uchun imzolangan paket tanlang.',
  checksum_mismatch: 'Fayl nazorat summasi mos kelmadi.',
};
export const desktopLocal=()=>globalThis.window?.__SYSONE_DESKTOP_LOCAL__===true;
const offlineCatalog=createCatalogCache(()=>globalThis.localStorage);
let catalogValue=null,catalogUntil=0,catalogPending=null,catalogEpoch=0;
export function invalidateCatalog(){catalogEpoch++;catalogValue=null;catalogUntil=0;catalogPending=null;offlineCatalog.clear();}
export function warmCatalog(){return api('catalog').catch(()=>null);}
export async function api(path, body, options = {}) {
  if(path==='catalog'&&body===undefined&&Object.keys(options).length===0){
    if(globalThis.navigator?.onLine!==false&&catalogValue&&Date.now()<catalogUntil)return structuredClone(catalogValue);
    if(!catalogPending){
      const epoch=catalogEpoch;
      const pending=requestApi(path,body,{signal:AbortSignal.timeout(6000)}).then(value=>{
        if(epoch===catalogEpoch){catalogValue=value;catalogUntil=Date.now()+30000;offlineCatalog.save(value);}
        return value;
      }).catch(error=>{
        const saved=epoch===catalogEpoch&&isCatalogUnavailable(error)?offlineCatalog.read():null;
        if(saved)return saved;
        throw error;
      }).finally(()=>{if(catalogPending===pending)catalogPending=null;});
      catalogPending=pending;
    }
    return structuredClone(await catalogPending);
  }
  const result=await requestApi(path,body,options);
  if(body!==undefined&&/^owner\/(catalog|distribution|package)(?:\/|$)/.test(path))invalidateCatalog();
  return result;
}
async function requestApi(path, body, options = {}) {
  const kind=apiAuditKind(path);auditEvent('api-'+kind+'-start');
  try{
  const r = await fetch('/api/v1/' + path, {
    credentials: 'same-origin',
    cache: 'no-store',
    signal: AbortSignal.timeout(14000),
    ...(body === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }),
    ...options,
  });
  let data;
  try{data=await r.json();}catch(error){if(!r.ok){error.status=r.status;}throw error;}
  if (!r.ok){
    const error=Error(reasons[data.error] || data.error || 'Serverga ulanib bo‘lmadi.');error.status=r.status;throw error;
  }
  auditEvent('api-'+kind+'-ok');return data;
  }catch(error){const status=error?.status;auditEvent('api-'+kind+'-'+(Number.isInteger(status)&&status>=100&&status<=599?'http-'+status:'failed'));throw error;}
}
export function notify(message) {
  const target = $('#notice');
  target.textContent = message;
  if ($('#sheet').open) {
    let n = $('#dialogStatus');
    if (!n) {
      n = el('p', { id: 'dialogStatus', role: 'status' });
      $('#sheetBody').append(n);
    }
    n.textContent = message;
  }
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => (target.textContent = ''), 4200);
}
export function run(fn) {
  return async (e) => {
    const target = e?.currentTarget,
      disable =
        target?.tagName === 'BUTTON' && !target.classList.contains('tile');
    if (disable) target.disabled = true;
    try {
      await fn(e);
    } catch (error) {
      notify(error.message || 'Amal bajarilmadi.');
    } finally {
      if (disable) target.disabled = false;
    }
  };
}
export function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'ariaLabel') n.setAttribute('aria-label', v);
    else if (k === 'class') n.className = v;
    else if (k === 'on') n.addEventListener('click', run(v));
    else if (k === 'text') n.textContent = v;
    else if (k in n && !k.startsWith('aria') && k !== 'role' && k !== 'form')
      n[k] = v;
    else n.setAttribute(k, String(v));
  }
  for (const child of children.flat(Infinity))
    if (child != null && child !== false) n.append(child);
  return n;
}
export const btn = (label, action, attrs = {}) =>
  el('button', { type: 'button', on: action, ...attrs }, label);
export const item = (name, sub = '', actions = []) =>
  el(
    'div',
    { class: 'item' },
    el('div', {}, el('strong', {}, name), sub && el('small', {}, sub)),
    (actions.length && el('div', { class: 'actions' }, actions)) || null,
  );
export const empty = (title, description = '') =>
  el(
    'section',
    { class: 'empty' },
    el('h2', {}, title),
    description && el('p', {}, description),
  );
export const list = (...items) => el('div', { class: 'list' }, items);
export function sheet(title, ...content) {
  const d = $('#sheet');
  $('#sheetTitle').textContent = title;
  const closeLabel=({en:'Close',ru:'Закрыть','uz-Cyrl':'Ёпиш'})[state.locale]||'Yopish';
  $('#sheetClose').setAttribute('aria-label',closeLabel);
  $('#sheetClose').title=closeLabel;
  $('#sheetClose').querySelector('span').textContent=closeLabel;
  const body=$('#sheetBody');
  body.replaceChildren(...content.flat().filter((x) => x != null));
  d.dataset.layout=body.querySelector(':scope > .accountMenu')?'account':body.querySelector(':scope > .launcherDownloadPanel')?'download':'default';
  if (!d.open) d.showModal();
  const first = $('#sheetBody input:not([type=checkbox]),#sheetBody button');
  first?.focus({ preventScroll: true });
}
export const close = () => {
  if ($('#sheet').open) $('#sheet').close();
};
export function form(fields, label, apply) {
  const f = el('form', { class: 'controls' }),
    inputs = {};
  for (const [name, title, type = 'text', value = '', choices] of fields) {
    let n =
      type === 'select'
        ? el(
            'select',
            {},
            choices.map(([k, v]) => el('option', { value: k }, v)),
          )
        : type === 'textarea'
          ? el('textarea', {})
          : el('input', { type });
    if (type === 'checkbox') n.checked = !!value;
    else n.value = value;
    n.name = name;
    if (type !== 'checkbox' && type !== 'file' && type !== 'hidden')
      n.required = true;
    f.append(
      el(
        'label',
        { class: type === 'checkbox' ? 'check' : '' },
        type === 'checkbox' ? [n, title] : [title, n],
      ),
    );
    inputs[name] = n;
  }
  const submit = el('button', { type: 'submit', class: 'primary' }, label);
  f.append(submit);
  f.addEventListener(
    'submit',
    run(async (e) => {
      e.preventDefault();
      if (submit.disabled) return;
      submit.disabled = true;
      try {
        const value = Object.fromEntries(
          Object.entries(inputs).map(([k, i]) => [
            k,
            i.type === 'checkbox'
              ? i.checked
              : i.type === 'number'
                ? i.valueAsNumber
                : i.type === 'file'
                  ? i.files[0]
                  : i.value,
          ]),
        );
        await apply(value);
      } finally {
        submit.disabled = false;
      }
    }),
  );
  return f;
}
export const fmt = (n) =>
  new Intl.NumberFormat(
    state.locale === 'uz-Cyrl' ? 'uz' : state.locale,
  ).format(n);
export const uid = () => crypto.randomUUID();
// Account identity is mandatory; secondary services must not block the entire shell.
let refreshEpoch=0;
export async function refresh() {
  const epoch=++refreshEpoch;
  let me;
  try{me=await api('me',undefined,{signal:AbortSignal.timeout(8000)});}catch(error){if(epoch===refreshEpoch){state.online=false;state.me=null;state.lib=[];state.facts={};state.pref=guestPrefs();state.serviceIssues=[];globalThis.window?.chrome?.webview?.postMessage({kind:'download-account',account:''});}throw error;}
  if(epoch!==refreshEpoch)return;
  const same=Boolean(me.profile&&state.me?.profile?.id===me.profile.id);
  const previous=same?{lib:state.lib,pref:state.pref,facts:state.facts}:null;
  state.me=me;state.online=true;state.serviceIssues=[];
  state.lib=previous?.lib||[];state.pref=previous?.pref||guestPrefs();state.facts=previous?.facts||{};
  globalThis.window?.chrome?.webview?.postMessage({kind:'download-account',account:me.profile?.id||''});
  if(me.profile){
    const keys=['library','settings','notifications','wallet'];
    const results=await Promise.allSettled(keys.map(key=>api(key,undefined,{signal:AbortSignal.timeout(6000)})));
    if(epoch!==refreshEpoch||state.me!==me)return;
    const result=Object.fromEntries(keys.map((key,i)=>[key,results[i]]));
    state.serviceIssues=keys.filter(key=>result[key].status==='rejected');
    if(result.library.status==='fulfilled'&&Array.isArray(result.library.value.items))state.lib=result.library.value.items;
    if(result.settings.status==='fulfilled')state.pref=result.settings.value;
    state.facts={...state.facts};
    if(result.notifications.status==='fulfilled')state.facts.unread=result.notifications.value.unread;
    else delete state.facts.unread;
    if(result.wallet.status==='fulfilled')state.facts.balance=result.wallet.value.paid+result.wallet.value.bonus;
    else delete state.facts.balance;
  }
  state.locale=state.pref.locale||'uz';
  document.documentElement.lang=state.locale;
  applyAccountPrefs(state.pref);
}
export async function changePreferences(delta) {
  const account=state.me?.profile?.id;
  const next=account?await api('settings',delta):saveGuestPrefs(delta);
  if(account!==state.me?.profile?.id)throw Error('Hisob o‘zgardi.');
  state.pref=next;state.locale=next.locale;document.documentElement.lang=state.locale;applyAccountPrefs(next);return next;
}
export function fileDownload(name, blob) {
  const url = URL.createObjectURL(blob),
    a = el('a', { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
