import { cookies } from 'next/headers';
import { getSysOneEnv, requireBinding } from '@/lib/server/cloudflare';
import { USER_SESSION_COOKIE } from '@/lib/server/user-auth';
import { d1Adapter, session, checkAccess } from '@/tools/platform/common.mjs';
export async function ownerAccess(scope: string) {
  const env = getSysOneEnv(),
    db = d1Adapter(requireBinding(env.SYSONE_DB, 'SYSONE_DB'));
  const user = await session(
    db,
    (await cookies()).get(USER_SESSION_COOKIE)?.value,
  );
  if (!user) return false;
  try {
    await checkAccess(
      { db, user, config: { ownerId: env.SYSONE_DESIGN_OWNER_ID } },
      scope,
    );
    return true;
  } catch {
    return false;
  }
}
