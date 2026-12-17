import {state,el,btn,empty,api,fileDownload} from './ui.mjs';
import {listGallery,addGallery,deleteGallery,selectGallery,GALLERY_LIMITS} from './gallery-store.mjs';
export async function galleryPage(go){
 const account=state.me?.profile?.id;
 if(!account)return empty('Gallery','Avval hisobga kiring.');
 const sequence=state.sequence,root=el('section',{class:'localGallery'}),status=el('p',{role:'status','aria-live':'polite'}),cards=el('div',{class:'galleryItems'}),preview=el('section',{class:'galleryPreview'}),confirm=el('div',{class:'galleryConfirm'});
 let rows=[],busy=false,selected=null,url=null,observer,timer;
 const current=()=>state.route==='gallery'&&state.sequence===sequence&&state.me?.profile?.id===account&&!document.querySelector('#productRuntime');
 async function authorize(){
  if(!current())throw Error('Hisob o‘zgardi.');
  const me=await api('me',undefined,{signal:AbortSignal.timeout(8000)});
  if(!current()||me.profile?.id!==account)throw Error('Hisob tasdiqlanmadi.');
 }
 function release(){const v=preview.querySelector('video');if(v){v.pause();v.removeAttribute('src');v.load();}preview.replaceChildren();confirm.replaceChildren();if(url){URL.revokeObjectURL(url);url=null;}selected=null;}
 function dispose(){release();rows=[];cards.replaceChildren();observer?.disconnect();clearInterval(timer);}
 const format=el('select',{ariaLabel:'Media turi'},el('option',{value:'all'},'Barchasi'),el('option',{value:'image'},'PNG rasmlar'),el('option',{value:'video'},'Videolar'));
 const order=el('select',{ariaLabel:'Tartiblash'},el('option',{value:'new'},'Yangilari avval'),el('option',{value:'old'},'Eskilari avval'));
 const input=el('input',{type:'file',accept:'image/png,video/webm,video/mp4,.png,.webm,.mp4',ariaLabel:'Mahalliy media fayl'});
 const count=el('span',{role:'status'});
 const filename=r=>'SysOne-'+r.id+'.'+r.ext;
 async function mutate(fn){
  if(busy||!current())return;
  busy=true;input.disabled=true;
  try{await authorize();await fn();if(current())await reload();}
  catch(e){if(current())status.textContent=e.message||'Gallery amali bajarilmadi.';}
  finally{busy=false;input.disabled=false;}
 }
 async function show(id){
  if(busy)return;
  await authorize();if(!current())return;
  const r=rows.find(x=>x.id===id);if(!r)return;
  release();selected=id;url=URL.createObjectURL(r.blob);
  const media=r.ext==='png'?el('img',{src:url,alt:'Mahalliy screenshot'}):el('video',{src:url,controls:true,muted:true,preload:'metadata',playsInline:true});
  media.addEventListener('error',()=>{if(current()&&selected===id)status.textContent='Media dekodlanmadi yoki kodek qo‘llanmaydi.';});
  preview.append(media,el('div',{class:'galleryActions'},
   btn('Eksport',async()=>{await authorize();if(current()&&selected===id)fileDownload(filename(r),r.blob);}),
   btn('O‘chirish',()=>{confirm.replaceChildren(el('p',{},'Ushbu mahalliy fayl butunlay o‘chirilsinmi?'),btn('Tasdiqlash',()=>mutate(async()=>{await deleteGallery(account,id,current);release();status.textContent='Fayl o‘chirildi.';})),btn('Bekor qilish',()=>confirm.replaceChildren()));}),
   btn('Ko‘rishni yopish',release)));
 }
 function draw(){
  if(!current())return;
  const visible=selectGallery(rows,account,format.value,order.value==='new');
  count.textContent=visible.length+' / '+rows.length+' ta fayl · '+(rows.reduce((n,r)=>n+r.bytes,0)/1048576).toFixed(1)+' MiB';
  cards.replaceChildren(...visible.map(r=>btn([el('strong',{},r.ext.toUpperCase()),el('span',{},new Date(r.time).toLocaleString()),el('small',{},(r.bytes/1048576).toFixed(2)+' MiB')],()=>show(r.id),{class:'galleryItem'})));
  if(!visible.length)cards.append(empty('Media topilmadi','PNG, WebM yoki MP4 faylini o‘zingiz tanlab qo‘shing.'));
 }
 async function reload(){const next=await listGallery(account,current);if(current()){rows=next;draw();}}
 input.addEventListener('change',()=>{const file=input.files?.[0];input.value='';if(file)void mutate(async()=>{await addGallery(account,file,current);status.textContent='Mahalliy fayl qo‘shildi.';});});
 for(const field of [format,order])field.addEventListener('change',()=>{release();draw();});
 root.append(el('p',{},'Faqat shu brauzerda saqlanadigan media: tanlangan fayllar va SDK orqali foydalanuvchi olgan screenshotlar. Serverga yuborilmaydi. Windows Gallery bilan sinxronlanmaydi.'),
  el('p',{},'Qurilma limiti: '+GALLERY_LIMITS.count+' fayl / 64 MiB; PNG 8 MiB, video 32 MiB. Brauzer ma’lumotlari tozalansa, media yo‘qolishi mumkin.'),
  el('div',{class:'galleryActions'},input,format,order,count),status,cards,preview,confirm);
 await authorize();await reload();
 // A route/account change must release the single object URL and stop playback.
 queueMicrotask(()=>{if(!current()){dispose();return;}observer=new MutationObserver(()=>{if(!current()||!root.isConnected)dispose();});observer.observe(document.querySelector('#page'),{childList:true,subtree:false});timer=setInterval(()=>{if(!current()||!root.isConnected)dispose();},1000);});
 return root;
}
