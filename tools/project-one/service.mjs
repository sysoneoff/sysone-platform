import {
  DEFAULT,
  clone,
  validate,
  eachMedia,
  mediaPattern,
} from '../../public/project-one/model.mjs';
const mimeTypes = {
  'image/png': ['image', 10],
  'image/jpeg': ['image', 10],
  'image/webp': ['image', 10],
  'video/mp4': ['video', 40],
  'video/webm': ['video', 40],
  'audio/wav': ['audio', 8],
  'audio/x-wav': ['audio', 8],
  'audio/mpeg': ['audio', 8],
  'audio/ogg': ['audio', 8],
};
const maxDesign = 524288,
  MiB = 1048576;
function issue(status, message) {
  return Object.assign(new Error(message), { status });
}
const json = (body, status = 200) =>
  Response.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
  });
export async function limited(request, max) {
  if (Number(request.headers.get('content-length') || 0) > max)
    throw issue(413, 'Fayl hajmi chegaradan oshdi.');
  if (!request.body) throw issue(400, 'Bo‘sh so‘rov.');
  const reader = request.body.getReader(),
    chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) {
        await reader.cancel();
        throw issue(413, 'Fayl hajmi chegaradan oshdi.');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  if (!size) throw issue(400, 'Bo‘sh so‘rov.');
  const result = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    result.set(c, at);
    at += c.length;
  }
  return result;
}
function recognize(m, b) {
  const str = (a, n) => String.fromCharCode(...b.subarray(a, a + n));
  if (b.length < 12) return false;
  switch (m) {
    case 'image/png':
      return (
        b[0] === 137 &&
        str(1, 3) === 'PNG' &&
        b[4] === 13 &&
        b[5] === 10 &&
        b[6] === 26 &&
        b[7] === 10
      );
    case 'image/jpeg':
      return b[0] === 255 && b[1] === 216 && b[2] === 255;
    case 'image/webp':
      return str(0, 4) === 'RIFF' && str(8, 4) === 'WEBP';
    case 'video/mp4':
      return str(4, 4) === 'ftyp';
    case 'video/webm':
      return b[0] === 26 && b[1] === 69 && b[2] === 223 && b[3] === 163;
    case 'audio/wav':
    case 'audio/x-wav':
      return str(0, 4) === 'RIFF' && str(8, 4) === 'WAVE';
    case 'audio/mpeg':
      return str(0, 3) === 'ID3' || (b[0] === 255 && (b[1] & 224) === 224);
    case 'audio/ogg':
      return str(0, 4) === 'OggS';
    default:
      return false;
  }
}
function originOK(r) {
  const o = r.headers.get('origin'),
    site = r.headers.get('sec-fetch-site');
  return (
    (!site || site === 'same-origin' || site === 'none') && (!o || o === new URL(r.url).origin)
  );
}
function byteRange(header, size) {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!m || (!m[1] && !m[2])) return false;
  let start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2])),
    end = m[1] && m[2] ? Math.min(size - 1, Number(m[2])) : size - 1;
  return Number.isSafeInteger(start) &&
    Number.isSafeInteger(end) &&
    start >= 0 &&
    end >= start &&
    start < size
    ? { start, end }
    : false;
}
export async function service(request, path, store, identify) {
  try {
    const method = request.method,
      match = /^media\/([a-f0-9]{64})$/.exec(path);
    if (match && (method === 'GET' || method === 'HEAD')) {
      const meta = await store.mediaInfo(match[1]);
      if (!meta) throw issue(404, 'Media topilmadi.');
      const range = byteRange(request.headers.get('range'), meta.bytes),
        headers = {
          'Content-Type': meta.mime,
          'Cache-Control': 'public, max-age=31536000, immutable',
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'none'",
          'Accept-Ranges': 'bytes',
          ETag: '"' + match[1] + '"',
        };
      if (range === false)
        return new Response(null, {
          status: 416,
          headers: { ...headers, 'Content-Range': 'bytes */' + meta.bytes },
        });
      if (range)
        headers['Content-Range'] = 'bytes ' + range.start + '-' + range.end + '/' + meta.bytes;
      headers['Content-Length'] = String(range ? range.end - range.start + 1 : meta.bytes);
      const body = method === 'HEAD' ? null : await store.readMedia(match[1], range);
      if (method !== 'HEAD' && !body) throw issue(404, 'Media topilmadi.');
      return new Response(body, { status: range ? 206 : 200, headers });
    }
    const identity = await identify();
    if (path === 'edition' && method === 'GET') {
      const row = await store.latest();
      return json({
        revision: row?.revision || 0,
        design: row ? JSON.parse(row.design) : clone(DEFAULT),
        owner: identity.owner,
        profile: identity.profile || null,
      });
    }
    if (!identity.owner) throw issue(403, 'Faqat Owner o‘zgartirish kiritishi mumkin.');
    if (method === 'POST' && !originOK(request))
      throw issue(403, 'So‘rov manbasi qabul qilinmadi.');
    if (path === 'history' && method === 'GET') return json({ items: await store.history() });
    if (/^history\/[1-9]\d{0,9}$/.test(path) && method === 'GET') {
      const row = await store.version(Number(path.split('/')[1]));
      if (!row) throw issue(404, 'Nashr topilmadi.');
      return json({ revision: row.revision, design: JSON.parse(row.design) });
    }
    if (path === 'media' && method === 'POST') {
      const mime = (request.headers.get('content-type') || '').split(';')[0].toLowerCase();
      if (!Object.hasOwn(mimeTypes, mime)) throw issue(415, 'Media formati qabul qilinmadi.');
      const bytes = await limited(request, mimeTypes[mime][1] * MiB);
      if (!recognize(mime, bytes)) throw issue(415, 'Media tarkibi turiga mos emas.');
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (n) =>
        n.toString(16).padStart(2, '0'),
      ).join('');
      await store.saveMedia(hash, mime, bytes);
      return json({ ref: 'media:' + hash }, 201);
    }
    if (path === 'edition' && method === 'POST') {
      const input = await limited(request, maxDesign);
      let base, design;
      try {
        ({ base, design } = JSON.parse(new TextDecoder().decode(input)));
        validate(design);
      } catch (e) {
        throw issue(400, e.message || 'Dizayn yaroqsiz.');
      }
      if (!Number.isSafeInteger(base) || base < 0 || base > 1e9)
        throw issue(400, 'Nashr raqami yaroqsiz.');
      const refs = new Map();
      eachMedia(design, (ref, type) => {
        if (mediaPattern.test(ref)) {
          const id = ref.slice(6);
          if (refs.has(id) && refs.get(id) !== type) throw issue(400, 'Media turi mos emas.');
          refs.set(id, type);
        }
        return ref;
      });
      for (const [id, type] of refs) {
        const m = await store.mediaInfo(id);
        if (!m || mimeTypes[m.mime]?.[0] !== type)
          throw issue(400, 'Bog‘langan media topilmadi yoki turi mos emas.');
      }
      const revision = await store.append(base, JSON.stringify(design), identity.id);
      if (!revision)
        throw issue(
          409,
          'Yangi nashr mavjud. Qoralamani eksport qiling va joriy nashrni qayta oching.',
        );
      return json({ revision }, 201);
    }
    throw issue(404, 'Manzil topilmadi.');
  } catch (e) {
    return json(
      { message: e.status ? e.message : 'Dizayn xizmati hozir javob bermayapti.' },
      e.status || 503,
    );
  }
}
