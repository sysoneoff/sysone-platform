import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import {
  mkdirSync,
  readFileSync,
  statSync,
  existsSync,
  renameSync,
  writeFileSync,
  unlinkSync,
  createReadStream,
} from 'node:fs';
import path from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { spawn } from 'node:child_process';
import { Readable } from 'node:stream';
import { service, limited } from './service.mjs';
import { standaloneHTML } from './export-lib.mjs';
import { eachMedia, mediaPattern } from '../../public/project-one/model.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)),
  root = path.resolve(here, '../..'),
  pub = path.join(root, 'public/project-one');
const data = process.env.SYSONE_STUDIO_DATA || path.join(homedir(), '.sysone', 'project-one');
mkdirSync(path.join(data, 'media'), { recursive: true, mode: 0o700 });
const sql = new DatabaseSync(path.join(data, 'editions.sqlite'));
sql.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
sql.exec(readFileSync(path.join(root, 'database/migrations/project_one_design.sql'), 'utf8'));
const viewer = path.join(data, 'viewer');
mkdirSync(viewer, { recursive: true, mode: 0o700 });
function writeViewer(row) {
  const dest = path.join(viewer, 'index.html');
  if (!row) {
    if (existsSync(dest)) unlinkSync(dest);
    return;
  }
  const cache = new Map(),
    design = JSON.parse(row.design);
  eachMedia(design, (ref) => {
    if (!mediaPattern.test(ref)) return ref;
    if (!cache.has(ref)) {
      const id = ref.slice(6),
        m = sql.prepare('SELECT mime FROM project_one_media WHERE digest=?').get(id);
      cache.set(
        ref,
        'data:' +
          m.mime +
          ';base64,' +
          readFileSync(path.join(data, 'media', id)).toString('base64'),
      );
    }
    return cache.get(ref);
  });
  const tmp = path.join(viewer, 'edition-' + randomBytes(8).toString('hex') + '.tmp');
  try {
    writeFileSync(tmp, standaloneHTML({ revision: row.revision, design }), { mode: 0o600 });
    renameSync(tmp, dest);
  } finally {
    if (existsSync(tmp)) unlinkSync(tmp);
  }
}
function latest() {
  return sql
    .prepare('SELECT revision,design FROM project_one_design ORDER BY revision DESC LIMIT 1')
    .get();
}
function repairViewer() {
  sql.exec('BEGIN IMMEDIATE');
  try {
    writeViewer(latest());
    sql.exec('COMMIT');
  } catch (e) {
    sql.exec('ROLLBACK');
    throw e;
  }
}
repairViewer();
const store = {
  latest,
  history: () =>
    sql
      .prepare(
        'SELECT revision,created_at AS at FROM project_one_design ORDER BY revision DESC LIMIT 40',
      )
      .all(),
  version: (n) =>
    sql.prepare('SELECT revision,design FROM project_one_design WHERE revision=?').get(n),
  append(base, design, author) {
    sql.exec('BEGIN IMMEDIATE');
    let replaced = false;
    try {
      const current = latest();
      if ((current?.revision || 0) !== base) {
        sql.exec('ROLLBACK');
        return 0;
      }
      const revision = base + 1;
      sql
        .prepare(
          'INSERT INTO project_one_design(revision,design,author,created_at) VALUES(?,?,?,?)',
        )
        .run(revision, design, author, new Date().toISOString());
      writeViewer({ revision, design });
      replaced = true;
      sql.exec('COMMIT');
      return revision;
    } catch (e) {
      try {
        sql.exec('ROLLBACK');
      } catch {
        /* The commit may already have ended the transaction. */
      }
      if (replaced) repairViewer();
      throw e;
    }
  },
  mediaInfo: (id) => sql.prepare('SELECT mime,bytes FROM project_one_media WHERE digest=?').get(id),
  readMedia: (id, range) =>
    Readable.toWeb(
      createReadStream(
        path.join(data, 'media', id),
        range ? { start: range.start, end: range.end } : {},
      ),
    ),
  saveMedia(id, mime, b) {
    const dest = path.join(data, 'media', id);
    if (!existsSync(dest)) {
      const tmp = dest + '.' + randomBytes(8).toString('hex');
      writeFileSync(tmp, b, { mode: 0o600 });
      try {
        renameSync(tmp, dest);
      } catch (e) {
        if (!existsSync(dest)) throw e;
        if (existsSync(tmp)) unlinkSync(tmp);
      }
    }
    sql
      .prepare('INSERT OR IGNORE INTO project_one_media VALUES (?,?,?)')
      .run(id, mime, b.byteLength);
  },
};
const port = Number(process.env.SYSONE_STUDIO_PORT || 4837);
if (!Number.isInteger(port) || port < 0 || port > 65535)
  throw Error('SYSONE_STUDIO_PORT yaroqsiz.');
const launch = randomBytes(32).toString('hex'),
  session = randomBytes(32).toString('hex');
let expiresAt = 0;
let used = false,
  base = '';
const safeEqual = (a, b) =>
  typeof a === 'string' &&
  a.length === b.length &&
  timingSafeEqual(Buffer.from(a, 'ascii'), Buffer.from(b, 'ascii'));
const types = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4',
};
const apiPrefix = '/api/project-one/';
async function handle(req) {
  const url = new URL(req.url);
  if (url.host !== new URL(base).host) return new Response(null, { status: 403 });
  if (url.pathname === '/owner-session' && req.method === 'POST') {
    const origin = req.headers.get('origin');
    if (origin !== base || used) return new Response(null, { status: 403 });
    let payload;
    try {
      payload = JSON.parse(new TextDecoder().decode(await limited(req, 1024)));
    } catch {
      return new Response(null, { status: 400 });
    }
    if (!safeEqual(payload.token, launch)) return new Response(null, { status: 403 });
    used = true;
    expiresAt = Date.now() + 12 * 60 * 60 * 1000;
    return new Response(null, {
      status: 204,
      headers: {
        'set-cookie':
          'sysone_studio=' + session + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200',
        'Cache-Control': 'no-store',
      },
    });
  }
  if (url.pathname.startsWith(apiPrefix)) {
    const token = (req.headers.get('cookie') || '')
      .split(/;\s*/)
      .find((s) => s.startsWith('sysone_studio='))
      ?.slice(14);
    return service(req, url.pathname.slice(apiPrefix.length), store, async () => ({
      owner: Date.now() < expiresAt && safeEqual(token, session),
      id: 'local-owner',
    }));
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return new Response(null, { status: 405 });
  const p = decodeURIComponent(url.pathname);
  if (p === '/') return Response.redirect(base + '/project-one/index.html', 302);
  if (!p.startsWith('/project-one/')) return new Response(null, { status: 404 });
  const file = path.resolve(pub, p.slice('/project-one/'.length) || 'index.html');
  if (!file.startsWith(pub + path.sep) || !existsSync(file) || !statSync(file).isFile())
    return new Response(null, { status: 404 });
  const mime = types[path.extname(file)];
  if (!mime) return new Response(null, { status: 404 });
  return new Response(req.method === 'HEAD' ? null : Readable.toWeb(createReadStream(file)), {
    headers: {
      'Content-Type': mime,
      'Content-Length': String(statSync(file).size),
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-cache',
      'Referrer-Policy': 'no-referrer',
    },
  });
}
const server = http.createServer(async (req, res) => {
  try {
    const method = req.method || 'GET',
      host = req.headers.host;
    if (host !== new URL(base).host) {
      res.writeHead(403).end();
      return;
    }
    const r = new Request(base + req.url, {
      method,
      headers: req.headers,
      ...(method === 'GET' || method === 'HEAD'
        ? {}
        : { body: Readable.toWeb(req), duplex: 'half' }),
    });
    const out = await handle(r);
    res.writeHead(out.status, Object.fromEntries(out.headers));
    if (out.body)
      Readable.fromWeb(out.body)
        .on('error', () => res.destroy())
        .pipe(res);
    else res.end();
  } catch {
    if (!res.headersSent) res.writeHead(400);
    res.end();
  }
});
let retriedPort = false;
server.on('error', (error) => {
  if (error.code === 'EADDRINUSE' && !retriedPort && !process.env.SYSONE_STUDIO_PORT) {
    retriedPort = true;
    server.listen(0, '127.0.0.1');
    return;
  }
  console.error('Owner Studio ochilmadi. ' + error.message);
  process.exitCode = 1;
});
server.once('listening', () => {
  base = 'http://127.0.0.1:' + server.address().port;
  const owner = base + '/project-one/index.html#key=' + launch;
  console.log('SysOne Project One\nHome  ' + base + '/\nOwner ' + owner);
  if (process.argv.includes('--desktop') && process.platform === 'win32') {
    const exe = path.join(root, 'SysOne.exe');
    const p = spawn(exe, ['--studio', owner], { stdio: 'ignore' });
    p.on('error', () => console.error('SysOne.exe ochilmadi. Yuqoridagi Owner havolasini oching.'));
    p.once('exit', () => server.close(() => sql.close()));
  }
  if (process.argv.includes('--open')) {
    const os = process.platform,
      command = os === 'win32' ? 'rundll32.exe' : os === 'darwin' ? 'open' : 'xdg-open';
    const args = os === 'win32' ? ['url.dll,FileProtocolHandler', owner] : [owner];
    const p = spawn(command, args, { detached: true, stdio: 'ignore' });
    p.on('error', () => {});
    p.unref();
  }
});

server.listen(port, '127.0.0.1');
