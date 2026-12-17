import {launcherDownloadPanel} from './launcher-download.mjs';
import {state,el,btn,empty,notify} from './ui.mjs';
const host=()=>globalThis.window?.chrome?.webview;
const names={queued:'Navbatda',running:'Yuklanmoqda',paused:'Pauzada',completed:'Tugallangan',failed:'Xatolik',cancelled:'Bekor qilingan'};
const phases={planning:'Mahalliy bo‘laklar tekshirilmoqda',authorize:'Litsenziya tekshirilmoqda',download:'Fayllar yuklanmoqda',installing:'O‘rnatilmoqda',verifying:'Yaxlitlik tekshirilmoqda',waiting:'Navbatda',complete:'Tayyor',stopped:'To‘xtatilgan'};
export function progressPercent(done,total){return Number.isFinite(done)&&Number.isFinite(total)&&total>0?Math.max(0,Math.min(100,Math.floor(done/total*100))):0;}
export function remainingSeconds(done,total,speed){return Number.isFinite(done)&&Number.isFinite(total)&&Number.isFinite(speed)&&speed>0&&total>done&&done>=0?Math.ceil((total-done)/speed):null;}
export function size(n){if(!Number.isFinite(n)||n<0)return '—';let v=n,i=0;while(v>=1024&&i<3){v/=1024;i++;}return v.toFixed(i?1:0)+' '+['B','KiB','MiB','GiB'][i];}
let snapshot=null,snapshotAt=0;
// Summary is presentation-only; no queue control or entitlement is inferred.
export function summarizeQueue(data,account){
 if(typeof account!=='string'||!account||data?.account!==account||!Array.isArray(data.items)||data.items.length>4096)return null;
 const result={active:0,waiting:0,paused:0};
 for(const j of data.items){
  if(j?.state==='running')result.active++;
  else if(j?.state==='queued'||j?.state==='scheduled')result.waiting++;
  else if(j?.state==='paused')result.paused++;
 }
 return result;
}
export function dockQueueSummary(account,since){
 if(!host()||!Number.isFinite(since)||snapshotAt<since)return null;
 return summarizeQueue(snapshot,account);
}
export function downloadCommand(action,product=''){if(!host()){notify('Windows Launcher kerak.');return;}host().postMessage({kind:'download',action,product});}
export function receiveDownload(d){
 if(d?.kind==='download-error'){notify(d.error||'Yuklama amali bajarilmadi.');return true;}
 if(d?.kind!=='download-snapshot')return false;
 if(d.account!==state.me?.profile?.id||!Array.isArray(d.items))return true;
 snapshot=d;snapshotAt=Date.now();document.dispatchEvent(new CustomEvent('sysone:downloads'));return true;
}
export function downloadPage(go){
 if(!host())return launcherDownloadPanel();
 if(!state.me?.profile)return empty('Hisobga kirish kerak','Yuklamalar Windows Launcher va akkauntingizga bog‘langan.',btn('Hisobga kirish',()=>go('signin')));
 const root=el('section',{class:'downloadManager'}),account=state.me.profile.id;
 const disk=el('p',{class:'muted'}),overview=el('div',{class:'downloadOverview'}),rows=el('div',{class:'downloadRows'}),status=el('p',{class:'muted',role:'status'},'Launcher ma’lumotlari so‘ralmoqda…');
 root.append(el('div',{class:'downloadHead'},el('div',{},el('span',{class:'eyebrow'},'SYSONE'),el('h1',{},'Download Manager')),btn('Kutubxona',()=>go('library'))),el('div',{class:'downloadDisk'},el('h2',{},'Saqlash joyi'),disk,btn('Disk / papkani tanlash',()=>host().postMessage({kind:'storage'}))),overview,el('div',{class:'downloadActions'},btn('Barchasini pauza qilish',()=>downloadCommand('pause-all')),btn('Yakunlangan tarixni tozalash',()=>downloadCommand('clear')),btn('Yangilash',()=>downloadCommand('snapshot'))),status,rows);
 const cards=new Map();
 function render(){
   if(snapshot?.account!==account)return;
   const data=snapshot,items=data.items,active=items.find(x=>x.state==='running');
   status.textContent=items.length?items.length+' ta yozuv':'Yuklama navbati bo‘sh.';
   disk.textContent=data.root?data.root+' · '+size(data.free)+' bo‘sh / '+size(data.total):'Saqlash manzili aniqlanmadi.';
   overview.replaceChildren(...[['Faol',active?'1':'0'],['Navbatda',String(items.filter(x=>x.state==='queued').length)],['Tezlik',size(active?.speed||0)+'/s']].map(([label,value])=>el('div',{},el('small',{},label),el('strong',{},value))));
   for(const [id,node] of cards)if(!items.some(x=>x.product===id)){node.remove();cards.delete(id);}
   for(const j of items){
     let card=cards.get(j.product);
     if(!card){card=el('article',{class:'downloadCard'});card.append(el('div',{class:'downloadTitle'}),el('progress',{max:100,value:0}),el('p',{class:'downloadMetrics'}),el('p',{class:'downloadError'}),el('div',{class:'downloadActions'}));cards.set(j.product,card);rows.append(card);}
     const title=card.querySelector('.downloadTitle'),bar=card.querySelector('progress'),metrics=card.querySelector('.downloadMetrics'),error=card.querySelector('.downloadError'),actions=card.querySelector('.downloadActions');
     title.textContent=(state.lib.find(p=>p.product===j.product)?.name||j.product)+(j.version?' · '+j.version:'')+' — '+(j.state==='running'?(phases[j.phase]||names.running):(names[j.state]||j.state));
     const percent=j.state==='completed'||(j.deltaPlanned&&j.total===0&&['download','installing','verifying'].includes(j.phase))?100:progressPercent(j.done,j.total);bar.value=percent;
     const eta=j.state==='running'&&j.phase==='download'?remainingSeconds(j.done,j.total,j.speed):null;
     metrics.textContent=percent+'% · '+size(j.done)+' / '+(j.total>0?size(j.total):'—')+(j.state==='running'?' · '+size(j.speed)+'/s'+(eta!==null?' · ~'+Math.ceil(eta/60)+' daqiqa':''):'');
     if(j.deltaPlanned)metrics.textContent+=' · qayta ishlatilgan '+size(j.reused)+' · yuklanadigan '+size(j.total);
     error.textContent=j.error||'';
     const buttons=j.state==='running'||j.state==='queued'?[['pause','Pauza'],['cancel','Bekor qilish'],...(j.state==='queued'?[['prioritize','Navbat boshiga']]:[])]:['paused','failed','cancelled'].includes(j.state)?[['resume','Davom ettirish']]:[['enqueue','Yangilash / Repair']];
     const key=buttons.map(x=>x[0]).join(',');
     if(actions.dataset.keys!==key){actions.dataset.keys=key;actions.replaceChildren(...buttons.map(([a,t])=>btn(t,()=>downloadCommand(a,j.product))));}
   }
   if(!items.length)rows.replaceChildren(empty('Yuklamalar yo‘q','Kutubxonadan mahsulotni o‘rnatishni tanlang.'));
   else rows.querySelectorAll('.empty').forEach(n=>n.remove());
   for(const j of items){const node=cards.get(j.product);if(node&&rows.children[items.indexOf(j)]!==node)rows.insertBefore(node,rows.children[items.indexOf(j)]||null);}
 }
 let received=false,mounted=false;
 const listener=()=>{if(mounted&&!root.isConnected){document.removeEventListener('sysone:downloads',listener);return;}received=true;render();};
 document.addEventListener('sysone:downloads',listener);render();downloadCommand('snapshot');
 setTimeout(()=>{mounted=root.isConnected;if(!mounted){document.removeEventListener('sysone:downloads',listener);return;}if(!received)status.textContent='Launcher javobi kelmadi. Windows Launcher’ni yangilang yoki Yangilash tugmasini bosing.';},8000);
 return root;
}
