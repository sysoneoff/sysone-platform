export function documentForProduct(text) {
  const csp =
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; media-src data:; font-src data:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
  const control =
    "<script>addEventListener('message',function init(e){if(e.source!==parent||e.data?.type!=='sysone.init'||!e.ports[0])return;removeEventListener('message',init);const p=e.ports[0],pending=new Map();let screenshotHandler=null,captureBusy=false;p.onmessage=async e=>{const r=e.data;if(r?.type==='capture-request'){if(typeof r.request!=='string'||r.request.length!==36||captureBusy||!screenshotHandler){p.postMessage({type:'capture-result',request:r.request,ok:false});return;}captureBusy=true;try{const blob=await screenshotHandler();if(!(blob instanceof Blob)||blob.type!=='image/png'||blob.size>8388608)throw Error('capture_invalid');p.postMessage({type:'capture-result',request:r.request,ok:true,blob});}catch{p.postMessage({type:'capture-result',request:r.request,ok:false});}finally{captureBusy=false;}return;}if(r.id&&pending.has(r.id)){const fn=pending.get(r.id);pending.delete(r.id);r.ok?fn[0](r.data):fn[1](Error(r.error));}else dispatchEvent(new CustomEvent('sysone:'+r.type));};const request=(type,slot,data)=>new Promise((resolve,reject)=>{const id=String(++seq);pending.set(id,[resolve,reject]);p.postMessage({type,slot,data,id});});let seq=0;window.SysOne=Object.freeze({save:(s,d)=>request('save',s,d),load:s=>request('load',s),onScreenshot:fn=>{if(fn!==null&&typeof fn!=='function')throw TypeError('screenshot handler');screenshotHandler=fn;p.postMessage({type:'capture-capability',enabled:!!fn});},close:()=>p.postMessage({type:'exit'})});addEventListener('keydown',e=>{if(e.ctrlKey&&e.key.toLowerCase()==='k'){e.preventDefault();p.postMessage({type:'overlay'});}});dispatchEvent(new Event('sysone:ready'));});<\/script>";

  return (
    '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' +
    csp +
    '">' +
    control +
    text
  );
}
