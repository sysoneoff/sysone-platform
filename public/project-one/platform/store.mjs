import {MOTION_EASING,motionLevel,motionDuration} from './motion-engine.mjs';
import {api,el,btn,empty,state,fmt,glyph} from './ui.mjs';
import {readMedia} from './product-media.mjs';
import {showWallpaper} from './design.mjs';
import {motionReduced} from './settings-prefs.mjs';
import {mediaImage} from './product-media-ui.mjs';
export const productKinds={GAME:'O‘yin',SOFTWARE:'Dastur',THEME:'Mavzu'};
export function compatibility(runtime){
 if(runtime==='windows.exe/1'||runtime==='native.canvas/1')return 'Windows';
 if(runtime==='external/web')return 'Browser';
 if(runtime==='web/1')return 'Windows + Browser';
 return 'Platforma ko‘rsatilmagan';
}
export function runtimeIcons(runtime){
 return runtime==='web/1'?['pc','browser']:runtime==='external/web'?['browser']:['windows.exe/1','native.canvas/1'].includes(runtime)?['pc']:[];
}
export function runtimeBadge(runtime){
 return el('span',{class:'runtimeBadge'},...runtimeIcons(runtime).map(icon=>glyph(icon)),el('span',{},compatibility(runtime)));
}
const storeAnimations=new WeakMap();
function revealStore(node,duration=200){
 storeAnimations.get(node)?.cancel();
 if(document.body.dataset.routeMotion==='true'||motionReduced()||document.body.dataset.quality==='eco'||typeof node.animate!=='function')return;
 storeAnimations.set(node,node.animate([{opacity:.55,transform:'translateY(5px)'},{opacity:1,transform:'translateY(0)'}],{duration:Math.min(duration,motionDuration(motionLevel(document.body.dataset.quality),'soft')),easing:MOTION_EASING}));
}
export const priceLabel=p=>Number.isInteger(p.price)?p.price===0?'Bepul':Number.isSafeInteger(p.priceUzs)&&p.priceUzs>0?fmt(p.priceUzs)+' UZS · Product Key':'Product Key':'Narx mavjud emas';
const sortName=(a,b)=>a.name.localeCompare(b.name)||a.product.localeCompare(b.product);
const sortRecent=(a,b)=>String(b.created||'').localeCompare(String(a.created||''))||sortName(a,b);
export function filterCatalog(items,filters,owned=new Set()){
 const q=String(filters.q||'').trim().toLocaleLowerCase();
 const rows=items.filter(p=>(!filters.kind||p.kind===filters.kind)&&(!q||[p.name,p.about,p.product].some(s=>String(s||'').toLocaleLowerCase().includes(q)))&&
 (filters.cost==='free'?p.price===0:filters.cost==='paid'?p.price>0:filters.cost==='owned'?owned.has(p.product):true)&&
 (filters.platform==='windows'?['windows.exe/1','native.canvas/1','web/1'].includes(p.runtime):filters.platform==='browser'?['external/web','web/1'].includes(p.runtime):true));
 const amount=p=>p.price===0?0:p.priceUzs??null;
 if(['low','high'].includes(filters.sort))return rows.sort((a,b)=>{
   const x=amount(a),y=amount(b);
   if(x===null||y===null)return x===y?sortName(a,b):x===null?1:-1;
   return (filters.sort==='low'?x-y:y-x)||sortName(a,b);
 });
 return rows.sort(filters.sort==='new'?sortRecent:filters.sort==='name-desc'?(a,b)=>b.name.localeCompare(a.name)||a.product.localeCompare(b.product):sortName);
}
const fallback=()=>el('span',{class:'storeFallback','aria-hidden':'true'},'SYSONE');
function artwork(p,kind){
 const m=readMedia(p),src=kind==='hero'?(m.banner||m.wallpaper||m.cover||m.icon):(m.cover||m.icon||m.banner);
 return el('div',{class:'storeArt storeArt-'+kind},fallback(),src?mediaImage(src,'',{loading:kind==='hero'?'eager':'lazy'}):null);
}
export function storeCard(p,go,owned){
 const media=readMedia(p),front=media.foreground?mediaImage(media.foreground,'',{class:'storeCardForeground','aria-hidden':'true'}):null;
 const card=btn([artwork(p,'card'),front,el('div',{class:'storeCardInfo'},el('span',{class:'storeType'},el('span',{},productKinds[p.kind]||p.kind),runtimeBadge(p.runtime)),el('strong',{},p.name),el('span',{class:'storeCardPrice'},owned?'Kutubxonada':priceLabel(p)))],()=>go('product',{product:p.product}),{class:'storeCard','data-product-key':p.product,ariaLabel:p.name+' · '+(owned?'Kutubxonada':priceLabel(p))});
 const preview=()=>{if(state.route!=='store'||!card.isConnected)return;const m=readMedia(p);showWallpaper(m.banner||m.wallpaper||m.cover||'');};
 card.addEventListener('focus',preview);card.addEventListener('pointerenter',preview);return card;
}
const defaults={kind:'',q:'',cost:'all',platform:'all',sort:'new'};
let remembered={...defaults};
export async function storePage(go){
 const data=await api('catalog'),items=data.items||[],owned=new Set(data.offline?[]:state.lib.map(p=>p.product)),filters={...remembered};
 if((data.offline||!state.me?.profile)&&filters.cost==='owned')filters.cost='all';
 const root=el('section',{class:'storeShell storeObsidian'}),top=el('div',{class:'storeTop'},el('div',{class:'storeIdentity'},el('span',{class:'storeKicker'},'SYSONE / STORE'),el('h1',{},'Do‘kon')),btn(['Kutubxonam',glyph('right')],()=>go('library'),{class:'storeLibraryLink'}));
 root.append(top);
 if(data.offline)root.append(offlineNotice(data,()=>go('store')));
 if(!items.length){
   root.append(el('section',{class:'storeEmptyStage','aria-labelledby':'storeEmptyTitle'},
     el('div',{class:'storeEmptyIdentity'},el('img',{src:'../assets/brand/white.svg',alt:''}),el('span',{},'PROJECT ONE')),
     el('div',{class:'storeEmptyCopy'},el('span',{class:'storeKicker'},'KATALOG'),el('h2',{id:'storeEmptyTitle'},'Do‘kon hozircha bo‘sh'),el('p',{},data.offline?'Saqlangan katalogda mahsulotlar mavjud emas.':'Hozircha nashr qilingan mahsulotlar yo‘q. Yangi o‘yin va dasturlar shu yerda ko‘rinadi.'),btn(['Katalogni yangilash',glyph('right')],()=>go('store'),{class:'primary storeRefresh'}))));
   return root;
 }
 const recent=items.slice().sort(sortRecent),spotlights=recent.filter(p=>{const m=readMedia(p);return m.banner||m.wallpaper||m.cover;}).slice(0,5);
 if(!spotlights.length)spotlights.push(...recent.slice(0,5));
 let selected=0;
 const showcase=el('section',{class:'storeShowcase',ariaLabel:'Tanlangan mahsulotlar'});
 const heroBody=el('div',{class:'storeHeroBody'}),dots=el('div',{class:'storeHeroDots storeSpotlightNav',role:'group',ariaLabel:'Tanlangan mahsulotlar'});
 const drawHero=()=>{const p=spotlights[selected],m=readMedia(p);
   if(state.route==='store')showWallpaper(m.banner||m.wallpaper||m.cover||'');
   heroBody.replaceChildren(artwork(p,'hero'),el('div',{class:'storeHeroText'},el('span',{class:'storeKicker'},'TANLANGAN NASHR'),m.logo?mediaImage(m.logo,p.name+' logosi',{class:'storeHeroLogo'}):null,el('h2',{},p.name),el('p',{},p.about||productKinds[p.kind]||''),el('div',{class:'storeHeroMeta'},runtimeBadge(p.runtime),el('span',{},owned.has(p.product)?'Kutubxonada':priceLabel(p))),btn(['Mahsulotni ko‘rish',glyph('right')],()=>go('product',{product:p.product}),{class:'primary storeFeatureAction','data-product-key':p.product})));
   [...dots.children].forEach((n,i)=>n.setAttribute('aria-pressed',String(i===selected)));revealStore(heroBody,220);
 };
 spotlights.forEach((p,i)=>dots.append(btn([el('span',{class:'spotlightIndex'},String(i+1).padStart(2,'0')),el('span',{class:'spotlightName'},p.name)],()=>{selected=i;drawHero();},{ariaLabel:p.name,'aria-pressed':'false'})));
 showcase.append(heroBody);if(spotlights.length>1)showcase.append(dots);drawHero();
 const categories=el('div',{class:'storeCategories',role:'group',ariaLabel:'Mahsulot kategoriyalari'});
 const search=el('input',{type:'search',placeholder:'Do‘kondan qidirish',ariaLabel:'Do‘kondan qidirish',value:filters.q});
 const select=(label,values,key)=>{const n=el('select',{ariaLabel:label},values.map(([v,t])=>el('option',{value:v},t)));n.value=filters[key];n.addEventListener('change',()=>{filters[key]=n.value;render();});return n;};
 const cost=select('Narx',[['all','Barcha narxlar'],['free','Bepul'],['paid','Pullik'],...(!data.offline&&state.me?.profile?[['owned','Kutubxonada']]:[])],'cost');
 const platform=select('Platforma',[['all','Barcha platformalar'],['windows','Windows'],['browser','Browser']],'platform');
 const sort=select('Tartiblash',[['new','Yangi nashrlar'],['name','Nom A–Z'],['name-desc','Nom Z–A'],['low','Arzonidan'],['high','Qimmatidan']],'sort');
 const grid=el('div',{class:'storeGrid'}),count=el('p',{class:'muted',role:'status'}),heading=el('h2',{},'Barcha mahsulotlar');
 const more=btn('Yana ko‘rsatish',()=>{limit+=24;drawGrid();});let limit=24;
 for(const [kind,title] of [['','Barchasi'],['GAME','O‘yinlar'],['SOFTWARE','Dasturlar'],['THEME','Mavzular']])categories.append(btn(title,()=>{filters.kind=kind;render();},{'data-kind':kind,'aria-pressed':String(kind===filters.kind)}));
 function drawGrid(){const rows=filterCatalog(items,filters,owned);count.textContent=rows.length+' ta mahsulot';grid.replaceChildren(...rows.slice(0,limit).map(p=>storeCard(p,go,owned.has(p.product))));if(!rows.length)grid.append(empty('Mahsulot topilmadi','Qidiruv yoki filtrlarni o‘zgartiring.'));more.hidden=rows.length<=limit;revealStore(grid,180);}
 function render(){remembered={...filters};limit=24;heading.textContent=filters.kind==='GAME'?'O‘yinlar':filters.kind==='SOFTWARE'?'Dasturlar':filters.kind==='THEME'?'Mavzular':'Barcha mahsulotlar';for(const n of categories.children)n.setAttribute('aria-pressed',String(n.dataset.kind===filters.kind));showcase.hidden=!!(filters.kind||filters.q.trim()||filters.cost!=='all'||filters.platform!=='all');drawGrid();}
 search.addEventListener('input',()=>{filters.q=search.value;render();});
 const reset=btn('Filtrlarni tozalash',()=>{Object.assign(filters,defaults);search.value='';cost.value='all';platform.value='all';sort.value='new';render();});
 grid.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;const cards=[...grid.querySelectorAll('.storeCard')],i=cards.indexOf(document.activeElement);if(i<0)return;const firstY=cards[0].offsetTop,cols=cards.filter(n=>n.offsetTop===firstY).length||1;const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-cols,ArrowDown:cols}[e.key];e.preventDefault();e.stopPropagation();cards[Math.max(0,Math.min(cards.length-1,i+step))]?.focus();});
 const searchBox=el('div',{class:'storeSearchBox'},glyph('search'),search);
 const filterBar=el('div',{class:'storeFilters'},cost,platform,sort,reset);
 more.classList.add('storeMore');
 root.append(el('div',{class:'storeBrowseBar'},categories,searchBox),showcase,el('section',{class:'storeCatalogRegion','aria-label':'Mahsulotlar katalogi'},el('div',{class:'storeSectionHead'},heading,count),filterBar,grid,more));render();return root;
}
export function offlineNotice(data,retry){return el('div',{class:'offlineCatalogNotice',role:'status'},el('div',{},el('strong',{},'Offline katalog'),el('p',{},'Saqlangan nusxa: '+new Date(data.savedAt).toLocaleString()+'. Narxlar va mavjudlik o‘zgarishi mumkin. Xarid va ishga tushirish uchun internet kerak.')),btn('Qayta ulanish',retry));}
export function productHero(p,actions,go,owned){
 const m=readMedia(p);
 if(state.route==='product')showWallpaper(m.banner||m.wallpaper||m.cover||'');
 return el('section',{class:'storeProductHero'},artwork(p,'hero'),el('div',{class:'storeProductHeroText'},el('div',{class:'storeProductTop'},btn('← Store',()=>go('store')),el('span',{class:'eyebrow'},productKinds[p.kind]||p.kind)),m.logo?mediaImage(m.logo,p.name+' logosi',{class:'storeHeroLogo'}):null,el('h1',{},p.name),el('div',{class:'storeHeroMeta'},runtimeBadge(p.runtime),el('span',{},owned?'Kutubxonada':priceLabel(p))),el('div',{class:'storeProductActions'},actions)));
}
