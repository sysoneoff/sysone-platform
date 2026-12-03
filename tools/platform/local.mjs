import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';
import { mkdir, readFile, writeFile, stat, rename } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import { localDB, root } from './local-db.mjs';
import { renewDue } from './renewals.mjs';
import { platform, configuration } from './service.mjs';
import { session, reqToken, checkAccess, uuid } from './common.mjs';
import { service as design } from '../project-one/service.mjs';
export async function serve(options = {}) {
  const dir = path.resolve(
    options.dir ||
      process.env.SYSONE_LOCAL_DATA ||
      path.join(os.homedir(), '.sysone', 'platform-staging'),
  );
  const db = localDB(dir);
  for (const purpose of ['factor', 'cloud']) {
    const p = path.join(dir, purpose + '.key');
    try {
      await writeFile(p, randomBytes(32).toString('hex'), {
        mode: 0o600,
        flag: 'wx',
      });
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
  }
  const cfg = {
    ...configuration(process.env),
    factorKey: (await readFile(path.join(dir, 'factor.key'), 'utf8')).trim(),
    cloudKey: (await readFile(path.join(dir, 'cloud.key'), 'utf8')).trim(),
    partySize: 4,
    ...options.config,
    localStaging: true,
    oauth: [],
  };
  try {
    cfg.packageKey ??= JSON.parse(
      await readFile(path.join(dir, 'product-key.json'), 'utf8'),
    );
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  if (options.mailDir || process.env.SYSONE_LOCAL_MAIL_DIR) {
    const mail = path.resolve(
      options.mailDir || process.env.SYSONE_LOCAL_MAIL_DIR,
    );
    await mkdir(mail, { recursive: true, mode: 0o700 });
    cfg.sendMail = async (email, code) =>
      writeFile(
        path.join(mail, uuid() + '.json'),
        JSON.stringify({ email, code }),
        { mode: 0o600, flag: 'wx' },
      );
  }
  const objects = {
    get: async (k) => {
      try {
        return await readFile(path.join(dir, 'objects', k));
      } catch (e) {
        if (e.code === 'ENOENT') return null;
        throw e;
      }
    },
    size: async (k) => {
      try {
        return (await stat(path.join(dir, 'objects', k))).size;
      } catch (e) {
        if (e.code === 'ENOENT') return null;
        throw e;
      }
    },
    put: async (k, data) => {
      const file = path.join(dir, 'objects', k),
        temp = file + '.' + uuid() + '.part';
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(temp, data, { mode: 0o600 });
      await rename(temp, file);
    },
  };
  const studio = {
    latest: () =>
      db.first(
        'SELECT revision,design FROM project_one_design ORDER BY revision DESC LIMIT 1',
      ),
    version: (r) =>
      db.first(
        'SELECT revision,design FROM project_one_design WHERE revision=?',
        r,
      ),
    history: () =>
      db.all(
        'SELECT revision,created_at AS at FROM project_one_design ORDER BY revision DESC LIMIT 40',
      ),
    append: async (base, data, author) => {
      const x = await db.batch([
        [
          'INSERT OR IGNORE INTO project_one_design(revision,design,author,created_at) SELECT ?,?,?,? WHERE COALESCE((SELECT MAX(revision) FROM project_one_design),0)=?',
          base + 1,
          data,
          author,
          new Date().toISOString(),
          base,
        ],
      ]);
      return x[0].changes ? base + 1 : 0;
    },
    mediaInfo: (d) =>
      db.first('SELECT mime,bytes FROM project_one_media WHERE digest=?', d),
    readMedia: async (d, r) => {
      const buf = await objects.get('design/' + d);
      return r ? buf?.subarray(r.start, r.end + 1) : buf;
    },
    saveMedia: async (d, mime, bytes) => {
      await objects.put('design/' + d, bytes);
      await db.batch([
        [
          'INSERT OR IGNORE INTO project_one_media(digest,mime,bytes) VALUES(?,?,?)',
          d,
          mime,
          bytes.length,
        ],
      ]);
    },
  };
  const types = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css',
    '.mjs': 'text/javascript',
    '.js': 'text/javascript',
    '.json': 'application/json',
    '.png': 'image/png',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.ogg': 'audio/ogg',
    '.wav': 'audio/wav',
    '.mp4': 'video/mp4',
    '.ico': 'image/x-icon',
  };
  const server = createServer(async (req, res) => {
    try {
      const authority = '127.0.0.1:' + server.address().port;
      if (req.headers.host !== authority) {
        res.writeHead(403).end();
        return;
      }
      const request = new Request('http://' + authority + req.url, {
        method: req.method,
        headers: req.headers,
        ...(['GET', 'HEAD'].includes(req.method)
          ? {}
          : { body: Readable.toWeb(req), duplex: 'half' }),
      });
      const url = new URL(request.url);
      let response;
      if (url.pathname.startsWith('/api/v1/'))
        response = await platform(
          request,
          url.pathname.slice(8),
          db,
          objects,
          cfg,
          'loopback',
        );
      else if (url.pathname.startsWith('/api/project-one/'))
        response = await design(
          request,
          url.pathname.slice(17),
          studio,
          async () => {
            const user = await session(db, reqToken(request));
            let owner = false;
            if (user)
              try {
                await checkAccess({ db, user }, 'design.publish');
                owner = true;
              } catch {}
            return {
              owner,
              id: user?.id || '',
              profile: user ? { id: user.id, name: user.name } : null,
            };
          },
        );
      else if (url.pathname === '/')
        response = Response.redirect(
          url.origin + '/project-one/platform/index.html',
          302,
        );
      else if (
        req.method === 'GET' &&
        url.pathname.startsWith('/project-one/')
      ) {
        const publicRoot = path.join(root, 'public', 'project-one'),
          file = path.resolve(
            publicRoot,
            '.' + decodeURIComponent(url.pathname.slice(12)),
          );
        if (!file.startsWith(publicRoot + path.sep)) {
          res.writeHead(404).end();
          return;
        }
        try {
          const buffer = await readFile(file);
          response = new Response(buffer, {
            headers: {
              'content-type':
                types[path.extname(file)] || 'application/octet-stream',
              'x-content-type-options': 'nosniff',
            },
          });
        } catch {
          response = new Response('', { status: 404 });
        }
      } else response = new Response('', { status: 404 });
      res.writeHead(response.status, Object.fromEntries(response.headers));
      if (response.body) Readable.fromWeb(response.body).pipe(res);
      else res.end();
    } catch (e) {
      if (options.config?.onError) options.config.onError(e);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
  await new Promise((ok, bad) => {
    server.once('error', bad);
    server.listen(
      options.port ?? Number(process.env.SYSONE_LOCAL_PORT || 47831),
      '127.0.0.1',
      ok,
    );
  });
  const renewalTimer = setInterval(
    () => renewDue(db).catch((e) => cfg.onError?.(e)),
    60000,
  );
  renewalTimer.unref();
  return {
    url: 'http://127.0.0.1:' + server.address().port,
    db,
    objects,
    config: cfg,
    close: async () => {
      clearInterval(renewalTimer);
      server.closeAllConnections();
      await new Promise((ok) => server.close(ok));
      db.conn.close();
    },
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const s = await serve();
  console.log('SysOne staging ' + s.url + '/project-one/platform/index.html');
}
