import {readMedia} from './product-media.mjs';
import {mediaEditor,productMediaView} from './product-media-ui.mjs';
import {$,state,api,el,btn,empty,sheet,close,notify,fmt} from './ui.mjs';
const kinds={GAME:'O‘yin',SOFTWARE:'Dastur',THEME:'Mavzu'};
const statusName={draft:'Qoralama',live:'Nashr qilingan',hidden:'Yashirilgan'};
const platforms={'android.apk/1':'Android · APK','windows.exe/1':'Windows · tashqi server','native.canvas/1':'Native Canvas','web/1':'Web paket','external/web':'Tashqi Web'};
export function productPayload(input,base,mode,attachment,stage){
 const product=input.product.trim(),name=input.name.trim(),about=input.about.trim(),price=Number(input.price);
 if(!/^[A-Za-z0-9][\w-]{0,95}$/.test(product)||!name||name.length>120||about.length>4000||!Object.hasOwn(kinds,input.kind)||String(input.price).trim()===''||!Number.isSafeInteger(price)||price<0||price>100000000)throw Error('Mahsulot ma’lumotlari yaroqsiz.');
 const record={product,name,about,kind:input.kind,price,base,state:stage};
 if(input.priceUzs!=null&&input.priceUzs!==''){
   if(price===0||!/^([1-9][0-9]{0,8}|1000000000)$/.test(String(input.priceUzs)))throw Error('UZS narxi faqat kalitli mahsulot uchun musbat butun son bo‘lishi kerak.');
   record.priceUzs=Number(input.priceUzs);
 }
 if(stage==='hidden')return record;
 if(mode==='android'){
   if(attachment?.digest&&!attachment.encrypted&&price!==0)throw Error('Ochiq Android paketlari bepul bo‘lishi shart.');
   if(attachment?.encrypted&&price===0&&stage==='live')throw Error('Shifrlangan Android paketi pullik bo‘lishi kerak.');
   if(attachment?.digest){if(attachment.runtime!=='android.apk/1'||attachment.product!==product||! /^[a-f0-9]{64}$/.test(attachment.digest))throw Error('Android manifesti mahsulotga mos emas.');record.package=attachment.digest;}
   else if(stage==='live')throw Error('Nashrdan oldin imzolangan Android manifestini biriktiring.');
 }else if(mode==='windows'||mode==='package'){
   if(mode==='windows'&&attachment?.digest&&price!==0&&!attachment.encrypted)throw Error('Ochiq Windows paketlari bepul bo‘lishi shart.');
   if(mode==='windows'&&attachment?.encrypted&&price===0&&stage==='live')throw Error('Shifrlangan Windows paketi pullik bo‘lishi kerak.');
   if(attachment?.digest){if(!/^[a-f0-9]{64}$/.test(attachment.digest)||attachment.product!==product)throw Error('Manifest boshqa mahsulotga tegishli.');record.package=attachment.digest;}
   else if(stage==='live')throw Error('Nashrdan oldin imzolangan manifestni biriktiring.');
 }else if(mode==='external'){
   if(input.keyHash.trim()){
     let url;try{url=new URL(input.url);}catch{throw Error('HTTPS endpointni kiriting.');}
     if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||url.port||!/^[a-f0-9]{64}$/.test(input.keyHash.trim()))throw Error('HTTPS endpoint yoki SHA-256 hash yaroqsiz.');
     record.external={url:url.href,keyHash:input.keyHash.trim()};
   }else if(attachment?.externalRevision&&input.url===attachment.url)record.externalRevision=attachment.externalRevision;
   else if(stage==='live'||input.url)throw Error('Yangi endpoint uchun server kalitining SHA-256 hashi kerak.');
 }else if(stage==='live')throw Error('Tarqatish turini tanlang.');
 return record;
}
// Clipboard handoff accepts only public signed envelope data. Signature and scope
// are verified by the existing server distribution endpoint.
export function parsePublicEnvelope(text){
 if(typeof text!=='string'||text.length>1500000)throw Error('Manifest hajmi yaroqsiz.');
 let e,m;
 try{
   e=JSON.parse(text);
   if(!e||Object.keys(e).sort().join(',')!=='manifest,signature'||typeof e.manifest!=='string'||typeof e.signature!=='string'||e.manifest.length>1400000||e.signature.length>2048)throw Error();
   m=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(e.manifest),ch=>ch.charCodeAt(0))));
 }catch{throw Error('Imzolangan ochiq manifest topilmadi.');}
 if(m?.runtime!=='windows.exe/1'||m.encryption!==undefined||! /^[A-Za-z0-9][\w-]{0,95}$/.test(m.product)||typeof m.version!=='string'||! /^[A-Za-z0-9][\w.-]{0,63}$/.test(m.version)||m.distribution?.provider!=='github-releases')throw Error('Faqat bepul Windows manifesti qabul qilinadi.');
 return {envelope:e,product:m.product,version:m.version};
}
export function parseAndroidEnvelope(text,privateRegistration=false){
 if(typeof text!=='string'||text.length>12000)throw Error('Android manifest hajmi yaroqsiz.');
 let envelope,m;
 try{
   envelope=JSON.parse(text);
   if(!envelope||!['manifest,signature',...(privateRegistration?['contentKey,manifest,signature']:[])].includes(Object.keys(envelope).sort().join(','))||typeof envelope.manifest!=='string'||envelope.manifest.length>8192||typeof envelope.signature!=='string'||envelope.signature.length>2048)throw Error();
   m=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(envelope.manifest),ch=>ch.charCodeAt(0))));
 }catch{throw Error('Imzolangan Android manifesti yaroqsiz.');}
 if(m?.runtime!=='android.apk/1'||m.schema!==1||! /^[A-Za-z0-9][\w-]{0,95}$/.test(m.product)||!Number.isInteger(m.versionCode)||m.versionCode<1||m.versionCode>2100000000)throw Error('Android Runtime yoki versiya mos emas.');
 const encrypted=!!m.encryption;
 if(envelope.contentKey!==undefined&&(!encrypted||! /^[a-f0-9]{128}$/.test(envelope.contentKey)))throw Error('Android maxfiy kalit formati yaroqsiz.');
 if(privateRegistration&&encrypted&&envelope.contentKey===undefined)throw Error('Pullik APK uchun maxfiy registration JSON tanlang.');
 return {envelope,product:m.product,versionCode:m.versionCode,encrypted};
}
export async function saveImportedDraft(request, imported, previous, metadata, check=()=>{}){
 const p=imported.product;
 if(previous&&(previous.product!==p||previous.price!==0))throw Error('Pullik yoki boshqa mahsulotni bu usulda o‘zgartirib bo‘lmaydi.');
 const details={product:p,name:previous?.name??metadata.name,about:previous?.about??metadata.about,kind:previous?.kind??metadata.kind,price:'0',url:'',keyHash:''};
 const base=previous?.revision??0;
 const draft=productPayload(details,base,'windows',null,'draft');
 check();
 // Existing catalogue record is required by the registry. If a new import fails,
 // the initial private draft remains available for retry; no live change.
 let revision=base;
 if(!previous){
   const created=await request('owner/catalog',draft);
   revision=created.revision;
 }
 check();
 const result=await request('owner/distribution',imported.envelope);
 if(result.product!==p||result.encrypted||result.version!==imported.version)throw Error('Server manifestni mos deb tasdiqlamadi.');
 check();
 return request('owner/catalog',productPayload(details,revision,'windows',{product:p,digest:result.digest,encrypted:false},'draft'));
}
export function nativePublisherRequest(action,account,bridge=globalThis.chrome?.webview,timeout=180000,onProgress=()=>{}){
 if(!bridge||!account||!['plan','import','prepare','upload','prepare-paid','upload-paid'].includes(action))return Promise.reject(Error('Native Publisher mavjud emas.'));
 const request=Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
 return new Promise((resolve,reject)=>{
   let timer;
   const finish=(error,value)=>{clearTimeout(timer);bridge.removeEventListener('message',receive);error?reject(error):resolve(value);};
   function receive(event){const d=event.data;if(d?.request!==request||d.account!==account)return;if(d.kind==='publisher-progress'){if(Number.isSafeInteger(d.done)&&Number.isSafeInteger(d.total)&&d.total>0&&d.done>=0&&d.done<=d.total&&Number.isFinite(d.elapsedMs)&&d.elapsedMs>0)onProgress(d);return;}if(d.kind!=='publisher-result')return;finish(d.ok?null:Error(d.error||'Native amal bajarilmadi.'),d);}
   bridge.addEventListener('message',receive);
   timer=setTimeout(()=>finish(Error('Native Publisher javob bermadi. Launcherni yangilang yoki fayl importidan foydalaning.')),timeout);
   try{bridge.postMessage({kind:'publisher-native',request,account,action});}catch(e){finish(e);}
 });
}
const modeOf=x=>x?.external_url?'external':x?.package_runtime==='windows.exe/1'?'windows':x?.package_runtime==='android.apk/1'?'android':x?.package_digest?'package':'none';
const attachmentOf=x=>x?.external_url?{externalRevision:x.revision,url:x.external_url}:x?.package_digest?{product:x.product,digest:x.package_digest,runtime:x.package_runtime,version:x.package_version,encrypted:!!x.package_encrypted}:null;
export async function publisher(go){
 const root=el('section',{class:'publisher'}),head=el('div',{class:'publisherHead'},el('div',{},el('span',{class:'eyebrow'},state.me?.scopes?.includes('owner')?'SYSONE / OWNER':'SYSONE / ADMIN'),el('h2',{},'Product Publisher'),el('p',{class:'muted'},'Mahsulotlar, tarqatish manbalari va nashrlar.'))),
 workspace=el('div',{class:'publisherWorkspace'}),rail=el('aside',{class:'publisherRail'}),main=el('div',{class:'publisherMain'}),feedback=el('p',{class:'publisherFeedback',role:'status'});
 root.append(head,feedback,workspace);workspace.append(rail,main);
 let products=[],offset=null,zeroCost=false,selected=null,dirty=false,loading=false,filter='all';
 const search=el('input',{type:'search',placeholder:'Mahsulot qidirish',ariaLabel:'Mahsulot qidirish'});
 const entries=el('div',{class:'publisherEntries'}),stats=el('div',{class:'publisherStats'}),more=btn('Yana mahsulotlar',()=>loadMore());
 function message(text){feedback.textContent=text;}
 async function confirmDiscard(){if(!dirty)return true;return new Promise(resolve=>{let settled=false;const dialog=$('#sheet');const finish=value=>{if(settled)return;settled=true;dialog.removeEventListener('close',cancel);resolve(value);};const cancel=()=>finish(false);sheet('Saqlanmagan o‘zgarishlar',el('p',{},'Qoralamadan chiqasizmi?'),btn('Chiqish',()=>{finish(true);close();}),btn('Qolish',()=>{finish(false);close();}));dialog.addEventListener('close',cancel,{once:true});});}
 async function switchTo(record){if(await confirmDiscard())renderEditor(record);}
 function renderRail(){
   const q=search.value.toLowerCase().trim(),visible=products.filter(x=>(filter==='all'||(filter==='public'?!!x.live_revision:filter==='draft'?x.state==='draft':x.state==='hidden'&&!x.live_revision))&&(!q||(x.name+' '+x.product).toLowerCase().includes(q)));
   entries.replaceChildren(...visible.map(x=>btn([el('strong',{},x.name),el('small',{},x.product+' · '+(x.live_revision?'Store’da':'Store’da yo‘q')+' · r'+x.revision),el('span',{class:'publisherBadge'},statusName[x.state]||x.state)],()=>switchTo(x),{class:'publisherEntry','aria-pressed':String(selected===x.product)})));
   if(!visible.length)entries.append(el('p',{class:'muted'},'Mos mahsulot yo‘q.'));
   more.hidden=offset===null;stats.replaceChildren(el('span',{},'Yuklangan: '+products.length),el('span',{},'Store’da: '+products.filter(x=>x.live_revision).length));
 }
 async function loadMore(){if(loading||offset===null)return;loading=true;try{const r=await api('owner/catalog-products?offset='+offset);products.push(...r.items.filter(x=>!products.some(y=>y.product===x.product)));offset=r.next;zeroCost=r.zeroCost;renderRail();}finally{loading=false;}}
 async function reload(){const r=await api('owner/catalog-products');products=r.items;offset=r.next;zeroCost=r.zeroCost;renderRail();}
 const filters=el('select',{ariaLabel:'Holat filtri'},[['all','Barchasi'],['public','Store’da'],['draft','Qoralama'],['hidden','Yashirilgan']].map(([value,label])=>el('option',{value},label)));
 search.addEventListener('input',renderRail);filters.addEventListener('change',()=>{filter=filters.value;renderRail();});
 rail.append(btn('+ Yangi mahsulot',()=>switchTo(null),{class:'primary'}),search,filters,stats,entries,more);
 const account=state.me?.profile?.id;
 function checkImport(){if(!root.isConnected||state.me?.profile?.id!==account||!state.me?.scopes?.includes('catalog.write'))throw Error('Hisob yoki boshqaruv sahifasi o‘zgardi.');}
 let importing=false;
 const importFrom=async(native=false)=>{
   if(importing)return;
   importing=true;importButton.disabled=true;
   try{
     checkImport();
     let text;
     if(native){
       const result=await nativePublisherRequest(native==='upload'?'upload':'import',account,globalThis.chrome.webview,native==='upload'?86400000:180000,d=>{
         if(!root.isConnected||state.me?.profile?.id!==account)return;
         const mib=n=>(n/1048576).toFixed(1);
         message(d.phase+' · '+(100*d.done/d.total).toFixed(1)+'% · '+mib(d.done)+'/'+mib(d.total)+' MiB · '+mib(d.done*1000/d.elapsedMs)+' MiB/s');
       });
       checkImport();if(result.cancelled)return;
       text=result.envelope;
     }else{
       if(!navigator.clipboard?.readText)throw Error('Clipboard mavjud emas. envelope.json faylini tanlash usulidan foydalaning.');
       text=await navigator.clipboard.readText();
     }
     const imported=parsePublicEnvelope(text);
     checkImport();
     if(!(await confirmDiscard()))return;
     const history=await api('owner/catalog-history/'+imported.product);
     checkImport();
     const previous=history.items[0]||null;
     if(previous?.price!==undefined&&previous.price!==0)throw Error('Bu mahsulot pullik. Bepul import orqali o‘zgartirilmaydi.');
     const name=el('input',{type:'text',maxLength:120,value:previous?.name||imported.product});
     const kind=el('select',{},Object.entries(kinds).map(([value,label])=>el('option',{value},label)));
     const about=el('textarea',{maxLength:4000,rows:3});about.value=previous?.about||'';
     if(previous){kind.value=previous.kind;name.readOnly=true;kind.disabled=true;about.readOnly=true;}
     const status=el('p',{role:'status',class:'muted'});
     const save=btn('Qoralamaga biriktirish',async()=>{
       if(importing)return;
       importing=true;save.disabled=true;cancel.disabled=true;importButton.disabled=true;
       try{
         checkImport();
         const saved=await saveImportedDraft(api,imported,previous,{name:name.value,kind:kind.value,about:about.value},checkImport);
         checkImport();
         await reload();checkImport();
         const h=await api('owner/catalog-history/'+saved.product);checkImport();
         const row=h.items.find(x=>x.revision===saved.revision);
         if(!row)throw Error('Qoralama saqlandi. Ro‘yxatni yangilang.');
         const latest=products.find(x=>x.product===saved.product)||row;
         if(latest.revision!==saved.revision)throw Error('Mahsulot boshqa sessiyada tahrirlandi. Ro‘yxatni yangilang.');
         close();renderEditor({...row,live_revision:latest.live_revision}, {...row,live_revision:latest.live_revision}, 'windows',3);
         message('Manifest tekshirildi va qoralamaga biriktirildi. Store’ga nashr qilishni alohida tasdiqlang.');
       }catch(e){status.textContent=e.message;}finally{importing=false;save.disabled=false;cancel.disabled=false;importButton.disabled=false;}
     },{class:'primary'});
     const cancel=btn('Bekor qilish',close);
     sheet('Windows paketini import qilish',el('p',{},imported.product+' · '+imported.version+' · Bepul'),el('p',{},previous?'Mavjud mahsulot uchun yangi qoralama. Joriy Store nashri o‘zgarmaydi.':'Yangi mahsulot uchun qoralama yaratiladi.'),el('label',{},'Nomi',name),el('label',{},'Mahsulot turi',kind),el('label',{},'Tavsif',about),save,cancel,status);
   }catch(e){message(e.message);}finally{importing=false;importButton.disabled=false;}
 };
 const importButton=btn('Manifestni import qilish',()=>importFrom(false));
 if(globalThis.__SYSONE_DESKTOP_LOCAL__&&globalThis.chrome?.webview){
   if(state.me?.scopes?.includes('owner')){
     const paidAction=(action)=>async()=>{
       if(importing)return;
       if(!(await confirmDiscard()))return;
       importing=true;
       try{
         checkImport();const result=await nativePublisherRequest(action,account,globalThis.chrome.webview,86400000,d=>{
           if(root.isConnected&&state.me?.profile?.id===account)message(d.phase+' · '+(100*d.done/d.total).toFixed(1)+'%');
         });
         checkImport();if(result.cancelled)return;
         if(action==='upload-paid'){await reload();checkImport();renderEditor(null);message('Pullik paket yuklandi va qoralamaga biriktirildi. Store nashri alohida.');}
         else message('Shifrlangan paket tayyor. DPAPI kalit faylini himoyalangan joyda saqlang.');
       }catch(e){message(e.message);}finally{importing=false;}
     };
     head.append(btn('Pullik paketlash',paidAction('prepare-paid')),btn('Pullik yuklash',paidAction('upload-paid')));
   }
   head.append(btn('Native paketlash',async()=>{
     if(importing)return;
     importing=true;
     try{
       checkImport();const r=await nativePublisherRequest('prepare',account,globalThis.chrome.webview,3600000);checkImport();
       if(!r.cancelled)message('Mahalliy paket imzolandi. GitHub yuklash bosqichi alohida bajariladi.');
     }catch(e){message(e.message);}finally{importing=false;}
   }),btn('Native yuklash',()=>importFrom('upload')),btn('Native manifest',()=>importFrom(true)),btn('Server tanlash',async()=>{
     if(importing)return;
     importing=true;
     try{
       checkImport();const r=await nativePublisherRequest('plan',account);checkImport();
       if(r.cancelled)return;
       const t=r.plan?.selection;
       const gib=n=>(n/1024**3).toFixed(2)+' GiB';
       message(t?'Tavsiya: '+t.repository+' · eksport '+gib(r.bytes)+' · rejalashtirilgan qolgan joy '+gib(t.remainingBytes):'Mos server topilmadi. Distribution Server Manager’da yangi sig‘im belgilang.');
     }catch(e){message(e.message);}finally{importing=false;}
   }));
 }
 head.append(importButton,btn(state.me?.scopes?.includes('owner')?'← Owner Center':'← Admin Center',async()=>{if(await confirmDiscard())await go('owner');}));
 function renderEditor(record,latest=record,preferredMode=null,initialStep=0){
   selected=latest?.product||null;dirty=false;renderRail();main.replaceChildren();
   const base=latest?.revision||0;
   let mode=preferredMode||modeOf(record),attachment=attachmentOf(record),busy=false,stage=0;
   const input={};
   const steps=['01 · Ma’lumotlar','02 · Tarqatish','03 · Media va talablar','04 · Nashr'];
   const nav=el('div',{class:'publisherSteps',role:'group',ariaLabel:'Nashr bosqichlari'});
   const panels=steps.map(()=>el('section',{class:'publisherPanel'})),body=el('div',{class:'publisherBody'},panels),foot=el('div',{class:'publisherActions'}),status=el('p',{class:'muted',role:'status'});
   const controls=[];
   function field(parent,key,label,type,value,attrs={},options=[]){
     const n=type==='select'?el('select',attrs,options.map(([v,t])=>el('option',{value:v},t))):type==='textarea'?el('textarea',attrs):el('input',{type,...attrs});n.value=value??'';input[key]=n;n.addEventListener('input',()=>{dirty=true;});parent.append(el('label',{},label,n));return n;
   }
   function values(){return Object.fromEntries(Object.entries(input).map(([k,n])=>[k,n.value]));}
   const canPublish=state.me?.elevated&&state.me.scopes?.includes('catalog.publish');
   function show(step){stage=step;panels.forEach((x,i)=>x.hidden=i!==step);[...nav.children].forEach((x,i)=>x.setAttribute('aria-pressed',String(i===step)));back.hidden=step===0;next.hidden=step===steps.length-1;review();}
   function locked(flag){busy=flag;controls.forEach(x=>x.disabled=flag);}
   function action(text,fn,attrs={}){const b=btn(text,async()=>{if(busy)return;locked(true);try{await fn();}catch(e){status.textContent=e.message;}finally{locked(false);}},attrs);controls.push(b);return b;}
   const title=el('div',{class:'publisherEditorTitle'},el('h3',{},record?.name||'Yangi mahsulot'),el('p',{class:'muted'},base?'Joriy tahrir: '+base+(latest.live_revision?' · Store nashri: '+latest.live_revision:' · Store’da yo‘q'):'Avval qoralamani yarating.'));
   if(latest&&record?.revision!==base)title.append(el('p',{class:'publisherWarning'},'Tarixiy r'+record.revision+' asosida yangi tahrir yaratiladi; tarix o‘zgarmaydi.'));
   field(panels[0],'product','Mahsulot ID','text',record?.product||'',{maxLength:96,readOnly:!!latest,placeholder:'million-pieces'});
   field(panels[0],'name','Nomi','text',record?.name||'',{maxLength:120});
   field(panels[0],'kind','Mahsulot turi','select',record?.kind||'GAME',{},Object.entries(kinds));
   field(panels[0],'about','Tavsif','textarea',record?.about||'',{maxLength:4000,rows:5});
   field(panels[0],'price','Kirish turi','select',record?.price?'1':'0',{},[['0','Bepul'],['1','Product Key']]);
   field(panels[0],'priceUzs','Narx (UZS, ixtiyoriy)','number',record?.priceUzs??'',{min:1,max:1000000000,step:1});
   const modeSelect=el('select',{ariaLabel:'Tarqatish turi'},[['none','Keyin tanlash'],['windows','Windows · GitHub Releases'],['android','Android · APK (QA)'],['external','Tashqi Web'],['package','Imzolangan ichki paket']].map(([value,label])=>el('option',{value},label)));modeSelect.value=mode;
   const attachArea=el('div',{class:'publisherAttachment'}),externalArea=el('div',{class:'publisherPanel'}),attachmentInfo=el('p',{class:'muted'}),file=el('input',{type:'file',accept:'.json,application/json',ariaLabel:'Imzolangan envelope.json'});
   field(externalArea,'url','HTTPS launch endpoint','url',record?.external_url||'',{placeholder:'https://product.example.com/sysone/launch'});
   field(externalArea,'keyHash','Server kaliti SHA-256 hashi','text','',{maxLength:64,placeholder:'Kalitning o‘zi emas'});
   externalArea.append(el('p',{class:'muted'},'Endpoint o‘zgarmasa, eski server kaliti saqlanadi. Yangi kalit faqat hash sifatida kiritiladi.'));
   function renderAttachment(){
     attachArea.hidden=!['windows','android','package'].includes(mode);externalArea.hidden=mode!=='external';
     file.hidden=!['windows','android'].includes(mode)||!latest;
     attachmentInfo.textContent=attachment?.digest?'Biriktirilgan: '+(attachment.version||'versiya')+' · '+(attachment.runtime||'paket')+' · '+attachment.digest.slice(0,16)+'…':!latest?'Avval qoralamani saqlang, keyin manifest biriktiring.':'Hali imzolangan paket biriktirilmagan.';
     input.price.disabled=['android','windows'].includes(mode)&&!!attachment?.digest&&!attachment.encrypted;
     if(input.price.disabled){input.price.value='0';input.priceUzs.value='';}
     if(['windows','android'].includes(mode)&&attachment?.digest)attachmentInfo.textContent+=' · '+(attachment.encrypted?'Shifrlangan':'Ochiq / bepul');
   }
   modeSelect.addEventListener('change',()=>{mode=modeSelect.value;attachment=mode===modeOf(record)?attachmentOf(record):null;dirty=true;renderAttachment();review();});
   file.addEventListener('change',async()=>{const f=file.files[0];if(!f||busy)return;locked(true);file.disabled=true;modeSelect.disabled=true;try{
     checkImport();
     if(!['windows','android'].includes(mode)||!latest)throw Error('Avval mahsulot qoralamasini yarating.');
     if(mode==='android'){
       if(f.size>12000)throw Error('Android manifest hajmi yaroqsiz.');
       const parsed=parseAndroidEnvelope(await f.text(),true);checkImport();
       if(parsed.product!==latest.product)throw Error('Android manifest ID mos emas.');
       const result=await api('owner/android-package',parsed.envelope);checkImport();
       if(result.product!==parsed.product||result.versionCode!==parsed.versionCode||! /^[a-f0-9]{64}$/.test(result.digest))throw Error('Server manifestni mos deb tasdiqlamadi.');
       attachment={product:result.product,digest:result.digest,version:String(result.versionCode),runtime:'android.apk/1',encrypted:parsed.encrypted};
       dirty=true;status.textContent='Android manifest tekshirildi. Qoralamani saqlang.';renderAttachment();return;
     }
     if(f.size>1500000)throw Error('Manifest hajmi limitdan oshdi.');
     const envelope=JSON.parse(await f.text()),manifest=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(envelope.manifest),ch=>ch.charCodeAt(0))));
     if(manifest.product!==latest.product||manifest.runtime!=='windows.exe/1')throw Error('Manifest ID yoki Runtime mos emas.');
     const result=await api('owner/distribution',envelope);attachment={product:result.product,digest:result.digest,version:result.version,runtime:'windows.exe/1',encrypted:!!result.encrypted};dirty=true;status.textContent='Imzo serverda tekshirildi. Qoralamani saqlang.';renderAttachment();
   }catch(e){status.textContent=e.message;}finally{file.value='';file.disabled=false;modeSelect.disabled=false;locked(false);}});
   attachArea.append(attachmentInfo,file,el('p',{class:'muted'},'Android: bepul envelope.json yoki pullik maxfiy registration JSON. GitHub’da pullik APK emas, faqat .soapk joylanadi. Windows bepul paket: envelope.json. Pullik paket: maxfiy registration JSON (faqat Owner Center orqali, GitHub’ga emas). Pullik nashr serverda faollashtirilishi kerak.'));
   panels[1].append(el('label',{},'Tarqatish turi',modeSelect),attachArea,externalArea,el('p',{class:'muted'},zeroCost?'Zero-cost faol: ichki paket saqlash xizmati bloklangan.':'Ichki imzolangan paketlar uchun avvalgi katalog vositasi mavjud.'));
   const media=mediaEditor(readMedia(record),()=>{dirty=true;if(stage===3)review();});panels[2].append(media.root);
   const preview=el('div',{class:'publisherPreview'}),checks=el('div',{class:'publisherChecks'});
   panels[3].append(el('h3',{},'Store ko‘rinishi · Preview'),preview,checks,el('p',{class:'muted'},'Manifest imzosi nashr vaqtida serverda tekshiriladi. Tashqi server fayllarining mavjudligi va real Windows ishga tushishi alohida sinovdan o‘tishi kerak.'));
   function review(){const v=values();preview.replaceChildren(el('strong',{},v.name||'Mahsulot nomi'),el('p',{},v.about||'Tavsif kiritilmagan'),el('span',{class:'publisherBadge'},(kinds[v.kind]||'')+' · '+(v.price==='0'?'Bepul':'Product Key'+(v.priceUzs?' · '+v.priceUzs+' UZS':''))));try{const art=media.value();if(stage===3)preview.prepend(productMediaView(art,v.name));productPayload(v,base,mode,attachment,'live');if(!latest)throw Error('Avval qoralama yarating.');if(mode==='package'&&zeroCost)throw Error('Ichki paket saqlash Zero-cost rejimida o‘chirilgan.');checks.replaceChildren(el('p',{},'Mahalliy nashr tekshiruvi: tayyor.'));}catch(e){checks.replaceChildren(el('p',{class:'publisherWarning'},e.message));}}
   for(const n of Object.values(input))n.addEventListener('input',review);
   async function persist(stage){
     const currentStep=panels.findIndex(x=>!x.hidden);
     checkImport();
     const payload=productPayload(values(),base,mode,attachment,stage);if(stage!=='hidden')payload.media=media.value();
     if(stage==='live'&&!latest)throw Error('Avval qoralama yarating.');
     if(stage==='live'&&mode==='package'&&zeroCost)throw Error('Zero-cost rejimida ichki paket nashri bloklangan.');
     const result=await api('owner/catalog',payload);
     dirty=false;message((statusName[result.state]||result.state)+' · r'+result.revision+' saqlandi.');
     await reload();
     const history=await api('owner/catalog-history/'+result.product);
     const updated=history.items[0],overview=products.find(x=>x.product===result.product);
     const merged={...updated,live_revision:overview?.live_revision||(stage==='live'?result.revision:stage==='draft'?latest?.live_revision||null:null)};
     if(!overview){products.unshift(merged);renderRail();}
     renderEditor(merged,merged,stage==='draft'?mode:null,stage==='draft'?Math.max(1,Math.min(3,currentStep)):0);
   }
   const back=action('← Oldingi',()=>show(stage-1)),next=action('Keyingi →',()=>{if(stage===0)productPayload(values(),base,'none',null,'draft');show(stage+1);});
   const draft=action('Qoralama saqlash',()=>persist('draft'));
   const publish=action('Store’ga nashr qilish',async()=>{productPayload(values(),base,mode,attachment,'live');if(!latest)throw Error('Avval qoralama yarating.');sheet('Nashrni tasdiqlash',el('p',{},values().name+' · '+(values().price==='0'?'Bepul':'Product Key')),btn('Nashr qilish',async()=>{close();if(busy)return;locked(true);try{await persist('live');}catch(e){status.textContent=e.message;}finally{locked(false);}}),btn('Bekor qilish',close));},{class:'primary'});
   steps.forEach((x,i)=>nav.append(action(x,()=>show(i))));
   if(latest)title.append(action('Nashrlar tarixi',async()=>{if(!(await confirmDiscard()))return;await showHistory(latest);}));
   if(canPublish&&latest?.live_revision)title.append(action('Store’dan yashirish',async()=>{sheet('Mahsulot Store’dan yashirilsinmi?',el('p',{},'Yangi xaridlar to‘xtaydi. Mavjud egalik yozuvlari o‘chirilmaydi.'),btn('Yashirish',async()=>{close();if(busy)return;locked(true);try{await persist('hidden');}catch(e){status.textContent=e.message;}finally{locked(false);}}),btn('Bekor qilish',close));}));
   if(!canPublish)panels[3].append(el('p',{class:'muted'},'Nashr uchun alohida vakolat va Authenticator tasdig‘i kerak.'));
   foot.append(back,next,draft,...(canPublish?[publish]:[]),status);main.append(title,nav,body,foot);renderAttachment();show(initialStep);
 }
 async function showHistory(latest){
   const history=el('div',{class:'publisherHistory'});let before=2147483647;
   const load=async()=>{const result=await api('owner/catalog-history/'+latest.product+'?before='+before);history.querySelector('.publisherHistoryMore')?.remove();for(const row of result.items)history.append(el('div',{class:'publisherHistoryRow'},el('div',{},el('strong',{},'r'+row.revision+' · '+statusName[row.state]),el('small',{},row.created+' · '+(row.package_version||'')+' · '+(row.price?'Product Key':'Bepul'))),btn('Shu tahrirdan qoralama',()=>{close();renderEditor(row,latest);})));if(result.next!==null){before=result.next;history.append(btn('Yana nashrlar',load,{class:'publisherHistoryMore'}));}};
   await load();sheet('Mahsulot nashrlari',history);
 }
 await reload();renderEditor(null);return root;
}
