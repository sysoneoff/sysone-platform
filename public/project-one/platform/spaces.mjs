// Local presentation preferences only. Never grants a license or launches a product.
export const MAX_SPACES=12, MAX_PINS=16, MAX_PROFILES=8;
const defaults=[['All','all'],['Gaming','games'],['Work','apps'],['Education','pins'],['Creative','pins'],['Personal','pins']];
const key='so-home-spaces-v1';
export const defaultSpaces=()=>({active:'All',spaces:defaults.map(([name,filter])=>({name,filter,pins:[]}))});
export const validName=n=>typeof n==='string'&&n.length>0&&n.length<=32&&n===n.trim()&&!/[\x00-\x1f\x7f-\x9f]/.test(n);
const validId=id=>typeof id==='string'&&id.length>0&&id.length<=96&&!/[\s\x00-\x1f\x7f-\x9f]/.test(id);
export function validSpaces(v){
 return !!v&&Array.isArray(v.spaces)&&v.spaces.length>0&&v.spaces.length<=MAX_SPACES&&
 v.spaces.every(s=>s&&validName(s.name)&&['all','games','apps','pins'].includes(s.filter)&&Array.isArray(s.pins)&&s.pins.length<=MAX_PINS&&s.pins.every(validId)&&new Set(s.pins).size===s.pins.length)&&
 new Set(v.spaces.map(s=>s.name.toLowerCase())).size===v.spaces.length&&v.spaces.some(s=>s.name===v.active)&&
 defaults.every(([name,filter])=>v.spaces.some(s=>s.name===name&&s.filter===filter));
}
export function selectSpace(products,space){
 if(!space)return products.slice();
 const ranks=new Map(space.pins.map((id,i)=>[id,i]));
 return products.filter(p=>space.filter==='all'||space.filter==='games'&&p.kind==='GAME'||space.filter==='apps'&&p.kind==='SOFTWARE'||space.filter==='pins'&&ranks.has(p.product))
 .sort((a,b)=>(ranks.get(a.product)??Infinity)===(ranks.get(b.product)??Infinity)?0:(ranks.get(a.product)??Infinity)-(ranks.get(b.product)??Infinity));
}
function records(storage){
 const raw=storage.getItem(key);
 if(!raw)return [];
 if(raw.length>250000)throw Error('Space storage limit');
 const list=JSON.parse(raw);
 if(!Array.isArray(list)||list.length>MAX_PROFILES||list.some(r=>!r||!validId(r.account)||!validSpaces(r.layout))||new Set(list.map(r=>r.account)).size!==list.length)throw Error('Invalid spaces');
 return list;
}
export function readSpaces(account,storage){
 if(!validId(account))return defaultSpaces();
 try{return records(storage).find(r=>r.account===account)?.layout||defaultSpaces();}catch{return defaultSpaces();}
}
export function writeSpaces(account,layout,storage){
 if(!validId(account)||!validSpaces(layout))return false;
 try{
  const list=records(storage).filter(r=>r.account!==account);
  if(list.length>=MAX_PROFILES)return false;
  list.push({account,layout});
  storage.setItem(key,JSON.stringify(list));
  return true;
 }catch{return false;}
}
export const isDefaultSpace=name=>defaults.some(([n])=>n===name);
