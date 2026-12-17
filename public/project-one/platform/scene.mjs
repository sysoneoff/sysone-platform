import {motionReduced} from './settings-prefs.mjs';
// A single lightweight, original SysOne particle scene; no remote media or GPU shaders.
export function carouselOffset(viewport, cardWidth, cardLeft) {
  const anchor = Math.max(12, Math.min(viewport * .18, viewport - cardWidth - 12));
  return { anchor, offset: anchor - cardLeft };
}
export function startScene(canvas) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) return;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let width = 0, height = 0, scale = 1, last = 0, time = 0, frame = 0, syncFrame = 0;
  const points = Array.from({ length: 48 }, (_, i) => ({
    x: Math.random(), y: Math.random(), depth: Math.random(),
    phase: Math.random() * Math.PI * 2, warm: i % 6 === 0,
  }));
  function sprite(warm) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    const rgb = warm ? '223,217,212' : '223,225,231';
    r.addColorStop(0, 'rgba(' + rgb + ',1)');
    r.addColorStop(.22, 'rgba(' + rgb + ',.8)');
    r.addColorStop(1, 'rgba(' + rgb + ',0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
    return c;
  }
  const sprites = [sprite(false), sprite(true)];
  function resize() {
    width = canvas.clientWidth; height = canvas.clientHeight;
    const quality=document.body.dataset.quality;
    const cap=quality==='eco'?0.75:quality==='quality'?1.25:1;
    scale = Math.min(cap, window.devicePixelRatio || 1, 1600 / Math.max(1,width), 1000 / Math.max(1,height));
    const w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale));
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
  }
  function draw() {
    ctx.clearRect(0, 0, width, height);
    const count=document.body.dataset.quality==='quality'?48:32;
    for (let i=0;i<count;i++) {const p=points[i];
      const x = ((p.x + time * (.006 + p.depth * .012)) % 1.16 - .08) * width;
      const band = .69 - .19 * Math.sin(x / Math.max(1,width) * 2.4);
      const y = (band + (p.y - .5) * (.16 + p.depth * .53) + .022 * Math.sin(time * .45 + p.phase)) * height;
      const radius = 1.2 + Math.pow(p.depth, 5) * 22;
      ctx.globalAlpha = (.08 + .25 * (1 - p.depth)) * (.75 + .25 * Math.sin(time * .7 + p.phase));
      ctx.drawImage(sprites[Number(p.warm)], x-radius, y-radius, radius*2, radius*2);
    }
    ctx.globalAlpha = 1;
  }
  function reduced() {
    return motionReduced();
  }
  function pausedScene() {
    return document.hidden || document.body.classList.contains('booting') || !!document.querySelector('#productRuntime');
  }
  function particlePaused() {
    return pausedScene() || reduced() || document.body.dataset.particles==='false' || document.body.dataset.route === 'signin';
  }
  function tick(now) {
    frame = 0;
    if (document.hidden) return;
    const paused = particlePaused();
    if (!paused && now - last >= 1000/Number(document.body.dataset.particleFps||30)-1) {
      time += Math.min(.05, (now - last) / 1000 || 0);
      last = now; draw();
    }
    if (!paused) frame = requestAnimationFrame(tick);
  }
  function sync() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0; last = performance.now();
    document.body.dataset.scenePaused = String(pausedScene());
    if(pausedScene())return;
    resize();
    if(document.body.dataset.route !== 'signin' && document.body.dataset.particles!=='false') draw();
    if (!particlePaused())
      frame = requestAnimationFrame(tick);
  }
  function requestSync(){
    if(document.hidden){if(syncFrame)cancelAnimationFrame(syncFrame);syncFrame=0;sync();return;}
    if(!syncFrame)syncFrame=requestAnimationFrame(()=>{syncFrame=0;sync();});
  }
  window.addEventListener('resize',requestSync);
  document.addEventListener('visibilitychange',requestSync);
  document.addEventListener('sysone:device-settings',requestSync);
  motion.addEventListener('change',requestSync);
  new MutationObserver(requestSync).observe(document.body,{attributes:true,attributeFilter:['class','data-route','data-particles','data-particle-fps','data-quality'],childList:true});
  sync();
}

// Only owned products usable on this host belong on the console home rail.
export function homeProducts(library, installed, filter, nativeHost) {
  const ids = new Set(installed);
  const kind = filter === 'apps' ? 'SOFTWARE' : filter === 'games' ? 'GAME' : null;
  return library.filter(p => {
    if (kind && p.kind !== kind) return false;
    if (!['SOFTWARE','GAME'].includes(p.kind)) return false;
    if (p.runtime === 'external/web') return true;
    if (nativeHost) return Boolean(p.installable && ids.has(p.product));
    return p.runtime === 'web/1' && Boolean(p.installable);
  });
}
// Normalize wheel units for a mouse and a precision touchpad.
export function wheelPixels(dx, dy, mode, height = 720) {
  const delta = Math.abs(dx) > Math.abs(dy) ? dx : dy;
  return Number.isFinite(delta) ? delta * (mode === 1 ? 16 : mode === 2 ? height : 1) : 0;
}

export function isConsoleRoute(route) {
  return ['home','apps','games','library'].includes(route);
}
export function railLift(before, after) {
  if (!before || !after || !Number.isFinite(before.top) || !Number.isFinite(after.top)) return 0;
  return before.top - after.top;
}
export function libraryStatus(product, installed, nativeHost) {
  if (product.runtime === 'external/web') return 'web';
  if (!nativeHost && product.runtime === 'web/1' && product.installable) return 'web';
  if (nativeHost && product.installable && installed.includes(product.product)) return 'installed';
  return product.installable ? 'not-installed' : 'unavailable';
}

// Server-owned entries only. Browser never infers Windows installation from absent inventory.
export function filterOwnedLibrary(owned, {query='', filter='all', order='asc'}={}, installed=[], nativeHost=false) {
  const q=String(query).slice(0,120).trim().toLocaleLowerCase();
  const rows=owned.filter(p=>String(p.name||'').toLocaleLowerCase().includes(q)&&
    (filter==='all'||(nativeHost?
      filter==='installed'&&installed.includes(p.product)||filter==='not-installed'&&!installed.includes(p.product):
      filter==='browser'&&['web/1','external/web'].includes(p.runtime)||
      filter==='windows'&&['windows.exe/1','native.canvas/1','web/1'].includes(p.runtime))));
  return rows.sort((a,b)=>(order==='desc'?-1:1)*String(a.name).localeCompare(String(b.name),undefined,{sensitivity:'base'})||
    (a.product<b.product?-1:a.product>b.product?1:0));
}

export const SHELL_MOTION = Object.freeze({duration:460,easing:'cubic-bezier(.22,.75,.22,1)'});
export function shellBoxTransform(before, after) {
  if (!before || !after || ![before.left,before.top,before.width,before.height,after.left,after.top,after.width,after.height].every(Number.isFinite) ||
      before.width <= 0 || before.height <= 0 || after.width <= 0 || after.height <= 0) return null;
  const dx = before.left - after.left, dy = before.top - after.top;
  const sx = before.width / after.width, sy = before.height / after.height;
  if (Math.abs(dx)<.5 && Math.abs(dy)<.5 && Math.abs(sx-1)<.005 && Math.abs(sy-1)<.005) return null;
  return {dx,dy,sx,sy};
}

export function navigationMotion(from,to,width,reduced=false) {
  if (reduced) return null;
  const library = isConsoleRoute(from) && isConsoleRoute(to) && (from==='library') !== (to==='library');
  const account = (from==='welcome' && to==='profiles') || (from==='profiles' && to==='welcome');
  if (!library && !account) return null;
  const distance = library ? Math.max(48,Math.min(180,width*.12)) : 0;
  const direction = to==='library' ? 1 : -1;
  const visible = {transform:'translateX(0px)',opacity:1,filter:'blur(0px)'};
  const hidden = x => ({transform:'translateX('+x+'px)',opacity:0,filter:library?'blur(6px)':'blur(0px)'});
  return {
    exit:[visible,hidden(-direction*distance)],enter:[hidden(direction*distance),visible],
    exitOptions:{duration:library?190:180,easing:'ease-in',fill:'both'},
    enterOptions:{duration:library?270:320,easing:'cubic-bezier(.15,.8,.25,1)',fill:'both'},
  };
}
