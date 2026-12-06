// Signed, public, direct-download Windows distribution. No binary proxy or R2.
export const DIRECT_RUNTIME='windows.exe/1';
export const DIRECT_CHUNK=16*1024**2;
export const DIRECT_FILE=32*1024**3;
export const DIRECT_TOTAL=64*1024**3;
const repoPattern=/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}$/;
export function directSpec(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).sort().join(',')!=='provider,repositories'||value.provider!=='github-releases'||!Array.isArray(value.repositories)||value.repositories.length<1||value.repositories.length>4||value.repositories.some(r=>typeof r!=='string'||!repoPattern.test(r)||r.endsWith('.')||r.split('/')[1]==='.'||r.split('/')[1]==='..')||new Set(value.repositories.map(r=>r.toLowerCase())).size!==value.repositories.length)throw Error('invalid_distribution');
 return value;
}
export function assetTag(product,version,digest){
 if(!/^[A-Za-z0-9][\w-]{0,95}$/.test(product)||!/^[0-9A-Za-z][\w.-]{0,63}$/.test(version)||!/^[a-f0-9]{64}$/.test(digest))throw Error('invalid_distribution_identity');
 return product+'-'+version+'-p'+digest[0];
}
export function assetUrls(manifest,digest){
 return directSpec(manifest.distribution).repositories.map(repo=>'https://github.com/'+repo+'/releases/download/'+assetTag(manifest.product,manifest.version,digest)+'/'+digest);
}
export function checkShards(chunks){
 const counts=new Map();
 for(const digest of chunks.keys()){const shard=digest[0];counts.set(shard,(counts.get(shard)||0)+1);if(counts.get(shard)>1000)throw Error('distribution_shard_limit');}
 return counts;
}
