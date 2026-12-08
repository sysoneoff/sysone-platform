import {el,btn,api,state,fmt} from './ui.mjs';
const fields={
 catalog:[['live','Faol mahsulot'],['drafts','So‘nggi qoralamalar'],['free','Bepul'],['paid','Pullik'],['windows','Windows EXE'],['external','Tashqi Web'],['media','Media biriktirilgan'],['packages','Ro‘yxatdagi paketlar']],
 finance:[['purchases','Xaridlar (bepul ham)'],['refunds','Qaytarilgan buyurtmalar'],['topup','To‘ldirilgan SB'],['spentPaid','Sarflangan pullik SB'],['spentBonus','Sarflangan bonus SB'],['returned','Qaytarilgan SB'],['promo','Berilgan promo SB']],
 support:[['open','Ochiq murojaatlar'],['total','Barcha murojaatlar']],
 audit:[['events','Audit amallari']]
};
export function dashboardMetrics(group,data){
 if(data?.group!==group||!fields[group])return [];
 return fields[group].map(([key,label])=>({key,label,value:Number.isSafeInteger(data.metrics?.[key])&&data.metrics[key]>=0?data.metrics[key]:null}));
}
export function ownerDashboard(sections,go){
 const account=state.me?.profile?.id,root=el('section',{class:'ownerDashboard'}),status=el('p',{class:'muted',role:'status'},'');
 const summary=el('div',{class:'ownerMetricSections'});
 const groups=sections.filter(s=>Object.hasOwn(fields,s.id));
 let loading=false;
 async function load(){
  if(loading||state.me?.profile?.id!==account||(!state.me?.elevated&&(state.me?.scopes?.includes('owner')||!state.me?.scopes?.includes('catalog.write'))))return;
  loading=true;status.textContent='Ko‘rsatkichlar yangilanmoqda…';
  const results=await Promise.allSettled(groups.map(s=>api('owner/overview/'+s.id)));
  loading=false;
  if(state.me?.profile?.id!==account||!root.isConnected)return;
  summary.replaceChildren(...groups.map((s,i)=>{
   const result=results[i],head=el('h2',{},s.title);
   if(result.status!=='fulfilled')return el('section',{class:'ownerMetricGroup'},head,el('p',{class:'muted'},'Ko‘rsatkichlar mavjud emas. Vakolat va ulanishni tekshiring.'));
   const d=result.value,metrics=dashboardMetrics(s.id,d);
   return el('section',{class:'ownerMetricGroup'},head,el('p',{class:'muted'},d.period==='30d'?'Oxirgi 30 kun':'Joriy holat'),el('div',{class:'ownerMetricGrid'},metrics.map(m=>el('div',{class:'ownerMetric'},el('span',{},m.label),el('strong',{},m.value===null?'—':fmt(m.value))))),s.id==='finance'?el('p',{class:'muted'},'SB aylanmasi — real puldagi daromad emas.'):null);
  }));
  status.textContent=results.some(r=>r.status==='rejected')?'Ayrim ko‘rsatkichlar olinmadi.':'Yangilandi · '+new Date().toLocaleTimeString();
 }
 root.append(el('header',{class:'ownerDashboardHead'},el('div',{},el('span',{class:'eyebrow'},'SYSONE · CONTROL'),el('p',{class:'muted'},'Mahsulotlar, platforma va vakolatlar boshqaruvi.')),btn('Yangilash',load)),status,summary,el('div',{class:'ownerModuleGrid'},sections.map(s=>el('section',{class:'ownerModule'},el('h2',{},s.title),el('p',{class:'muted'},s.description),el('div',{class:'ownerModuleActions'},s.actions)))));
 // Wait until the route is mounted; no periodic API polling.
 if(groups.length)setTimeout(()=>{if(root.isConnected)load();},0);
 return root;
}
