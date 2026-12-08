import {el,btn,api,form,sheet,close,fmt,fileDownload,notify} from './ui.mjs';
const gib=1024**3,mib=1024**2,base='owner/distribution-targets';
function bytes(value,unit){const n=value*unit;if(!Number.isSafeInteger(n)||n<0)throw Error('Hajm butun baytlarda ifodalanishi kerak.');return n;}
const size=n=>Number.isFinite(n)?fmt(Math.round(n/gib*100)/100)+' GiB':'—';
export async function distributionManagerPage(go){
 const data=await api(base),root=el('section',{class:'distributionManager'}),rows=el('div',{class:'distributionTargets'}),packages=el('div',{class:'distributionPackages'}),status=el('p',{role:'status',class:'muted'}),plan=el('p',{role:'status',class:'muted'});
 const reload=()=>go('owner',{section:'distribution'});
 function edit(t){
  const editor=form([
   ['repository','GitHub owner/repository',t?'hidden':'text',t?.repository||''],
   ['label','Server nomi','text',t?.label||''],
   ['capacity','Rejalashtirilgan sig‘im (GiB)','number',t?t.capacity_bytes/gib:64],
   ['used','Operator hisoblagan band joy (GiB)','number',t?t.used_bytes/gib:0],
   ['products','Joylashtirilgan mahsulotlar soni','number',t?.products||0],
   ['dedicated','Faqat bitta mahsulot uchun alohida server','checkbox',!!t?.dedicated],
   ['enabled','Yangi mahsulotlar uchun faol','checkbox',t?!!t.enabled:true]
  ],'Saqlash',async v=>{
   await api(base,{repository:v.repository,label:v.label,capacityBytes:bytes(v.capacity,gib),usedBytes:bytes(v.used,gib),products:v.products,dedicated:v.dedicated,enabled:v.enabled,base:t?.revision||0});close();await reload();
  });
  for(const name of ['capacity','used'])editor.elements.namedItem(name).step='any';
  sheet(t?'Server sozlamalari':'Server qo‘shish',editor);
 }
 root.append(el('header',{class:'distributionHead'},el('div',{},el('span',{class:'eyebrow'},'SYSONE · STORAGE'),el('h1',{},'Distribution Server Manager')),btn('Owner Center',()=>go('owner'))),el('p',{class:'muted'},'GitHub Releases — mahsulot fayllari tashqi serverdan yuklanadi. Sig‘im va band joy operator kiritgan rejalashtirish qiymatlari, GitHub kvotasi emas.'),el('div',{class:'actions'},btn('Server qo‘shish',()=>edit(null)),btn('Yangilash',reload),btn('Policy JSON eksport',()=>fileDownload('distribution-policy.json',new Blob([JSON.stringify(data.policy,null,2)],{type:'application/json'})))),status,rows);
 for(const t of data.items){
  const result=el('p',{role:'status',class:'muted'},'Aloqa tekshirilmagan');
  rows.append(el('article',{class:'distributionTarget'},el('h3',{},t.label),el('p',{},t.repository),el('p',{class:'muted'},(t.dedicated?'Alohida':'Umumiy')+' · '+(t.enabled?'Faol':'Yangi mahsulotlar uchun yopiq')),el('progress',{max:t.capacity_bytes,value:t.used_bytes}),el('p',{},size(t.used_bytes)+' / '+size(t.capacity_bytes)+' · '+t.products+' mahsulot (operator ma’lumoti)'),result,el('div',{class:'actions'},btn('Tahrirlash',()=>edit(t)),btn('Repo aloqasini tekshirish',async()=>{result.textContent='Tekshirilmoqda…';try{const r=await api(base+'/probe',{repository:t.repository});result.textContent=r.reachable?'Ochiq repo javob berdi · aktiv fayllar tekshirilmagan':r.status?'HTTP '+r.status+' · repo mavjudligi tasdiqlanmadi':'Ulanish tasdiqlanmadi';}catch{result.textContent='Tekshirish bajarilmadi.';}}))));
 }
 if(!data.items.length)rows.append(el('p',{class:'muted'},'Hali server ro‘yxatdan o‘tmagan.'));
 root.append(el('section',{class:'distributionTarget'},el('h2',{},'Joylashtirish rejasi'),el('p',{class:'muted'},'Har bir o‘yin uchun hajmidan qat’i nazar bo‘sh alohida server. Dastur va mavzularda 8 GiB chegarasi amal qiladi. Tavsiya avtomatik joy ajratmaydi. HTTPS serverlar hali nashrga ochilmagan.'),form([['kind','Mahsulot turi','select','GAME',[['GAME','O‘yin'],['SOFTWARE','Dastur'],['THEME','Mavzu']]],['mib','Mahsulot hajmi (MiB, butun son)','number',1024]],'Server tanlash',async v=>{const d=await api(base+'/plan',{bytes:bytes(v.mib,mib),kind:v.kind});plan.textContent=d.selection?d.selection.repository+' · qoladigan joy '+size(d.selection.remainingBytes):'Mos server topilmadi. Yangi server qo‘shing.';}),plan),el('h2',{},'Imzolangan Windows paketlari'),el('p',{class:'muted'},'Asosiy va zaxira manzillar manifestdan olinadi. O‘zgartirish uchun yangi versiya imzolanishi va nashr qilinishi kerak.'),packages);
 let offset=0;
 async function loadPackages(){
  const d=await api(base+'/packages?offset='+offset);
  packages.replaceChildren(...d.items.map(t=>el('article',{class:'distributionTarget'},el('h3',{},t.product+' · '+t.version),t.invalid?el('p',{role:'status'},'Imzo/manifest tasdiqlanmadi'):el('div',{},el('p',{},(t.live?'Faol katalog':'Ro‘yxatdagi paket')+' · '+size(t.bytes)+' · noyob bo‘laklar '+size(t.transferBytes)),...t.repositories.map((r,i)=>el('p',{},(i?'Zaxira '+i:'Asosiy')+' · '+r+(data.items.some(x=>x.repository===r.toLowerCase())?'':' · registryga kiritilmagan')))))),el('div',{class:'actions'},offset>0?btn('Oldingi',()=>{offset=Math.max(0,offset-5);return loadPackages();}):null,d.next!==null?btn('Keyingi',()=>{offset=d.next;return loadPackages();}):null));
  if(!d.items.length)packages.prepend(el('p',{class:'muted'},'Windows paketlari hali ro‘yxatga olinmagan.'));
 }
 try{await loadPackages();}catch{packages.append(el('p',{class:'muted'},'Paketlar ro‘yxatini olish imkoni bo‘lmadi.'));}
 return root;
}
