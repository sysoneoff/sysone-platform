// Local, browser-only media. Account keys are a UI partition, not an OS security boundary.
const MiB=1048576;
export const GALLERY_LIMITS=Object.freeze({count:32,total:64*MiB,png:8*MiB,video:32*MiB});
const validAccount=a=>typeof a==='string'&&a.length>0&&a.length<=160;
const validId=id=>typeof id==='string'&&/^[0-9a-f-]{36}$/.test(id);
export function mediaFormat(bytes,size){
 if(!(bytes instanceof Uint8Array)||!Number.isSafeInteger(size)||size<24||size>GALLERY_LIMITS.video||bytes.length<24)return null;
 const sig=(offset,values)=>values.every((v,i)=>bytes[offset+i]===v);
 if(sig(0,[137,80,78,71,13,10,26,10])&&sig(8,[0,0,0,13,73,72,68,82])){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),w=view.getUint32(16),h=view.getUint32(20);
  if(size>GALLERY_LIMITS.png||!w||!h||w>8192||h>8192||w*h>8388608)return null;
  return {kind:'image',mime:'image/png',ext:'png'};
 }
 if(sig(0,[26,69,223,163]))return {kind:'video',mime:'video/webm',ext:'webm'};
 if(sig(4,[102,116,121,112]))return {kind:'video',mime:'video/mp4',ext:'mp4'};
 return null;
}
export function galleryBudget(rows,bytes){
 return Number.isSafeInteger(bytes)&&bytes>0&&bytes<=GALLERY_LIMITS.video&&Array.isArray(rows)&&rows.length<GALLERY_LIMITS.count&&
 rows.every(r=>Number.isSafeInteger(r?.bytes)&&r.bytes>0&&r.bytes<=GALLERY_LIMITS.video)&&rows.reduce((n,r)=>n+r.bytes,bytes)<=GALLERY_LIMITS.total;
}
function recordValid(r){return validAccount(r?.account)&&validId(r.id)&&Number.isSafeInteger(r.time)&&r.time>0&&
 ['png','webm','mp4'].includes(r.ext)&&r.blob instanceof Blob&&r.bytes===r.blob.size&&r.bytes>0&&
 r.bytes<=(r.ext==='png'?GALLERY_LIMITS.png:GALLERY_LIMITS.video)&&r.blob.type===({png:'image/png',webm:'video/webm',mp4:'video/mp4'})[r.ext];}
export function selectGallery(rows,account,filter='all',newest=true){
 if(!validAccount(account)||!Array.isArray(rows))return [];
 return rows.filter(r=>recordValid(r)&&r.account===account&&(filter==='all'||(filter==='image'?r.ext==='png':filter==='video'&&r.ext!=='png')))
 .sort((a,b)=>(newest?b.time-a.time:a.time-b.time)||a.id.localeCompare(b.id));
}
function database(){
 return new Promise((resolve,reject)=>{
  if(!globalThis.indexedDB)return reject(Error('Mahalliy Gallery bu brauzerda mavjud emas.'));
  const r=indexedDB.open('sysone-local-gallery-v1',1);
  let settled=false;
  const timer=setTimeout(()=>fail(Error('Gallery ochilmadi.')),5000);
  function fail(error){if(settled)return;settled=true;clearTimeout(timer);reject(error);}
  r.onupgradeneeded=()=>{r.result.createObjectStore('media',{keyPath:['account','id']});};
  r.onerror=()=>fail(r.error||Error('Gallery ochilmadi.'));
  r.onblocked=()=>fail(Error('Gallery boshqa oynada band.'));
  r.onsuccess=()=>{if(settled){r.result.close();return;}settled=true;clearTimeout(timer);resolve(r.result);};
 });
}
async function operation(mode,work){
 const db=await database();
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction('media',mode),store=tx.objectStore('media');let value,err;
  const timer=setTimeout(()=>{try{tx.abort();}catch{}},8000);
  tx.oncomplete=()=>{clearTimeout(timer);resolve(value);};
  tx.onabort=()=>{clearTimeout(timer);reject(err||tx.error||Error('Gallery amali bekor qilindi.'));};
  tx.onerror=()=>{};
  const fail=e=>{err=e;try{tx.abort();}catch{}};
  try{work(store,v=>{value=v;},fail);}catch(e){fail(e);}
 });}finally{db.close();}
}
export function listGallery(account,current){
 if(!validAccount(account)||!current())return Promise.reject(Error('Hisob o‘zgardi.'));
 return operation('readonly',(s,done,fail)=>{
  const r=s.getAll(IDBKeyRange.bound([account,''],[account,'\uffff']),GALLERY_LIMITS.count+1);
  r.onsuccess=()=>{if(!current()||r.result.length>GALLERY_LIMITS.count)return fail(Error('Gallery holati tasdiqlanmadi.'));done(selectGallery(r.result,account));};
 });
}
export async function addGallery(account,file,current,{pngOnly=false}={}){
 if(!validAccount(account)||!current()||!(file instanceof Blob)||file.size>GALLERY_LIMITS.video)throw Error('Fayl yoki hisob mos emas.');
 const format=mediaFormat(new Uint8Array(await file.slice(0,32).arrayBuffer()),file.size);
 if(!format||(pngOnly&&format.ext!=='png'))throw Error('Media formati mos emas.');
 const blob=new Blob([file],{type:format.mime});
 const row={account,id:crypto.randomUUID(),time:Date.now(),ext:format.ext,bytes:blob.size,blob};
 if(!current())throw Error('Hisob o‘zgardi.');
 return operation('readwrite',(s,done,fail)=>{
  const r=s.getAll(undefined,GALLERY_LIMITS.count+1);
  r.onsuccess=()=>{if(!current()||!galleryBudget(r.result,row.bytes))return fail(Error('Gallery limiti yoki hisob holati mos emas.'));s.add(row);done(row.id);};
 });
}
export function deleteGallery(account,id,current){
 if(!validAccount(account)||!validId(id)||!current())return Promise.reject(Error('Hisob o‘zgardi.'));
 return operation('readwrite',(s,done,fail)=>{
  const r=s.get([account,id]);
  r.onsuccess=()=>{if(!current()||!recordValid(r.result)||r.result.account!==account)return fail(Error('Media topilmadi.'));s.delete([account,id]);done(true);};
 });
}
