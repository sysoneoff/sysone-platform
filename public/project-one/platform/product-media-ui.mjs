import {el,btn} from './ui.mjs';
import {validateMedia,mediaUrl,requirementKeys} from './product-media.mjs';
const imageFields=[['logo','Mahsulot logosi','Shaffof PNG / WebP'],['icon','Ikonka','512 × 512'],['cover','Vertikal cover','1200 × 1800'],['banner','Gorizontal cover','1920 × 1080'],['wallpaper','Launcher wallpaper','1920 × 1080'],['foreground','3D karta old qatlami','Shaffof PNG / WebP · 1200 × 1800']];
const imageSizes={logo:[1024,512],icon:[512,512],cover:[1200,1800],banner:[1920,1080],wallpaper:[1920,1080],foreground:[1200,1800]};
const labels={os:'Operatsion tizim',cpu:'Protsessor',gpu:'Videokarta',ram:'RAM',disk:'Disk',notes:'Qo‘shimcha talab'};
export function mediaImage(url,alt,attrs={}){
 return el('img',{src:url,alt,loading:'lazy',decoding:'async',referrerPolicy:'no-referrer',...attrs,onerror:function(){this.hidden=true;}});
}
export function mediaEditor(initial,changed){
 const root=el('section',{class:'productMediaEditor'}),fields={},req={};
 root.append(el('p',{class:'muted'},'Rasm va videolar alohida public GitHub repositoryda turadi. 40 belgili commit SHA bilan raw.githubusercontent.com manzilini kiriting. PNG, JPEG, WebP; video MP4 yoki WebM. SVG va boshqa domenlar qabul qilinmaydi.'));
 const grid=el('div',{class:'productMediaGrid'});root.append(grid);
 for(const [key,title,hint] of imageFields){
   const input=el('input',{type:'url',value:initial[key]||'',maxLength:512,placeholder:'https://raw.githubusercontent.com/…'});
   fields[key]=input;
   const preview=el('div',{class:'productMediaThumb','data-media':key});
   const status=el('small',{class:'muted'});
   function update(){const url=mediaUrl(input.value.trim());preview.replaceChildren();status.textContent=input.value&&!url?'Manzil yaroqsiz':hint;if(url){const img=mediaImage(url,title,{onerror:()=>{status.textContent='Rasm ochilmadi. Manzilni tekshiring.';}});preview.append(img);}}
   input.addEventListener('change',update);input.addEventListener('input',changed);update();
   const local=el('input',{type:'file',accept:'image/png,image/jpeg,image/webp',ariaLabel:title+' faylini optimallashtirish'});
   local.addEventListener('change',async()=>{
     const file=local.files[0];if(!file)return;local.disabled=true;
     let bitmap;
     try{
       if(file.size>20*1024*1024||!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('PNG, JPEG yoki WebP, 20 MiB gacha.');
       bitmap=await createImageBitmap(file);
       if(bitmap.width*bitmap.height>40_000_000)throw Error('Rasm o‘lchami juda katta.');
       const [w,h]=imageSizes[key],scale=Math.min(1,w/bitmap.width,h/bitmap.height);
       const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
       canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
       const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',0.85));
       if(!blob||blob.type!=='image/webp')throw Error('WebP konvertatsiyasi qurilmada mavjud emas.');
       const href=URL.createObjectURL(blob),a=el('a',{href,download:key+'.webp'});
       document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),30000);
       status.textContent='WebP tayyor: '+canvas.width+' × '+canvas.height+' · '+Math.ceil(blob.size/1024)+' KiB. GitHub media repositoryga yuklang.';
     }catch(e){status.textContent=e.message;}finally{bitmap?.close();local.disabled=false;local.value='';}
   });
   grid.append(el('div',{class:'productMediaField'},el('label',{},title,input),preview,status,el('label',{},'Lokal WebP tayyorlash',local)));
 }
 const gallery=el('textarea',{rows:5,placeholder:'Har qatorda bitta rasm manzili',maxLength:4104,value:(initial.screenshots||[]).join('\n')});
 const trailer=el('input',{type:'url',maxLength:512,value:initial.trailer||'',placeholder:'https://raw.githubusercontent.com/…/trailer.mp4'});
 gallery.addEventListener('input',changed);trailer.addEventListener('input',changed);
 root.append(el('label',{},'Skrinshotlar (maksimal 8 ta)',gallery),el('label',{},'Video trailer (tashqi MP4 / WebM)',trailer));
 const requirements=el('div',{class:'productRequirements'});
 for(const [group,title] of [['minimum','Minimal talablar'],['recommended','Tavsiya etilgan talablar']]){
   req[group]={};const col=el('section',{},el('h3',{},title));
   for(const k of requirementKeys){const n=el('input',{maxLength:240,value:initial[group]?.[k]||''});req[group][k]=n;n.addEventListener('input',changed);col.append(el('label',{},labels[k],n));}
   requirements.append(col);
 }
 root.append(requirements);
 return {root,value:()=>validateMedia({...Object.fromEntries(Object.entries(fields).map(([k,n])=>[k,n.value.trim()])),screenshots:gallery.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean),trailer:trailer.value.trim(),...Object.fromEntries(Object.entries(req).map(([g,r])=>[g,Object.fromEntries(Object.entries(r).map(([k,n])=>[k,n.value]))]))})};
}
export function productMediaView(media,name,{compact=false,showHero=true}={}){
 const root=el('section',{class:'productMediaView'});
 if(showHero&&(media.banner||media.wallpaper||media.cover))root.append(mediaImage(media.banner||media.wallpaper||media.cover,name,{class:'productMediaHero'}));
 if(showHero&&media.logo)root.append(mediaImage(media.logo,name+' logosi',{class:'productMediaLogo'}));
 if(compact)return root;
 if(media.screenshots?.length){
   const gallery=el('div',{class:'productMediaGallery'});
   for(const [i,url] of media.screenshots.entries())gallery.append(btn(mediaImage(url,name+' · '+(i+1)),()=>{const box=el('dialog',{class:'productScreenshotDialog'});box.append(btn('Yopish ×',()=>box.close()),mediaImage(url,name));box.addEventListener('close',()=>box.remove(),{once:true});document.body.append(box);box.showModal();},{class:'productScreenshot'}));
   root.append(el('h3',{},'Skrinshotlar'),gallery);
 }
 if(media.trailer)root.append(el('h3',{},'Trailer'),el('video',{src:media.trailer,controls:true,preload:'none',playsInline:true,class:'productTrailer'}));
 const requirements=el('div',{class:'productRequirements'});
 for(const [key,title] of [['minimum','Minimal talablar'],['recommended','Tavsiya etilgan talablar']]){
   const r=media[key];if(!r||!Object.keys(r).length)continue;
   const dl=el('dl');for(const k of requirementKeys)if(r[k])dl.append(el('dt',{},labels[k]),el('dd',{},r[k]));
   requirements.append(el('section',{},el('h3',{},title),dl));
 }
 if(requirements.childElementCount)root.append(requirements);
 return root;
}
