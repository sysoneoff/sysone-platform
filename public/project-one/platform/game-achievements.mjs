import {api,state,el,btn,fmt,form,sheet,close,empty,glyph} from './ui.mjs';
const endpoint='game-achievements',owner='owner/game-achievements';
export function achievementPercent(progress,target){return Number.isFinite(progress)&&Number.isFinite(target)&&target>0?Math.max(0,Math.min(100,Math.floor(progress/target*100))):0;}
function metric(label,value){return el('div',{class:'achievementMetric'},el('small',{},label),el('strong',{},fmt(value)));}
export async function achievementsPage(go,params={}){
 if(!state.me?.profile)return empty('Hisobga kirish kerak','Yutuqlar shaxsiy hisobingizga bog‘langan.');
 const query=new URLSearchParams({offset:String(params.offset||0)});if(params.product)query.set('product',params.product);
 const d=await api(endpoint+'?'+query),s=d.summary;
 const choices=[['','Barcha mahsulotlar'],...state.lib.map(p=>[p.product,p.name])];
 if(params.product&&!choices.some(x=>x[0]===params.product))choices.push([params.product,params.product]);
 const select=el('select',{ariaLabel:'Mahsulot filtri'},choices.map(([value,label])=>el('option',{value},label)));select.value=params.product||'';select.addEventListener('change',()=>go('achievements',{product:select.value}));
 return el('section',{class:'achievementPage'},el('div',{class:'achievementStats'},metric('Jami XP',s.xp),metric('Ochilgan',s.unlocked),metric('Jami yutuqlar',s.total)),el('p',{class:'muted'},'O‘yin yuborgan progress asosidagi shaxsiy yutuqlar. XP o‘yin progressini bildiradi.'),el('div',{class:'actions'},select,btn('Yangilash',()=>go('achievements',params))),el('div',{class:'achievementGrid'},d.items.map(a=>{
  const secret=a.hidden&&!a.unlocked,percent=achievementPercent(a.progress,a.target);
  return el('article',{class:'achievementCard','data-unlocked':String(!!a.unlocked)},el('div',{class:'achievementIcon'},glyph(a.unlocked?'history':'games')),el('div',{class:'achievementText'},el('small',{},a.productName),el('h3',{},a.title),el('p',{},secret?'Shart bajarilganda ochiladi.':a.description),secret?null:el('div',{class:'achievementProgress'},el('progress',{max:100,value:percent}),el('span',{},fmt(a.progress)+' / '+fmt(a.target)+' · '+fmt(a.xp)+' XP')),a.unlocked?el('small',{},'Ochilgan: '+a.unlocked+' UTC'):null));
 })),!d.items.length?empty('Hozircha yutuqlar yo‘q','Yutuqli o‘yin kutubxonangizga qo‘shilganda shu yerda ko‘rinadi.'):null,el('div',{class:'actions'},params.offset>0?btn('Oldingi',()=>go('achievements',{...params,offset:Math.max(0,params.offset-40)})):null,d.next!==null?btn('Keyingi',()=>go('achievements',{...params,offset:d.next})):null));
}
export async function ownerAchievements(go,params={}){
 const root=el('section',{class:'achievementPage'}),items=el('div',{class:'achievementGrid'});
 const product=el('input',{value:params.product||'',placeholder:'Mahsulot ID',ariaLabel:'Mahsulot ID'});
 function edit(){
  sheet('Yangi yutuq',form([['product','Mahsulot ID','text',product.value],['achievement','Yutuq ID'],['title','Nomi'],['description','Sharti','textarea'],['target','Maqsad progressi','number',1],['xp','XP','number',10],['hidden','Yashirin yutuq','checkbox',false]],'Yaratish',async v=>{await api(owner,v);close();await go('owner',{section:'achievements',product:v.product});}));
 }
 root.append(el('h2',{},'Achievement Manager'),el('p',{class:'muted'},'Bir mahsulotga 100 tagacha yutuq. Progress absolyut qiymat; maqsad va XP yaratishdan keyin o‘zgarmaydi. O‘yin kodida aynan shu ID ishlatiladi.'),el('div',{class:'actions'},product,btn('Ko‘rish',()=>go('owner',{section:'achievements',product:product.value.trim()})),btn('Yangi yutuq',edit)),items);
 if(params.product){const d=await api(owner+'?product='+encodeURIComponent(params.product));items.append(...d.items.map(a=>el('article',{class:'achievementCard'},el('div',{class:'achievementText'},el('h3',{},a.title),el('small',{},a.achievement),el('p',{},a.description),el('p',{},a.target+' · '+a.xp+' XP'+(a.hidden?' · Yashirin':''))))));if(!d.items.length)items.append(empty('Yutuqlar mavjud emas'));}
 return root;
}
