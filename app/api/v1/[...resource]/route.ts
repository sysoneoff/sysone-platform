import { getSysOneEnv, requireBinding } from '@/lib/server/cloudflare';
import { platform, configuration } from '@/tools/platform/service.mjs';
import { d1Adapter } from '@/tools/platform/common.mjs';
export const dynamic = 'force-dynamic';
async function handle(
  request: Request,
  context: { params: Promise<{ resource: string[] }> },
) {
  const env = getSysOneEnv();
  const db = d1Adapter(requireBinding(env.SYSONE_DB, 'SYSONE_DB'));
  const bucket = () => requireBinding(env.SYSONE_DOWNLOADS, 'SYSONE_DOWNLOADS');
  return platform(
    request,
    (await context.params).resource.join('/'),
    db,
    {
      get: async (key) => (await bucket().get(key))?.body ?? null,
      size: async (key) => (await bucket().head(key))?.size ?? null,
      put: async (key, data) => bucket().put(key, data),
    },
    configuration(env),
    request.headers.get('cf-connecting-ip') ?? 'unknown',
  );
}
export { handle as GET, handle as POST, handle as PUT };
