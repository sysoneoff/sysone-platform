// Signed, public, direct-download Windows distribution. No binary proxy or R2.
export const DIRECT_RUNTIME='windows.exe/1';
export const DIRECT_CHUNK=16*1024**2;
export const DIRECT_FILE=32*1024**3;
export const DIRECT_TOTAL=64*1024**3;
const repoPattern=/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}$/;
// Canonical HTTPS origin only; no credentials, paths, port, query, fragment or IP literals.
// This is an offline syntax check, not DNS ownership/public-address validation.
export function httpsOrigin(value){
 if(typeof value!=='string'||value.length>261||!/^https:\/\/[a-z][a-z0-9.-]+$/.test(value))throw Error('invalid_https_origin');
 const u=new URL(value),h=u.hostname,labels=h.split('.');
 if(u.origin!==value||labels.length<2||labels.some(x=>! /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(x))||! /^[a-z]{2,63}$/.test(labels.at(-1))||['localhost','local','internal','lan','home','test','invalid','example','onion'].includes(labels.at(-1))||h==='sysone.top'||h==='www.sysone.top'||h.endsWith('.workers.dev')||h==='github.com'||h.endsWith('.githubusercontent.com'))throw Error('invalid_https_origin');
 return value;
}
export function directSpec(value){
 if(value?.provider==='https-objects'){
  if(Object.keys(value).sort().join(',')!=='origins,provider'||!Array.isArray(value.origins)||value.origins.length<1||value.origins.length>4||new Set(value.origins).size!==value.origins.length)throw Error('invalid_distribution');
  value.origins.forEach(httpsOrigin);return value;
 }
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).sort().join(',')!=='provider,repositories'||value.provider!=='github-releases'||!Array.isArray(value.repositories)||value.repositories.length<1||value.repositories.length>4||value.repositories.some(r=>typeof r!=='string'||!repoPattern.test(r)||r.endsWith('.')||r.split('/')[1]==='.'||r.split('/')[1]==='..')||new Set(value.repositories.map(r=>r.toLowerCase())).size!==value.repositories.length)throw Error('invalid_distribution');
 return value;
}
export function assetTag(product,version,digest){
 if(!/^[A-Za-z0-9][\w-]{0,95}$/.test(product)||!/^[0-9A-Za-z][\w.-]{0,63}$/.test(version)||!/^[a-f0-9]{64}$/.test(digest))throw Error('invalid_distribution_identity');
 return product+'-'+version+'-p'+digest[0];
}
export function assetUrls(manifest,digest){
 const spec=directSpec(manifest.distribution);
 assetTag(manifest.product,manifest.version,digest);
 if(spec.provider==='https-objects')return spec.origins.map(origin=>origin+'/objects/'+digest);
 return spec.repositories.map(repo=>'https://github.com/'+repo+'/releases/download/'+assetTag(manifest.product,manifest.version,digest)+'/'+digest);
}
export function checkShards(chunks){
 const counts=new Map();
 for(const digest of chunks.keys()){const shard=digest[0];counts.set(shard,(counts.get(shard)||0)+1);if(counts.get(shard)>1000)throw Error('distribution_shard_limit');}
 return counts;
}

/** Local publisher policy: capacity is operator-supplied, never a claim about GitHub quotas. */
export function selectTarget(bytes,policy){
 if(!Number.isSafeInteger(bytes)||bytes<1||bytes>DIRECT_TOTAL||!policy||!Number.isSafeInteger(policy.dedicatedAtBytes)||policy.dedicatedAtBytes<1||!Array.isArray(policy.targets))throw Error('invalid_distribution_policy');
 const large=bytes>=policy.dedicatedAtBytes;
 const valid=policy.targets.map(t=>{
   directSpec({provider:'github-releases',repositories:[t.repository]});
   if(!Number.isSafeInteger(t.capacityBytes)||!Number.isSafeInteger(t.usedBytes)||t.usedBytes<0||t.capacityBytes<t.usedBytes||!Number.isInteger(t.products)||t.products<0||typeof t.dedicated!=='boolean')throw Error('invalid_distribution_target');
   return t;
 }).filter(t=>t.dedicated===large&&(!large||t.products===0)&&t.capacityBytes-t.usedBytes>=bytes)
   .sort((a,b)=>(a.capacityBytes-a.usedBytes)-(b.capacityBytes-b.usedBytes)||a.repository.localeCompare(b.repository));
 return valid.length?{repository:valid[0].repository,dedicated:large,bytes,remainingBytes:valid[0].capacityBytes-valid[0].usedBytes-bytes}:null;
}
