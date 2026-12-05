import {
  $,
  state,
  api,
  el,
  btn,
  item,
  list,
  empty,
  sheet,
  close,
  form,
  notify,
  refresh,
} from './ui.mjs';
import { DEFAULT, clone, validate, cueNames, iconNames } from '../model.mjs';
import { useEdition, loadDesign } from './design.mjs';
import { ticket } from './screens.mjs';
const columns = [
  ['name', 'Brend nomi', 'brand.name', 'text'],
  ['accent', 'Asosiy rang', 'theme.accent', 'color'],
  ['focus', 'Fokus rangi', 'theme.focus', 'color'],
  ['canvas', 'Asosiy fon rangi', 'theme.canvas', 'color'],
  ['muted', 'Ikkinchi darajali matn rangi', 'theme.muted', 'color'],
  ['surface', 'Panel rangi', 'theme.surface', 'color'],
  ['ink', 'Matn rangi', 'theme.ink', 'color'],
  ['radius', 'Burchak radiusi (0–28)', 'theme.radius', 'number'],
  ['motion', 'Animatsiya (0–500 ms)', 'theme.motion', 'number'],
  ['scale', 'Matn o‘lchami (80–120%)', 'theme.scale', 'number'],
  ['bootMs', 'Intro davomiyligi (250–6000 ms)', 'experience.bootMs', 'number'],
];
async function studio(path, options) {
  const r = await fetch('/api/project-one/' + path, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...options,
  });
  const v = await r.json();
  if (!r.ok) throw Error(v.error || 'Nashr bajarilmadi.');
  return v;
}
async function publish(base, design) {
  validate(design);
  return studio('edition', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ base, design }),
  });
}
const sx = {
  tiles: ['store', 'library', 'support'],
  labels: {},
  sounds: {},
  bootMs: 1200,
};
async function designer(go) {
  const fresh = await studio('edition'),
    base = fresh.revision;
  const draft = clone(base ? fresh.design : DEFAULT);
  if (!base) {
    draft.boot.mode = 'instant';
    draft.boot.sound = true;
    draft.boot.audio = '';
    draft.layout.tiles = 'square';
    draft.layout.wallMode = 'fixed';
    draft.products = [];
  }
  draft.experience ??= clone(sx);
  const fields = columns.map(([key, label, path, type]) => {
    const [obj, k] = path.split('.');
    return [key, label, type, draft[obj][k]];
  });
  fields.push(
    [
      'tiles',
      'Bosh ekran plitkalari (vergul bilan)',
      'text',
      draft.experience.tiles.join(', '),
    ],
    [
      'mode',
      'Intro',
      'select',
      draft.boot.mode === 'off' ? 'off' : 'instant',
      [
        ['instant', 'Oq logotip · Fade Boot'],
        ['off', 'O‘chirilgan'],
      ],
    ],
    ['sound', 'Startup ovozi', 'checkbox', draft.boot.sound],
  );
  const extras = el('div', { class: 'controls' });
  const mediaFields = [
    ['Logo', 'brand', 'logo', 'image/png,image/jpeg,image/webp'],
    ['Ilova ikonkasi', 'brand', 'icon', 'image/png,image/jpeg,image/webp'],
    ['Wallpaper', 'layout', 'wallpaper', 'image/png,image/jpeg,image/webp'],
    ['Startup audio', 'boot', 'audio', 'audio/wav,audio/mpeg,audio/ogg'],
  ];
  let uploads = 0;
  function mediaInput(title, accept, assign) {
    const input = el('input', { type: 'file', accept });
    input.onchange = async () => {
      const file = input.files[0];
      if (!file) return;
      const update = assign();
      input.disabled = true;
      uploads++;
      try {
        const record = await studio('media', {
          method: 'POST',
          headers: { 'content-type': file.type },
          body: file,
        });
        update(record.ref);
        notify(title + ' qoralamaga qo‘shildi.');
      } catch (error) {
        notify(error.message);
      } finally {
        input.disabled = false;
        input.value = '';
        uploads--;
      }
    };
    return el('label', {}, title, input);
  }
  for (const [title, group, key, accept] of mediaFields)
    extras.append(
      mediaInput(title, accept, () => (ref) => {
        draft[group][key] = ref;
      }),
    );
  const iconSelect = el(
    'select',
    { ariaLabel: 'Tizim belgisi' },
    iconNames.map((key) => el('option', { value: key }, key)),
  );
  extras.append(
    el(
      'details',
      {},
      el('summary', {}, 'Tizim ikonkalari'),
      el('label', {}, 'Tizim belgisi', iconSelect),
      mediaInput('Belgi uchun rasm', 'image/png,image/jpeg,image/webp', () => {
        const key = iconSelect.value;
        return (ref) => {
          draft.icons[key] = ref;
        };
      }),
      btn('Asl belgini tiklash', () => {
        delete draft.icons[iconSelect.value];
        notify('Asl belgi qoralamaga qaytarildi.');
      }),
    ),
  );
  const layout = el('textarea', {
    rows: 10,
    ariaLabel: 'Sahifa va navigatsiya sozlamalari',
    value: JSON.stringify(
      {
        nav: draft.nav,
        pages: draft.pages,
        layout: draft.layout,
        copy: draft.copy,
      },
      null,
      2,
    ),
  });
  extras.append(
    el(
      'details',
      {},
      el('summary', {}, 'Sahifalar va navigatsiya'),
      el(
        'p',
        { class: 'muted' },
        'Navigatsiya tartibi, sahifa bloklari, bosh ekran joylashuvi va tugma nomlari.',
      ),
      layout,
    ),
  );
  const advanced = el('textarea', {
    rows: 7,
    ariaLabel: 'Til matnlari va hodisa tovushlari',
    value: JSON.stringify(
      { labels: draft.experience.labels, sounds: draft.experience.sounds },
      null,
      2,
    ),
  });
  extras.append(
    el(
      'details',
      {},
      el('summary', {}, 'Tarjimalar va hodisa tovushlari'),
      el(
        'p',
        { class: 'muted' },
        'Til kalitlari — uz, uz-Cyrl, ru, en. Hodisalar — ' +
          cueNames.join(', ') +
          '.',
      ),
      advanced,
    ),
  );
  const details = el(
    'details',
    {},
    el('summary', {}, 'Logo, intro va resurslar'),
    extras,
  );
  const f = form(fields, 'Qoralamani ko‘rib chiqish', async (v) => {
    if (uploads) {
      notify('Media yuklanmoqda. Tugagach qoralamani oching.');
      return;
    }
    const pageConfig = JSON.parse(layout.value);
    if (
      draft.layout.wallpaper !==
      (fresh.revision
        ? fresh.design.layout.wallpaper
        : DEFAULT.layout.wallpaper)
    )
      pageConfig.layout.wallpaper = draft.layout.wallpaper;
    for (const key of ['nav', 'pages', 'layout', 'copy'])
      draft[key] = pageConfig[key];
    for (const [k, , path] of columns) {
      const [obj, prop] = path.split('.');
      draft[obj][prop] = v[k];
    }
    draft.experience.tiles = v.tiles
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const values = JSON.parse(advanced.value);
    draft.experience.labels = values.labels;
    draft.experience.sounds = values.sounds;
    draft.boot.mode = v.mode;
    draft.boot.sound = v.sound;
    validate(draft);
    useEdition({ revision: Math.max(1, base), design: draft });
    close();
    const banner = el(
      'div',
      { id: 'previewBar', class: 'actions' },
      el('strong', {}, 'Owner · Mahalliy ko‘rinish'),
      btn('Nashr qilish', async () => {
        await publish(base, draft);
        banner.remove();
        await loadDesign();
        await go('owner');
        notify('Dizayn nashr qilindi.');
      }),
      btn('Bekor qilish', () => {
        location.reload();
      }),
    );
    await go('home');
    document.body.append(banner);
  });
  sheet('Interfeys tahriri', f, details);
}
async function history(go) {
  const [items, latest] = await Promise.all([
    studio('history'),
    studio('edition'),
  ]);
  sheet(
    'Dizayn nashrlari',
    list(
      items.items.length ? null : empty('Nashrlar yo‘q'),
      ...items.items.map((x) =>
        item('Nashr ' + x.revision, x.at, [
          btn('Shu dizaynni qaytarish', async () => {
            const old = await studio('history/' + x.revision);
            await publish(latest.revision, old.design);
            await loadDesign();
            await go('owner');
          }),
        ]),
      ),
    ),
  );
}
async function catalogEditor(go) {
  const d = await api('owner/catalog');
  const edit = (x = {}, external = !!x.external_url) =>
    sheet(
      'Mahsulot nashri',
      form(
        [
          ['product', 'ID', 'text', x.product || ''],
          ['name', 'Nomi', 'text', x.name || ''],
          ['about', 'Tavsif', 'textarea', x.about || ''],
          [
            'kind',
            'Tur',
            'select',
            x.kind || 'SOFTWARE',
            [
              ['SOFTWARE', 'Dastur'],
              ['GAME', 'O‘yin'],
              ['THEME', 'Mavzu'],
            ],
          ],
          ['price', 'Narx (SB)', 'number', x.price ?? 0],
          ...(external ? [
            ['url', 'Mahsulotning HTTPS launch endpointi', 'url', x.external_url || ''],
            ['keyHash', 'Server maxfiy kalitining SHA-256 hashi (64 hex)', 'text', ''],
          ] : []),
          [
            'base',
            'Joriy tahrir',
            'number',
            d.items.find((r) => r.product === x.product)?.revision || 0,
          ],
          [
            'state',
            'Holat',
            'select',
            'draft',
            [
              ['draft', 'Qoralama'],
              ['live', 'Nashr qilish'],
              ['hidden', 'Katalogdan olish'],
            ],
          ],
        ],
        'Saqlash',
        async (v) => {
          const {url,keyHash,...record} = v;
          if (external && !/^[a-f0-9]{64}$/.test(keyHash)) throw Error('64 belgili SHA-256 hash kiriting, maxfiy kalitni emas.');
          await api('owner/catalog', {...record, package: external ? null : x.package_digest || null, ...(external ? {external:{url,keyHash}} : {})});
          await catalogEditor(go);
        },
      ),
    );
  const upload = el('input', {
    type: 'file',
    multiple: true,
    ariaLabel: 'Imzolangan paket papkasi',
  });
  upload.setAttribute('webkitdirectory', '');
  upload.onchange = async () => {
    try {
      const files = Array.from(upload.files),
        env = files.find((f) => f.name === 'envelope.json');
      if (!env) throw Error('envelope.json topilmadi.');
      for (const f of files.filter((f) =>
        /\/objects\/[a-f0-9]{64}$/.test(f.webkitRelativePath),
      ))
        await api('owner/objects/' + f.name, undefined, {
          method: 'PUT',
          headers: { 'content-type': 'application/octet-stream' },
          body: f,
        });
      const p = await api('owner/package', JSON.parse(await env.text()));
      const record = d.items.find((r) => r.product === p.product);
      if (!record) throw Error('Qoralama topilmadi.');
      edit({ ...record, package_digest: p.digest });
    } catch (e) {
      notify(e.message);
    }
  };
  sheet(
    'Katalog nashrlari',
    btn('Imzolangan paket qoralamasi', () => edit()),
    btn('Tashqi Web mahsulot qo‘shish', () => edit({}, true)),
    el('p', {class:'muted'}, 'Tashqi mahsulot serveri SysOne ruxsatini tekshirishi shart. Kalitning o‘zi emas, SHA-256 hashi kiritiladi.'),
    el('label', {}, 'Imzolangan paket papkasini qo‘shish', upload),
    list(
      d.items.map((x) =>
        item(x.name, x.state + ' · v' + x.revision + ' · ' + x.price + ' SB', [
          btn('Tahrir / qaytarish', () => edit(x)),
          ...(x.state === 'live' && d.items.find(r => r.product === x.product && r.state !== 'draft') === x ? [btn('Katalogdan yashirish', () => sheet('Mahsulot yashirilsinmi?', btn('Tasdiqlash', async () => { await api('owner/catalog', {product:x.product, name:x.name, about:x.about, kind:x.kind, price:x.price, base:d.items.find(r => r.product === x.product).revision, state:'hidden'}); await catalogEditor(go); }))) ] : []),
        ]),
      ),
    ),
  );
}
async function multiplayerEditor() {
  const {items}=await api('owner/multiplayer');
  sheet('SysOne Multiplayer · EOS',el('p',{class:'muted'},'Umumiy EOS konfiguratsiyasi. Hozircha native SDK va haqiqiy ulanish sinovi talab qilinadi. Maxfiy client secret bu yerga kiritilmaydi.'),
    el('a',{class:'link',href:'https://dev.epicgames.com/portal/',target:'_blank',rel:'noopener noreferrer'},'Epic Developer Portal'),
    items.length ? list(...items.map(g=>item(g.name,g.configuration ? 'Sozlangan · ulanish tekshirilmagan' : 'Sozlanmagan',[
      btn('Sozlash',()=>{
        const c=g.configuration||{};
        sheet(g.name,form([
          ['eosProductId','EOS Product ID','text',c.eosProductId||''],
          ['sandboxId','Sandbox ID','text',c.sandboxId||''],
          ['deploymentId','Deployment ID','text',c.deploymentId||''],
          ['clientId','Restricted game Client ID','text',c.clientId||''],
          ['protocol','Multiplayer protokol versiyasi','text',c.protocol||'1'],
          ['maxPlayers','O‘yinchilar soni','number',c.maxPlayers||6],
          ['enabled','SDK konfiguratsiyasini berish','checkbox',c.enabled||false]
        ],'Saqlash',async v=>{
          await api('owner/multiplayer',{...v,product:g.product,base:c.revision||0});
          notify('EOS konfiguratsiyasi saqlandi. Ulanish hali tasdiqlanmagan.');
          await multiplayerEditor();
        }));
      })
    ]))) : empty('O‘yinlar mavjud emas','Avval GAME turidagi mahsulotni katalogda nashr qiling.'));
}

export async function owner(go) {
  const me = state.me;
  if (!me?.scopes.length) return empty('Boshqaruv vakolati kerak');
  if (!me.elevated)
    return form(
      [['code', 'Autentifikator kodi']],
      'Vakolatni tasdiqlash',
      async (v) => {
        await api('auth/step-up', v);
        await refresh();
        await go('owner');
      },
    );
  const has = (s) => me.scopes.includes(s),
    ops = [];
  const action = (label, route, fields) =>
    btn(label, () =>
      sheet(
        label,
        form(fields, 'Tasdiqlash', async (v) => {
          const d = await api(route, v);
          sheet(
            label,
            d.code
              ? el('code', {}, d.code)
              : item('Saqlandi', d.id || d.revision || ''),
          );
        }),
      ),
    );
  if (has('design.publish'))
    ops.push(
      btn('Interfeys va brend', () => designer(go)),
      btn('Dizayn nashrlari', () => history(go)),
      el(
        'a',
        { class: 'link', href: '../index.html#studio' },
        'Kengaytirilgan Owner Studio',
      ),
    );
  if (has('catalog.write'))
    ops.push(
      btn('Katalog va paketlar', () => catalogEditor(go)),
      btn('Multiplayer · Epic Online Services', () => multiplayerEditor()),

    );
  if (has('finance.manage'))
    ops.push(
      action('Promokod chiqarish', 'owner/promo', [
        ['amount', 'Bir kod qiymati (SB)', 'number', 1],
        ['cap', 'Ishlatishlar limiti', 'number', 1],
        ['hours', 'Amal qilish soati', 'number', 1],
      ]),
      action('Xaridni qaytarish', 'owner/refund', [
        ['order', 'Buyurtma ID'],
        ['reason', 'Sabab'],
      ]),
      action('A’zolik tarifi', 'owner/plan', [
        ['id', 'Tarif ID'],
        ['base', 'Joriy tahrir', 'number', 0],
        ['name', 'Nomi'],
        ['price', 'Narx (SB)', 'number', 0],
        ['days', 'Kun', 'number', 30],
        ['extraBytes', 'Qo‘shimcha xotira (bayt)', 'number', 0],
        ['live', 'Nashr qilish', 'checkbox', false],
      ]),
    );
  if (has('support.manage'))
    ops.push(
      btn('Murojaatlar', async () => {
        const { items } = await api('owner/tickets');
        sheet(
          'Murojaatlar',
          list(
            items.length ? null : empty('Murojaatlar yo‘q'),
            ...items.map((t) =>
              item(t.subject, t.status, [
                btn('Ochish', () => ticket(t.id, true, go)),
              ]),
            ),
          ),
        );
      }),
      action('Qo‘llanma yozish', 'owner/guide', [
        ['id', 'ID'],
        ['locale', 'Til', 'text', 'uz'],
        ['base', 'Joriy tahrir', 'number', 0],
        ['title', 'Sarlavha'],
        ['body', 'Matn', 'textarea'],
        ['publish', 'Nashr qilish', 'checkbox', false],
      ]),
    );
  if (has('owner'))
    ops.push(
      action('Admin vakolati', 'owner/grants', [
        ['user', 'Akkaunt ID'],
        [
          'scope',
          'Vakolat',
          'select',
          'catalog.write',
          [
            'catalog.write',
            'finance.manage',
            'support.manage',
            'design.publish',
            'platform.audit',
          ].map((x) => [x, x]),
        ],
        [
          'grant',
          'Vakolat berish (o‘chirilsa bekor qilinadi)',
          'checkbox',
          true,
        ],
      ]),
    );
  if (has('platform.audit'))
    ops.push(
      btn('Audit jurnali', async () => {
        const { items } = await api('owner/audit');
        sheet(
          'Audit jurnali',
          list(items.map((x) => item(x.action, x.subject + ' · ' + x.created))),
        );
      }),
    );
  return el('div', { class: 'toolsGrid' }, ops);
}
