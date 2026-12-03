import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
const local = process.argv.includes('--local'),
  env = process.env;
const name = local
  ? 'sysone-platform-isolated-local'
  : env.SYSONE_STAGING_WORKER;
const d1 = local
  ? '00000000-0000-4000-8000-000000000001'
  : env.SYSONE_STAGING_D1_ID;
const kv = local
  ? '00000000000000000000000000000002'
  : env.SYSONE_STAGING_KV_ID;
if (
  !name ||
  !d1 ||
  !kv ||
  !/^[a-z0-9-]{3,56}$/.test(name) ||
  name === 'sysone-platform' ||
  !/^[\da-f-]{36}$/i.test(d1) ||
  !/^[\da-f]{32}$/i.test(kv)
)
  throw Error(
    'Supply a staging Worker name, staging D1 ID and staging KV ID, or select --local.',
  );
const current = JSON.parse(await readFile('wrangler.jsonc', 'utf8'));
if (
  current.d1_databases.some((d) => d.database_id === d1) ||
  current.kv_namespaces.some((n) => n.id === kv)
)
  throw Error('Staging requires independent bindings');
const cfg = {
  name,
  main: 'tools/platform/staging-worker.mjs',
  compatibility_date: current.compatibility_date,
  compatibility_flags: current.compatibility_flags,
  assets: current.assets,
  workers_dev: !local,
  observability: { enabled: true },
  triggers: { crons: ['*/5 * * * *'] },
  d1_databases: [
    { binding: 'SYSONE_DB', database_name: name + '-db', database_id: d1 },
  ],
  r2_buckets: [
    { binding: 'SYSONE_ASSETS', bucket_name: name + '-assets' },
    { binding: 'SYSONE_DOWNLOADS', bucket_name: name + '-downloads' },
  ],
  kv_namespaces: [{ binding: 'SYSONE_CONFIG', id: kv }],
};
await writeFile(
  path.resolve('wrangler.platform.staging.generated.json'),
  JSON.stringify(cfg, null, 2) + '\n',
);
console.log(
  'Generated ' + (local ? 'local-only' : 'staging') + ' binding configuration.',
);
