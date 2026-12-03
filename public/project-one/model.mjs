import { glyphs } from './icons.mjs';
export const ASSETS = Object.freeze({
  symbol: 'brand/symbol.svg',
  wordmark: 'brand/wordmark.svg',
  original: 'brand/original.webp',
  glyph: 'brand/glyph.svg',
  app: 'brand/app-512.png',
  million: 'covers/million.webp',
  mizon: 'covers/mizon.webp',
  nizom: 'covers/nizom.webp',
  bilim: 'covers/bilim.webp',
  testlab: 'covers/testlab.webp',
  sample: 'startup/sample.mp4',
  arc: 'startup/arc.mp4',
  chime: 'startup/arrival.wav',
});
export const iconNames = Object.keys(glyphs);
export const layouts = ['navigation', 'rail', 'hero', 'facts'];
export const baseRoutes = ['home', 'store', 'library', 'apps', 'games'];
export const copyDefaults = {
  details: 'Batafsil',
  favorite: 'Istaklar ro‘yxatiga',
  saved: 'Istaklarda',
  center: 'Boshqaruv markazi',
  studio: 'Owner Studio',
  search: 'Qidirish',
  profile: 'Profil',
  select: 'Tanlash',
  open: 'Ochish',
  back: 'Orqaga',
  category: 'Yo‘nalish',
  players: 'O‘yinchilar',
  edition: 'Nashr',
  availability: 'Holati',
  close: 'Yopish',
  all: 'Barchasi',
  skip: 'O‘tkazib yuborish',
  audio: 'Ovoz',
  replay: 'Introni ko‘rish',
  emptyLibrary: 'Istaklar ro‘yxatingiz bo‘sh',
  emptyHint: 'Mahsulot sahifasidagi yurak belgisini bosing.',
  collection: 'Istaklar ro‘yxati',
  catalog: 'Katalog',
  results: 'Qidiruv natijalari',
  nothing: 'Mahsulot topilmadi',
  preview: 'Oldindan ko‘rish',
  local: 'Mahalliy profil',
  platform: 'Platforma',
  products: 'Mahsulotlar',
  personal: 'Shaxsiy sozlamalar',
  motion: 'Harakatni kamaytirish',
  guest: 'Mehmon',
  soon: 'Ishlanmoqda',
  position: 'Katalogdagi o‘rin',
};
const product = (id, name, kind, eyebrow, description, category, people, platforms, accent) => ({
  id,
  name,
  kind,
  eyebrow,
  description,
  category,
  people,
  platforms,
  accent,
  cover: 'asset:' + id,
  wallpaper: id === 'million' ? 'asset:million' : '',
  availability: 'Ishlanmoqda',
  release: '',
  visible: true,
});
export const experienceRoutes = ['home','store','library','search','settings','notifications','center','signin','guest','open','support','wallet','music','achievements','family','friends','cloud','plans','welcome','back'];
export const cueNames = ['focus','confirm','back','open','close','notice','error','success','invite','message','download','installed','purchase','achievement','family','save','warning','mute','profile','start'];
export const DEFAULT = {
  schema: 1,
  brand: {
    name: 'SYSONE',
    line: 'PROJECT ONE',
    wordmark: 'asset:wordmark',
    logo: 'asset:symbol',
    icon: 'asset:glyph',
  },
  theme: {
    canvas: '#05090f',
    surface: '#101924',
    ink: '#f5f7fb',
    muted: '#b3c0cd',
    accent: '#0074e4',
    focus: '#73b2ed',
    font: 'system',
    titleFont: 'wide',
    scale: 100,
    radius: 8,
    shade: 58,
    motion: 240,
  },
  layout: {
    blocks: [...layouts],
    hidden: [],
    align: 'left',
    density: 'regular',
    tiles: 'wide',
    meta: true,
    footer: true,
    header: true,
    wallpaper: '',
    wallMode: 'product',
    shortcuts: ['search', 'library', 'preferences', 'intro'],
    actions: ['details', 'favorite'],
  },
  boot: { mode: 'sample', video: '', audio: 'asset:chime', sound: false, frequency: 'session' },
  nav: baseRoutes.map((id, i) => ({
    id,
    label: ['Bosh ekran', 'Do‘kon', 'Kutubxona', 'Dasturlar', 'O‘yinlar'][i],
    icon: id,
    visible: true,
  })),
  products: [
    product(
      'million',
      'MILLION PIECES',
      'game',
      'SYSONE ORIGINAL',
      'Bir milliard bo‘lak. Bitta ulkan mozaika. Jamoangiz bilan markazdan boshlang va tasvirni bo‘lakma-bo‘lak kashf eting.',
      'Kooperativ mozaika',
      '2–6',
      [],
      '#4277a1',
    ),
    product(
      'mizon',
      'MIZON',
      'app',
      'SHAXSIY MOLIYA',
      'Daromad, xarajat va jamg‘armalaringiz o‘z qurilmangizda. Shaxsiy moliyangizni bir joyda boshqaring.',
      'Moliya',
      '',
      [],
      '#238a66',
    ),
    product(
      'nizom',
      'NIZOM',
      'app',
      'SHAXSIY RIVOJLANISH',
      'Maqsadlar va kundalik odatlaringizni tartibga soling. O‘z ritmingizda rivojlanish uchun mahalliy kundalik.',
      'Rejalashtirish',
      '',
      [],
      '#755bc0',
    ),
    product(
      'bilim',
      'BilimUZ',
      'app',
      'SYSONE TA’LIM',
      'Dars materiallari, topshiriqlar va o‘quv natijalarini bir joyda kuzating.',
      'Ta’lim',
      '',
      ['browser'],
      '#417fbd',
    ),
    product(
      'testlab',
      'SysOne TestLab',
      'app',
      'SYSONE TA’LIM',
      'Savollar bazasini boshqaring, testlar tuzing va natijalarni guruhlar bo‘yicha tahlil qiling.',
      'Baholash',
      '',
      ['browser'],
      '#6778ad',
    ),
  ],
  pages: [],
  icons: {},
  copy: { ...copyDefaults },
};
DEFAULT.products[0].release = 'Rejalashtirilgan · Windows';
DEFAULT.products[1].release = 'Mo‘ljal · Android';
DEFAULT.products[2].release = 'Mo‘ljal · mobil';
DEFAULT.products[3].availability = DEFAULT.products[4].availability = 'Katalogda';
export const clone = (v) => JSON.parse(JSON.stringify(v));
export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const colors = /^#[a-f\d]{6}$/i;
const idPattern = /^[a-z][a-z0-9-]{0,40}$/;
export const mediaPattern = /^media:[a-f0-9]{64}$/;
const imagePattern = /^data:image\/(png|webp|jpeg);base64,[a-z0-9+/]+=*$/i;
const videoPattern = /^data:video\/(mp4|webm);base64,[a-z0-9+/]+=*$/i;
const audioPattern = /^data:audio\/(wav|mpeg|ogg|x-wav);base64,[a-z0-9+/]+=*$/i;
const builtInTypes = { sample: 'video', arc: 'video', chime: 'audio' };
export function validRef(v, type, inline = false) {
  if (typeof v !== 'string') return false;
  if (v.startsWith('asset:')) {
    const k = v.slice(6);
    return Object.hasOwn(ASSETS, k) && (builtInTypes[k] || 'image') === type;
  }
  return (
    mediaPattern.test(v) ||
    (inline && { image: imagePattern, video: videoPattern, audio: audioPattern }[type].test(v))
  );
}
export function eachMedia(d, fn) {
  const fields = (obj, keys, type) =>
    keys.forEach((k) => {
      if (obj[k]) obj[k] = fn(obj[k], type);
    });
  fields(d.brand, ['logo', 'wordmark', 'icon'], 'image');
  fields(d.layout, ['wallpaper'], 'image');
  fields(d.boot, ['video'], 'video');
  fields(d.boot, ['audio'], 'audio');
  for (const p of d.products) {
    fields(p, ['cover', 'wallpaper'], 'image');
  }
  for (const page of d.pages)
    for (const b of page.blocks) if (b.type === 'image') fields(b, ['value'], 'image');
  fields(d.icons, Object.keys(d.icons), 'image');
  if(d.experience?.sounds) fields(d.experience.sounds, Object.keys(d.experience.sounds), 'audio');
  return d;
}
export function validate(d, { inline = false } = {}) {
  const fail = (s) => {
    throw new Error(s);
  };
  const obj = (v) => v && typeof v === 'object' && !Array.isArray(v);
  const str = (v, n, min = 0) => typeof v === 'string' && v.length <= n && v.trim().length >= min;
  const one = (v, values) => values.includes(v);
  const num = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
  const list = (v, n) => Array.isArray(v) && v.length <= n;
  const unique = (v) => new Set(v).size === v.length;
  const bool = (v) => typeof v === 'boolean';
  const keys = (v, allowed) => obj(v) && Object.keys(v).every((k) => allowed.includes(k));
  const has = (o, k) => Object.hasOwn(o, k);
  const ids = (xs) => xs.map((o) => o.id);
  const ref = (v, t, empty = true) => (empty && v === '') || validRef(v, t, inline);
  if (
    !keys(d, [...Object.keys(DEFAULT),'experience']) ||
    Object.keys(DEFAULT).some((k) => !has(d, k)) ||
    d.schema !== 1
  )
    fail('Dizayn formati mos kelmadi.');
  if(d.experience!==undefined){
    const x=d.experience;
    if(!keys(x,['tiles','labels','sounds','bootMs']) || !list(x.tiles,12) || !x.tiles.length || !unique(x.tiles) || x.tiles.some(k=>!['store','library','search','settings','support','music','notifications','wallet','achievements','friends','family','cloud','plans'].includes(k)) || !num(x.bootMs,250,6000) || !keys(x.sounds,cueNames) || Object.values(x.sounds).some(v=>!ref(v,'audio',false)) || !keys(x.labels,['uz','uz-Cyrl','ru','en']) || Object.values(x.labels).some(dict=>!keys(dict,experienceRoutes)||Object.values(dict).some(v=>!str(v,60,1)))) fail('Interfeys sozlamalari yaroqsiz.');
  }
  const { brand: b, theme: t, layout: l, boot: s } = d;
  if (
    !keys(b, Object.keys(DEFAULT.brand)) ||
    !str(b.name, 32, 1) ||
    !str(b.line, 52) ||
    !ref(b.wordmark, 'image') ||
    !ref(b.logo, 'image', false) ||
    !ref(b.icon, 'image', false)
  )
    fail('Brend nomi yoki tasviri yaroqsiz.');
  if (
    !keys(t, Object.keys(DEFAULT.theme)) ||
    !['canvas', 'surface', 'ink', 'muted', 'accent', 'focus'].every((k) => colors.test(t[k])) ||
    !one(t.font, ['system', 'humanist', 'mono']) ||
    !one(t.titleFont, ['wide', 'condensed', 'serif']) ||
    !num(t.scale, 80, 120) ||
    !num(t.radius, 0, 28) ||
    !num(t.shade, 24, 90) ||
    !num(t.motion, 0, 500)
  )
    fail('Rang yoki tipografiya qiymati yaroqsiz.');
  if (
    !keys(l, Object.keys(DEFAULT.layout)) ||
    !list(l.blocks, 4) ||
    l.blocks.length !== 4 ||
    !unique(l.blocks) ||
    l.blocks.some((x) => !one(x, layouts)) ||
    !list(l.hidden, 3) ||
    !unique(l.hidden) ||
    l.hidden.some((x) => !one(x, layouts)) ||
    !one(l.align, ['left', 'right']) ||
    !one(l.density, ['compact', 'regular', 'spacious']) ||
    !one(l.tiles, ['wide', 'square']) ||
    !['meta', 'footer', 'header'].every((k) => bool(l[k])) ||
    !ref(l.wallpaper, 'image') ||
    !one(l.wallMode, ['product', 'fixed', 'plain']) ||
    !list(l.shortcuts, 4) ||
    !unique(l.shortcuts) ||
    l.shortcuts.some((x) => !one(x, ['search', 'library', 'preferences', 'intro']))
  )
    fail('Kompozitsiya qiymati yaroqsiz.');
  if (
    !list(l.actions, 5) ||
    !l.actions.length ||
    !unique(l.actions) ||
    l.actions.some((x) => !one(x, ['details', 'favorite', 'search', 'library', 'center']))
  )
    fail('Bosh ekran tugmalarini tekshiring.');
  if (
    !keys(s, Object.keys(DEFAULT.boot)) ||
    !one(s.mode, ['sample', 'arc', 'symbol', 'instant', 'custom', 'off']) ||
    !ref(s.video, 'video') ||
    (s.mode === 'custom' && !s.video) ||
    !ref(s.audio, 'audio') ||
    !bool(s.sound) ||
    !one(s.frequency, ['session', 'always', 'manual'])
  )
    fail('Intro qiymati yaroqsiz.');
  if (
    !list(d.products, 60) ||
    !unique(ids(d.products)) ||
    (!d.experience && !d.products.some((p) => p.visible))
  )
    fail('Kamida bitta ko‘rinadigan mahsulot kerak.');
  for (const p of d.products)
    if (
      !keys(p, Object.keys(DEFAULT.products[0])) ||
      typeof p.id !== 'string' ||
      !idPattern.test(p.id) ||
      !str(p.name, 55, 1) ||
      !one(p.kind, ['app', 'game']) ||
      !str(p.eyebrow, 62) ||
      !str(p.description, 480) ||
      !str(p.category, 52) ||
      !str(p.people, 40) ||
      !list(p.platforms, 3) ||
      !unique(p.platforms) ||
      p.platforms.some((x) => !one(x, ['pc', 'browser', 'mobile'])) ||
      !colors.test(p.accent) ||
      !ref(p.cover, 'image', false) ||
      !ref(p.wallpaper, 'image') ||
      !str(p.availability, 48) ||
      !str(p.release, 80) ||
      !bool(p.visible)
    )
      fail('Mahsulot ma’lumoti yaroqsiz.');
  if (
    !list(d.pages, 16) ||
    !unique(ids(d.pages)) ||
    d.pages.some(
      (p) =>
        !keys(p, ['id', 'title', 'blocks']) ||
        !/^page-[a-z0-9-]{1,32}$/.test(p.id) ||
        !str(p.title, 52, 1) ||
        !list(p.blocks, 20),
    )
  )
    fail('Sahifa ma’lumoti yaroqsiz.');
  const routes = [...baseRoutes, ...ids(d.pages)];
  if (
    !list(d.nav, 21) ||
    !d.nav.length ||
    !unique(ids(d.nav)) ||
    !d.nav.some((n) => n.id === 'home' && n.visible) ||
    d.nav.some(
      (n) =>
        !keys(n, ['id', 'label', 'icon', 'visible']) ||
        !one(n.id, routes) ||
        !str(n.label, 34, 1) ||
        !one(n.icon, iconNames) ||
        !bool(n.visible),
    )
  )
    fail('Bosh ekran navigatsiyada bo‘lishi kerak.');
  for (const page of d.pages)
    for (const k of page.blocks)
      if (
        !keys(k, ['type', 'value', 'label']) ||
        !str(k.label, 70) ||
        !one(k.type, ['heading', 'text', 'image', 'action']) ||
        !(k.type === 'image'
          ? ref(k.value, 'image', false)
          : k.type === 'action'
            ? one(k.value, routes)
            : str(k.value, k.type === 'heading' ? 110 : 1500))
      )
        fail('Sahifa bloki yaroqsiz.');
  if (
    !keys(d.icons, iconNames) ||
    Object.values(d.icons).some((v) => !ref(v, 'image', false)) ||
    !keys(d.copy, Object.keys(copyDefaults)) ||
    Object.keys(copyDefaults).some((k) => !str(d.copy[k], 86, 1))
  )
    fail('Ikon yoki interfeys matni yaroqsiz.');
  return d;
}
export function assetUrl(ref) {
  if (!ref) return '';
  if (ref.startsWith('asset:')) {
    const key = ref.slice(6);
    return (
      globalThis.SYSONE_EMBED?.[key] || new URL('./assets/' + ASSETS[key], import.meta.url).href
    );
  }
  if (mediaPattern.test(ref)) return '/api/project-one/media/' + ref.slice(6);
  return ref;
}
