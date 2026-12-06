import {$,api,el,btn,sheet,close,refresh,state,notify} from './ui.mjs';
export const desktopOAuthProvider=p=>p==='google'||p==='epic';
const hex=bytes=>Array.from(bytes,v=>v.toString(16).padStart(2,'0')).join('');
let active=null;
export async function desktopSignIn(provider,go){
 if(!desktopOAuthProvider(provider)||!window.__SYSONE_DESKTOP_LOCAL__||location.origin!=='https://sysone.top'||!window.chrome?.webview)throw Error('Onlayn Windows Launcher kerak.');
 if(active)throw Error('Avval joriy kirishni yakunlang yoki bekor qiling.');
 if(state.me?.profile)throw Error('Avval hisobdan chiqing.');
 const job={cancelled:false,request:null};active=job;
 const verifier=hex(crypto.getRandomValues(new Uint8Array(32)));
 const challenge=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
 const host=window.chrome.webview,dialog=$('#sheet');
 const status=el('p',{role:'status'},'Brauzerga ulanish tayyorlanmoqda…');
 const code=el('code',{class:'desktopAuthCode'},'—');
 let timer,opened=false,busy=false,done=false;
 const cancel=()=>{
  job.cancelled=true;clearTimeout(timer);
  if(job.request&&!done)api('auth/desktop/cancel',{request:job.request,verifier}).catch(()=>{});
  cleanup();
 };
 const onClose=()=>{if(!done)cancel();else cleanup();};
 function cleanup(){clearTimeout(timer);dialog.removeEventListener('close',onClose);host.removeEventListener('message',message);if(active===job)active=null;}
 function message(event){
  const d=event.data;if(d?.kind!=='desktop-auth-browser'||d.request!==job.request)return;
  if(!d.ok){status.textContent='Tizim brauzerini ochib bo‘lmadi. Bekor qilib qayta urinib ko‘ring.';job.cancelled=true;clearTimeout(timer);return;}
  opened=true;
 }
 function schedule(delay=5000){if(!job.cancelled&&!done)timer=setTimeout(poll,delay);}
 async function poll(){
  if(job.cancelled||done||busy||!dialog.open||!status.isConnected||state.route!=='signin'){cancel();return;}
  if(Date.now()>=job.deadline){status.textContent='Tasdiqlash muddati tugadi. Qayta boshlang.';cancel();return;}
  if(state.me?.profile){cancel();return;}
  busy=true;
  try{
   const data=await api('auth/desktop/redeem',{request:job.request,verifier},{signal:AbortSignal.timeout(10000)});
   if(data.authenticated){
    done=true;cleanup();
    await refresh();
    if(!job.cancelled&&state.route==='signin'){close();await go('home');notify('Hisobga kirildi.');}
    return;
   }
   if(!job.cancelled)status.textContent=opened?'Brauzerda kirish va kod tasdig‘ini yakunlang.':'Tizim brauzerini tekshiring.';
  }catch(error){
   if([400,401,403,409,429].includes(error.status)){status.textContent='Kirish so‘rovi yakunlanmadi. Qayta boshlang.';cancel();return;}
   status.textContent='Ulanish vaqtincha uzildi. Qayta tekshirilmoqda…';
  }finally{busy=false;}
  schedule();
 }
 try{
  sheet(provider==='google'?'Google orqali kirish':'Epic Games orqali kirish',el('p',{},'Tizim brauzerida hisobga kiring va quyidagi kodni tasdiqlang. Kodni boshqa odamlarga yubormang.'),code,status,btn('Bekor qilish',()=>{cancel();close();}));
  dialog.addEventListener('close',onClose);host.addEventListener('message',message);
  const d=await api('auth/desktop/start',{provider,challenge});
  if(!/^[A-Za-z0-9_-]{32}$/.test(d.request)||! /^[A-F0-9]{8}$/.test(d.code)||d.expiresIn!==600)throw Error('Kirish so‘rovi yaroqsiz.');
  job.request=d.request;job.deadline=Date.now()+d.expiresIn*1000;
  if(job.cancelled||!dialog.open||!status.isConnected){cancel();return;}
  code.textContent=d.code;status.textContent='Brauzerda tasdiqlash kutilmoqda…';
  host.postMessage({kind:'desktop-auth-open',provider,request:d.request});schedule();
 }catch(e){cancel();status.textContent='Kirishni boshlashning imkoni bo‘lmadi.';throw e;}
}
