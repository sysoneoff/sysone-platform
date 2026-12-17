import { $, api, state, btn, el, notify, uid } from './ui.mjs';
import {auditEvent} from './audit.mjs';
import {screenshotExchange,validateScreenshot} from './web-capture.mjs';
import {addGallery} from './gallery-store.mjs';
let externalOpening = false;
export async function openExternalProduct(product) {
  if (externalOpening || document.querySelector('#productRuntime')) throw Error('Avval faol mahsulotni yoping.');
  externalOpening = true;
  let layer, timer, shell, prev, ended = false;
  const account = state.me?.profile?.id;
  function shutdown() {
    if(!ended&&layer)auditEvent('external-runtime-closed');
    ended = true;
    clearInterval(timer);
    layer?.remove();
    if (shell) shell.inert = false;
    prev?.focus?.({preventScroll:true});
  }
  try {
    const permit = await api('external/issue', {product});
    if (!account || state.me?.profile?.id !== account || permit.product !== product || permit.transport !== 'form-post' || document.querySelector('#productRuntime')) throw Error('Mahsulotni ochib bo‘lmadi.');
    prev = document.activeElement;
    shell = document.querySelector('.workspace');
    const frame = el('iframe', {title:product, name:'external-' + uid(), referrerPolicy:'no-referrer'});
    frame.setAttribute('allow', "camera 'none'; microphone 'none'; geolocation 'none'; display-capture 'none'");
    layer = el('section', {id:'productRuntime', ariaLabel:product}, frame, el('div',{class:'runtimeDockTools'},btn('Boshqaruv markazi',()=>document.dispatchEvent(new Event('sysone:control-center'))),btn('Audit (F9)',()=>document.dispatchEvent(new Event('sysone:audit-open'))),btn('Yopish ×',shutdown,{ariaLabel:'Mahsulotni yopish'})));
    const form = el('form', {method:'POST', action:'/api/v1/external/frame', target:frame.name});
    form.hidden = true;
    for (const [name,value] of Object.entries({product,ticket:permit.ticket})) form.append(el('input', {type:'hidden',name,value}));
    shell.inert = true;
    document.body.append(layer,form);
    try { form.submit(); auditEvent('external-runtime-opened'); } finally { form.remove(); }
    timer = setInterval(async () => {
      try {
        const check = await api('external/status', {product});
        if (check.account !== account || state.me?.profile?.id !== account) throw Error('account_changed');
      } catch { if (!ended) { shutdown(); notify('Mahsulotga kirish ruxsati tugadi.'); } }
    }, 300000);
  } catch (error) { shutdown(); throw error; }
  finally { externalOpening = false; }
}
export async function openWebProduct(product) {
  if (document.querySelector('#productRuntime'))
    throw Error('Avval faol mahsulotni yoping.');
  const launchAccount=state.me?.profile?.id;
  if(!launchAccount)throw Error('Avval hisobga kiring.');
  const permit = await api('runtime/token', { product });
  if(state.me?.profile?.id!==launchAccount||document.querySelector('#productRuntime'))throw Error('Sessiya o‘zgardi.');
  const prev = document.activeElement,
    layer = el('section', { id: 'productRuntime', ariaLabel: product }),
    frame = el('iframe', { title: product, referrerPolicy: 'no-referrer' });
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.setAttribute(
    'allow',
    "camera 'none'; microphone 'none'; geolocation 'none'; display-capture 'none'",
  );
  const toolbar = el('div', { class: 'runtimeTools' }),
    show = btn('☰', toggle, {
      ariaLabel: 'Mahsulot boshqaruvi',
      class: 'runtimeMenu',
    }),
    channel = new MessageChannel(),
    account = state.me.profile.id,
    prefix = 'so-product-save:' + account + ':' + product + ':';
  let life = 0, ended=false, capturing=false, captureEnabled=false;
  const active=()=>!ended&&layer.isConnected&&state.me?.profile?.id===account;
  const exchange=screenshotExchange({send,current:active});
  const captureStatus=el('span',{role:'status','aria-live':'polite'},'O‘yin screenshot SDK yordamini tekshirish');
  const screenshot=btn('Screenshot saqlash',async()=>{
    if(capturing||!captureEnabled||!active())return;
    capturing=true;
    try{
      captureStatus.textContent='Screenshot olinmoqda…';
      const identity=await api('me',undefined,{signal:AbortSignal.timeout(6000)});
      const owned=await api('packages/'+product,undefined,{signal:AbortSignal.timeout(6000)});
      if(!active()||identity.profile?.id!==account||owned.account!==account)throw Error('Litsenziya yoki hisob tasdiqlanmadi.');
      const blob=await validateScreenshot(await exchange.request());
      const check=await api('packages/'+product,undefined,{signal:AbortSignal.timeout(6000)});
      if(!active()||check.account!==account)throw Error('Sessiya tugadi.');
      await addGallery(account,blob,active,{pngOnly:true});
      if(active())captureStatus.textContent='Screenshot Gallery’da saqlandi.';
    }catch(error){if(active())captureStatus.textContent=error.message||'Screenshot saqlanmadi.';}
    finally{capturing=false;}
  },{disabled:true});
  function send(data) {
    channel.port1.postMessage(data);
  }
  function toggle() {
    toolbar.hidden = !toolbar.hidden;
    if (toolbar.hidden) frame.focus();
    else toolbar.querySelector('button').focus();
    send({ type: toolbar.hidden ? 'resume' : 'overlay' });
  }
  function shutdown() {
    if(ended)return;
    ended=true;exchange.cancel();
    if(layer.isConnected)auditEvent('web-runtime-closed');
    clearInterval(life);
    channel.port1.close();
    layer.remove();
    prev?.focus?.({ preventScroll: true });
  }
  toolbar.append(
    btn('Boshqaruv markazi',()=>document.dispatchEvent(new Event('sysone:control-center'))),
    btn('Audit (F9)',()=>document.dispatchEvent(new Event('sysone:audit-open'))),
    screenshot,captureStatus,
    btn('Mahsulotga qaytish', toggle),
    btn('Mahsulotni yopish', shutdown),
  );
  toolbar.hidden = true;
  layer.append(frame, show, toolbar);
  const shell = document.querySelector('.workspace');
  shell.inert = true;
  const originalShutdown = layer.remove.bind(layer);
  layer.remove = () => {
    shell.inert = false;
    originalShutdown();
  };
  channel.port1.onmessage = async (e) => {
    const v = e.data;
    if (!v || typeof v !== 'object'||!active()) return;
    if(v.type==='capture-capability'){
      captureEnabled=v.enabled===true;screenshot.disabled=!captureEnabled;
      captureStatus.textContent=captureEnabled?'O‘yin screenshot olishni qo‘llaydi.':'O‘yin screenshot SDK’ni qo‘llamaydi.';return;
    }
    if(exchange.receive(v))return;
    if (v.type === 'overlay') {
      toggle();
      return;
    }
    if (v.type === 'exit') {
      shutdown();
      return;
    }
    if (
      !/^[a-z0-9_-]{1,40}$/i.test(v.slot) ||
      typeof v.id !== 'string' ||
      v.id.length > 80
    )
      return;
    try {
      if (v.type === 'save') {
        if (typeof v.data !== 'string' || new Blob([v.data]).size > 262144)
          throw Error('save_limit');
        localStorage.setItem(prefix + v.slot, v.data);
        send({ id: v.id, ok: true });
      } else if (v.type === 'load')
        send({
          id: v.id,
          ok: true,
          data: localStorage.getItem(prefix + v.slot),
        });
    } catch {
      send({ id: v.id, ok: false, error: 'save_failed' });
    }
  };
  frame.onload = () => {
    if (frame.dataset.initialized) {
      shutdown();
      return;
    }
    frame.dataset.initialized = '1';
    frame.contentWindow.postMessage({ type: 'sysone.init', sdk: 1 }, '*', [
      channel.port2,
    ]);
    frame.focus();
  };
  // Product code runs in an opaque-origin frame. Local private state is accessible only through the narrow SDK channel.
  frame.src =
    '/api/v1/runtime/document/' +
    encodeURIComponent(product) +
    '?ticket=' +
    encodeURIComponent(permit.token);
  document.body.append(layer);
  auditEvent('web-runtime-opened');
  life = setInterval(async () => {
    try {
      const e = await api('packages/' + product);
      if (e.account !== account||!active()) shutdown();
    } catch {
      shutdown();
      notify('Litsenziya ulanishi tugadi.');
    }
  }, 60000);
}
