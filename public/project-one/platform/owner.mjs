import {$,state,api,el,btn,item,list,empty,sheet,close,form,notify,refresh} from './ui.mjs';
import {DEFAULT,clone,validate,cueNames} from '../model.mjs';
import {useEdition,loadDesign} from './design.mjs';
import {ticket} from './screens.mjs';
const columns=[
 ['name','Brend nomi','brand.name','text'],['accent','Asosiy rang','theme.accent','color'],['focus','Fokus rangi','theme.focus','color'],['surface','Panel rangi','theme.surface','color'],['ink','Matn rangi','theme.ink','color'],['radius','Burchak radiusi (0–28)','theme.radius','number'],['motion','Animatsiya (0–500 ms)','theme.motion','number'],['scale','Matn o‘lchami (80–120%)','theme.scale','number'],['bootMs','Intro davomiyligi (250–6000 ms)','experience.bootMs','number']
];
async function studio(path,options){const r=await fetch('/api/project-one/'+path,{credentials:'same-origin',cache:'no-store',...options});const v=await r.json();if(!r.ok)throw Error(v.error||'Nashr bajarilmadi.');return v;}
async function publish(base,design){validate(design);return studio('edition',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({base,design})});}
const sx={tiles:['store','library','music','support'],labels:{},sounds:{},bootMs:1200};
async function designer(go){
 const fresh=await studio('edition'),base=fresh.revision;
 const draft=clone(base?fresh.design:DEFAULT);if(!base){draft.boot.mode='instant';draft.boot.sound=true;draft.boot.audio='';draft.layout.tiles='square';draft.layout.wallMode='fixed';draft.products=[];}
 draft.experience??=clone(sx);
 const fields=columns.map(([key,label,path,type])=>{const [obj,k]=path.split('.');return [key,label,type,draft[obj][k]];});
 fields.push(['tiles','Bosh ekran plitkalari (vergul bilan)','text',draft.experience.tiles.join(', ')],['mode','Intro','select',draft.boot.mode,[['instant','Tasdiqlangan Instant Boot'],['custom','Yuklangan video'],['symbol','Statik belgi'],['off','O‘chirilgan'],['arc','Arc'],['sample','Oldingi namuna']]],['sound','Startup ovozi','checkbox',draft.boot.sound]);
 const extras=el('div',{class:'controls'});
 const mediaFields=[['Logo','brand','logo','image/png,image/jpeg,image/webp'],['Ilova ikonkasi','brand','icon','image/png,image/jpeg,image/webp'],['Wallpaper','layout','wallpaper','image/png,image/jpeg,image/webp'],['Intro video','boot','video','video/mp4,video/webm'],['Startup audio','boot','audio','audio/wav,audio/mpeg,audio/ogg']];
 for(const [title,group,k,accept] of mediaFields){const input=el('input',{type:'file',accept});input.onchange=async()=>{if(!input.files[0])return;try{const f=input.files[0],r=await studio('media',{method:'POST',headers:{'content-type':f.type},body:f});draft[group][k]=r.ref;notify(title+' qoralamaga qo‘shildi.');}catch(e){notify(e.message);}};extras.append(el('label',{},title,input));}
 const advanced=el('textarea',{rows:7,ariaLabel:'Til matnlari va hodisa tovushlari',value:JSON.stringify({labels:draft.experience.labels,sounds:draft.experience.sounds},null,2)});
 extras.append(el('details',{},el('summary',{},'Tarjimalar va hodisa tovushlari'),el('p',{class:'muted'},'Til kalitlari — uz, uz-Cyrl, ru, en. Hodisalar — '+cueNames.join(', ')+'.'),advanced));
 const details=el('details',{},el('summary',{},'Logo, intro va resurslar'),extras);
 const f=form(fields,'Qoralamani ko‘rib chiqish',async v=>{
  for(const [k,,path] of columns){const [obj,prop]=path.split('.');draft[obj][prop]=v[k];}
  draft.experience.tiles=v.tiles.split(',').map(s=>s.trim()).filter(Boolean);const values=JSON.parse(advanced.value);draft.experience.labels=values.labels;draft.experience.sounds=values.sounds;
  draft.boot.mode=v.mode;draft.boot.sound=v.sound;validate(draft);
  useEdition({revision:Math.max(1,base),design:draft});close();
  const banner=el('div',{id:'previewBar',class:'actions'},el('strong',{},'Owner · Mahalliy ko‘rinish'),btn('Nashr qilish',async()=>{await publish(base,draft);banner.remove();await loadDesign();await go('owner');notify('Dizayn nashr qilindi.');}),btn('Bekor qilish',()=>{location.reload();}));
  await go('home');document.body.append(banner);
 });
 sheet('Interfeys tahriri',f,details);
}
async function history(go){const [items,latest]=await Promise.all([studio('history'),studio('edition')]);sheet('Dizayn nashrlari',list(items.items.length?null:empty('Nashrlar yo‘q'),...items.items.map(x=>item('Nashr '+x.revision,x.at,[btn('Shu dizaynni qaytarish',async()=>{const old=await studio('history/'+x.revision);await publish(latest.revision,old.design);await loadDesign();await go('owner');})]))));}
async function catalogEditor(go){
 const d=await api('owner/catalog');const edit=(x={})=>sheet('Mahsulot nashri',form([['product','ID','text',x.product||''],['name','Nomi','text',x.name||''],['about','Tavsif','textarea',x.about||''],['kind','Tur','select',x.kind||'SOFTWARE',[['SOFTWARE','Dastur'],['GAME','O‘yin'],['THEME','Mavzu']]],['price','Narx (SB)','number',x.price??0],['base','Joriy tahrir','number',d.items.find(r=>r.product===x.product)?.revision||0],['state','Holat','select','draft',[['draft','Qoralama'],['live','Nashr qilish'],['hidden','Katalogdan olish']]]],'Saqlash',async v=>{await api('owner/catalog',{...v,package:x.package_digest||null});await catalogEditor(go);}));
 const upload=el('input',{type:'file',multiple:true,ariaLabel:'Imzolangan paket papkasi'});upload.setAttribute('webkitdirectory','');upload.onchange=async()=>{try{
  const files=Array.from(upload.files),env=files.find(f=>f.name==='envelope.json');if(!env)throw Error('envelope.json topilmadi.');
  for(const f of files.filter(f=>/\/objects\/[a-f0-9]{64}$/.test(f.webkitRelativePath)))await api('owner/objects/'+f.name,undefined,{method:'PUT',headers:{'content-type':'application/octet-stream'},body:f});
  const p=await api('owner/package',JSON.parse(await env.text()));const record=d.items.find(r=>r.product===p.product);if(!record)throw Error('Qoralama topilmadi.');edit({...record,package_digest:p.digest});
 }catch(e){notify(e.message);}};
 sheet('Katalog nashrlari',btn('Qoralama yaratish',()=>edit()),el('label',{},'Imzolangan paket papkasini qo‘shish',upload),list(d.items.map(x=>item(x.name,x.state+' · v'+x.revision+' · '+x.price+' SB',[btn('Tahrir / qaytarish',()=>edit(x))]))));
}
export async function owner(go){
 const me=state.me;if(!me?.scopes.length)return empty('Boshqaruv vakolati kerak');
 if(!me.elevated)return form([['code','Autentifikator kodi']],'Vakolatni tasdiqlash',async v=>{await api('auth/step-up',v);await refresh();await go('owner');});
 const has=s=>me.scopes.includes(s),ops=[];
 const action=(label,route,fields)=>btn(label,()=>sheet(label,form(fields,'Tasdiqlash',async v=>{const d=await api(route,v);sheet(label,d.code?el('code',{},d.code):item('Saqlandi',d.id||d.revision||''));})));
 if(has('design.publish'))ops.push(btn('Interfeys va brend',()=>designer(go)),btn('Dizayn nashrlari',()=>history(go)),el('a',{class:'link',href:'../index.html#studio'},'Kengaytirilgan Owner Studio'));
 if(has('catalog.write'))ops.push(btn('Katalog va paketlar',()=>catalogEditor(go)),action('Yutuq yaratish','owner/badge',[['id','ID'],['label','Nomi'],['event','Hodisa','select','product.acquired',[['product.acquired','Mahsulot olindi'],['membership.started','A’zolik boshlandi']]],['threshold','Hodisa soni','number',1],['xp','XP','number',0]]));
 if(has('finance.manage'))ops.push(action('Promokod chiqarish','owner/promo',[['amount','Bir kod qiymati (SB)','number',1],['cap','Ishlatishlar limiti','number',1],['hours','Amal qilish soati','number',1]]),action('Xaridni qaytarish','owner/refund',[['order','Buyurtma ID'],['reason','Sabab']]),action('Bulut kvotasi','owner/quota',[['user','Akkaunt ID'],['bytes','Bayt','number',0]]),action('A’zolik tarifi','owner/plan',[['id','Tarif ID'],['base','Joriy tahrir','number',0],['name','Nomi'],['price','Narx (SB)','number',0],['days','Kun','number',30],['extraBytes','Qo‘shimcha xotira (bayt)','number',0],['live','Nashr qilish','checkbox',false]]));
 if(has('support.manage'))ops.push(btn('Murojaatlar',async()=>{const {items}=await api('owner/tickets');sheet('Murojaatlar',list(items.length?null:empty('Murojaatlar yo‘q'),...items.map(t=>item(t.subject,t.status,[btn('Ochish',()=>ticket(t.id,true,go))]))));}),action('Qo‘llanma yozish','owner/guide',[['id','ID'],['locale','Til','text','uz'],['base','Joriy tahrir','number',0],['title','Sarlavha'],['body','Matn','textarea'],['publish','Nashr qilish','checkbox',false]]));
 if(has('owner'))ops.push(action('Admin vakolati','owner/grants',[['user','Akkaunt ID'],['scope','Vakolat','select','catalog.write',['catalog.write','finance.manage','support.manage','design.publish','platform.audit'].map(x=>[x,x])],['grant','Vakolat berish (o‘chirilsa bekor qilinadi)','checkbox',true]]));
 if(has('platform.audit'))ops.push(btn('Audit jurnali',async()=>{const {items}=await api('owner/audit');sheet('Audit jurnali',list(items.map(x=>item(x.action,x.subject+' · '+x.created))));}));return el('div',{class:'toolsGrid'},ops);
}
