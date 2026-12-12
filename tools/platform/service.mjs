import { codes } from './codes.mjs';
import { hash, json, fail, readBody, reqToken, session } from './common.mjs';
import { passwords } from './passwords.mjs';
import { consent } from './renewals.mjs';
import { identity } from './identity.mjs';
import {desktopAuth} from './desktop-auth.mjs';
import { catalog } from './catalog.mjs';
import { androidDistribution } from './android-distribution.mjs';
import {distributionManager} from './distribution-manager.mjs';
import {ownerOverview} from './owner-overview.mjs';
import { external } from './external.mjs';
import { epicConfig } from './epic-oauth.mjs';
import { multiplayer } from './multiplayer.mjs';
import {gameLobbies} from './game-lobbies.mjs';
import { commerce } from './commerce.mjs';
import { billing, sandboxClick, clickReadiness } from './billing.mjs';
import { community } from './community.mjs';
import {gameAchievements} from './game-achievements.mjs';
import { storage } from './storage.mjs';
import {storageManager} from './storage-manager.mjs';
import {cloudSaves,poolEndpoints} from './cloud-saves.mjs';
const routes = [
  desktopAuth,
  identity,
  passwords,
  consent,
  ownerOverview,
  storageManager,
  cloudSaves,
  distributionManager,
  androidDistribution,
  catalog,
  external,
  multiplayer,
  gameLobbies,
  codes,
  commerce,
  billing,
  gameAchievements,
  community,
  storage,
];
export function configuration(env) {
  const size = Number(env.SYSONE_PARTY_SIZE);
  const config = {
    zeroCost: env.SYSONE_ZERO_COST === '1',
    gameLobbies: env.SYSONE_GAME_LOBBIES_ENABLED === '1',
    partySize: Number.isInteger(size) && size >= 2 && size <= 12 ? size : 0,
    oauth: [
      ...(epicConfig(env) ? ['epic'] : []),
      ...(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? ['google'] : []),
      ...(env.TELEGRAM_CLIENT_ID && env.TELEGRAM_CLIENT_SECRET
        ? ['telegram']
        : []),
    ],
    ownerId: env.SYSONE_DESIGN_OWNER_ID,
    factorKey: env.SYSONE_FACTOR_KEY,
    cloudKey: env.SYSONE_CLOUD_KEY,
    gameSavesEnabled: env.SYSONE_GAME_SAVES_ENABLED==='1',
    saveEndpoints: poolEndpoints(env.SYSONE_SAVE_ENDPOINTS),
    storageAccount: env.SYSONE_STORAGE_ACCOUNT,
    storageReadToken: env.SYSONE_STORAGE_READ_TOKEN,
    distributionKey: env.SYSONE_DISTRIBUTION_KEY,
    encryptedDistribution: env.SYSONE_ENCRYPTED_DISTRIBUTION_ENABLED === '1',
    androidDistribution: env.SYSONE_ANDROID_DISTRIBUTION_ENABLED === '1',
    androidPaidDistribution: env.SYSONE_ANDROID_PAID_DISTRIBUTION_ENABLED === '1',
    // Only isolated test deployments may reach a payment adapter.
    click: sandboxClick(env),
    clickReadiness: { ...clickReadiness(env), configured: false, liveLocked: true },
    packageKey: env.SYSONE_PACKAGE_KEY
      ? JSON.parse(env.SYSONE_PACKAGE_KEY)
      : null,
  };
  if (env.SYSONE_MAIL_TOKEN && env.SYSONE_MAIL_FROM)
    config.sendMail = async (email, code) => {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + env.SYSONE_MAIL_TOKEN,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: env.SYSONE_MAIL_FROM,
          to: [email],
          subject: 'SysOne • Kirishni tasdiqlang',
          text: 'SysOne kirish kodi (10 daqiqa): ' + code,
        }),
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw Error('delivery failed');
    };
  return config;
}
export async function platform(
  request,
  path,
  db,
  objects,
  config,
  peer = 'local',
) {
  try {
    if (/^(friends|messages|parties|achievements|cloud)(?:\/|$)/.test(path) || ['owner/badge', 'owner/quota'].includes(path))
      return json({ error: 'product_managed_feature' }, 410);
    if (config?.zeroCost && /^(?:packages(?:\/|$)|owner\/(?:objects(?:\/|$)|package$)|runtime\/(?:token$|document(?:\/|$)))/.test(path))
      return json({ error: 'package_storage_disabled' }, 503);
    const url = new URL(request.url),
      method = request.method;
    if (path === 'health' && method === 'GET') {
      await db.first('SELECT 1 FROM so_editions LIMIT 1');
      return json({ service: 'sysone', database: 'ready', schema: 1 });
    }
    const callback = path === 'billing/click' && method === 'POST';
    const exchange = path === 'external/redeem' && method === 'POST';
    if (exchange && ['origin','cookie','sec-fetch-site'].some(h => request.headers.has(h))) fail(403, 'server_exchange_required');
    const upload =
      method === 'PUT' && /^owner\/objects\/[0-9a-f]{64}$/.test(path);
    let b = {};
    if (method !== 'GET') {
      if (!['POST', 'PUT'].includes(method) || (method === 'PUT' && !upload))
        fail(405, 'method_not_allowed');
      if (!callback && !exchange) {
        if (
          request.headers.get('origin') !== url.origin ||
          ['cross-site', 'same-site'].includes(
            request.headers.get('sec-fetch-site'),
          )
        )
          fail(403, 'invalid_origin');
      }
      if (!upload) {
        const raw = await readBody(
          request,
          path === 'cloud/commit'
            ? 400000
            : ['owner/package','owner/distribution'].includes(path)
              ? 1500000
              : 65536,
        );
        if (callback || path === 'external/frame') {
          if (
            !request.headers
              .get('content-type')
              ?.startsWith('application/x-www-form-urlencoded')
          )
            fail(415, 'form_required');
          const fields = new URLSearchParams(raw.toString());
          for (const k of fields.keys())
            if (fields.getAll(k).length !== 1) fail(400, 'duplicate_field');
          b = Object.fromEntries(fields);
        } else {
          if (
            !request.headers.get('content-type')?.startsWith('application/json')
          )
            fail(415, 'json_required');
          try {
            b = JSON.parse(raw);
          } catch {
            fail(400, 'invalid_json');
          }
          if (!b || typeof b !== 'object' || Array.isArray(b))
            fail(400, 'invalid_json');
        }
      }
    }
    const user = callback || exchange ? null : await session(db, reqToken(request)),
      ctx = {
        request,
        url,
        path,
        method,
        b,
        db,
        objects,
        config,
        user,
        rawToken: reqToken(request),
        peer: hash(peer),
        device: /WebView2|wv\)/i.test(request.headers.get('user-agent') || '')
          ? 'Windows Launcher'
          : 'Web',
      };
    // Historical ledger fixtures are injected only by isolated migration tests.
    // Never derive this option from request data, provider flags or environment variables.
    if (config?.historicalLedgerFixture !== true) {
      if (/^(wallet|topups(?:\/.*)?|promos\/redeem|plans|memberships\/(subscribe|renewal)|owner\/(offer|offer-status|promo|plan|refund))$/.test(path)) {
        if (!user) fail(401, 'login_required');
        fail(410, 'wallet_retired');
      }
      if (path === 'billing/click') fail(503, 'merchant_unavailable');
      ctx.config = { ...config, freeClaimsOnly: true };
    }
    for (const route of routes) {
      const result = await route(ctx);
      if (result !== undefined)
        return result instanceof Response ? result : json(result);
    }
    fail(404, 'route_missing');
  } catch (e) {
    const msg = [e?.message, e?.cause?.message].join(' ');
    if (e.status) return json({ error: e.code || 'request_failed' }, e.status);
    if (msg.includes('insufficient_sb'))
      return json({ error: 'insufficient_sb' }, 409);
    if (/constraint|so_guard|immutable_|FOREIGN KEY|UNIQUE/i.test(msg))
      return json({ error: 'operation_conflict' }, 409);
    if (config?.onError) config.onError(e);
    return json({ error: 'service_unavailable' }, 503);
  }
}
