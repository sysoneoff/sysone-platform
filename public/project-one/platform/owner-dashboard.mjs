import {el,btn,api,state,fmt} from './ui.mjs';
const fields={
 catalog:[['live','Faol mahsulot'],['drafts','So‘nggi qoralamalar'],['free','Bepul'],['paid','Pullik'],['windows','Windows EXE'],['external','Tashqi Web'],['media','Media biriktirilgan'],['packages','Ro‘yxatdagi paketlar']],
 finance:[['purchases','Xaridlar (bepul ham)'],['refunds','Qaytarilgan buyurtmalar'],['topup','To‘ldirilgan SB'],['spentPaid','Sarflangan pullik SB'],['spentBonus','Sarflangan bonus SB'],['returned','Qaytarilgan SB'],['promo','Berilgan promo SB']],
 support:[['open','Ochiq murojaatlar'],['total','Barcha murojaatlar']],
 audit:[['events','Audit amallari']],
 users:[['total','Foydalanuvchilar'],['activeSessions','Faol sessiyalar']]
};
export function dashboardMetrics(group,data){
 if(data?.group!==group||!fields[group])return [];
 return fields[group].map(([key,label])=>({key,label,value:Number.isSafeInteger(data.metrics?.[key])&&data.metrics[key]>=0?data.metrics[key]:null}));
}
const ownerNav=[
 ['overview','Umumiy holat','grid',null,[]],
 ['catalog','Mahsulotlar','store','catalog.write',['publisher','legacy-catalog','achievements','multiplayer']],
 ['users','Foydalanuvchilar','profile','owner',[]],
 ['admins','Adminlar','adminShield','owner',[]],
 ['keys','Kalitlar va chegirmalar','stack','keys.manage',[]],
 ['finance','Moliya','stack','finance.manage',['billing']],
 ['distribution','Tarqatish','collection','catalog.write',[]],
 ['design-group','Dizayn va brend','studio','design.publish',['design','design-history']],
 ['support','Yordam','info','support.manage',['tickets']],
 ['security','Xavfsizlik','adminShield','owner',[]],
 ['backup','Zaxira','collection','owner',[]],
 ['audit','Audit','history','platform.audit',[]],
 ['storage','Server sozlamalari','settings','owner',[]]
];
export function studioNavigation(me){
 if(!me?.scopes?.length||me.profile?.child)return [];
 const isOwner=me.scopes.includes('owner');
 if(isOwner&&!me.elevated)return [];
 if(!me.elevated&&!me.scopes.includes('catalog.write'))return [];
 const allowed=scope=>!scope||me.scopes.includes(scope)&&(me.elevated||(!isOwner&&scope==='catalog.write'));
 return ownerNav.filter(n=>allowed(n[3]));
}

export function ownerDashboard(sections,go,selected='overview'){
 const account=state.me?.profile?.id,root=el('section',{class:'ownerDashboard'}),status=el('p',{class:'muted',role:'status'},'');
 const summary=el('div',{class:'ownerMetricSections'});
 const overview=selected==='overview';
 const visible=overview?sections:sections.filter(s=>s.id===(selected==='design-group'?'design':selected));
 const groups=visible.filter(s=>Object.hasOwn(fields,s.id));
 if(overview&&state.me?.scopes?.includes('owner')&&state.me.elevated)groups.unshift({id:'users',title:'Foydalanuvchilar'},{id:'system',title:'Tizim holati'});
 let loading=false;
 async function load(){
  if(loading||state.me?.profile?.id!==account||(!state.me?.elevated&&(state.me?.scopes?.includes('owner')||!state.me?.scopes?.includes('catalog.write'))))return;
  loading=true;status.textContent='Ko‘rsatkichlar yangilanmoqda…';
  const results=await Promise.allSettled(groups.map(s=>api(s.id==='system'?'owner/system':'owner/overview/'+s.id,undefined,{signal:AbortSignal.timeout(6500)})));
  loading=false;
  if(state.me?.profile?.id!==account||!root.isConnected)return;
  summary.replaceChildren(...groups.map((s,i)=>{
   const result=results[i],head=el('h2',{},s.title);
   if(result.status!=='fulfilled')return el('section',{class:'ownerMetricGroup'},head,el('p',{class:'muted'},'Ko‘rsatkichlar mavjud emas. Vakolat va ulanishni tekshiring.'));
   const d=result.value;
   if(s.id==='system')return el('section',{class:'ownerMetricGroup'},head,el('p',{class:'muted'},'Joriy server so‘rovi'),el('div',{class:'ownerMetricGrid'},[['Baza',d.database==='ready'?'Ulangan':'—'],['Zero-cost',d.zeroCost===true?'Faol':d.zeroCost===false?'O‘chiq':'—'],['CLICK',d.paymentMode==='live'?'Live':d.paymentMode==='sandbox'?'Sandbox':d.paymentMode==='disabled'?'O‘chiq':'—']].map(([label,value])=>el('div',{class:'ownerMetric'},el('span',{},label),el('strong',{},value)))));
   const metrics=dashboardMetrics(s.id,d).filter(m=>s.id!=='finance'||['purchases','refunds'].includes(m.key));
   return el('section',{class:'ownerMetricGroup'},head,el('p',{class:'muted'},d.period==='30d'?'Oxirgi 30 kun':'Joriy holat'),el('div',{class:'ownerMetricGrid'},metrics.map(m=>el('div',{class:'ownerMetric'},el('span',{},m.label),el('strong',{},m.value===null?'—':fmt(m.value))))),s.id==='finance'?el('p',{class:'muted'},'Haqiqiy to‘lovlar o‘chirilgan.'):null);
  }));
  status.textContent=results.some(r=>r.status==='rejected')?'Ayrim ko‘rsatkichlar olinmadi.':'Yangilandi · '+new Date().toLocaleTimeString();
 }
 root.append(el('header',{class:'ownerDashboardHead'},el('div',{},el('strong',{},overview?'Platforma ko‘rsatkichlari':'Bo‘lim holati'),el('p',{class:'muted'},'Faqat server tasdiqlagan ma’lumotlar.')),groups.length?btn('Yangilash',load):null),status,summary,el('div',{class:'ownerModuleGrid'},(overview?[]:visible).map(s=>el('section',{class:'ownerModule'},el('h2',{},s.title),el('p',{class:'muted'},s.description),el('div',{class:'ownerModuleActions'},s.actions)))));
 // Wait until the route is mounted; no periodic API polling.
 if(groups.length)setTimeout(()=>{if(root.isConnected)load();},0);
 return root;
}
