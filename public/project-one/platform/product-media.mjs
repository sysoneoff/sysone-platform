// Shared browser/backend validation. Only public, immutable GitHub raw assets.
const images=['logo','icon','cover','banner','wallpaper','foreground'];
export const requirementKeys=['os','cpu','gpu','ram','disk','notes'];
const maxUrl=512;
const validPart=/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$/;
export function mediaUrl(value,video=false){
 if(typeof value!=='string'||value.length>maxUrl)return '';
 const pattern=/^https:\/\/raw\.githubusercontent\.com\/([A-Za-z0-9][A-Za-z0-9-]{0,38})\/([A-Za-z0-9_][A-Za-z0-9_.-]{0,99})\/([a-f0-9]{40})\/(.+)$/;
 const match=pattern.exec(value);
 if(!match||match[2].endsWith('.')||!match[4].split('/').every(x=>validPart.test(x)&&!x.endsWith('.')))return '';
 if(!(video?/\.(mp4|webm)$/i:/\.(png|jpe?g|webp)$/i).test(match[4]))return '';
 return value;
}
function plain(value){return value!==null&&typeof value==='object'&&!Array.isArray(value);}
export function validateMedia(value){
 if(!plain(value)||Object.keys(value).some(k=>![...images,'screenshots','trailer','minimum','recommended'].includes(k)))throw Error('invalid_product_media');
 const out={};
 for(const key of [...images,'trailer']){
   const v=value[key];if(v===undefined||v==='')continue;
   const url=mediaUrl(v,key==='trailer');if(!url||(key==='foreground'&&!/\.(png|webp)$/i.test(url)))throw Error('invalid_product_media_url');out[key]=url;
 }
 if(value.screenshots!==undefined){
   if(!Array.isArray(value.screenshots)||value.screenshots.length>8||value.screenshots.some(x=>!mediaUrl(x))||new Set(value.screenshots).size!==value.screenshots.length)throw Error('invalid_product_screenshots');
   out.screenshots=value.screenshots.slice();
 }
 for(const group of ['minimum','recommended']){
   if(value[group]===undefined)continue;
   const r=value[group];if(!plain(r)||Object.keys(r).some(k=>!requirementKeys.includes(k)))throw Error('invalid_product_requirements');
   const result={};for(const k of requirementKeys){if(r[k]===undefined)continue;if(typeof r[k]!=='string'||r[k].length>240||/[\u0000-\u001f\u007f]/.test(r[k]))throw Error('invalid_product_requirements');if(r[k].trim())result[k]=r[k].trim();}
   out[group]=result;
 }
 return out;
}
export function readMedia(product){
 try{return validateMedia(typeof product?.media_json==='string'?JSON.parse(product.media_json):product?.media||{});}catch{return {};}
}
