import { DEFAULT, clone, validate, eachMedia, mediaPattern, assetUrl } from './model.mjs';
export const standalone = !!globalThis.SYSONE_EMBED;
const prefix = '/api/project-one';
let opening;
function database() {
  if (!opening)
    opening = new Promise((resolve, reject) => {
      const r = indexedDB.open('sysone-project-one-editions', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('data');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(Error('Qurilmada saqlash imkoni yo‘q.'));
    });
  return opening;
}
export async function get(key) {
  const d = await database();
  return new Promise((resolve, reject) => {
    const r = d.transaction('data').objectStore('data').get(key);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
export async function put(key, data) {
  const d = await database();
  return new Promise((resolve, reject) => {
    const t = d.transaction('data', 'readwrite');
    t.objectStore('data').put(data, key);
    t.oncomplete = () => resolve();
    t.onabort = t.onerror = () => reject(t.error || Error('Saqlash uchun joy yetishmadi.'));
  });
}
async function api(path, options = {}) {
  const r = await fetch(prefix + path, {
    cache: 'no-store',
    credentials: 'same-origin',
    ...options,
  });
  let v;
  try {
    v = await r.json();
  } catch {
    throw Error('Dizayn xizmati javob bermadi.');
  }
  if (!r.ok) throw Error(v.message || 'So‘rov bajarilmadi.');
  return v;
}
export async function readEdition() {
  if (standalone && globalThis.SYSONE_RELEASE) {
    const r = globalThis.SYSONE_RELEASE;
    return {
      revision: r.revision,
      design: validate(r.design, { inline: true }),
      owner: false,
      profile: null,
    };
  }
  if (standalone) {
    const data = await get('published').catch(() => null);
    return {
      revision: data?.revision || 0,
      design: data?.design || clone(DEFAULT),
      owner: true,
      profile: null,
    };
  }
  const v = await api('/edition');
  validate(v.design);
  await put('cached-edition', v).catch(() => {});
  return v;
}
export async function getHistory() {
  if (standalone)
    return ((await get('history')) || []).map(({ revision, at }) => ({ revision, at }));
  return (await api('/history')).items;
}
export async function oldEdition(revision) {
  if (revision === 0) return clone(DEFAULT);
  if (standalone)
    return ((await get('history')) || []).find((z) => z.revision === revision)?.design;
  return (await api('/history/' + revision)).design;
}
async function localPublish(design, base) {
  const d = await database();
  return new Promise((resolve, reject) => {
    const tx = d.transaction('data', 'readwrite'),
      s = tx.objectStore('data');
    let err;
    tx.oncomplete = () => resolve(base + 1);
    tx.onerror = tx.onabort = () => reject(err || tx.error || Error('Nashr yozilmadi.'));
    const r = s.get('published');
    r.onsuccess = () => {
      if ((r.result?.revision || 0) !== base) {
        err = Error('Yangi nashr mavjud. Tahrirni eksport qiling va joriy nashrni qayta oching.');
        tx.abort();
        return;
      }
      const item = { revision: base + 1, at: new Date().toISOString(), design };
      const h = s.get('history');
      h.onsuccess = () => {
        s.put([item, ...(h.result || [])].slice(0, 12), 'history');
        s.put(item, 'published');
      };
    };
  });
}
async function convertRefs(d, convert) {
  const jobs = new Map();
  eachMedia(d, (ref, type) => {
    if (!jobs.has(ref)) jobs.set(ref, { type });
    return ref;
  });
  for (const [ref, entry] of jobs) entry.value = await convert(ref, entry.type);
  return eachMedia(d, (ref) => jobs.get(ref).value);
}
export function asData(blob) {
  return new Promise((ok, bad) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.onerror = () => bad(Error('Fayl o‘qilmadi.'));
    r.readAsDataURL(blob);
  });
}
export async function portable(d) {
  return convertRefs(clone(d), async (ref) => {
    if (!mediaPattern.test(ref)) return ref;
    const r = await fetch(assetUrl(ref));
    if (!r.ok) throw Error('Media fayli topilmadi.');
    return asData(await r.blob());
  });
}
export async function publish(design, base) {
  validate(design, { inline: true });
  if (standalone)
    return { revision: await localPublish(clone(design), base), design: clone(design) };
  const clean = await convertRefs(clone(design), async (ref, type) => {
    if (!ref.startsWith('data:')) return ref;
    const blob = await (await fetch(ref)).blob();
    return (
      await api('/media', { method: 'POST', headers: { 'content-type': blob.type }, body: blob })
    ).ref;
  });
  validate(clean);
  return {
    revision: (
      await api('/edition', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ base, design: clean }),
      })
    ).revision,
    design: clean,
  };
}
export async function importedFile(file, type) {
  const limit = ({ image: 10, video: 40, audio: 8 }[type] || 0) * 1024 * 1024;
  if (!file || !file.size || file.size > limit)
    throw Error('Fayl chegarasi ' + limit / 1048576 + ' MB.');
  if (type === 'image') {
    if (
      ![
        'image/png',
        'image/webp',
        'image/jpeg',
        'image/svg+xml',
        'image/x-icon',
        'image/vnd.microsoft.icon',
      ].includes(file.type)
    )
      throw Error('PNG, SVG, JPG, WebP yoki ICO tanlang.');
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const scale = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * scale));
      c.height = Math.max(1, Math.round(img.naturalHeight * scale));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL('image/webp', 0.92);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const mime =
    file.type.toLowerCase() ||
    { mp4: 'video/mp4', webm: 'video/webm', wav: 'audio/wav', mp3: 'audio/mpeg', ogg: 'audio/ogg' }[
      file.name.split('.').pop().toLowerCase()
    ];
  const allowed =
    type === 'video'
      ? ['video/mp4', 'video/webm']
      : ['audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/ogg'];
  if (!allowed.includes(mime))
    throw Error(type === 'video' ? 'MP4 yoki WebM tanlang.' : 'WAV, MP3 yoki OGG tanlang.');
  return asData(new Blob([file], { type: mime }));
}
export function download(data, name) {
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
