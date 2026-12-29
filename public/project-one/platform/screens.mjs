import {cloudSavePage} from './cloud-saves.mjs';
import {achievementsPage} from './game-achievements.mjs';
import {launcherDownloadButton} from './launcher-download.mjs';
import {desktopSignIn,desktopOAuthProvider} from './desktop-oauth.mjs';
import {downloadPage,downloadCommand} from './downloads.mjs';
import {storePage,productHero,offlineNotice} from './store.mjs';
import {readMedia} from './product-media.mjs';
import {productMediaView,mediaImage} from './product-media-ui.mjs';
import { settingsPage } from './settings-page.mjs';
import { savedLists, readList, storeList, deleteList } from './playlists.mjs';
import { rooms } from './party.mjs';
import { openWebProduct, openExternalProduct } from './runtime.mjs';
import {
  $,
  api,
  state,
  tr,
  el,
  btn,
  list,
  item,
  empty,
  sheet,
  close,
  form,
  notify,
  uid,
  fmt,
  refresh,
  fileDownload,
} from './ui.mjs';
// Filters only the published guides already returned by the existing API.
export function matchingGuides(guides,query=''){
 const q=String(query).slice(0,120).trim().toLocaleLowerCase();
 return guides.filter(g=>!q||[g.title,g.body].some(v=>String(v||'').toLocaleLowerCase().includes(q)));
}
const yes = (name, action) => btn(name, action, { class: 'primary' });
const row = (...children) => el('div', { class: 'actions' }, children);
export function detail(p,go){return go('product',{product:p.product});}
async function productDetail(p, go, offline=null) {
  if(offline)return el('section',{class:'storeProductPage'},offlineNotice(offline,()=>go('product',{product:p.product})),productHero(p,[],go,false),el('section',{class:'storeDescription'},el('h2',{},'Mahsulot haqida'),el('p',{},p.about||p.kind)),productMediaView(readMedia(p),p.name,{showHero:false}));
  const owned = state.lib.some((x) => x.product === p.product),
    host = window.chrome?.webview,
    actions = [];
  if(owned&&p.kind==='GAME')actions.push(btn('Yutuqlar',()=>go('achievements',{product:p.product})));
  async function buy() {
    if (!state.me?.profile) return go('signin');
    if (p.price > 0) return go('wallet');
    const k = uid();
    sheet(
      p.name,
      el('p', {}, 'Bepul mahsulot kutubxonangizga qo‘shiladi.'),
      yes('Xaridni tasdiqlash', async () => {
        await api('purchases', {
          product: p.product,
          revision: p.revision,
          key: k,
        });
        await refresh();
        await go('library');
        notify('Kutubxonaga qo‘shildi.');
      }),
    );
  }
  if(!host&&p.runtime==='windows.exe/1'){const download=launcherDownloadButton({go});if(download)actions.push(download);}
  if (!owned && Number.isInteger(p.price))
    actions.push(
      yes(
        p.price ? 'Product Key' : 'Kutubxonaga olish',
        buy,
      ),
    );
  if (
    owned &&
    !host &&
    state.lib.find((x) => x.product === p.product)?.runtime === 'web/1'
  )
    actions.push(
      yes('Web Runtime’da ochish', async () => {
        close();
        await openWebProduct(p.product);
      }),
    );
  if (owned && state.lib.find(x => x.product === p.product)?.runtime === 'external/web')
    actions.push(yes('Tashqi mahsulotni ochish', async () => { close(); await openExternalProduct(p.product); }));
  if (owned && host && p.installable)
    for (const [action, label] of [
      ['install', 'O‘rnatish / yangilash / Repair'],
      ['open','Ishga tushirish'],
      ['rollback', 'Oldingi versiya'],
      ['uninstall', 'Diskdan o‘chirish'],
    ])
      actions.push(
        btn(label, () => {
          if(action==='install'){downloadCommand('enqueue',p.product);return go('downloads');}
          const send = () => {
            host.postMessage({ kind: 'product', action, product: p.product });
            notify('Launcher amalni bajarmoqda…');
          };
          if (action === 'uninstall')
            sheet(
              'Mahsulot diskdan o‘chirilsinmi?',
              el('p', {}, 'Egalik huquqi va saqlanmalar hisobingizda qoladi.'),
              yes('O‘chirish', () => {
                send();
                close();
              }),
            );
          else send();
        }),
      );
  if (!owned && state.me?.profile) {
    const wishes = await api('wishlist'),
      saved = wishes.items.some((x) => x.product === p.product);
    actions.push(
      btn(saved ? 'Istaklardan olish' : 'Istaklarga qo‘shish', async () => {
        await api('wishlist', { product: p.product, saved: !saved });
        return detail(p, go);
      }),
    );
  }
  if (state.me?.profile?.child)
    for (const [purpose, n] of [
      ['buy', 'Xarid uchun ruxsat'],
      ['launch', 'Ochish uchun ruxsat'],
    ])
      actions.push(
        btn(n, async () => {
          await api('family/request', { product: p.product, purpose });
          notify('Vasiyga so‘rov yuborildi.');
        }),
      );
  return el('section',{class:'storeProductPage'},
    productHero(p,actions,go,owned),
    el('section',{class:'storeDescription'},el('h2',{},'Mahsulot haqida'),el('p', {}, p.about || p.kind)),
    productMediaView(readMedia(p),p.name,{showHero:false}),
    p.runtime==='windows.exe/1' ? el('p',{class:'muted'},'Windows Launcher orqali mustaqil o‘yin oynasida ishga tushiriladi. Mos EXE va onlayn litsenziya tekshiruvi talab etiladi.') : null,
    owned && !host && p.installable
      ? el(
          'p',
          { class: 'muted' },
          'Mahalliy o‘rnatish va ishga tushirish Windows Launcher’da mavjud.',
        )
      : null,
  );
}
export async function screen(name, go, params = {}) {
  const reload = () => go(name, params),
    profile = state.me?.profile;
  const need = () =>
    empty(
      'Hisobga kirish kerak',
      'Ushbu bo‘lim shaxsiy hisobingizga bog‘langan.',
    );
  if (name === 'settings') return settingsPage(go,params);
  if (name === 'downloads') return downloadPage(go);
  if (name === 'signin') {
    let mode=params.mode==='register'?'register':'login';
    const panel=el('section',{class:'authPanel','aria-labelledby':'authTitle'});
    const messages={
      'google-cancelled':'Google orqali kirish bekor qilindi.',
      'google-invalid-request':'Google kirish so‘rovi yaroqsiz. Qayta urinib ko‘ring.',
      'google-invalid-state':'Kirish seansi eskirgan. Qayta urinib ko‘ring.',
      'google-account-exists':'Bu email boshqa SysOne hisobiga tegishli. Avval o‘sha hisob orqali kiring; hisoblar avtomatik birlashtirilmaydi.',
      'google-token':'Google avtorizatsiyasida xatolik. (G01)',
      'google-profile':'Google profilini tasdiqlab bo‘lmadi. (G02)',
      'google-account':'SysOne hisobini yaratishda xatolik. (G03)',
      'google-session':'SysOne kirish seansida xatolik. (G04)',
      'epic-state':'Kirish seansi eskirgan. Qayta urinib ko‘ring.',
      'epic-cancelled':'Epic orqali kirish bekor qilindi yoki Epic ruxsat bermadi.',
      'epic-token':'Epic avtorizatsiya bosqichida xatolik. Qayta urinib ko‘ring. (E01)',
      'epic-profile':'Epic profilini olish imkoni bo‘lmadi. (E02)',
      'epic-account':'SysOne profilini yaratishda xatolik. (E03)',
      'epic-session':'SysOne kirish seansini tasdiqlab bo‘lmadi. (E04)',
      'epic-unavailable':'Epic kirish xizmati hozir sozlanmagan.',
      'epic-retry':'Rasmiy sysone.top manzilidan qayta urinib ko‘ring.',
      'epic-failed':'Epic orqali kirish yakunlanmadi. Qayta urinib ko‘ring.'
    };
    function render(focus=false) {
      panel.dataset.mode=mode;
      if(state.route==='signin')document.body.dataset.auraAuthMode=mode;
      const register=mode==='register', content=[];
      const tabs=el('div',{class:'authTabs',role:'group',ariaLabel:'Hisob rejimi'},
        ...[['login','Kirish'],['register','Ro‘yxatdan o‘tish']].map(([key,title])=>btn(title,()=>{mode=key;render(true)},{'aria-pressed':String(mode===key)})));
      const providers=Array.isArray(state.me?.oauth)?state.me.oauth:[];
      for(const provider of ['epic','google','telegram']) {
        if(!providers.includes(provider))continue;
        const nativeHost=Boolean(window.chrome?.webview);
        if(nativeHost&&(!window.__SYSONE_DESKTOP_LOCAL__||location.origin!=='https://sysone.top'||!desktopOAuthProvider(provider)))continue;
        const names={epic:'Epic Games',google:'Google',telegram:'Telegram'};
        const mark=provider==='epic'?el('span',{class:'authProviderMark epicMark','aria-hidden':'true'},el('b',{},'EPIC'),el('small',{},'GAMES')):el('span',{class:'authProviderMark','aria-hidden':'true'},provider==='google'?el('span',{class:'googleLetter'},'G'):'T');
        const contentNodes=[mark,el('span',{class:'authProviderLabel'},names[provider]+' orqali '+(register?'ro‘yxatdan o‘tish':'kirish')),el('span',{class:'authArrow','aria-hidden':'true'},'→')];
        content.push(nativeHost?btn(contentNodes,()=>desktopSignIn(provider,go),{class:'link authProvider'}):el('a',{class:'link authProvider',href:'/api/auth/'+provider},...contentNodes));
      }
      if(window.chrome?.webview&&window.__SYSONE_DESKTOP_LOCAL__&&location.origin==='https://sysone.top'&&providers.some(desktopOAuthProvider))content.push(el('p',{class:'authMessage'},'Google va Epic kirishi tizim brauzerida tasdiqlanadi.'));
      if(state.me?.mail)content.push(btn('Email orqali davom etish',()=>sheet('Email orqali kirish',form([['email','Email','email'],['name','Profil nomi'],['child','Bola profili','checkbox']],'Kod yuborish',async data=>{await api('auth/email',data);sheet('Emailni tasdiqlang',form([['code','Tasdiqlash kodi']],'Tasdiqlash',async value=>{await api('auth/verify',value);await refresh();await go('home');}));})),{class:'authSecondary'}));
      if(!register&&state.me?.password)content.push(btn('Parol bilan kirish',()=>sheet('Parol bilan kirish',form([['email','Email','email'],['password','Parol','password']],'Kirish',async v=>{await api('auth/login',v);await refresh();await go('home');})),{class:'authSecondary'}));
      if(!content.length)content.push(el('p',{class:'authMessage'},'Bu rejimda kirish usuli hali ulanmagan.'),btn('Qayta tekshirish',async()=>{await refresh();render();},{class:'authSecondary'}));
      panel.replaceChildren(...[
        el('div',{class:'authBrand'},el('img',{src:'../assets/brand/aura-diamond.webp',alt:''}),el('span',{},'SYSONE')),
        el('h1',{id:'authTitle'},register?'Hisob yarating':'Hisobga kirish'),
        el('p',{class:'authIntro'},register?'O‘yinlar, dasturlar va shaxsiy kutubxonangiz uchun yagona hisob.':'O‘yinlar va dasturlaringizga qaytish uchun hisobingizga kiring.'),
        Object.hasOwn(messages,params.auth)?el('div',{class:'authMessage',role:'alert'},messages[params.auth]):null,
        el('div',{class:'authMethods'},content),
        providers.some(p=>p==='epic'||p==='google')?el('p',{class:'authExplain'},'Birinchi muvaffaqiyatli kirishda SysOne hisobi yaratiladi. Parolingiz faqat tanlangan xizmat sahifasida kiritiladi.'):null,
        el('div',{class:'authDivider'},el('span',{},'YOKI')),
        btn('Mehmon sifatida davom etish',()=>go('home'),{class:'authGuest'}),
        el('p',{class:'authModeHint'},register?'Hisobingiz bormi?':'Hali hisobingiz yo‘qmi?'),tabs,
        el('div',{class:'authLegal'},el('a',{href:'/legal/privacy',target:'_blank',rel:'noopener'},'Maxfiylik siyosati'),el('span',{'aria-hidden':'true'},'·'),el('a',{href:'/legal/terms',target:'_blank',rel:'noopener'},'Foydalanish shartlari'))
      ].filter(Boolean));
      if(focus)panel.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
    }
    render();return panel;
  }
  if(name==='store')return storePage(go);
  if(name==='product'){
    if(typeof params.product!=='string'||! /^[A-Za-z0-9][\w-]{0,95}$/.test(params.product))return empty('Mahsulot topilmadi');
    const data=await api('catalog'),catalog=data.items;
    const p=catalog.find(x=>x.product===params.product)||(!data.offline&&state.lib.find(x=>x.product===params.product));
    return p?productDetail(p,go,data.offline?data:null):list(empty('Mahsulot topilmadi','Mahsulot katalogdan olingan bo‘lishi mumkin.'),btn('Store’ga qaytish',()=>go('store')));
  }
  if (name === 'library') {
    if (name === 'library' && !profile)
      return list(
        need(),
        btn(tr('signin'), () => go('signin')),
      );
    const items =
      name === 'store'
        ? (await api('catalog')).items
        : (await api('library')).items;
    if (!items.length)
      return empty(
        name === 'store'
          ? 'Hozircha nashr qilingan mahsulot yo‘q'
          : 'Kutubxonangiz hozircha bo‘sh',
        name === 'store'
          ? 'Owner mahsulot nashr qilganda u shu yerda ko‘rinadi.'
          : 'Do‘kondan olingan o‘yin va dasturlaringiz shu yerda saqlanadi.',
      );
    return list(
      items.map((p) =>
        el('div',{class:'storeMediaRow'},readMedia(p).cover||readMedia(p).icon?mediaImage(readMedia(p).cover||readMedia(p).icon,p.name,{class:'storeMediaThumb'}):null,item(
          p.name,
          p.kind,
          [btn('Batafsil', () => detail(p, go))],
        )),
      ),
    );
  }
  if (name === 'search') {
    const result = el('div',{class:'list auraSearchResults',id:'auraSearchResults'});
    const status=el('p',{class:'auraSearchStatus',role:'status','aria-live':'polite'},'Qidirishni boshlash uchun kamida 2 ta harf kiriting.');
    const input = el('input', {
      type:'search',maxLength:120,id:'auraGlobalSearch',
      placeholder:'O‘yin, dastur yoki qo‘llanma',
      ariaLabel:'Qidiruv','aria-controls':'auraSearchResults',
    });
    const filter=(label,options)=>el('select',{ariaLabel:label},options.map(([value,title])=>el('option',{value},title)));
    const category=filter('Mahsulot turi',[['','Barcha turlar'],['GAME','O‘yinlar'],['SOFTWARE','Dasturlar'],['THEME','Mavzular']]);
    const cost=filter('Narx filtri',[['all','Barcha narxlar'],['free','Bepul'],['paid','Pullik'],...(profile?[['owned','Kutubxonamda']]:[])]);
    const sort=filter('Tartiblash',[['name','Nomi bo‘yicha'],['new','Yangi nashrlar'],['low','Arzonidan'],['high','Qimmatidan']]);
    let stamp=0,timer,active;
    function find(immediate=false){
      const n=++stamp;
      clearTimeout(timer);
      active?.abort();
      const q=input.value.trim();
      result.replaceChildren();
      if(q.length<2){status.textContent='Qidirishni boshlash uchun kamida 2 ta harf kiriting.';return;}
      status.textContent='Qidirilmoqda…';
      const run=async()=>{
        if(n!==stamp||!input.isConnected)return;
        const controller=new AbortController();active=controller;
        const timeout=setTimeout(()=>controller.abort(),10000);
        try{
          const query=new URLSearchParams({q,kind:category.value,cost:cost.value,sort:sort.value});
          const r=await api('search?'+query,undefined,{signal:controller.signal});
          if(n!==stamp||!input.isConnected)return;
          const products=Array.isArray(r.products)?r.products:[];
          const guides=Array.isArray(r.guides)?r.guides:[];
          const rows=[
            ...products.map(p=>item(p.name,p.kind,[btn('Batafsil',()=>go('product',{product:p.product}))])),
            ...guides.map(p=>item(p.title||p.key,p.locale||'Qo‘llanma',[btn('Qo‘llanmalar',()=>go('support'))]))
          ];
          status.textContent=rows.length+' ta natija';
          result.replaceChildren(...(rows.length?rows:[empty('Natija topilmadi','Boshqa so‘z yoki filtr bilan urinib ko‘ring.')]));
        }catch{
          if(n!==stamp||!input.isConnected)return;
          status.textContent='Qidiruv vaqtincha ishlamayapti.';
          result.replaceChildren(empty('Serverga ulanib bo‘lmadi'),btn('Qayta urinish',()=>find(true),{class:'primary'}));
        }finally{clearTimeout(timeout);if(active===controller)active=null;}
      };
      if(immediate)void run();else timer=setTimeout(run,200);
    }
    input.addEventListener('input',()=>find());
    input.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();find(true);}});
    for(const control of [category,cost,sort])control.addEventListener('change',()=>find(true));
    const clear=btn('Tozalash',()=>{input.value='';category.value='';cost.value='all';sort.value='name';find(true);input.focus();},{class:'auraSearchClear'});
    return el('section',{class:'auraSearchShell'},el('div',{class:'auraSearchHero'},el('span',{class:'eyebrow'},'SYSONE / DISCOVER'),el('h2',{},'Kerakli narsani toping'),el('p',{},'Katalog va qo‘llanmalar bir joyda.'),el('div',{class:'auraSearchInput'},input,clear)),el('div',{class:'auraSearchFilters'},category,cost,sort),status,result);
  }
  if (name === 'music') return music();
  if(name==='guide'){
    const {items}=await api('guides?locale='+encodeURIComponent(state.locale));
    const guide=items.find(g=>g.id===params.id);
    return guide?el('article',{class:'sectionArticle'},el('h2',{},guide.title),el('p',{},guide.body)):empty('Qo‘llanma topilmadi');
  }
  if(name==='ticket')return profile?ticketPage(params.id,params.admin===true,go):need();
  if (name === 'support') {
    const guides = (
        await api('guides?locale=' + encodeURIComponent(state.locale))
      ).items,
      children = [];
    const search=el('input',{type:'search',maxLength:120,placeholder:'Qo‘llanmalarni qidirish',ariaLabel:'Qo‘llanmalarni qidirish'});
    const guideList=el('div',{class:'helpGuides'}),count=el('span',{role:'status','aria-live':'polite'});
    function drawGuides(){
      const rows=matchingGuides(guides,search.value);
      count.textContent=rows.length+' / '+guides.length+' ta qo‘llanma';
      guideList.replaceChildren(...rows.map(g=>item(g.title,'Qo‘llanma',[btn('O‘qish',()=>go('guide',{id:g.id}))])));
      if(!rows.length)guideList.append(empty(guides.length?'Qo‘llanma topilmadi':'Qo‘llanmalar hali nashr qilinmagan'));
    }
    search.addEventListener('input',drawGuides);
    drawGuides();
    const guidePanel=el('section',{},el('div',{class:'helpSearch'},search,btn('Tozalash',()=>{search.value='';drawGuides();search.focus();}),count),guideList);
    if (profile) {
      children.unshift(
        yes('Murojaat ochish', () =>
          sheet(
            'Yangi murojaat',
            form(
              [
                ['subject', 'Mavzu'],
                ['body', 'Matn', 'textarea'],
              ],
              'Yuborish',
              async (v) => {
                await api('tickets', v);
                await reload();
              },
            ),
          ),
        ),
      );
      for (const t of (await api('tickets')).items)
        children.push(
          item(t.subject, t.status, [
            btn('Suhbat', () => ticket(t.id, false, go)),
          ]),
        );
    }
    if (!guides.length && profile && children.length===1)
      children.push(empty('Murojaatlar yo‘q','Yordam kerak bo‘lsa, yangi murojaat ochishingiz mumkin.'));
    if (!profile)children.push(btn(tr('signin'), () => go('signin')));
    return list(guidePanel,children);
  }
  if (!profile)
    return list(
      need(),
      btn(tr('signin'), () => go('signin')),
    );
  if (name === 'wallet' || name === 'plans') {
    const account = state.me.profile.id;
    const entry = form([['code', 'Product Key / Discount Key', 'password']], 'Kodni tekshirish', async v => {
      if (account !== state.me?.profile?.id) return;
      const result = await api('redeem', v);
      entry.reset();
      if (account !== state.me?.profile?.id) return;
      if (result.effect === 'discount') {
        const amount = result.kind === 'percent' ? result.value + '%' : fmt(result.value) + ' UZS';
        sheet('Chegirma saqlandi', item(result.product, amount),
          el('p', {}, 'Chegirma litsenziya bermaydi. To‘lovlar o‘chirilgan.'));
        return;
      }
      if (result.effect !== 'entitlement') throw Error('Kodni tekshirib bo‘lmadi.');
      await refresh();
      if (account === state.me?.profile?.id) await go('library');
    });
    entry.querySelector('input').autocomplete = 'off';
    async function history(offset = 0) {
      const page = await api('redeem/history?offset=' + offset);
      if (account !== state.me?.profile?.id) return;
      const labels = {granted:'Litsenziya berildi', reserved:'Chegirma saqlandi', expired:'Muddati tugagan', revoked:'Bekor qilingan', consumed:'Ishlatilgan'};
      sheet('Kodlar tarixi', list(
        ...page.items.map(r => item(r.product, (labels[r.status] || r.status) + ' · ' +
          (r.kind === 'percent' ? r.value + '%' : r.kind === 'fixed_uzs' ? fmt(r.value) + ' UZS' : r.kind) +
          ' · ' + new Date(r.created * 1000).toLocaleDateString())),
        !page.items.length ? empty('Kodlar tarixi bo‘sh') : null,
        offset ? btn('← Oldingi', () => history(offset - 50)) : null,
        page.next != null ? btn('Keyingi →', () => history(page.next)) : null,
      ));
    }
    return list(el('p', {}, 'Mahsulot kaliti yoki chegirma kodini kiriting. To‘lovlar o‘chirilgan.'), entry,
      btn('Kodlar tarixi', () => history()));
  }
  if (name === 'notifications') {
    const data = await api('notifications');
    return list(
      data.unread
        ? btn('Barchasini o‘qilgan deb belgilash', async () => {
            await api(name, { all: true });
            await reload();
          })
        : null,
      ...data.items.map((x) =>
        item(
          x.title,
          x.created_at,
          x.read_at
            ? []
            : [
                btn('O‘qildi', async () => {
                  await api(name, { id: x.id });
                  await reload();
                }),
              ],
        ),
      ),
      data.items.length ? null : empty('Hozircha bildirishnomalar yo‘q'),
    );
  }
  if (name === 'achievements') return achievementsPage(go,params);
  if (name === 'devices') {
    const v = await api(name);
    return list(
      v.items.map((x) =>
        item(
          x.device_label || 'Qurilma',
          (x.current ? 'Joriy sessiya · ' : '') + x.expires_at,
          [
            btn('Sessiyani tugatish', () =>
              sheet(
                'Sessiyani tugatish',
                yes('Tasdiqlash', async () => {
                  await api('devices/revoke', { id: x.id });
                  await refresh();
                  await go(state.me.profile ? 'devices' : 'welcome');
                }),
              ),
            ),
          ],
        ),
      ),
    );
  }
  if (name === 'friends') {
    const d = await api(name);
    const act = (user, action) => async () => {
      await api(name, { user, action });
      await reload();
    };
    return list(
      btn('Guruhlar', rooms),
      btn('Odamlarni qidirish', () => go('search')),
      ...d.items.map((x) =>
        item(x.name, x.state === 'accepted' ? 'Do‘st' : 'So‘rov', [
          ...(x.state === 'accepted'
            ? [btn('Xabarlar', () => conversation(x, go))]
            : x.sender !== profile.id
              ? [btn('Qabul qilish', act(x.id, 'accept'))]
              : []),
          btn('Olib tashlash', act(x.id, 'remove')),
          btn('Bloklash', act(x.id, 'block')),
        ]),
      ),
      ...d.blocked.map((x) =>
        item(x.other, 'Bloklangan', [
          btn('Blokdan olish', act(x.other, 'unblock')),
        ]),
      ),
      d.items.length ? null : empty('Do‘stlar ro‘yxati bo‘sh'),
    );
  }
  if (name === 'family') {
    const d = await api(name);
    return list(
      !d.my
        ? btn('Oila taklifini yaratish', async () => {
            const v = await api('family/invite', {});
            sheet(
              'Oila taklifi',
              el('p', {}, '15 daqiqa ichida farzand profilida kiriting.'),
              el('code', {}, v.code),
            );
          })
        : null,
      !d.my?.guardian
        ? btn('Farzand sifatida qo‘shilish', () =>
            sheet(
              'Vasiy nazoratiga o‘tish',
              el(
                'p',
                {},
                'Xarid va ishga tushirish vasiy tasdig‘ini talab qiladi.',
              ),
              form([['code', 'Vasiy taklif kodi']], 'Qo‘shilish', async (v) => {
                await api('family/join', v);
                await refresh();
                await reload();
              }),
            ),
          )
        : null,
      ...d.members.map((x) => item(x.name, 'Farzand profili')),
      ...d.approvals.map((x) =>
        item(
          x.product,
          x.purpose + ' · ' + x.state,
          x.state === 'pending' && x.child !== profile.id
            ? [true, false].map((v) =>
                btn(v ? 'Tasdiqlash' : 'Rad etish', async () => {
                  await api('family/decide', { id: x.id, approve: v });
                  await reload();
                }),
              )
            : [],
        ),
      ),
    );
  }
  if (name === 'cloud') return cloudSavePage(go,params);
  return null;
}
export function ticket(id,admin,go){return go('ticket',{id,admin:!!admin});}
async function ticketPage(id, admin, go) {
  if(typeof id!=='string'||!/^[A-Za-z0-9][\w-]{0,95}$/.test(id))return empty('Murojaat topilmadi');
  const route = (admin ? 'owner/' : '') + 'tickets/' + id,
    t = await api(route);
  return el('section',{class:'sectionArticle'},el('h2',{},t.subject),
    list(
      ...t.items.map((m) =>
        item(
          m.author_type === 'STAFF' ? 'Yordam xizmati' : 'Foydalanuvchi',
          m.body,
        ),
      ),
      form([['body', 'Javob', 'textarea']], 'Yuborish', async (v) => {
        await api(route, v);
        await ticket(id, admin, go);
      }),
      btn(
        t.status === 'CLOSED' ? 'Qayta ochish' : 'Murojaatni yopish',
        async () => {
          await api(route, {
            status: t.status === 'CLOSED' ? 'OPEN' : 'CLOSED',
          });
          await ticket(id, admin, go);
        },
      ),
    ),
  );
}
async function conversation(x, go) {
  const d = await api('messages?user=' + encodeURIComponent(x.id));
  sheet(
    x.name,
    list(
      ...d.items.map((m) =>
        item(m.author === state.me.profile.id ? 'Siz' : x.name, m.body),
      ),
      form([['body', 'Xabar', 'textarea']], 'Yuborish', async (v) => {
        await api('messages', { ...v, user: x.id, key: uid() });
        await conversation(x, go);
      }),
      btn('Yangilash', () => conversation(x, go)),
      btn('Shikoyat yuborish', () =>
        sheet(
          'Shikoyat',
          form([['reason', 'Sabab', 'textarea']], 'Yuborish', async (v) => {
            await api('friends', { ...v, user: x.id, action: 'report' });
            close();
            notify('Shikoyat qabul qilindi.');
          }),
        ),
      ),
    ),
  );
}
let queue = [],
  track = -1;
export function stopMusic() {
  const a = $('#music');
  a.pause();
  a.removeAttribute('src');
  a.load();
  queue.forEach((q) => URL.revokeObjectURL(q.url));
  queue = [];
  track = -1;
}
async function music() {
  const a = $('#music'),
    rows = list(),
    choose = el('input', {
      type: 'file',
      multiple: true,
      accept: 'audio/*',
      ariaLabel: 'Mahalliy musiqa fayllari',
    });
  const status = el(
    'p',
    { role: 'status' },
    track >= 0 ? queue[track].name : '',
  );
  async function play(i) {
    if (!queue[i]) return;
    track = i;
    a.src = queue[i].url;
    a.muted = !!state.pref.mute;
    await a.play();
    status.textContent = queue[i].name;
  }
  function draw() {
    rows.replaceChildren(
      ...queue.map((v, i) =>
        item(v.name, '', [btn('Ijro etish', () => play(i))]),
      ),
    );
  }
  choose.addEventListener('change', () => {
    for (const f of choose.files)
      if (a.canPlayType(f.type))
        queue.push({ name: f.name, file: f, url: URL.createObjectURL(f) });
    if (!queue.length) notify('Qo‘llab-quvvatlanadigan audio fayl tanlang.');
    draw();
  });
  a.onended = () => {
    if (track + 1 < queue.length)
      play(track + 1).catch((e) => notify(e.message));
  };
  draw();
  const volume = el('input', {
    type: 'range',
    min: 0,
    max: 1,
    step: 0.01,
    value: a.volume,
    ariaLabel: 'Ovoz balandligi',
  });
  volume.oninput = () => {
    a.volume = Number(volume.value);
  };
  const account = state.me?.profile?.id,
    saved = list();
  async function showLists() {
    if (!account) return;
    const names = await savedLists(account);
    saved.replaceChildren(
      ...names.map(([, name]) =>
        item(name, 'Qurilmadagi pleylist', [
          btn('Navbatga yuklash', async () => {
            const record = await readList(account, name);
            if (!record) return;
            stopMusic();
            queue = record.tracks.map((t) => ({
              ...t,
              url: URL.createObjectURL(t.file),
            }));
            draw();
            status.textContent = name;
          }),
          btn('Pleylistni o‘chirish', () =>
            sheet(
              'Pleylist o‘chirilsinmi?',
              btn('Tasdiqlash', async () => {
                await deleteList(account, name);
                close();
                await showLists();
              }),
            ),
          ),
        ]),
      ),
    );
  }
  await showLists();
  return list(
    el('label', {}, 'Qurilmangizdan musiqa tanlang', choose),
    status,
    row(
      btn('Pauza / davom ettirish', async () => {
        if (track < 0) return play(0);
        if (a.paused) await a.play();
        else a.pause();
      }),
      btn('Keyingi', () => play(track + 1)),
    ),
    el('label', {}, 'Ovoz balandligi', volume),
    rows,
    account
      ? btn('Navbatni pleylistga saqlash', () => {
          if (!queue.length) throw Error('Avval audio fayl tanlang.');
          sheet(
            'Qurilmada saqlash',
            form([['name', 'Pleylist nomi']], 'Saqlash', async (v) => {
              const name = v.name.trim().slice(0, 100);
              if (!name) throw Error('Nom kiriting.');
              await storeList(
                account,
                name,
                queue.map(({ name, file }) => ({ name, file })),
              );
              close();
              await showLists();
            }),
          );
        })
      : null,
    saved,
  );
}
