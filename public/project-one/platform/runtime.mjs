import { $, api, state, btn, el, notify, uid } from './ui.mjs';
export async function openWebProduct(product) {
  if (document.querySelector('#productRuntime'))
    throw Error('Avval faol mahsulotni yoping.');
  const permit = await api('runtime/token', { product });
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
      ariaLabel: 'Mahsulot boshqaruvi (Ctrl+K)',
      class: 'runtimeMenu',
    }),
    channel = new MessageChannel(),
    account = state.me.profile.id,
    prefix = 'so-product-save:' + account + ':' + product + ':';
  let life = 0;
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
    clearInterval(life);
    channel.port1.close();
    document.removeEventListener('keydown', keys, true);
    layer.remove();
    prev?.focus?.({ preventScroll: true });
  }
  function keys(e) {
    if (e.ctrlKey && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      e.stopImmediatePropagation();
      toggle();
    }
  }
  toolbar.append(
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
  document.addEventListener('keydown', keys, true);
  channel.port1.onmessage = async (e) => {
    const v = e.data;
    if (!v || typeof v !== 'object') return;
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
  life = setInterval(async () => {
    try {
      const e = await api('packages/' + product);
      if (e.account !== account) shutdown();
    } catch {
      shutdown();
      notify('Litsenziya ulanishi tugadi.');
    }
  }, 60000);
}
