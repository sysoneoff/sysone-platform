import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// This generator never provisions resources or deploys. It intentionally omits R2 and cron jobs.
export function zeroCostStaging(current, {local=false, env={}}={}) {
  const name=local?'sysone-platform-isolated-local':env.SYSONE_STAGING_WORKER;
  const d1=local?'00000000-0000-4000-8000-000000000001':env.SYSONE_STAGING_D1_ID;
  const kv=local?'00000000000000000000000000000002':env.SYSONE_STAGING_KV_ID;
  if (!name || !d1 || !kv || !/^sysone-[a-z0-9-]*staging(?:-[a-z0-9-]+)?$/.test(name) && !local || name.length>56 || name===current.name || !/^[\da-f-]{36}$/i.test(d1) || !/^[\da-f]{32}$/i.test(kv)) throw Error('Use a dedicated sysone-*-staging Worker, D1 ID and KV ID, or --local.');
  if (!local && (d1==='00000000-0000-4000-8000-000000000001' || kv==='00000000000000000000000000000002')) throw Error('Local placeholder IDs cannot be deployed.');
  if (current.d1_databases?.some(d=>d.database_id.toLowerCase()===d1.toLowerCase()) || current.kv_namespaces?.some(n=>n.id.toLowerCase()===kv.toLowerCase())) throw Error('Staging requires independent bindings');
  return {
    name, main:'.open-next/worker.js',
    compatibility_date:current.compatibility_date, compatibility_flags:current.compatibility_flags,
    assets:current.assets, workers_dev:!local, preview_urls:false,
    observability:{enabled:true}, vars:{SYSONE_ZERO_COST:'1'},
    d1_databases:[{binding:'SYSONE_DB',database_name:name+'-db',database_id:d1}],
    kv_namespaces:[{binding:'SYSONE_CONFIG',id:kv}],
  };
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const current=JSON.parse(await readFile('wrangler.jsonc','utf8'));
  const cfg=zeroCostStaging(current,{local:process.argv.includes('--local'),env:process.env});
  await writeFile(path.resolve('wrangler.platform.staging.generated.json'),JSON.stringify(cfg,null,2)+'\n',{mode:0o600});
  console.log('Generated zero-cost staging configuration; no resources provisioned, no deployment performed.');
}
