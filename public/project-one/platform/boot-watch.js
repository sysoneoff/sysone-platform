/* Keep a recoverable boot surface if a module or network request fails. */
(()=>{
 const status=document.getElementById('bootStatus'),boot=document.getElementById('boot');
 const pending=()=>!boot.hidden;
 setTimeout(()=>{if(pending()){boot.classList.add('bootStill');status.hidden=false;status.textContent='SYSONE xizmatlariga ulanmoqda…';}},3500);
 setTimeout(()=>{if(pending()){status.hidden=false;status.replaceChildren(document.createTextNode('Yuklanish cho‘zildi. '));const a=document.createElement('a');a.href=location.href;a.textContent='Qayta urinish';status.append(a);}},18000);
})();
