import {api,state,el,btn,empty,sheet,close} from './ui.mjs';
const size=n=>n>=1048576?(n/1048576).toFixed(2)+' MiB':(n/1024).toFixed(1)+' KiB';
export async function cloudSavePage(go,params={}){
 if(!state.me?.profile)return empty('Hisobga kirish kerak');
 const offset=Number.isSafeInteger(params.offset)?params.offset:0;
 const d=await api('game-saves?offset='+offset),root=el('section',{class:'storageManager'});
 const toggle=()=>sheet(d.enabled?'Sinxronizatsiyani o‘chirish':'Cloud Save’ni yoqish',
  el('p',{},d.enabled?'Yangi yuklash va tiklash so‘rovlari to‘xtaydi. Mavjud nusxalar avtomatik o‘chirilmaydi.':'O‘yin saqlanmalari o‘yinga biriktirilgan maxfiy storage xizmatiga uzatiladi. Mahalliy nusxa saqlanadi.'),
  el('div',{class:'actions'},btn('Bekor qilish',close),btn('Tasdiqlash',async()=>{await api('game-saves/consent',{enabled:!d.enabled});close();await go('cloud');})));
 root.append(el('div',{class:'storageGrid'},
  el('article',{class:'storageMetric'},el('h3',{},'Cloud Save'),el('strong',{},d.available?'Xizmat yoqilgan':'Xizmat hali faollashtirilmagan'),el('p',{},d.enabled?'Hisob ruxsati berilgan':'Hisob ruxsati o‘chiq'),btn(d.enabled?'O‘chirish':'Ruxsat berish',toggle)),
  el('article',{class:'storageMetric'},el('h3',{},'Hisoblangan xotira'),el('strong',{},size(d.usage)),el('p',{},'Joriy, zaxira va tugallanmagan nusxalar'))));
 root.append(el('p',{class:'muted'},'Saqlash va tiklash o‘yin ichidagi SDK orqali bajariladi. Bu sahifa hisobingizdagi metama’lumotlarni ko‘rsatadi. Versiya ziddiyatida o‘yin mahalliy faylni saqlab qolishi kerak.'));
 const cards=d.items.map(a=>el('article',{class:'storageMetric'},el('h3',{},a.name),el('p',{},'Slot: '+a.slot),el('strong',{},size(a.size)),el('small',{},'Oxirgi nusxa: '+a.created+' UTC'),el('small',{},a.previous?'Oldingi zaxira mavjud':'Birinchi nusxa'),el('details',{},el('summary',{},'Versiya va SHA-256'),el('code',{},a.version),el('code',{},a.digest))));
 root.append(el('h2',{},'O‘yin saqlanmalari'),el('div',{class:'storageGrid'},cards.length?cards:empty('Bulut nusxalari mavjud emas')));
 root.append(el('div',{class:'actions'},btn('Yangilash',()=>go('cloud',params)),offset>0?btn('Oldingi',()=>go('cloud',{offset:Math.max(0,offset-40)})):null,d.next!==null?btn('Keyingi',()=>go('cloud',{offset:d.next})):null));
 return root;
}
