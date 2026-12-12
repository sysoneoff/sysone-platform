import {readMedia} from './product-media.mjs';
export const CACHE_KEY='so-public-catalog-v1';
export const MAX_AGE=7*24*60*60*1000,MAX_SIZE=1500000,MAX_ITEMS=2000;
const allowedRuntimes=['windows.exe/1','native.canvas/1','web/1','external/web'];
// Explicit public-field allowlist: never persist the raw API response.
export function publicCatalog(data){
 if(!Array.isArray(data?.items)||data.items.length>MAX_ITEMS)throw Error('invalid_catalog');
 const seen=new Set(),items=[];
 for(const p of data.items){
  if(!p||typeof p.product!=='string'||!/^[A-Za-z0-9][\w-]{0,95}$/.test(p.product)||seen.has(p.product)||typeof p.name!=='string'||!p.name.trim()||p.name.length>120||!['GAME','SOFTWARE','THEME'].includes(p.kind)||!Number.isSafeInteger(p.price)||p.price<0||p.price>100000000||!Number.isSafeInteger(p.revision)||p.revision<1)throw Error('invalid_catalog_row');
  seen.add(p.product);
  items.push({product:p.product,name:p.name,kind:p.kind,price:p.price,...(Number.isSafeInteger(p.priceUzs)&&p.priceUzs>0&&p.priceUzs<=1000000000?{priceUzs:p.priceUzs}:{}),revision:p.revision,about:typeof p.about==='string'?p.about.slice(0,4000):'',created:typeof p.created==='string'?p.created.slice(0,40):Number.isFinite(p.created)?p.created:null,runtime:allowedRuntimes.includes(p.runtime)?p.runtime:null,installable:p.installable===true||p.installable===1,media:readMedia(p)});
 }
 return {items};
}
export function createCatalogCache(storage,clock=()=>Date.now()){
 function clear(){try{storage()?.removeItem(CACHE_KEY);}catch{}}
 function save(data){
  try{const value=JSON.stringify({version:1,savedAt:clock(),catalog:publicCatalog(data)});if(value.length>MAX_SIZE){clear();return false;}storage()?.setItem(CACHE_KEY,value);return true;}catch{clear();return false;}
 }
 function read(){
  try{
   const raw=storage()?.getItem(CACHE_KEY);if(!raw)return null;
   if(raw.length>MAX_SIZE)throw Error('oversize');
   const row=JSON.parse(raw),age=clock()-row.savedAt;
   if(row.version!==1||!Number.isSafeInteger(row.savedAt)||age<0||age>MAX_AGE)throw Error('expired');
   return {...publicCatalog(row.catalog),offline:true,savedAt:row.savedAt};
  }catch{clear();return null;}
 }
 return {save,read,clear};
}
export function isCatalogUnavailable(error){
 return error?.name==='AbortError'||error?.name==='TimeoutError'||error instanceof TypeError||[502,503,504].includes(error?.status);
}
