import { getSysOneEnv, requireBinding } from '@/lib/server/cloudflare';
import { ownerAccess } from '@/lib/server/owner-access';
import { getCurrentUser } from '@/lib/server/user-auth';
import {
  service,
  type DesignRow,
  type MediaInfo,
  type EditionStore,
} from '@/tools/project-one/service.mjs';

export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ path: string[] }> };

async function requestHandler(request: Request, context: Context) {
  const { path } = await context.params;
  const env = getSysOneEnv();
  if (env.SYSONE_ZERO_COST === '1' && path[0] === 'media') {
    return Response.json({ error: 'media_storage_disabled' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  const db = () => requireBinding(env.SYSONE_DB, 'SYSONE_DB');
  const media = () => requireBinding(env.SYSONE_ASSETS, 'SYSONE_ASSETS');
  const store: EditionStore = {
    latest: () =>
      db()
        .prepare('SELECT revision,design FROM project_one_design ORDER BY revision DESC LIMIT 1')
        .first<DesignRow>(),
    version: (revision) =>
      db()
        .prepare('SELECT revision,design FROM project_one_design WHERE revision = ?')
        .bind(revision)
        .first<DesignRow>(),
    history: async () =>
      (
        await db()
          .prepare(
            'SELECT revision,created_at AS at FROM project_one_design ORDER BY revision DESC LIMIT 40',
          )
          .all<{ revision: number; at: string }>()
      ).results,
    append: async (base, design, author) => {
      const result = await db()
        .prepare(
          'INSERT OR IGNORE INTO project_one_design(revision,design,author,created_at) SELECT ?,?,?,? WHERE COALESCE((SELECT MAX(revision) FROM project_one_design),0)=?',
        )
        .bind(base + 1, design, author, new Date().toISOString(), base)
        .run();
      return result.meta.changes > 0 ? base + 1 : 0;
    },
    mediaInfo: (digest) =>
      env.SYSONE_ZERO_COST === '1' ? Promise.resolve(null) : db()
        .prepare('SELECT mime,bytes FROM project_one_media WHERE digest=?')
        .bind(digest)
        .first<MediaInfo>(),
    readMedia: async (digest, range) => {
      const object = await media().get(
        'project-one/' + digest,
        range ? { range: { offset: range.start, length: range.end - range.start + 1 } } : undefined,
      );
      return object?.body ?? null;
    },
    saveMedia: async (digest, mime, bytes) => {
      await media().put('project-one/' + digest, bytes, { httpMetadata: { contentType: mime } });
      await db()
        .prepare('INSERT OR IGNORE INTO project_one_media(digest,mime,bytes) VALUES(?,?,?)')
        .bind(digest, mime, bytes.byteLength)
        .run();
    },
  };
  return service(request, path.join('/'), store, async () => {
    const user = await getCurrentUser();
    return {
      owner: await ownerAccess('design.publish'),
      id: user?.id ?? '',
      profile: user ? { id: user.id, name: user.name } : null,
    };
  });
}
export { requestHandler as GET, requestHandler as HEAD, requestHandler as POST };
