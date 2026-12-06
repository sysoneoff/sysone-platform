import {state,el,btn,sheet,close,glyph,fmt,api,notify} from './ui.mjs';
export function profileRole(profile,scopes=[]){return profile?.role==='OWNER'||scopes.includes('owner')?'Owner':scopes.length?'Admin':profile?.child?'Farzand profili':'Foydalanuvchi';}
export function profileSummary(me,facts={},library=[],issues=[]){
 const p=me?.profile;if(!p)return null;
 return {name:p.name,email:p.email||'Kiritilmagan',role:profileRole(p,me.scopes||[]),child:!!p.child,elevated:!!me.elevated,library:issues.includes('library')?null:library.length,balance:Number.isFinite(facts.balance)?facts.balance:null};
}
function shortcut(icon,title,description,action){return btn([el('span',{class:'accountActionIcon'},glyph(icon)),el('span',{class:'accountActionText'},el('strong',{},title),el('small',{},description)),el('span',{class:'accountActionArrow','aria-hidden':'true'},'›')],action,{class:'accountAction'});}
function metric(label,value){return el('div',{class:'accountMetric'},el('small',{},label),el('strong',{},value));}
export function profilePage(go,logout){
 const me=state.me,p=me?.profile;if(!p)return el('section',{class:'accountMenu'},el('p',{},'Hisobga kirish kerak.'),btn('Kirish',()=>go('signin')));
 const summary=profileSummary(me,state.facts,state.lib,state.serviceIssues||[]),account=p.id;
 const providers=el('div',{class:'accountProviders',role:'status'},'Hisob ma’lumotlari tekshirilmoqda…');
 const root=el('section',{class:'accountMenu'},
  el('div',{class:'accountHero'},el('div',{class:'accountAvatar','aria-hidden':'true'},Array.from(summary.name||'S').slice(0,1).join('').toUpperCase()),el('div',{class:'accountIdentity'},el('span',{class:'accountRole'},summary.role),el('h3',{},summary.name),el('p',{},summary.email)),el('span',{class:'accountConnection','data-online':String(state.online)},state.online?'Serverga ulangan':'Offline')),
  el('div',{class:'accountMetrics'},metric('Kutubxona',summary.library===null?'—':fmt(summary.library)),metric('SysOne Bucks',summary.balance===null?'—':fmt(summary.balance)+' SB'),metric('Profil turi',summary.role==='Owner'||summary.role==='Admin'?summary.role:summary.child?'Farzand':'Standart')),
  el('section',{class:'accountSection'},el('h4',{},'Hisob va himoya'),providers,el('details',{class:'accountDetails'},el('summary',{},'Hisob identifikatori'),el('code',{},p.id),btn('ID nusxalash',async()=>{if(!navigator.clipboard?.writeText)throw Error('Nusxalash mavjud emas. ID matnini belgilang.');await navigator.clipboard.writeText(p.id);notify('ID nusxalandi.');}))),
  el('section',{class:'accountSection'},el('h4',{},'Tezkor boshqaruv'),el('div',{class:'accountActionGrid'},
   shortcut('library','Kutubxona','Olingan o‘yin va dasturlar',()=>go('library')),
   shortcut('history','Yutuqlar','XP va o‘yin progressi',()=>go('achievements')),
   shortcut('collection','Cloud Save','O‘yinlarning bulut nusxalari',()=>go('cloud')),
   shortcut('stack','Hamyon','Bucks, xaridlar va promokodlar',()=>go('wallet')),
   shortcut('pc','Qurilmalar','Faol sessiyalarni boshqarish',()=>go('devices')),
   shortcut('profile','Profilni tanlash','Profil ekraniga qaytish',()=>go('profiles')),
   ...(me.scopes?.length?[shortcut('studio',summary.role==='Owner'?'Owner Center':'Admin Center',summary.role==='Owner'?'Platforma boshqaruvi':'Berilgan vakolatlar',()=>go('owner'))]:[]),
   shortcut('info','Yordam','Qo‘llanmalar va murojaatlar',()=>go('support'))
  )),
  el('div',{class:'accountFooter'},el('p',{class:'muted'},'Joriy seansni xavfsiz yakunlash.'),btn('Hisobdan chiqish',()=>sheet('Hisobdan chiqish',el('p',{},'Joriy hisob sessiyasi tugatiladi. Mahsulotlar va saqlanmalar o‘chirilmaydi.'),el('div',{class:'actions'},btn('Bekor qilish',close),btn('Chiqishni tasdiqlash',async()=>{if(state.me?.profile?.id!==account)throw Error('Hisob o‘zgardi.');await logout();},{class:'accountDanger'}))),{class:'accountDanger'}))
 );
 const [hero,metrics,security,shortcuts,footer]=Array.from(root.children);
 root.replaceChildren(el('div',{class:'accountColumn'},hero,metrics,security,footer),el('div',{class:'accountShortcuts'},shortcuts));
 api('settings/profile',undefined,{signal:AbortSignal.timeout(6000)}).then(d=>{
  if(!root.isConnected||state.me?.profile?.id!==account)return;
  const names={GOOGLE:'Google',EPIC:'Epic Games',TELEGRAM:'Telegram',EMAIL:'Email',PASSWORD:'Parol'};
  const linked=Array.isArray(d.providers)?[...new Set(d.providers)].filter(x=>Object.hasOwn(names,x)).map(x=>names[x]):[];
  providers.replaceChildren(el('div',{class:'accountInfoRow'},el('span',{},'Bog‘langan kirish usullari'),el('strong',{},linked.length?linked.join(' · '):'Ko‘rsatilmagan')),el('div',{class:'accountInfoRow'},el('span',{},'Authenticator'),el('strong',{},d.factorEnrolled?'Sozlangan':'Sozlanmagan')),...(me.scopes?.length?[el('div',{class:'accountInfoRow'},el('span',{},'Boshqaruv vakolati'),el('strong',{},'Faol')),el('div',{class:'accountInfoRow'},el('span',{},'Boshqaruv sessiyasi'),el('strong',{},summary.elevated?'Tasdiqlangan':summary.role==='Admin'&&me.scopes.includes('catalog.write')?'Mahsulotlar uchun oddiy kirish yetarli':d.factorEnrolled?'Boshqaruv uchun xavfsizlik tasdig‘i kerak':'Authenticator sozlanishi kerak'))]:[]));
 }).catch(()=>{if(root.isConnected&&state.me?.profile?.id===account)providers.textContent='Hisob himoyasi ma’lumotlarini olish imkoni bo‘lmadi.';});
 return root;
}
