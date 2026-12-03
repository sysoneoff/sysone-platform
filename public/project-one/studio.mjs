import {
  ASSETS,
  DEFAULT,
  clone,
  validate,
  same,
  assetUrl,
  copyDefaults,
  iconNames,
  baseRoutes,
} from './model.mjs';
import {
  standalone,
  get,
  put,
  publish,
  readEdition,
  getHistory,
  oldEdition,
  portable,
  download,
  importedFile,
} from './persistence.mjs';
const panel = document.querySelector('#studio'),
  returnButton = document.querySelector('#edit-return');
const blockNames = {
  navigation: 'Navigatsiya',
  rail: 'Mahsulotlar qatori',
  hero: 'Sarlavha va amallar',
  facts: 'Mahsulot tafsilotlari',
};
const tabs = {
  brand: 'Brend',
  appearance: 'Ko‘rinish',
  structure: 'Tuzilish',
  products: 'Katalog',
  pages: 'Sahifalar',
  edition: 'Nashr',
};
const typeNames = { heading: 'Sarlavha', text: 'Matn', image: 'Rasm', action: 'O‘tish tugmasi' };
const fonts = { system: 'Tizim shrifti', humanist: 'Gumanistik', mono: 'Monospace' };
export function makeStudio(ctx) {
  const { state, esc, icon, toast } = ctx;
  let draft,
    base = 0,
    tab = 'brand',
    productId = 'million',
    pageId = '',
    iconId = 'home',
    navId = 'home',
    copyId = 'details',
    partType = 'text',
    history = [],
    status = '',
    failure = '',
    saving = false,
    timer,
    write = Promise.resolve(),
    opening = false;
  const draftKey = 'owner-draft-' + (standalone ? 'file' : 'shared');
  const current = () => draft.products.find((p) => p.id === productId) || draft.products[0];
  const page = () => draft.pages.find((p) => p.id === pageId) || draft.pages[0];
  const chosenNav = () => draft.nav.find((n) => n.id === navId) || draft.nav[0];
  const at = (path) => path.split('.').reduce((v, k) => v[k], draft);
  const set = (path, value) => {
    const keys = path.split('.'),
      last = keys.pop();
    keys.reduce((v, k) => v[k], draft)[last] = value;
  };
  const options = (items, chosen) =>
    Object.entries(items)
      .map(
        ([v, label]) =>
          '<option value="' +
          esc(v) +
          '" ' +
          (v === chosen ? 'selected' : '') +
          '>' +
          esc(label) +
          '</option>',
      )
      .join('');
  const field = (label, path, max = 80, large = false) =>
    '<label class="studio-field stacked"><span>' +
    esc(label) +
    '</span>' +
    (large
      ? '<textarea data-bind="' +
        path +
        '" maxlength="' +
        max +
        '">' +
        esc(at(path)) +
        '</textarea>'
      : '<input data-bind="' + path + '" maxlength="' + max + '" value="' + esc(at(path)) + '">') +
    '</label>';
  const select = (label, path, items) =>
    '<label class="studio-field"><span>' +
    esc(label) +
    '</span><select data-bind="' +
    path +
    '">' +
    options(items, at(path)) +
    '</select></label>';
  const choose = (label, id, items, value) =>
    '<label class="studio-field"><span>' +
    esc(label) +
    '</span><select data-choose="' +
    id +
    '">' +
    options(items, value) +
    '</select></label>';
  const check = (label, path) =>
    '<label class="studio-field"><span>' +
    esc(label) +
    '</span><input type="checkbox" data-bind="' +
    path +
    '" ' +
    (at(path) ? 'checked' : '') +
    '></label>';
  const color = (label, path) =>
    '<label class="studio-field"><span>' +
    esc(label) +
    '</span><input type="color" data-bind="' +
    path +
    '" value="' +
    esc(at(path)) +
    '"></label>';
  const range = (label, path, min, max, unit = '') =>
    '<label class="studio-field"><span>' +
    esc(label) +
    ' <small class="val" data-value="' +
    path +
    '">' +
    at(path) +
    unit +
    '</small></span><input type="range" min="' +
    min +
    '" max="' +
    max +
    '" data-unit="' +
    unit +
    '" data-bind="' +
    path +
    '" value="' +
    at(path) +
    '"></label>';
  const act = (k, label, extra = '') =>
    '<button type="button" class="studio-action" data-editor="' +
    k +
    '" ' +
    extra +
    '>' +
    esc(label) +
    '</button>';
  const sect = (title, inner) =>
    '<section class="studio-sec"><h3>' + esc(title) + '</h3>' + inner + '</section>';
  const upload = (label, path, type, allowClear = true) => {
    const value = path.startsWith('icons.') ? draft.icons[path.slice(6)] || '' : at(path);
    const accept =
      type === 'video'
        ? 'video/mp4,video/webm'
        : type === 'audio'
          ? 'audio/wav,audio/mpeg,audio/ogg,.wav'
          : 'image/png,image/jpeg,image/webp,image/svg+xml,.ico';
    return (
      '<div class="asset-row">' +
      (type === 'image' && value
        ? '<img src="' + esc(assetUrl(value)) + '" alt="">'
        : '<span class="img-slot">' +
          icon(type === 'audio' ? 'sound' : type === 'video' ? 'play' : 'file') +
          '</span>') +
      '<span><strong>' +
      esc(label) +
      '</strong><small>' +
      esc(
        value
          ? value.startsWith('asset:')
            ? ASSETS[value.slice(6)].split('/').pop()
            : 'Yuklangan fayl'
          : 'Biriktirilmagan',
      ) +
      '</small></span><label class="upload-action">Yuklash<input aria-label="' +
      esc(label) +
      ' yuklash" data-upload="' +
      path +
      '" data-media="' +
      type +
      '" type="file" accept="' +
      accept +
      '"></label>' +
      (allowClear && value ? act('clear', 'Olib tashlash', 'data-path="' + path + '"') : '') +
      '</div>'
    );
  };
  const move = (kind, i, n, title, visible = null, lock = false) =>
    '<div class="move-row"><span class="item-name">' +
    esc(title) +
    '</span>' +
    (visible !== null
      ? '<input type="checkbox" aria-label="' +
        esc(title) +
        ' ko‘rinishi" data-toggle="' +
        kind +
        '" data-i="' +
        i +
        '" ' +
        (visible ? 'checked' : '') +
        ' ' +
        (lock ? 'disabled' : '') +
        '>'
      : '') +
    '<button data-move="' +
    kind +
    '" data-i="' +
    i +
    '" data-d="-1" aria-label="' +
    esc(title) +
    ' yuqoriga" ' +
    (i === 0 ? 'disabled' : '') +
    '>' +
    icon('up') +
    '</button><button data-move="' +
    kind +
    '" data-i="' +
    i +
    '" data-d="1" aria-label="' +
    esc(title) +
    ' pastga" ' +
    (i === n - 1 ? 'disabled' : '') +
    '>' +
    icon('down') +
    '</button></div>';
  function brand() {
    const present = Object.fromEntries(iconNames.map((k) => [k, k]));
    return (
      sect(
        'Brend belgisi',
        field('Platforma nomi', 'brand.name', 32) +
          field('Qo‘shimcha yozuv', 'brand.line', 52) +
          upload('Asosiy logo', 'brand.logo', 'image', false) +
          upload('Nom belgisi', 'brand.wordmark', 'image') +
          upload('Ilova ikoni', 'brand.icon', 'image', false) +
          '<div class="field-actions">' +
          act('use-vector', 'Vektor logo') +
          act('use-original', 'Asl logo') +
          '</div>',
      ) +
      sect(
        'Ishga tushish',
        select('Intro', 'boot.mode', {
          sample: 'Yuborilgan namuna',
          arc: 'Arc · yangi intro',
          symbol: 'Joriy logoni jonlantirish',
          ...(draft.boot.video ? { custom: 'Yuklangan video' } : {}),
          off: 'O‘chirilgan',
        }) +
          upload('Maxsus intro', 'boot.video', 'video') +
          select('Qachon ijro etilsin', 'boot.frequency', {
            session: 'Seansda bir marta',
            always: 'Har ishga tushganda',
            manual: 'Faqat qo‘lda',
          }) +
          check('Ovoz bilan boshlash', 'boot.sound') +
          (draft.boot.mode === 'symbol'
            ? upload('Logo animatsiyasi ovozi', 'boot.audio', 'audio')
            : '') +
          '<div class="field-actions">' +
          act('play', 'Introni sinash') +
          '</div>',
      ) +
      sect(
        'Tizim ikonlari',
        choose('Ikon', 'icon', present, iconId) +
          upload('Tanlangan ikon', 'icons.' + iconId, 'image'),
      )
    );
  }
  function appearance() {
    return (
      sect(
        'Palitra',
        '<div class="designer-swatches">' +
          [
            ['Fon', 'canvas'],
            ['Panel', 'surface'],
            ['Matn', 'ink'],
            ['Izoh', 'muted'],
            ['Brend ko‘ki', 'accent'],
            ['Fokus', 'focus'],
          ]
            .map(([l, k]) => color(l, 'theme.' + k))
            .join('') +
          '</div>',
      ) +
      sect(
        'Tipografiya',
        select('Interfeys', 'theme.font', fonts) +
          select('Sarlavha', 'theme.titleFont', {
            wide: 'Keng grotesk',
            condensed: 'Ixcham grotesk',
            serif: 'Serif',
          }) +
          range('Matn o‘lchami', 'theme.scale', 80, 120, '%'),
      ) +
      sect(
        'Shakl va harakat',
        range('Burchak radiusi', 'theme.radius', 0, 28, ' px') +
          range('O‘tish tezligi', 'theme.motion', 0, 500, ' ms') +
          range('Fon qorong‘iligi', 'theme.shade', 24, 90, '%'),
      ) +
      sect(
        'Fon',
        select('Asosiy fon', 'layout.wallMode', {
          product: 'Tanlangan mahsulot',
          fixed: 'Doimiy tasvir',
          plain: 'Tekis rang',
        }) + upload('Umumiy fon', 'layout.wallpaper', 'image'),
      )
    );
  }
  function structure() {
    const l = draft.layout,
      n = chosenNav(),
      i = draft.nav.indexOf(n);
    return (
      sect(
        'Bosh ekran',
        l.blocks
          .map((v, i) => move('blocks', i, l.blocks.length, blockNames[v], !l.hidden.includes(v)))
          .join('') +
          check('Yuqori panel', 'layout.header') +
          check('Pastki boshqaruv', 'layout.footer') +
          check('Platforma yozuvlari', 'layout.meta') +
          select('Sarlavha joyi', 'layout.align', { left: 'Chap', right: 'O‘ng' }) +
          select('Katalog zichligi', 'layout.density', {
            compact: 'Ixcham',
            regular: 'Me’yoriy',
            spacious: 'Keng',
          }) +
          select('Muqova formati', 'layout.tiles', { wide: 'Gorizontal', square: 'Kvadrat' }),
      ) +
      sect(
        'Navigatsiya',
        draft.nav
          .map((v, i) => move('nav', i, draft.nav.length, v.label, v.visible, v.id === 'home'))
          .join('') +
          choose(
            'Tahrirlanadigan bo‘lim',
            'nav',
            Object.fromEntries(draft.nav.map((x) => [x.id, x.label])),
            n.id,
          ) +
          field('Bo‘lim nomi', 'nav.' + i + '.label', 34) +
          select(
            'Bo‘lim ikoni',
            'nav.' + i + '.icon',
            Object.fromEntries(iconNames.map((k) => [k, k])),
          ),
      ) +
      sect(
        'Bosh ekrandagi tugmalar',
        l.actions
          .map((v, i) =>
            move(
              'actions',
              i,
              l.actions.length,
              {
                details: 'Batafsil',
                favorite: 'Istaklar',
                search: 'Qidirish',
                library: 'Kutubxona',
                center: 'Boshqaruv markazi',
              }[v],
            ),
          )
          .join('') +
          ['details', 'favorite', 'search', 'library', 'center']
            .map(
              (k) =>
                '<label class="studio-field"><span>' +
                {
                  details: 'Batafsil',
                  favorite: 'Istaklar',
                  search: 'Qidirish',
                  library: 'Kutubxona',
                  center: 'Boshqaruv markazi',
                }[k] +
                '</span><input data-cta="' +
                k +
                '" type="checkbox" ' +
                (l.actions.includes(k) ? 'checked' : '') +
                '></label>',
            )
            .join(''),
      ) +
      sect(
        'Boshqaruv markazi',
        ['search', 'library', 'preferences', 'intro']
          .map(
            (k) =>
              '<label class="studio-field"><span>' +
              {
                search: 'Qidirish',
                library: 'Kutubxona',
                preferences: 'Sozlamalar',
                intro: 'Intro',
              }[k] +
              '</span><input data-short="' +
              k +
              '" type="checkbox" ' +
              (l.shortcuts.includes(k) ? 'checked' : '') +
              '></label>',
          )
          .join(''),
      ) +
      sect(
        'Interfeys matnlari',
        choose(
          'Matn',
          'copy',
          Object.fromEntries(Object.entries(copyDefaults).map(([k, v]) => [k, v])),
          copyId,
        ) + field('Yangi yozuv', 'copy.' + copyId, 86),
      )
    );
  }
  function products() {
    const p = current(),
      i = draft.products.indexOf(p),
      path = 'products.' + i + '.';
    return (
      sect(
        'Mahsulotlar tartibi',
        draft.products
          .map((v, i) => move('products', i, draft.products.length, v.name, v.visible))
          .join('') +
          '<div class="field-actions">' +
          act('product-add', 'Mahsulot qo‘shish') +
          '</div>',
      ) +
      sect(
        'Mahsulot dizayni',
        choose(
          'Mahsulot',
          'product',
          Object.fromEntries(draft.products.map((p) => [p.id, p.name])),
          p.id,
        ) +
          field('Nomi', path + 'name', 55) +
          field('Kichik sarlavha', path + 'eyebrow', 62) +
          field('Tavsif', path + 'description', 480, true) +
          field('Yo‘nalish', path + 'category', 52) +
          select('Turi', path + 'kind', { game: 'O‘yin', app: 'Dastur' }) +
          field('Ishlanish holati', path + 'availability', 48) +
          field('Rejalashtirilgan nashr', path + 'release', 80) +
          field('O‘yinchilar', path + 'people', 40) +
          color('Mahsulot rangi', path + 'accent') +
          upload('Muqova', path + 'cover', 'image', false) +
          upload('Mahsulot foni', path + 'wallpaper', 'image') +
          '<p>Tasdiqlangan platformalar</p>' +
          ['pc', 'browser', 'mobile']
            .map(
              (k) =>
                '<label class="studio-field"><span>' +
                { pc: 'Windows PC', browser: 'Browser', mobile: 'Mobile' }[k] +
                '</span><input data-platform="' +
                k +
                '" type="checkbox" ' +
                (p.platforms.includes(k) ? 'checked' : '') +
                '></label>',
            )
            .join('') +
          '<div class="field-actions">' +
          act('product-view', 'Bosh ekranda ko‘rish') +
          '</div>',
      )
    );
  }
  function pages() {
    const p = page();
    let out = sect(
      'Maxsus sahifalar',
      '<p>Sarlavha, matn, rasm va boshqa bo‘limga o‘tish tugmalarini istalgan tartibda joylang.</p>' +
        act('page-add', 'Sahifa qo‘shish'),
    );
    if (!p) return out;
    const i = draft.pages.indexOf(p),
      pre = 'pages.' + i + '.';
    out += sect(
      'Sahifa',
      choose('Sahifa', 'page', Object.fromEntries(draft.pages.map((p) => [p.id, p.title])), p.id) +
        field('Sarlavha', pre + 'title', 52) +
        act('page-view', 'Sahifani ko‘rish') +
        ' ' +
        act('page-delete', 'Sahifani olib tashlash'),
    );
    out += sect(
      'Sahifa tarkibi',
      p.blocks
        .map((b, k) => {
          const base = pre + 'blocks.' + k + '.';
          return (
            '<div class="editor-group">' +
            move('pageBlocks', k, p.blocks.length, typeNames[b.type]) +
            (b.type === 'image'
              ? upload('Blok tasviri', base + 'value', 'image', false) +
                field('Rasm tavsifi', base + 'label', 70)
              : b.type === 'action'
                ? field('Tugma matni', base + 'label', 70) +
                  select(
                    'Manzil',
                    base + 'value',
                    Object.fromEntries(
                      [...baseRoutes, ...draft.pages.map((p) => p.id)].map((id) => [
                        id,
                        draft.nav.find((n) => n.id === id)?.label || id,
                      ]),
                    ),
                  )
                : field(
                    typeNames[b.type],
                    base + 'value',
                    b.type === 'heading' ? 110 : 1500,
                    b.type === 'text',
                  )) +
            act('block-delete', 'Olib tashlash', 'data-i="' + k + '"') +
            '</div>'
          );
        })
        .join('') +
        choose('Yangi blok', 'part', typeNames, partType) +
        act('block-add', 'Blok qo‘shish'),
    );
    return out;
  }
  function editions() {
    return (
      sect(
        'Dizayn fayli',
        '<p>Eksportga sozlamalar va yuklangan media fayllari kiradi. Import avval qoralamada ochiladi.</p><div class="field-actions">' +
          act('export', 'JSON eksport') +
          '<label class="upload-action">JSON import<input type="file" aria-label="JSON import" data-import accept=".json,application/json"></label>' +
          act('current', 'Joriy nashrni yuklash') +
          act('default', 'Zavod dizayni') +
          '</div>',
      ) +
      sect(
        'Nashrlar tarixi',
        '<p>Oldingi nashrni qoralamaga qaytaring. Qo‘llashda yangi versiya yaratiladi.</p>' +
          [...history, { revision: 0, at: '' }]
            .map(
              (v) =>
                '<div class="history-row"><span><strong>' +
                (v.revision ? 'Nashr ' + v.revision : 'Boshlang‘ich dizayn') +
                '</strong><small>' +
                esc(v.at ? new Date(v.at).toLocaleString('uz-UZ') : 'SysOne Obsidian') +
                '</small></span>' +
                act('restore', 'Qaytarish', 'data-rev="' + v.revision + '"') +
                '</div>',
            )
            .join(''),
      )
    );
  }
  function redraw(keep = true) {
    const pos = keep ? panel.querySelector('.studio-content')?.scrollTop || 0 : 0;
    panel.innerHTML =
      '<header class="studio-top"><div><div class="eyebrow">' +
      (standalone ? 'SHAXSIY NUSXA' : 'SYSONE OWNER') +
      '</div><h2 class="studio-title">Owner Studio</h2></div><div class="studio-tools"><button class="icon-btn" data-editor="preview" title="To‘liq ekran" aria-label="To‘liq ekran">' +
      icon('eye') +
      '</button><button class="icon-btn" data-editor="close" aria-label="Studiyani yopish">' +
      icon('close') +
      '</button></div></header><nav class="studio-tabs" aria-label="Tahrir bo‘limlari">' +
      Object.entries(tabs)
        .map(
          ([k, v]) =>
            '<button data-tab="' +
            k +
            '" aria-current="' +
            (tab === k) +
            '">' +
            esc(v) +
            '</button>',
        )
        .join('') +
      '</nav><div class="studio-content">' +
      { brand, appearance, structure, products, pages, edition: editions }[tab]() +
      '</div><footer class="studio-bottom"><span class="state" aria-live="polite"></span><div class="bar"><button class="studio-secondary" data-editor="preview">Ko‘rib chiqish</button><button class="studio-primary" data-editor="publish">' +
      (standalone ? 'Shu qurilmaga qo‘llash' : 'Nashr qilish') +
      '</button></div></footer>';
    panel.querySelector('.studio-content').scrollTop = pos;
    report();
  }
  function report() {
    const node = panel.querySelector('.state'),
      b = panel.querySelector('[data-editor=publish]');
    if (node) {
      node.textContent = failure || status || 'Joriy nashr · ' + state.revision;
      node.classList.toggle('studio-alert', !!failure);
    }
    if (b) b.disabled = saving || !!failure || same(draft, ctx.getPublished());
  }
  function queueSave() {
    clearTimeout(timer);
    timer = setTimeout(storeNow, 350);
  }
  function storeNow() {
    clearTimeout(timer);
    const data = { base, design: clone(draft) };
    write = write
      .catch(() => {})
      .then(() => put(draftKey, data))
      .catch(() => {
        status = 'Qoralama xotiraga yozilmadi. JSON eksportdan foydalaning.';
        report();
      });
    return write;
  }
  function changed(redrawForm = false) {
    failure = '';
    try {
      validate(draft, { inline: true });
      state.design = draft;
      ctx.render();
      status = 'Qoralama · ' + (standalone ? 'ushbu qurilma' : 'faqat Owner ko‘radi');
    } catch (e) {
      failure = e.message;
    }
    queueSave();
    if (redrawForm) redraw();
    else report();
  }
  async function open() {
    if (!state.owner || opening) return;
    if (state.editing) {
      show();
      return;
    }
    opening = true;
    try {
      const cached = await get(draftKey).catch(() => null);
      draft = ctx.getPublished();
      base = state.revision;
      failure = '';
      status = 'Joriy nashr · ' + base;
      if (cached?.design) {
        try {
          validate(cached.design, { inline: true });
          if (!same(cached.design, draft)) {
            draft = cached.design;
            base = cached.base;
            status =
              base === state.revision
                ? 'Saqlangan qoralama ochildi.'
                : 'Qoralama eski nashrga tegishli. Eksport qiling yoki joriy nashrni qaytaring.';
          }
        } catch {}
      }
      state.editing = true;
      state.design = draft;
      ctx.render();
      show();
      panel.querySelector('[data-tab="' + tab + '"]')?.focus();
    } finally {
      opening = false;
    }
  }
  function show() {
    panel.hidden = false;
    returnButton.hidden = true;
    document.body.classList.add('editing');
    document.body.classList.remove('inspecting');
    redraw();
  }
  function preview() {
    panel.hidden = true;
    returnButton.hidden = false;
    document.body.classList.add('inspecting');
    returnButton.focus();
  }
  async function close() {
    await storeNow();
    state.editing = false;
    panel.hidden = true;
    returnButton.hidden = true;
    document.body.classList.remove('editing', 'inspecting');
    ctx.restore();
    document.querySelector('#mast [data-act=studio]')?.focus();
  }
  async function action(k, b) {
    if (k === 'preview') return preview();
    if (k === 'close') return close();
    if (k === 'play') {
      ctx.boot();
      return;
    }
    if (k === 'publish') {
      if (saving) return;
      saving = true;
      failure = '';
      status = 'Saqlanmoqda…';
      report();
      try {
        const sending = clone(draft),
          r = await publish(sending, base);
        ctx.commit(r);
        base = r.revision;
        if (same(draft, sending)) draft = clone(r.design);
        state.design = draft;
        await storeNow();
        history = await getHistory().catch(() => history);
        status = 'Nashr ' + base + ' saqlandi.';
        toast(status);
        ctx.render();
      } catch (e) {
        status = e.message;
      } finally {
        saving = false;
        redraw();
      }
      return;
    }
    if (k === 'export') {
      const d = validate(clone(draft), { inline: true });
      download(JSON.stringify(await portable(d), null, 2), 'SysOne-design.json');
      return;
    }
    if (k === 'restore' || k === 'default' || k === 'current') {
      const latest = await readEdition();
      ctx.commit(latest, false);
      const d =
        k === 'current'
          ? clone(latest.design)
          : k === 'default'
            ? clone(DEFAULT)
            : await oldEdition(+b.dataset.rev);
      if (!d) throw Error('Nashr topilmadi.');
      draft = clone(d);
      base = state.revision;
      state.route = 'home';
      changed(true);
      return;
    }
    if (k === 'use-original' || k === 'use-vector') {
      draft.brand.logo = k === 'use-original' ? 'asset:original' : 'asset:symbol';
      changed(true);
      return;
    }
    if (k === 'clear') {
      const path = b.dataset.path;
      if (path.startsWith('icons.')) delete draft.icons[path.slice(6)];
      else set(path, '');
      if (path === 'boot.video' && draft.boot.mode === 'custom') draft.boot.mode = 'symbol';
      changed(true);
      return;
    }
    if (k === 'product-view') {
      state.selected = current().id;
      ctx.go('home');
      preview();
      return;
    }
    if (k === 'product-add') {
      if (draft.products.length >= 60) throw Error('Katalogda 60 tagacha mahsulot bo‘ladi.');
      const id = 'product-' + crypto.randomUUID().slice(0, 8);
      draft.products.push({
        ...clone(DEFAULT.products[1]),
        id,
        name: 'Yangi mahsulot',
        eyebrow: 'SYSONE',
        description: '',
        category: 'Dastur',
        cover: 'asset:glyph',
        release: '',
        platforms: [],
      });
      productId = id;
      changed(true);
      return;
    }
    if (k === 'page-add') {
      if (draft.pages.length >= 16) throw Error('16 tagacha qo‘shimcha sahifa kiritish mumkin.');
      const id = 'page-' + crypto.randomUUID().slice(0, 8),
        title = 'Yangi sahifa';
      draft.pages.push({ id, title, blocks: [] });
      draft.nav.push({ id, label: title, visible: true, icon: 'file' });
      pageId = id;
      changed(true);
      return;
    }
    if (k === 'page-delete') {
      const id = page().id;
      draft.pages = draft.pages.filter((x) => x.id !== id);
      draft.nav = draft.nav.filter((x) => x.id !== id);
      for (const pg of draft.pages)
        for (const bl of pg.blocks) if (bl.type === 'action' && bl.value === id) bl.value = 'home';
      state.route = 'home';
      pageId = '';
      changed(true);
      return;
    }
    if (k === 'page-view') {
      ctx.go(page().id);
      preview();
      return;
    }
    if (k === 'block-add') {
      const p = page();
      if (p.blocks.length >= 20) throw Error('Sahifada 20 tagacha blok bo‘ladi.');
      p.blocks.push({
        type: partType,
        value: { image: 'asset:symbol', action: 'home', heading: 'Sarlavha', text: 'Sahifa matni' }[
          partType
        ],
        label: partType === 'action' ? 'Bosh ekranga' : '',
      });
      changed(true);
      return;
    }
    if (k === 'block-delete') {
      page().blocks.splice(+b.dataset.i, 1);
      changed(true);
    }
  }
  panel.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    try {
      if (b.dataset.tab) {
        tab = b.dataset.tab;
        if (tab === 'edition') history = await getHistory();
        redraw(false);
        return;
      }
      if (b.dataset.move) {
        const kind = b.dataset.move,
          a =
            kind === 'blocks'
              ? draft.layout.blocks
              : kind === 'actions'
                ? draft.layout.actions
                : kind === 'pageBlocks'
                  ? page().blocks
                  : draft[kind],
          i = +b.dataset.i,
          j = i + Number(b.dataset.d);
        if (j >= 0 && j < a.length) [a[i], a[j]] = [a[j], a[i]];
        changed(true);
        return;
      }
      if (b.dataset.editor) await action(b.dataset.editor, b);
    } catch (err) {
      status = err.message;
      report();
    }
  });
  panel.addEventListener('input', (e) => {
    const el = e.target,
      path = el.dataset.bind;
    if (!path || el.tagName === 'SELECT' || el.type === 'checkbox') return;
    set(path, el.type === 'range' ? Number(el.value) : el.value);
    const v = panel.querySelector('[data-value="' + path + '"]');
    if (v) v.textContent = el.value + (el.dataset.unit || '');
    changed(false);
  });
  panel.addEventListener('change', async (e) => {
    const el = e.target;
    try {
      if (el.dataset.bind) {
        if (el.tagName === 'SELECT' || el.type === 'checkbox') {
          set(el.dataset.bind, el.type === 'checkbox' ? el.checked : el.value);
          changed(true);
        }
        return;
      }
      if (el.dataset.choose) {
        switch (el.dataset.choose) {
          case 'product':
            productId = el.value;
            break;
          case 'page':
            pageId = el.value;
            break;
          case 'icon':
            iconId = el.value;
            break;
          case 'nav':
            navId = el.value;
            break;
          case 'copy':
            copyId = el.value;
            break;
          case 'part':
            partType = el.value;
        }
        redraw();
        return;
      }
      if (el.dataset.toggle) {
        const k = el.dataset.toggle,
          i = +el.dataset.i;
        if (k === 'blocks') {
          const name = draft.layout.blocks[i];
          if (!el.checked && draft.layout.hidden.length >= 3) {
            el.checked = true;
            return;
          }
          draft.layout.hidden = el.checked
            ? draft.layout.hidden.filter((x) => x !== name)
            : [...draft.layout.hidden, name];
        } else {
          const x = draft[k][i];
          if (
            k === 'products' &&
            !el.checked &&
            draft.products.filter((p) => p.visible).length === 1
          ) {
            el.checked = true;
            return;
          }
          x.visible = el.checked;
        }
        changed(true);
        return;
      }
      if (el.dataset.cta) {
        const k = el.dataset.cta;
        if (!el.checked && draft.layout.actions.length === 1) {
          el.checked = true;
          return;
        }
        draft.layout.actions = el.checked
          ? [...draft.layout.actions, k]
          : draft.layout.actions.filter((x) => x !== k);
        changed(true);
        return;
      }
      if (el.dataset.short) {
        const v = el.dataset.short;
        draft.layout.shortcuts = el.checked
          ? [...draft.layout.shortcuts, v]
          : draft.layout.shortcuts.filter((x) => x !== v);
        changed(true);
        return;
      }
      if (el.dataset.platform) {
        const v = el.dataset.platform,
          p = current();
        p.platforms = el.checked ? [...p.platforms, v] : p.platforms.filter((x) => x !== v);
        changed(true);
        return;
      }
      if (el.dataset.upload && el.files[0]) {
        const p = el.dataset.upload,
          x = await importedFile(el.files[0], el.dataset.media);
        set(p, x);
        if (p === 'boot.video') draft.boot.mode = 'custom';
        if (p === 'layout.wallpaper') draft.layout.wallMode = 'fixed';
        changed(true);
        return;
      }
      if (el.hasAttribute('data-import') && el.files[0]) {
        const f = el.files[0];
        if (f.size > 100 * 1024 * 1024) throw Error('Dizayn fayli 100 MB dan oshdi.');
        const d = validate(JSON.parse(await f.text()), { inline: true });
        draft = clone(d);
        base = state.revision;
        changed(true);
        status = 'Import qoralamaga yuklandi.';
        report();
      }
    } catch (err) {
      status = err.message;
      el.value = '';
      report();
    }
  });
  panel.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  });
  returnButton.onclick = show;
  return { open, show };
}
