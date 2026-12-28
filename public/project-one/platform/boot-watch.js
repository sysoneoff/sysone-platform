/* Entry point: catch module loading failures and recover only the Launcher shell. */
(()=>{
 const status=document.getElementById('bootStatus'),boot=document.getElementById('boot');
 const native=Boolean(window.chrome?.webview || window.__SYSONE_DESKTOP_LOCAL__===true);
 if(native){document.documentElement.dataset.nativeBoot='true';boot.querySelector('img').src='./assets/rest.png';}
 const pending=()=>!boot.hidden;
 let recovering=false,failed=false;
 function recovery(message){
   status.hidden=false;
   status.replaceChildren(document.createTextNode(message+' '));
   const retry=document.createElement('button');retry.type='button';retry.textContent='Qayta urinish';
   retry.addEventListener('click',()=>location.reload());
   const repair=document.createElement('button');repair.type='button';repair.textContent='Launcher keshini tiklash';
   repair.addEventListener('click',async()=>{
     if(recovering)return;recovering=true;retry.disabled=repair.disabled=true;
     status.prepend(document.createTextNode('Shell keshi yangilanmoqda. '));
     try{
       if('serviceWorker' in navigator){
         const registrations=await navigator.serviceWorker.getRegistrations();
         const scope=new URL('./',location.href).href;
         for(const r of registrations){
           const w=r.active||r.waiting||r.installing;
           if(r.scope===scope||(r.scope===location.origin+'/'&&w&&new URL(w.scriptURL).pathname==='/sw.js'))await r.unregister();
         }
       }
       if('caches' in window)for(const n of await caches.keys())if(n.startsWith('sysone-shell-')||n.startsWith('sysone-public-'))await caches.delete(n);
     }catch(error){console.warn('SysOne shell recovery',error);}
     finally{location.reload();}
   });
   status.append(retry,document.createTextNode(' '),repair);
 }
 setTimeout(()=>{if(pending()&&!failed){boot.classList.add('bootStill');status.hidden=false;status.textContent='SYSONE xizmatlariga ulanmoqda…';}},3500);
 setTimeout(()=>{if(pending()&&!failed)recovery('Yuklanish cho‘zildi.');},16000);
 import('./app.mjs').catch(error=>{
   failed=true;console.error('SysOne startup failed',error);
   boot.hidden=false;document.body.classList.add('booting');boot.classList.add('bootStill');boot.classList.remove('bootExit');
   recovery('Launcher moduli yoki xizmatida xatolik yuz berdi.');
 });
})();
