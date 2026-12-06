// Compare signed content identities, not human version strings. No authorization decision here.
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
export function sanitizeInstalledPackages(items,ids){
 const allowed=new Set(ids),out=Object.create(null);
 if(!Array.isArray(items))return out;
 for(const p of items.slice(0,4096))if(p&&allowed.has(p.product)&&/^[A-Za-z0-9][\w-]{0,95}$/.test(p.product)&&digest(p.digest)&&typeof p.version==='string'&&/^[A-Za-z0-9][\w.-]{0,63}$/.test(p.version))out[p.product]={digest:p.digest,version:p.version};
 return out;
}
export function productUpdate(product,local){
 if(!product?.installable||product.runtime!=='windows.exe/1'||!digest(product.packageDigest)||!digest(local?.digest))return false;
 return product.packageDigest!==local.digest;
}
