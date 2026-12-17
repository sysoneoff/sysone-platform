import {mediaFormat,GALLERY_LIMITS} from './gallery-store.mjs';
// A product cannot initiate storage writes; only a host-created, single-use request is accepted.
export function screenshotExchange({send,current,id=()=>crypto.randomUUID(),timeout=5000}){
 let pending=null;
 function finish(error,blob){
  const p=pending;if(!p)return;
  pending=null;clearTimeout(p.timer);
  if(error)p.reject(error);else p.resolve(blob);
 }
 return {
  request(){
   if(pending||!current())return Promise.reject(Error('Capture unavailable.'));
   return new Promise((resolve,reject)=>{
    const token=id();
    pending={token,resolve,reject,timer:setTimeout(()=>finish(Error('O‘yin screenshot qaytarmadi.')),timeout)};
    try{send({type:'capture-request',request:token});}catch(error){finish(error);}
   });
  },
  receive(v){
   if(v?.type!=='capture-result')return false;
   if(!pending||v.request!==pending.token)return true;
   if(!current()||v.ok!==true||!(v.blob instanceof Blob)||v.blob.type!=='image/png'||v.blob.size<24||v.blob.size>GALLERY_LIMITS.png)
    finish(Error('Screenshot mavjud emas yoki mos emas.'));
   else finish(null,v.blob);
   return true;
  },
  cancel(){finish(Error('Capture sessiyasi tugadi.'));}
 };
}
export async function validateScreenshot(blob){
 if(!(blob instanceof Blob)||blob.type!=='image/png'||blob.size>GALLERY_LIMITS.png||
 mediaFormat(new Uint8Array(await blob.slice(0,32).arrayBuffer()),blob.size)?.ext!=='png')throw Error('PNG screenshot mos emas.');
 return blob;
}
