import {el,btn,sheet,close} from './ui.mjs';
import {validName,validSpaces,MAX_SPACES,MAX_PINS,isDefaultSpace} from './spaces.mjs';

export function editSpaces(source,products,account,current,apply){
 const draft=JSON.parse(JSON.stringify(source));
 const catalog=new Map(products.map(p=>[p.product,p]));
 const root=el('div',{class:'spaceEditor'});
 const chooser=el('select',{ariaLabel:'Space'}), name=el('input',{maxLength:32,placeholder:'Yangi space nomi',ariaLabel:'Yangi space nomi'});
 const available=el('select',{ariaLabel:'Pin qilinadigan mahsulot'}),pins=el('select',{ariaLabel:'Biriktirilgan mahsulotlar',size:4});
 const message=el('p',{role:'status','aria-live':'polite',class:'muted'});
 const selected=()=>draft.spaces.find(s=>s.name===draft.active);
 const option=(value,label)=>el('option',{value},label);
 function draw(index=-1){
  chooser.replaceChildren(...draft.spaces.map(s=>option(s.name,s.name)));chooser.value=draft.active;
  const s=selected();
  available.replaceChildren(...[...catalog.values()].filter(p=>s.filter!=='games'&&s.filter!=='apps'||p.kind===(s.filter==='games'?'GAME':'SOFTWARE')).sort((a,b)=>a.name.localeCompare(b.name)).map(p=>option(p.product,p.name)));
  pins.replaceChildren(...s.pins.map((id,i)=>option(String(i),catalog.get(id)?.name||'Mahsulot mavjud emas')));
  pins.selectedIndex=index;removeSpace.disabled=isDefaultSpace(s.name);
  message.textContent=s.pins.length+' / '+MAX_PINS+' pin';
 }
 const removeSpace=btn('Custom space’ni o‘chirish',()=>{if(isDefaultSpace(draft.active))return;draft.spaces=draft.spaces.filter(s=>s.name!==draft.active);draft.active='All';draw();});
 const create=btn('Yangi space',()=>{
  const n=name.value.trim();
  if(!validName(n)||draft.spaces.length>=MAX_SPACES||draft.spaces.some(s=>s.name.toLowerCase()===n.toLowerCase())){message.textContent='Takrorlanmagan nom, 32 belgigacha; maksimal 12 space.';return;}
  draft.spaces.push({name:n,filter:'pins',pins:[]});draft.active=n;name.value='';draw();
 });
 const pin=btn('Pin product',()=>{
  const s=selected(),id=available.value;
  if(!catalog.has(id)||s.pins.includes(id)||s.pins.length>=MAX_PINS){message.textContent='Mahsulotni tanlang yoki pin chegarasini tekshiring.';return;}
  s.pins.push(id);draw(s.pins.length-1);
 });
 function move(delta){const a=pins.selectedIndex,b=a+delta,p=selected().pins;if(a<0||b<0||b>=p.length)return;[p[a],p[b]]=[p[b],p[a]];draw(b);}
 chooser.addEventListener('change',()=>{draft.active=chooser.value;draw();});
 root.append(el('p',{class:'muted'},account?'Faqat ushbu brauzer va hisob uchun saqlanadi.':'Guest: faqat joriy sessiya.'),chooser,
 el('div',{class:'spaceActions'},name,create,removeSpace),available,pin,pins,
 el('div',{class:'spaceActions'},btn('Unpin',()=>{if(pins.selectedIndex>=0){selected().pins.splice(pins.selectedIndex,1);draw();}}),btn('↑',()=>move(-1),{ariaLabel:'Yuqoriga'}),btn('↓',()=>move(1),{ariaLabel:'Pastga'}),btn('Reset space',()=>{selected().pins=[];draw();})),
 message,el('div',{class:'spaceActions'},btn('Apply space',()=>{if(!current()||!validSpaces(draft)){close();return;}if(apply(draft))close();else message.textContent='Saqlash imkoni yo‘q: profil chegarasi yoki brauzer xotirasi.';},{class:'primary'}),btn('Cancel',close)));
 draw();sheet('Spaces',root);
}
