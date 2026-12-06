import {api,el,btn,form,sheet,close,empty} from './ui.mjs';
const route='owner/server-storage',MiB=1048576;
const size=n=>!Number.isFinite(n)?'Noma’lum':n<MiB?(n/1024).toFixed(1)+' KiB':n<1024*MiB?(n/MiB).toFixed(2)+' MiB':(n/(1024*MiB)).toFixed(2)+' GiB';
function meter(label,used,total,note){
 const known=Number.isFinite(used)&&Number.isFinite(total)&&total>0,percent=known?used/total*100:0;
 return el('article',{class:'storageMetric','data-level':!known?'unknown':percent>=90?'critical':percent>=80?'warning':'normal'},
  el('h3',{},label),el('strong',{},size(used)+' / '+size(total)),
  known?el('progress',{max:100,value:Math.min(100,percent)}):null,
  el('p',{},known?'Qolgan: '+size(Math.max(0,total-used))+' · '+percent.toFixed(2)+'%':'Hajm tasdiqlanmagan'),el('small',{},note));
}
export async function storageManagerPage(go){
 const d=await api(route),r=d.provider,root=el('section',{class:'storageManager'}),reload=()=>go('owner',{section:'storage'});
 const grid=items=>el('div',{class:'storageGrid'},items.length?items:empty('Ma’lumot mavjud emas'));
 function edit(t){
  const fields=[['pool','Pool ID',t?'hidden':'text',t?.pool||''],['bucket','Maxfiy R2 bucket nomi',t?'hidden':'text',t?.bucket||''],['capacity','Rejalashtirilgan sig‘im (MiB)','number',t?t.capacity_bytes/MiB:1024],['enabled','Yangi biriktirish uchun faol','checkbox',t?!!t.enabled:true]];
  sheet(t?'Storage pool tahriri':'Storage pool qo‘shish',form(fields,'Saqlash',async v=>{
   await api(route+'/pool',{pool:v.pool,bucket:v.bucket,capacityBytes:Math.round(v.capacity*MiB),enabled:v.enabled,base:t?.revision||0});close();await reload();
  }));
 }
 function assign(){
  const pools=d.pools.filter(x=>x.enabled);
  if(!pools.length)return sheet('Saqlash pooli',empty('Faol pool kerak'));
  const fields=[['product','Mahsulot ID'],['pool','Storage pool','select',pools[0].pool,pools.map(x=>[x.pool,x.pool])],['reserved','O‘yin uchun rezerv (MiB)','number',256],['player','Bitta o‘yinchi limiti (MiB)','number',1]];
  sheet('O‘yinga storage biriktirish',form(fields,'Biriktirish',async v=>{
   await api(route+'/assign',{product:v.product,pool:v.pool,reservedBytes:Math.round(v.reserved*MiB),playerBytes:Math.round(v.player*MiB)});close();await reload();
  }));
 }
 root.append(el('div',{class:'storageHeader'},el('h2',{},'Server Storage Manager'),btn('Yangilash',reload)));
 root.append(el('p',{class:'muted'},r.status==='not_configured'?'Provider monitoringi uchun read-only Cloudflare API tokeni kerak.':'Provider javobi: '+(r.asOf||'—')+' · '+r.status));
 root.append(grid([
  meter('D1 hisob bo‘yicha',r.d1Total,d.limits.account,'Bepul tarif referens limiti; joriy tarif tasdiqlanmagan.'),
  meter('R2 Standard',r.r2?.standard.bytes,d.limits.r2,'Joriy obyekt hajmi; 10 GB-oy billing hisobidan farq qiladi.'),
  meter('Save pool rezerv rejasi',d.pools.reduce((n,x)=>n+x.capacity_bytes,0),d.budget,'Operator uchun 8 GB rejalashtirish chegarasi; haqiqiy sarf emas.')
 ]));
 root.append(el('h3',{},'D1 bazalari'),grid((r.databases||[]).map(x=>meter(x.name,x.bytes,d.limits.d1,'Bepul tarif referens limiti'))));
 root.append(el('h3',{},'R2 va KV'),el('p',{},'R2 obyektlar: '+(r.r2?.standard.objects??'Noma’lum')+' · Infrequent Access: '+size(r.r2?.infrequentAccess.bytes)));
 root.append(el('p',{},'Bucketlar: '+(r.buckets?.join(' · ')||'Noma’lum')),el('p',{},'KV namespace: '+(r.kv?.join(' · ')||'Noma’lum')));
 root.append(el('h3',{},'O‘yin tarqatish serverlari'),grid(d.distribution.map(x=>meter(x.repository,x.used_bytes,x.capacity_bytes,'Operator rejasi · '+x.products+' mahsulot'))));
 root.append(el('h3',{},'Maxfiy save poollari'),el('p',{class:'muted'},d.saveWritesEnabled?'Cloud Save ruxsat berilgan. Hisoblangan hajm D1 indeksidagi shifrlangan obyektlar, shu jumladan tugallanmagan yuklamalar.':'Cloud Save o‘chiq. Rezerv rejalashtirilgan hajm, hisoblangan hajm esa indeksdagi fayllar.'));
 root.append(el('div',{class:'actions'},btn('Pool qo‘shish',()=>edit(null)),btn('O‘yinga biriktirish',assign)));
 root.append(grid(d.pools.map(t=>el('section',{class:'storagePool'},
  meter(t.pool,t.reserved,t.capacity_bytes,'Rezerv · '+t.bucket+' · '+(t.enabled?'Faol':'Yopiq')),meter('Hisoblangan foydalanish',t.accounted,t.capacity_bytes,'Tugallanmagan nusxalar ham hisobda'),btn('Tahrirlash',()=>edit(t))))));
 root.append(el('h3',{},'Mahsulotlar biriktirilishi'),grid(d.assignments.map(a=>el('article',{class:'storageMetric'},
  el('h3',{},a.name),el('p',{},a.pool),el('p',{},'Rezerv: '+size(a.reserved_bytes)),el('p',{},'Hisoblangan: '+size(a.accounted)),el('p',{},'O‘yinchi limiti: '+size(a.player_bytes))))));
 return root;
}
