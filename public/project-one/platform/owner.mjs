import {storageManagerPage} from './storage-manager.mjs';
import {ownerAchievements} from './game-achievements.mjs';
import {distributionManagerPage} from './distribution-manager.mjs';
import { publisher } from './publisher.mjs';
import {ownerDashboard,studioNavigation} from './owner-dashboard.mjs';
import {
  $,
  state,
  api,
  el,
  btn,
  item,
  list,
  empty,
  sheet,
  close,
  form,
  glyph,
  notify,
  refresh,
} from './ui.mjs';
import { DEFAULT, clone, validate, cueNames, iconNames } from '../model.mjs';
import { useEdition, loadDesign, baseEdition, asset } from './design.mjs';
import { ticket } from './screens.mjs';
import {encryptKeyExport,decryptKeyExport,downloadKeyExport} from './key-export.mjs';
async function studio(path, options) {
  const r = await fetch('/api/project-one/' + path, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...(!options?.method||options.method==='GET'?{signal:AbortSignal.timeout(8000)}:{}),
    ...options,
  });
  const v = await r.json();
  if (!r.ok) throw Error(v.error || 'Nashr bajarilmadi.');
  return v;
}
async function publish(base, design) {
  validate(design);
  return studio('edition', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ base, design }),
  });
}
const sx = {tiles:['store','library','support'],labels:{},sounds:{},bootMs:1650};
async function designer(go) {
  const fresh=await studio('edition'),base=fresh.revision;
  const draft=clone(base?fresh.design:baseEdition().design);
  draft.experience??=clone(sx);
  // Old layout and catalog fields stay intact for compatible historical revisions.
  // Only expose options the current Launcher actually consumes.
  draft.boot.mode=draft.boot.mode==='off'?'off':'instant';
  const root=el('section',{class:'ownerStudio'}),rail=el('nav',{class:'ownerStudioRail',ariaLabel:'Dizayn bo‘limlari'}),
    body=el('div',{class:'ownerStudioBody'}),status=el('p',{role:'status',class:'muted'},'Joriy nashr: '+base+' · Qoralama');
  const panels=new Map(),tabs=new Map();let uploads=0,busy=false;
  const imageTypes='image/png,image/jpeg,image/webp',audioTypes='audio/wav,audio/mpeg,audio/ogg';
  const group=(id,title,desc)=>{const panel=el('section',{class:'ownerStudioPanel',hidden:true},el('h2',{},title),el('p',{class:'muted'},desc));panels.set(id,panel);body.append(panel);return panel;};
  function select(id){for(const [key,node] of panels){node.hidden=key!==id;tabs.get(key)?.setAttribute('aria-pressed',String(key===id));}}
  function control(container,title,obj,key,type='text',choices=[],limits={}){
    const input=type==='select'?el('select',{},choices.map(([value,label])=>el('option',{value},label))):el('input',{type,...limits});
    if(type==='checkbox')input.checked=!!obj[key];else input.value=obj[key]??'';
    input.addEventListener('input',()=>{obj[key]=type==='checkbox'?input.checked:type==='number'?input.valueAsNumber:input.value;});
    container.append(el('label',{class:type==='checkbox'?'ownerCheck':''},type==='checkbox'?[input,title]:[title,input]));return input;
  }
  function upload(container,title,accept,get,set,reset){
    const file=el('input',{type:'file',accept,ariaLabel:title}),info=el('small',{class:'muted'},get()||'Biriktirilmagan');
    const img=accept===imageTypes?el('img',{class:'ownerAssetThumb',alt:title,hidden:!get(),src:asset(get())||undefined}):null;
    const update=()=>{info.textContent=get()||'Biriktirilmagan';if(img){const url=asset(get());img.hidden=!url;if(url)img.src=url;else img.removeAttribute('src');}};
    file.addEventListener('change',async()=>{const f=file.files[0];if(!f)return;file.disabled=true;uploads++;try{const r=await studio('media',{method:'POST',headers:{'content-type':f.type},body:f});set(r.ref);update();status.textContent=title+' qoralamaga qo‘shildi.';}catch(e){status.textContent=e.message;}finally{uploads--;file.disabled=false;file.value='';}});
    container.append(el('div',{class:'ownerAsset'},img,el('div',{},el('strong',{},title),info,file),reset?btn('Asl holat',()=>{reset();update();}):null));
    return update;
  }
  const brand=group('brand','Brend va logotip','Yangi Launcher nomi, sarlavhasi va ikonkalari.');
  control(brand,'Platforma nomi',draft.brand,'name','text',[],{maxLength:32});
  control(brand,'Qo‘shimcha nom',draft.brand,'line','text',[],{maxLength:52});
  upload(brand,'Asosiy logo',imageTypes,()=>draft.brand.logo,v=>draft.brand.logo=v,()=>draft.brand.logo=DEFAULT.brand.logo);
  upload(brand,'Ilova ikonkasi',imageTypes,()=>draft.brand.icon,v=>draft.brand.icon=v,()=>draft.brand.icon=DEFAULT.brand.icon);
  const theme=group('theme','Rang va tipografiya','Yangi Launcher paneli, fokus, matn va animatsiya ranglari.');
  const colors=el('div',{class:'ownerColorGrid'});theme.append(colors);
  for(const [key,label] of [['canvas','Fon'],['surface','Panel'],['ink','Matn'],['muted','Ikkinchi matn'],['accent','Accent'],['focus','Fokus']])control(colors,label,draft.theme,key,'color');
  control(theme,'Shrift',draft.theme,'font','select',[['system','System'],['humanist','Humanist'],['mono','Monospace']]);
  control(theme,'Matn o‘lchami (%)',draft.theme,'scale','number',[],{min:80,max:120});
  control(theme,'Burchak radiusi (px)',draft.theme,'radius','number',[],{min:0,max:28});
  control(theme,'Animatsiya (ms)',draft.theme,'motion','number',[],{min:0,max:500});
  const bg=group('background','Fon va ko‘rinish','Abyss foni yoki maxsus wallpaper. Shaxsiy qurilma effektlari Settings orqali boshqariladi.');
  control(bg,'Fon rejimi',draft.layout,'wallMode','select',[['fixed','Abyss / maxsus fon'],['plain','Oddiy fon']]);
  upload(bg,'Launcher wallpaper',imageTypes,()=>draft.layout.wallpaper,v=>draft.layout.wallpaper=v,()=>draft.layout.wallpaper='');
  control(bg,'Ro‘yxat zichligi',draft.layout,'density','select',[['compact','Ixcham'],['regular','Standart'],['spacious','Keng']]);
  control(bg,'Bosh ekran header',draft.layout,'header','checkbox');
  const boot=group('boot','Instant Boot','Tasdiqlangan oq SysOne logotipi animatsiyasi. Eski video intro ishlatilmaydi.');
  control(boot,'Intro rejimi',draft.boot,'mode','select',[['instant','Instant Boot'],['off','O‘chirilgan']]);
  control(boot,'Ijro vaqti',draft.boot,'frequency','select',[['always','Har ishga tushishda'],['session','Seansda bir marta'],['manual','Avtomatik ijro yo‘q']]);
  control(boot,'Davomiyligi (ms)',draft.experience,'bootMs','number',[],{min:1650,max:6000});
  control(boot,'Startup ovozi',draft.boot,'sound','checkbox');
  upload(boot,'Startup audio',audioTypes,()=>draft.boot.audio,v=>draft.boot.audio=v,()=>draft.boot.audio='');
  const nav=group('navigation','Navigatsiya','Home, Library, Apps va Games tartibi. Store karusel va Control Center orqali ochiladi.');
  const navList=el('div',{class:'ownerNavList'});nav.append(navList);
  function renderNav(){navList.replaceChildren();const rows=draft.nav.filter(n=>n.id!=='store');for(const [i,n] of rows.entries()){
    const label=el('input',{value:n.label,maxLength:34,ariaLabel:n.id+' nomi'});label.addEventListener('input',()=>n.label=label.value);
    const visible=el('input',{type:'checkbox',checked:n.visible,disabled:n.id==='home',ariaLabel:n.id+' ko‘rinishi'});visible.addEventListener('change',()=>n.visible=visible.checked);
    const move=delta=>{const other=rows[i+delta];if(!other)return;const a=draft.nav.indexOf(n),b=draft.nav.indexOf(other);[draft.nav[a],draft.nav[b]]=[draft.nav[b],draft.nav[a]];renderNav();};
    navList.append(el('div',{class:'ownerNavRow'},el('code',{},n.id),label,el('label',{class:'ownerCheck'},visible,'Ko‘rsatish'),btn('↑',()=>move(-1),{ariaLabel:'Yuqoriga',disabled:i===0}),btn('↓',()=>move(1),{ariaLabel:'Pastga',disabled:i===rows.length-1})));
  }}
  renderNav();
  const icons=group('icons','Tizim ikonkalari','Yangi Launcher ishlatadigan ikonlarni almashtirish.');
  const iconSelect=el('select',{ariaLabel:'Ikon'},iconNames.map(k=>el('option',{value:k},k)));icons.append(iconSelect);
  const iconSlot=el('div');icons.append(iconSlot);
  function iconEditor(){const key=iconSelect.value;iconSlot.replaceChildren();upload(iconSlot,'Ikon: '+key,imageTypes,()=>draft.icons[key]||'',v=>draft.icons[key]=v,()=>delete draft.icons[key]);}
  iconSelect.addEventListener('change',iconEditor);iconEditor();
  const sounds=group('sounds','Tizim tovushlari','Yangi Launcher hodisalari uchun audio.');
  const cueSelect=el('select',{ariaLabel:'Tovush hodisasi'},cueNames.map(k=>el('option',{value:k},k)));sounds.append(cueSelect);
  const cueSlot=el('div');sounds.append(cueSlot);
  function cueEditor(){const key=cueSelect.value;cueSlot.replaceChildren();upload(cueSlot,'Hodisa: '+key,audioTypes,()=>draft.experience.sounds[key]||'',v=>draft.experience.sounds[key]=v,()=>delete draft.experience.sounds[key]);}
  cueSelect.addEventListener('change',cueEditor);cueEditor();
  const labels=group('labels','Tarjimalar','Yangi Launcher matnlari; bo‘sh qiymat standart tarjimani saqlaydi.');
  const locale=el('select',{ariaLabel:'Til'},[['uz','O‘zbek'],['uz-Cyrl','Ўзбек'],['ru','Русский'],['en','English']].map(([value,label])=>el('option',{value},label)));labels.append(locale);
  const labelFields=el('div',{class:'ownerColorGrid'});labels.append(labelFields);
  function renderLabels(){const lang=locale.value;draft.experience.labels[lang]??={};const dict=draft.experience.labels[lang];labelFields.replaceChildren();for(const key of ['home','store','library','search','settings','notifications','center','signin','guest','open','support','wallet','family','plans','welcome','back']){const input=el('input',{value:dict[key]||'',maxLength:60,placeholder:'Standart tarjima'});input.addEventListener('input',()=>{if(input.value.trim())dict[key]=input.value;else delete dict[key];});labelFields.append(el('label',{},key,input));}}
  locale.addEventListener('change',renderLabels);renderLabels();
  for(const [id,panel] of panels){const tab=btn(panel.querySelector('h2').textContent,()=>select(id),{class:'ownerStudioTab','aria-pressed':'false'});tabs.set(id,tab);rail.append(tab);}
  select('brand');
  async function save(){if(busy)return;if(uploads){status.textContent='Media yuklanishi tugashini kuting.';return;}busy=true;try{validate(draft);await publish(base,draft);await loadDesign();await go('owner');notify('Dizayn nashr qilindi.');}catch(e){status.textContent=e.message;}finally{busy=false;}}
  async function preview(){if(busy||uploads)return;try{validate(draft);useEdition({revision:Math.max(1,base),design:clone(draft)});document.querySelector('#previewBar')?.remove();const banner=el('div',{id:'previewBar',class:'actions'},el('strong',{},'Qoralama · Yangi Launcher'),btn('Nashr qilish',async()=>{try{await publish(base,draft);banner.remove();await loadDesign();await go('owner');notify('Dizayn nashr qilindi.');}catch(e){notify(e.message);}}),btn('Bekor qilish',async()=>{banner.remove();await loadDesign();await go('owner');}));await go('home');document.body.append(banner);}catch(e){status.textContent=e.message;}}
  root.append(el('div',{class:'ownerStudioHead'},btn('← Owner Center',()=>go('owner')),el('div',{},el('h2',{},'Owner Studio'),el('p',{class:'muted'},'Faqat yangi Launcher · nashr '+base))),el('div',{class:'ownerStudioGrid'},rail,body),el('div',{class:'ownerStudioFoot'},status,btn('Oldindan ko‘rish',preview),btn('Nashr qilish',save,{class:'primary'})));
  return root;
}
async function history(go) {
  const [items, latest] = await Promise.all([
    studio('history'),
    studio('edition'),
  ]);
  return el('section',{class:'sectionArticle'},el('h2',{},'Dizayn nashrlari'),
    list(
      items.items.length ? null : empty('Nashrlar yo‘q'),
      ...items.items.map((x) =>
        item('Nashr ' + x.revision, x.at, [
          btn('Shu dizaynni qaytarish', async () => {
            const old = await studio('history/' + x.revision);
            await publish(latest.revision, old.design);
            await loadDesign();
            await go('owner');
          }),
        ]),
      ),
    ),
  );
}
async function catalogEditor(go) {
  const d = await api('owner/catalog');
  const edit = (x = {}, external = !!x.external_url) =>
    sheet(
      'Mahsulot nashri',
      form(
        [
          ['product', 'ID', 'text', x.product || ''],
          ['name', 'Nomi', 'text', x.name || ''],
          ['about', 'Tavsif', 'textarea', x.about || ''],
          [
            'kind',
            'Tur',
            'select',
            x.kind || 'SOFTWARE',
            [
              ['SOFTWARE', 'Dastur'],
              ['GAME', 'O‘yin'],
              ['THEME', 'Mavzu'],
            ],
          ],
          ['price', 'Kirish turi', 'select', x.price ? '1' : '0', [['0','Bepul'],['1','Product Key']]],
          ...(external ? [
            ['url', 'Mahsulotning HTTPS launch endpointi', 'url', x.external_url || ''],
            ['keyHash', 'Server maxfiy kalitining SHA-256 hashi (64 hex)', 'text', ''],
          ] : []),
          [
            'base',
            'Joriy tahrir',
            'number',
            d.items.find((r) => r.product === x.product)?.revision || 0,
          ],
          [
            'state',
            'Holat',
            'select',
            'draft',
            [
              ['draft', 'Qoralama'],
              ['live', 'Nashr qilish'],
              ['hidden', 'Katalogdan olish'],
            ],
          ],
        ],
        'Saqlash',
        async (v) => {
          const {url,keyHash,...record} = v;
          record.price = Number(record.price);
          if(record.price && x.priceUzs) record.priceUzs=x.priceUzs;
          if (external && !/^[a-f0-9]{64}$/.test(keyHash)) throw Error('64 belgili SHA-256 hash kiriting, maxfiy kalitni emas.');
          await api('owner/catalog', {...record, package: external ? null : x.package_digest || null, ...(external ? {external:{url,keyHash}} : {})});
          await go('owner',{section:'legacy-catalog'});
        },
      ),
    );
  const distribution=el('input',{type:'file',accept:'.json,application/json',ariaLabel:'Imzolangan tashqi tarqatish manifesti'});
  distribution.onchange=async()=>{try{const file=distribution.files[0];if(!file)return;if(file.size>1500000)throw Error('Manifest hajmi limitdan oshdi.');const envelope=JSON.parse(await file.text());const result=await api('owner/distribution',envelope);const record=d.items.find(r=>r.product===result.product);if(!record)throw Error('Avval mahsulot qoralamasini yarating.');edit({...record,package_digest:result.digest,price:result.encrypted?record.price:0});}catch(e){notify(e.message);}finally{distribution.value='';}};
  const upload = el('input', {
    type: 'file',
    multiple: true,
    ariaLabel: 'Imzolangan paket papkasi',
  });
  upload.setAttribute('webkitdirectory', '');
  upload.onchange = async () => {
    try {
      const files = Array.from(upload.files),
        env = files.find((f) => f.name === 'envelope.json');
      if (!env) throw Error('envelope.json topilmadi.');
      for (const f of files.filter((f) =>
        /\/objects\/[a-f0-9]{64}$/.test(f.webkitRelativePath),
      ))
        await api('owner/objects/' + f.name, undefined, {
          method: 'PUT',
          headers: { 'content-type': 'application/octet-stream' },
          body: f,
        });
      const p = await api('owner/package', JSON.parse(await env.text()));
      const record = d.items.find((r) => r.product === p.product);
      if (!record) throw Error('Qoralama topilmadi.');
      edit({ ...record, package_digest: p.digest });
    } catch (e) {
      notify(e.message);
    }
  };
  return el('section',{class:'sectionArticle'},el('h2',{},'Katalog nashrlari'),
    btn('Windows mahsulot qoralamasi', () => edit()),
    el('p',{class:'muted'},'GitHub Releases: avval Publisher orqali fayllarni tashqi repositoryga yuklang. Har bir Windows o‘yini uchun alohida repository tanlang. Mustaqil HTTPS nashri hali yopiq. Bepul paket uchun envelope.json; pullik paket uchun maxfiy registration JSON. Maxfiy faylni GitHub’ga yuklamang. Ochiq paketlar bepul bo‘lishi shart.'),
    el('label',{},'Tashqi Windows manifestini biriktirish',distribution),
    btn('Tashqi Web mahsulot qo‘shish', () => edit({}, true)),
    el('p', {class:'muted'}, 'Tashqi mahsulot serveri SysOne ruxsatini tekshirishi shart. Kalitning o‘zi emas, SHA-256 hashi kiritiladi.'),
    el('label', {}, 'Imzolangan paket papkasini qo‘shish', upload),
    list(
      d.items.map((x) =>
        item(x.name, x.state + ' · v' + x.revision + (x.price ? ' · Product Key' : ' · Bepul'), [
          btn('Tahrir / qaytarish', () => edit(x)),
          ...(x.state === 'live' && d.items.find(r => r.product === x.product && r.state !== 'draft') === x ? [btn('Katalogdan yashirish', () => sheet('Mahsulot yashirilsinmi?', btn('Tasdiqlash', async () => { await api('owner/catalog', {product:x.product, name:x.name, about:x.about, kind:x.kind, price:x.price, base:d.items.find(r => r.product === x.product).revision, state:'hidden'}); await go('owner',{section:'legacy-catalog'}); }))) ] : []),
        ]),
      ),
    ),
  );
}
async function multiplayerEditor(go) {
  const {items}=await api('owner/multiplayer');
  const modes=[['singleplayer','Singleplayer'],['multiplayer','Multiplayer'],['both','Both']];
  const types=[['sysone','SysOne'],['external','Tashqi developer']];
  const providers=[['none','None'],['eos','Epic Online Services'],['custom','Custom']];
  const label=(choices,k)=>choices.find(x=>x[0]===k)?.[1]||k;
  return el('section',{class:'sectionArticle'},el('h2',{},'O‘yin integratsiyalari'),el('p',{class:'muted'},'Har bir o‘yin mustaqil developer va multiplayer konfiguratsiyasiga ega. Singleplayer uchun EOS kerak emas. EOS va Custom tarmoq kodi o‘yin buildida ishlaydi; bu yerda faqat konfiguratsiya saqlanadi. Parol yoki maxfiy kalit kiritmang.'),
    el('a',{class:'link',href:'https://dev.epicgames.com/portal/',target:'_blank',rel:'noopener noreferrer'},'Epic Developer Portal'),
    items.length?list(...items.map(g=>{
      const c=g.integration||g.configuration||{},provider=c.provider||'none';
      const description=[label(modes,g.mode),g.integration?c.developerName:'Developer hali tasdiqlanmagan',label(providers,provider),provider==='none'?'SDK talab qilinmaydi':c.enabled?'Sozlangan · transport tasdiqlanmagan':'Multiplayer o‘chirilgan'].join(' · ');
      return item(g.name,description,[btn('Integratsiya sozlamalari',()=>{
        const editor=form([
          ['developerType','Developer turi','select',c.developerType||'sysone',types],
          ['developerName','Developer nomi','text',c.developerName||'SysOne'],
          ['mode','O‘yin rejimi','select',g.mode,modes],
          ['provider','Multiplayer provider','select',provider,providers],
          ['eosOwnership','EOS tashkiloti egasi','select',c.eosOwnership||'sysone',types],
          ['eosProductId','EOS Product ID','text',c.eosProductId||''],
          ['sandboxId','Sandbox ID','text',c.sandboxId||''],
          ['deploymentId','Deployment ID','text',c.deploymentId||''],
          ['clientId','Restricted game Client ID','text',c.clientId||''],
          ['protocol','Multiplayer protokol versiyasi','text',c.protocol||'1'],
          ['maxPlayers','O‘yinchilar soni','number',c.maxPlayers||6],
          ['enabled','Multiplayer konfiguratsiyasi faol','checkbox',!!c.enabled]
        ],'Saqlash',async v=>{
          const payload={product:g.product,base:g.integration?.revision||0,legacyBase:g.legacyRevision||0,developerType:v.developerType,developerName:v.developerType==='sysone'?'SysOne':v.developerName,mode:v.mode,provider:v.mode==='singleplayer'?'none':v.provider,enabled:v.mode==='singleplayer'?false:v.enabled};
          if(payload.provider!=='none')Object.assign(payload,{protocol:v.protocol,maxPlayers:v.maxPlayers});
          if(payload.provider==='eos')for(const k of ['eosOwnership','eosProductId','sandboxId','deploymentId','clientId'])payload[k]=v[k];
          await api('owner/game-integration',payload);
          notify('Integratsiya saqlandi. O‘yin buildi va real multiplayer alohida tekshiriladi.');
          await go('owner',{section:'multiplayer'});
        });
        const input=k=>editor.querySelector('[name="'+k+'"]');
        function sync(){
          const solo=input('mode').value==='singleplayer',p=input('provider');
          if(solo)p.value='none';else if(p.value==='none')p.value='eos';
          p.disabled=solo;
          const eos=p.value==='eos'&&!solo;
          for(const k of ['eosOwnership','eosProductId','sandboxId','deploymentId','clientId','protocol','maxPlayers','enabled']){
            const n=input(k),show=['protocol','maxPlayers','enabled'].includes(k)?!solo:eos;
            n.closest('label').hidden=!show;n.disabled=!show;n.required=show&&n.type!=='checkbox';
          }
          const name=input('developerName');name.readOnly=input('developerType').value==='sysone';
          if(name.readOnly)name.value='SysOne';
        }
        for(const k of ['developerType','mode','provider'])input(k).addEventListener('change',sync);
        sync();sheet(g.name,editor);
      })]);
    })):empty('O‘yinlar mavjud emas','Avval GAME turidagi mahsulotni katalogda nashr qiling.'));
}

const adminScopes={
  'catalog.write':'Katalog va qoralamalar',
  'catalog.publish':'Nashr va yashirish (katalog vakolati va MFA kerak)',
  'finance.manage':'Moliya',
  'keys.manage':'Mahsulot va chegirma kodlari',
  'support.manage':'Texnik yordam',
  'design.publish':'Dizayn va brend',
  'platform.audit':'Xavfsizlik auditi',
};
async function adminManager(){
  const root=el('section',{class:'sectionArticle'});
  const rows=el('div',{class:'list'});
  const status=el('p',{class:'muted',role:'status'});
  function render(items){
    const groups=new Map();
    for(const g of items){
      if(!groups.has(g.user_id))groups.set(g.user_id,{...g,scopes:[]});
      groups.get(g.user_id).scopes.push(g.scope);
    }
    status.textContent=groups.size+' ta tayinlangan admin';
    rows.replaceChildren(...(groups.size?[...groups.values()].map(g=>el('div',{class:'item'},el('div',{},
      el('strong',{},g.name||g.user_id),
      el('small',{},(g.email||'')+' · ID: '+g.user_id),
      el('small',{},g.scopes.map(k=>adminScopes[k]||k).join(' · ')),
      el('small',{},g.scopes.length===1&&g.scopes[0]==='catalog.write'?'Vakolat faol · Oddiy kirish yetarli':g.factor_enrolled?'Vakolat faol · Authenticator sozlangan':'Vakolat faol · Maxsus vakolatlar uchun Authenticator kerak')
    ),btn('Tanlash',()=>{
      editor.querySelector('[name="user"]').value=g.user_id;
      editor.querySelector('[name="scope"]').value=g.scopes[0];
    }))):[empty('Adminlar tayinlanmagan')]));
  }
  const editor=form([
    ['user','Akkaunt ID'],
    ['scope','Vakolat','select','catalog.write',Object.entries(adminScopes)],
    ['grant','Vakolat berish (o‘chirilsa bekor qilinadi)','checkbox',true],
  ],'Saqlash',async v=>{
    const result=await api('owner/grants',v);
    render(result.items);
    notify(v.grant?'Vakolat saqlandi.':'Vakolat bekor qilindi.');
  });
  root.append(el('div',{class:'ownerV3AdminGrid'},el('section',{},el('h2',{},'Tayinlangan adminlar'),status,btn('Yangilash',async()=>render((await api('owner/grants')).items)),rows),el('section',{},el('h2',{},'Vakolat boshqaruvi'),el('p',{class:'muted'},'Adminni tanlang yoki akkaunt ID kiriting. Vakolatni bekor qilish uchun belgilashni olib tashlang.'),editor)));
  render((await api('owner/grants')).items);
  return root;
}
export function ownerVerification(go,params={}){
  const verification=form([['code','Autentifikator kodi']], 'Vakolatni tasdiqlash', async v=>{
    await api('auth/step-up',v);
    await refresh();
    await go('owner',params);
  });
  const code=verification.querySelector('input[name="code"]');
  code.inputMode='numeric';
  code.autocomplete='one-time-code';
  code.maxLength=6;
  code.pattern='[0-9]{6}';
  code.placeholder='000000';
  code.spellcheck=false;
  code.setAttribute('aria-describedby','ownerVerificationHelp');
  return el('section',{class:'ownerVerification','aria-labelledby':'ownerVerificationTitle'},
    el('div',{class:'ownerVerificationIcon','aria-hidden':'true'},glyph('adminShield')),
    el('span',{class:'eyebrow'},'SYSONE / PROJECT ONE'),
    el('h1',{id:'ownerVerificationTitle'},state.me?.scopes?.includes('owner')?'Owner Center':'Admin Center'),
    el('p',{class:'ownerVerificationSubtitle'},'Xavfsizlik tasdig‘i'),
    el('p',{id:'ownerVerificationHelp'},'Autentifikator ilovangizdagi 6 xonali kodni kiriting.'),
    verification);
}

async function ownerContent(go, params = {}) {
  const me = state.me;
  if (!me?.scopes?.length) return empty('Boshqaruv vakolati kerak');
  const isOwner=me.scopes.includes('owner');
  const catalogAdmin=!isOwner&&me.scopes.includes('catalog.write');
  if (!me.elevated && (isOwner || !catalogAdmin || params.section==='verify')) return ownerVerification(go,params.section==='verify'?{}:params);
  const has = (s) => me.scopes.includes(s) && (me.elevated || (!isOwner && s==='catalog.write')),
    ops = [],sections=[];
  const group=(id,title,description)=>{if(ops.length)sections.push({id,title,description,actions:ops.splice(0)});};
  const action = (label, route, fields) =>
    btn(label, () =>
      sheet(
        label,
        form(fields, 'Tasdiqlash', async (v) => {
          const d = await api(route, v);
          sheet(
            label,
            d.code
              ? el('div', {}, el('p', {}, 'Kod faqat bir marta ko‘rsatiladi. Uni xavfsiz saqlang.'), el('code', {}, d.code), item('ID', d.codeId))
              : item('Saqlandi', d.id || d.revision || ''),
          );
        }),
      ),
    );
  if(params.section==='users')return has('owner')?ownerUsers():empty('Owner vakolati kerak');
  if(params.section==='security')return has('owner')?ownerSystem():empty('Owner vakolati kerak');
  if(params.section==='backup')return has('owner')?el('section',{class:'sectionArticle'},el('h2',{},'Backup & Recovery'),el('p',{class:'muted'},'D1 arxivlari operator kompyuterida saqlanadi. Serverda tasdiqlangan backup holati mavjud emas.'),item('Shifrlangan SQL arxivi','AES-256-GCM · Lokal CLI'),item('Tiklash tekshiruvi','Izolyatsiyalangan SQLite · Cloudflare import emas'),item('KV va maxfiy kalitlar','Alohida zaxira talab etiladi'),el('p',{},'Faol bazaga tiklash ushbu interfeysdan bajarilmaydi.')):empty('Owner vakolati kerak');
  if(params.section==='billing'){
    if(!has('finance.manage'))return empty('Moliya boshqaruvi vakolati kerak');
    const data=await api('owner/billing');
    const money=n=>new Intl.NumberFormat('uz').format(n);
    const labels={pending:'Kutilmoqda',prepared:'Tasdiq kutilmoqda',paid:'Tasdiqlangan',cancelled:'Bekor qilingan',expired:'Muddati tugagan'};
    return el('section',{class:'sectionArticle'},el('h2',{},'Payment Center'),
      el('p',{class:'muted'},data.mode==='sandbox'?'CLICK sandbox · sinov summalari, haqiqiy tushum emas':data.mode==='live'?'CLICK · Haqiqiy merchant rejimi':'Real to‘lovlar o‘chiq'),
      btn('Yangilash',()=>go('owner',{section:'billing'})),
      el('h3',{},'CLICK · Merchant tayyorligi'),
      data.readiness?el('div',{},
        el('p',{class:'muted'},'Konfiguratsiya auditi. CLICK serverida tasdiqlash bajarilmagan.'),
        list(Object.entries(data.readiness.checks).map(([code,ok])=>item(({liveMode:'Live rejim',liveEnabled:'Live ruxsati',contractAttested:'Shartnoma tasdig‘i (operator)',notSandbox:'Sandbox belgisi o‘chiq',serviceConfigured:'Service ID',merchantConfigured:'Merchant ID',userConfigured:'Merchant User ID',secretConfigured:'Maxfiy kalit'})[code]||code,ok?'Bajarilgan':'Bajarilmagan'))),
        list([item('Sandbox buyurtmalari',data.readiness.sandboxOrdersPresent?'Mavjud · live uchun alohida baza kerak':'Aniqlanmadi')])
      ):empty('Merchant konfiguratsiyasi haqida ma’lumot yo‘q'),
      el('h3',{},'To‘lovlar holati'),list(data.totals.length?data.totals.map(t=>item(labels[t.state]||t.state,money(t.count)+' ta · '+money(t.uzs)+' UZS')):empty('To‘lovlar yo‘q')),
      el('h3',{},'Mahalliy to‘lov auditi'),
      el('p',{class:'muted'},data.reconciliation?'Tekshirildi: '+money(data.reconciliation.checked)+' ta · CLICK bilan solishtirish bajarilmagan':'Audit ma’lumoti mavjud emas'),
      data.reconciliation?list(data.reconciliation.items.length?data.reconciliation.items.map(p=>item(p.id,p.issues.map(code=>({prepare_mismatch:'Prepare mos emas',complete_mismatch:'Complete mos emas',ledger_mismatch:'Arxiv yozuvi mos emas',unexpected_credit:'Kutilmagan Arxiv yozuvi',unexpected_complete:'Kutilmagan Complete',unexpected_prepare:'Kutilmagan Prepare',expired_prepared:'Prepare muddati tugagan; merchant tekshiruvi kerak'})[code]||code).join(' · '))):empty('Tekshirilgan buyurtmalarda nomuvofiqlik aniqlanmadi')):null,
      el('h3',{},'So‘nggi 50 ta buyurtma'),list(data.items.length?data.items.map(p=>item(p.id,(labels[p.state]||p.state)+' · '+money(p.uzs)+' UZS')):empty('Buyurtmalar yo‘q')));
  }
  if(params.section==='admins')return has('owner')?adminManager():empty('Owner vakolati kerak');
  if(params.section==='design-history')return has('design.publish')?history(go):empty('Dizayn boshqaruvi vakolati kerak');
  if(params.section==='legacy-catalog')return has('catalog.write')?catalogEditor(go):empty('Katalog boshqaruvi vakolati kerak');
  if(params.section==='multiplayer')return has('catalog.write')?multiplayerEditor(go):empty('Katalog boshqaruvi vakolati kerak');
  if(params.section==='tickets'){
    if(!has('support.manage'))return empty('Texnik yordam vakolati kerak');
    const {items}=await api('owner/tickets');
    return el('section',{class:'sectionArticle'},el('h2',{},'Murojaatlar'),list(items.length?items.map(t=>item(t.subject,t.status,[btn('Ochish',()=>ticket(t.id,true,go))])):empty('Murojaatlar yo‘q')));
  }
  if(params.section==='audit'){
    if(!has('platform.audit'))return empty('Audit vakolati kerak');
    const {items}=await api('owner/audit');
    return el('section',{class:'sectionArticle'},el('h2',{},'Audit jurnali'),list(items.length?items.map(x=>item(x.action,x.subject+' · '+x.created)):empty('Audit yozuvlari yo‘q')));
  }
  if (params.section === 'storage') return has('owner') ? storageManagerPage(go) : empty('Owner vakolati kerak');
  if (params.section === 'design') return has('design.publish') ? designer(go) : empty('Dizayn boshqaruvi vakolati kerak');
  if (params.section === 'publisher') return has('catalog.write') ? publisher(go) : empty('Katalog boshqaruvi vakolati kerak');
  if (params.section === 'achievements') return has('catalog.write') ? ownerAchievements(go,params) : empty('Katalog boshqaruvi vakolati kerak');
  if (params.section === 'distribution') return has('catalog.write') ? distributionManagerPage(go) : empty('Katalog boshqaruvi vakolati kerak');
  if (has('design.publish'))
    ops.push(
      btn('Owner Studio · Interfeys va brend', () => go('owner',{section:'design'})),
      btn('Dizayn nashrlari', () => go('owner',{section:'design-history'})),
    );
  group('design','Dizayn va brend','Owner Studio va dizayn nashrlari.');
  if (has('catalog.write'))
    ops.push(
      btn('Product Publisher · Mahsulotlar', () => go('owner',{section:'publisher'})),
      btn('Distribution Server Manager', () => go('owner',{section:'distribution'})),
      btn('Achievement Manager', () => go('owner',{section:'achievements'})),
      btn('Ichki paketlar · Moslik vositasi', () => go('owner',{section:'legacy-catalog'})),
      btn('O‘yin integratsiyalari · EOS / Custom', () => go('owner',{section:'multiplayer'})),

    );
  group('catalog','Mahsulotlar','Katalog, tarqatish va multiplayer.');
  if (has('keys.manage')) {
    function showIssuedCodes(d){
      const issued=Array.isArray(d.items)?d.items:d.code?[{codeId:d.codeId,code:d.code}]:[];
      if(!issued.length)throw Error('Javob to‘liq emas. Kodlar tarixini tekshiring.');
      const exportButton=issued.length>1?btn('Shifrlangan faylga saqlash',()=>{
        const pass=el('input',{type:'password',autocomplete:'new-password',minLength:16,maxLength:256,required:true});
        const repeat=el('input',{type:'password',autocomplete:'new-password',minLength:16,maxLength:256,required:true});
        sheet('Kalitlar arxivini shifrlash',
          el('p',{},'Maxfiy ibora kamida 16 belgidan iborat bo‘lsin. Uni yo‘qotsangiz, faylni tiklab bo‘lmaydi.'),
          el('label',{},'Maxfiy ibora',pass),el('label',{},'Takrorlang',repeat),
          btn('Shifrlab yuklash',async()=>{
            const phrase=pass.value;
            if(phrase!==repeat.value)throw Error('Maxfiy iboralar mos emas.');
            pass.value=repeat.value='';
            const encrypted=await encryptKeyExport(issued,phrase);
            downloadKeyExport(encrypted,d.product);
            sheet('Shifrlangan arxiv yuklandi',el('p',{},'Kalitlarni tiklash uchun maxfiy iborani alohida xavfsiz saqlang.'));
          }));
      }):null;
      sheet('Yaratilgan kodlar',
        el('p',{},'Kodlar faqat shu oynada ko‘rsatiladi. Oynani yopishdan oldin xavfsiz joyga ko‘chiring.'),
        list(...issued.map(x=>item(x.codeId,el('code',{},x.code)))),exportButton);
    }
    async function codeHistory(offset = 0) {
      const page = await api('owner/codes?offset=' + offset);
      if (state.me?.profile?.id !== me.profile.id) return;
      const rows = page.items.map(r => item(r.product + ' · ' + r.kind,
        r.id + ' · ' + r.status + ' · ' + r.used + '/' + r.cap +
        ' · Band qilingan: ' + r.reserved + ' · ' + new Date(r.expires * 1000).toLocaleString(),
        r.status === 'active' ? [btn('Bekor qilish', () =>
          sheet('Kodni bekor qilish', item(r.product, r.id),
            el('p', {}, 'Avval berilgan litsenziyalar saqlanadi.'),
            btn('Tasdiqlash', async () => {
              await api('owner/codes/revoke', { codeId: r.id, confirm: true });
              await codeHistory(offset);
            }), btn('Ortga', () => codeHistory(offset))))] : []));
      sheet('Kalitlar va chegirmalar', list(...rows,
        !rows.length ? empty('Kalitlar hali yaratilmagan') : null,
        offset ? btn('← Oldingi', () => codeHistory(offset - 50)) : null,
        page.next != null ? btn('Keyingi →', () => codeHistory(page.next)) : null));
    }
    ops.push(
      btn('Kodlar tarixi', () => codeHistory()),
      btn('Shifrlangan arxivni ochish',()=>{
        const file=el('input',{type:'file',accept:'.json,application/json'});
        const pass=el('input',{type:'password',autocomplete:'current-password'});
        sheet('Kalitlar arxivini ochish',
          el('p',{},'Fayl va maxfiy ibora shu qurilmada tekshiriladi; serverga yuborilmaydi.'),
          el('label',{},'Shifrlangan fayl',file),el('label',{},'Maxfiy ibora',pass),
          btn('Ochish',async()=>{
            const selected=file.files?.[0];
            if(!selected||selected.size>32768)throw Error('32 KiB dan kichik arxiv tanlang.');
            const phrase=pass.value;pass.value='';
            const keys=await decryptKeyExport(await selected.text(),phrase);
            sheet('Arxivdagi kodlar',el('p',{},'Kodlarni faqat xavfsiz qurilmada ko‘ring.'),
              list(...keys.map(x=>item(x.codeId,el('code',{},x.code)))));
          }));
      }),
      action('Kod yaratish', 'owner/codes/issue', [
        ['product', 'Mahsulot ID'],
        ['kind', 'Kod turi', 'select', 'lifetime', [
          ['lifetime','Product Key'], ['gift','Sovg‘a'], ['trial','Sinov'], ['beta','Beta'],
          ['percent','Chegirma (%)'], ['fixed_uzs','Chegirma (UZS)']
        ]],
        ['value','Qiymat (Product Key va sovg‘a uchun 0, sinov yoki beta uchun soat, chegirma uchun % yoki UZS)','number',0],
        ['cap','Foydalanuvchilar limiti','number',1],
        ['hours','Kod amal qilish muddati (soat)','number',24],
      ]),
      btn('Bir martalik kodlar to‘plami', () => {
        const fields = form([
          ['product','Mahsulot ID'],
          ['kind','Kod turi','select','gift',[
            ['lifetime','Product Key'],['gift','Sovg‘a'],['trial','Sinov'],['beta','Beta'],
            ['percent','Chegirma (%)'],['fixed_uzs','Chegirma (UZS)']
          ]],
          ['value','Qiymat (Product Key va sovg‘a uchun 0)','number',0],
          ['hours','Amal qilish muddati (soat)','number',24],
          ['count','Kodlar soni (2–20)','number',2],
          ['confirm','Kodlar faqat bir marta ko‘rsatilishini tushundim','checkbox',false],
        ], 'Kodlarni yaratish', async v => {
          if (!v.confirm) throw Error('Bir martalik ko‘rsatishni tasdiqlang.');
          const d = await api('owner/codes/issue', { ...v, cap: 1 });
          if (!Array.isArray(d.items) || d.items.length !== v.count) throw Error('Javob to‘liq emas. Kodlar tarixini tekshiring.');
          showIssuedCodes(d);
        });
        const count = fields.querySelector('[name="count"]');
        count.min = '2'; count.max = '20'; count.step = '1';
        sheet('Bir martalik kodlar to‘plami', fields);
      }),
      btn('Bir nechta mahsulot uchun Product Key',()=>{
        const fields=form([
          ['products','Mahsulot IDlari (2–10 ta, vergul bilan)'],
          ['hours','Amal qilish muddati (soat)','number',24],
          ['cap','Foydalanuvchilar limiti','number',1],
          ['count','Kodlar soni (1–20)','number',1],
          ['confirm','Bir nechta kod faqat bir marta ko‘rsatilishini tushundim','checkbox',false],
        ],'Bundle kod yaratish',async v=>{
          const products=v.products.split(',').map(x=>x.trim()).filter(Boolean);
          if(products.length<2||products.length>10)throw Error('2–10 ta mahsulot ID kiriting.');
          if(v.count>1&&!v.confirm)throw Error('Bir martalik ko‘rsatishni tasdiqlang.');
          if(v.count>1&&v.cap!==1)throw Error('Bir nechta kod har biri faqat bir marta ishlatiladi.');
          const d=await api('owner/codes/issue',{kind:'bundle',products,hours:v.hours,cap:v.cap,
            count:v.count,value:0,...(v.count>1?{confirm:true}:{})});
          if(v.count>1&&(!Array.isArray(d.items)||d.items.length!==v.count))
            throw Error('Javob to‘liq emas. Kodlar tarixini tekshiring.');
          showIssuedCodes(d);
        });
        const count=fields.querySelector('[name="count"]');count.min='1';count.max='20';count.step='1';
        sheet('Bundle Product Key',fields);
      }),
    );
  }
  group('keys','Kalitlar va chegirmalar','Har bir hisob kodni bir marta ishlata oladi.');
  if (has('finance.manage'))
    ops.push(btn('Payment Center · To‘lovlar o‘chirilgan',()=>go('owner',{section:'billing'})));
  group('finance','Moliya','CLICK · To‘lovlar o‘chirilgan.');
  if (has('support.manage'))
    ops.push(
      btn('Murojaatlar',()=>go('owner',{section:'tickets'})),
      action('Qo‘llanma yozish', 'owner/guide', [
        ['id', 'ID'],
        ['locale', 'Til', 'text', 'uz'],
        ['base', 'Joriy tahrir', 'number', 0],
        ['title', 'Sarlavha'],
        ['body', 'Matn', 'textarea'],
        ['publish', 'Nashr qilish', 'checkbox', false],
      ]),
    );
  group('support','Texnik yordam','Murojaatlar va qo‘llanmalar.');
  if (has('owner')) ops.push(btn('Adminlar va vakolatlar',()=>go('owner',{section:'admins'})));
  group('admins','Adminlar','Owner tomonidan beriladigan vakolatlar.');
  if(has('owner'))ops.push(btn('Server Storage Manager',()=>go('owner',{section:'storage'})));
  group('storage','Server resurslari','D1, R2, KV, tarqatish va saqlash rezervlari.');
  if (has('platform.audit'))
    ops.push(
      btn('Audit jurnali',()=>go('owner',{section:'audit'})),
    );
  group('audit','Xavfsizlik auditi','Boshqaruv amallari tarixi.');
  if(catalogAdmin&&!me.elevated&&me.scopes.some(s=>s!=='catalog.write')){
    ops.push(btn('Qo‘shimcha vakolatlarni tasdiqlash',()=>go('owner',{section:'verify'})));
    group('verify','Qo‘shimcha vakolatlar','Maxsus amallar uchun shaxsiy Authenticator talab qilinadi.');
  }
  return ownerDashboard(sections,go,params.section||'overview');
}

export async function owner(go,params={}){
 const account=state.me?.profile?.id;
 const content=await ownerContent(go,params);
 if(!content||content.classList.contains('ownerVerification')||state.me?.profile?.id!==account)return content;
 const entries=studioNavigation(state.me);
 if(!entries.length)return content;
 const section=params.section||'overview';
 const active=entries.find(n=>n[0]===section||n[4].includes(section));
 const openSection=id=>go('owner',id==='overview'?{}:{section:id});
 const groups=[['Umumiy',['overview']],['Mahsulot va biznes',['catalog','distribution','keys','finance','design-group','support']],['Kirish va xavfsizlik',['users','admins','security']],['Infratuzilma',['storage','backup','audit']]];
 const rail=el('nav',{class:'ownerV2Rail',ariaLabel:'Boshqaruv bo‘limlari'},groups.map(([title,ids])=>{
  const nodes=entries.filter(n=>ids.includes(n[0]));
  return nodes.length?el('section',{class:'ownerV3NavGroup'},el('h2',{},title),nodes.map(n=>btn([glyph(n[2]),el('span',{},n[1])],()=>openSection(n[0]),{class:'ownerV2Nav','aria-current':active===n?'page':undefined}))):null;
 }));
 if(!state.me.elevated&&state.me.scopes.some(s=>s!=='catalog.write'))rail.append(btn([glyph('adminShield'),el('span',{},'Vakolatni tasdiqlash')],()=>go('owner',{section:'verify'}),{class:'ownerV2Nav'}));
 const labels={publisher:'Mahsulotlar va nashr', 'legacy-catalog':'Ichki paketlar',achievements:'Yutuqlar',multiplayer:'Integratsiyalar',billing:'To‘lovlar',design:'Interfeys va brend','design-history':'Nashrlar tarixi',tickets:'Murojaatlar'};
 const subnav=active?.[4].length?el('nav',{class:'ownerV3Subnav',ariaLabel:'Ichki bo‘limlar'},[[active[0],'Umumiy'],...active[4].map(id=>[id,labels[id]])].map(([id,label])=>btn(label,()=>openSection(id),{'aria-current':section===id?'page':undefined}))):null;
 const shortcuts=section==='overview'?el('section',{class:'ownerV3Overview'},
  el('h2',{class:'ownerV3OverviewHead'},'Tezkor boshqaruv'),
  el('div',{class:'ownerV3OverviewActions'},entries.filter(n=>n[0]!=='overview').map(n=>
   btn([glyph(n[2]),el('span',{},n[1]),glyph('right')],()=>openSection(n[0]))
  ))
 ):null;
 const isOwner=state.me.scopes.includes('owner');
 const brand=el('div',{class:'ownerV2Brand'},
  el('img',{src:'../assets/brand/white.svg',alt:'',width:32,height:32}),
  el('div',{},el('strong',{},'SYSONE'),el('small',{},isOwner?'OWNER CENTER':'ADMIN CENTER'))
 );
 const header=el('header',{class:'ownerV2Top'},
  el('div',{},el('nav',{class:'ownerV3Crumb',ariaLabel:'Joylashuv'},
   btn('Boshqaruv',()=>openSection('overview')),
   section!=='overview'?el('span',{},' / '+(active?.[1]||'Bo‘lim')):null
  ),el('h1',{},labels[section]||active?.[1]||'Boshqaruv')),
  el('div',{class:'ownerV3Account'},
   el('span',{class:'ownerV2Account'},glyph('profile'),state.me.profile?.name||'Akkaunt'),
   el('small',{},isOwner?'Owner':'Admin')
  )
 );
 return el('section',{class:'ownerV2'},
  el('aside',{class:'ownerV2Side'},brand,rail),
  el('div',{class:'ownerV2Body'},header,subnav,
   shortcuts?el('div',{class:'ownerV3OverviewLayout'},content,shortcuts):content
  )
 );
}
async function ownerUsers(){
 const root=el('section',{class:'sectionArticle ownerV2Users'}),rows=el('div',{class:'list'}),status=el('p',{role:'status',class:'muted'}),search=el('input',{type:'search',maxLength:80,placeholder:'Ism, email yoki ID',ariaLabel:'Foydalanuvchini qidirish'});
 let offset=0,query='',generation=0;
 const prev=el('button',{type:'button'},'← Oldingi'),next=el('button',{type:'button'},'Keyingi →');
 prev.addEventListener('click',()=>load(Math.max(0,offset-50)));next.addEventListener('click',()=>load(offset+50));
 async function load(page){
  const n=++generation;status.textContent='Yuklanmoqda…';prev.disabled=next.disabled=true;
  try{
   const data=await api('owner/users?offset='+page+'&q='+encodeURIComponent(query),undefined,{signal:AbortSignal.timeout(7000)});
   if(n!==generation)return;
   offset=page;rows.replaceChildren(...(data.items.length?data.items.map(u=>item(u.name||u.id,[u.email||'',u.role,u.child?'Bolalar hisobi':'',u.sessions+' faol sessiya','ID: '+u.id].filter(Boolean).join(' · '),[btn('ID nusxalash',()=>navigator.clipboard.writeText(u.id))])):[empty('Foydalanuvchi topilmadi')]));
   status.textContent=data.items.length+' ta · '+'Sahifa '+(Math.floor(offset/50)+1);prev.disabled=offset===0;next.disabled=!data.more;
  }catch(e){if(n===generation){rows.replaceChildren();status.textContent=e.message;prev.disabled=offset===0;}}
 }
 const submit=()=>{query=search.value.trim();return load(0);};
 search.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();submit();}});
 root.append(el('div',{class:'ownerV2Search'},search,btn('Qidirish',submit)),status,rows,el('div',{class:'actions'},prev,next));
 await load(0);return root;
}
async function ownerSystem(){
 const d=await api('owner/system',undefined,{signal:AbortSignal.timeout(7000)});
 return el('section',{class:'sectionArticle'},el('h2',{},'Tizim holati'),list(item('Ma’lumotlar bazasi',d.database==='ready'?'Ulangan':'Noma’lum'),item('Zero-cost',d.zeroCost?'Faol':'O‘chirilgan'),item('Faol sessiyalar',String(d.sessions)),item('Authenticator','Joriy vakolat tasdiqlangan'),item('CLICK',d.paymentMode==='live'?'Live konfiguratsiya':d.paymentMode==='sandbox'?'Sinov':'O‘chiq')),el('p',{class:'muted'},'Holat faqat server so‘roviga asoslangan. Tashqi xizmatlar va qurilma unumdorligi bu yerda tekshirilmagan.'));
}
