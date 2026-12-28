import {motionLevel,motionDuration} from './motion-engine.mjs';
import {mediaUrl} from './product-media.mjs';
import { ASSETS, DEFAULT, validate } from '../model.mjs';
import { $, state, el } from './ui.mjs';
import {devicePrefs,motionReduced} from './settings-prefs.mjs';
export function asset(ref) {
  if (typeof ref !== 'string') return '';
  if (/^media:[a-f0-9]{64}$/.test(ref))
    return '/api/project-one/media/' + ref.slice(6);
  if (ref.startsWith('asset:') && Object.hasOwn(ASSETS, ref.slice(6)))
    return '/project-one/assets/' + ASSETS[ref.slice(6)];
  return '';
}
export function baseEdition() {
  const design = structuredClone(DEFAULT);
  design.boot = { ...design.boot, mode: 'instant', frequency: 'always', sound: true };
  Object.assign(design.theme, {canvas:'#050507',surface:'#19191d',ink:'#f8f8f9',muted:'#b5b5bd',accent:'#dddddf',focus:'#eeeeef'});
  design.layout.tiles = 'square';
  design.layout.wallMode = 'fixed';
  return { revision: 0, design };
}
export function useEdition(record) {
  if (!Number.isInteger(record?.revision) || record.revision < 0) return;
  if (record.revision === 0) record = baseEdition();
  validate(record.design);
  state.edition = record.design;
  state.revision = record.revision;
  const d = record.design,
    style = document.documentElement.style;
  for (const k of ['canvas', 'surface', 'ink', 'muted', 'accent', 'focus'])
    style.setProperty('--' + k, d.theme[k]);
  style.setProperty('--radius', d.theme.radius + 'px');
  style.setProperty('--motion', d.theme.motion + 'ms');
  const logo =
    ['asset:symbol','asset:original','asset:glyph'].includes(d.brand.logo)
      ? '../assets/brand/white.svg'
      : asset(d.brand.logo);
  $('#brandLogo').src = logo;
  $('#brandName').textContent = d.brand.name;
  $('#favicon').href = asset(d.brand.icon) || '../assets/brand/sysone.ico';
  document.title = d.brand.name + ' · ' + d.brand.line;
  $('#wall').style.backgroundImage = '';
  $('#wall').classList.toggle('plainWall',d.layout.wallMode === 'plain');
  if (d.layout.wallMode === 'plain') $('#wall').style.backgroundImage = 'none';
  else if (d.layout.wallpaper)
    $('#wall').style.backgroundImage =
      'linear-gradient(110deg,#050507a8,#05050738),url("' +
      asset(d.layout.wallpaper) +
      '")';
  document.body.style.fontFamily = {
    system: '"Segoe UI", system-ui, sans-serif',
    humanist: 'Calibri, Candara, sans-serif',
    mono: 'Consolas, monospace',
  }[d.theme.font];
  style.setProperty('--type-scale', d.theme.scale / 100);
  style.setProperty(
    '--title-font',
    {
      wide: 'inherit',
      condensed: '"Arial Narrow",sans-serif',
      serif: 'Georgia,serif',
    }[d.theme.titleFont],
  );
  document.documentElement.dataset.align = d.layout.align;
  document.documentElement.dataset.density = d.layout.density;
  updateNativeIcon();
}
export function loadLocalDesign(){
  try{useEdition(JSON.parse(localStorage.getItem('so-brand-edition')));}catch{}
  if(!state.edition)useEdition(baseEdition());
}
export async function loadDesign() {
  try {
    const response = await fetch('/api/project-one/edition', {
      cache: 'no-store',
      signal: AbortSignal.timeout(4500),
    });
    if (!response.ok) throw Error();
    const record = await response.json();
    useEdition(record);
    localStorage.setItem(
      'so-brand-edition',
      JSON.stringify({ revision: state.revision, design: state.edition }),
    );
  } catch {
    try {
      useEdition(JSON.parse(localStorage.getItem('so-brand-edition')));
    } catch {}
    if (!state.edition) useEdition(baseEdition());
  }
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function reducedMotion() {
  return motionReduced();
}
export function bootPlan(record, reduced, seen) {
  const edition = record?.revision > 0 ? record : baseEdition();
  const settings = edition.design.boot;
  const play = !reduced && settings.mode !== 'off' && settings.frequency !== 'manual' &&
    (!seen || settings.frequency === 'always');
  const instant=settings.mode==='instant';
  return {settings,play,duration:play?(instant?1200:Math.max(1650,edition.design.experience?.bootMs||1650)):0,visual:instant?'instant-gif':'white-fade'};
}
let sceneRef='',wallCleanup=0, auraRef='',auraEpoch=0;
// Last selection wins. A failed banner always returns to the branded Crystal.
function showAuraBanner(src){
  const stage=document.querySelector('.auraWallBanner');if(!stage)return;
  if(src===auraRef)return;auraRef=src;const epoch=++auraEpoch;
  stage.classList.remove('hasBanner');stage.replaceChildren();if(!src)return;
  const image=new Image();image.alt='';image.decoding='async';image.draggable=false;
  image.addEventListener('load',()=>{if(epoch!==auraEpoch)return;stage.replaceChildren(image);stage.classList.add('hasBanner');},{once:true});
  image.addEventListener('error',()=>{if(epoch!==auraEpoch)return;stage.classList.remove('hasBanner');stage.replaceChildren();auraRef='';},{once:true});
  image.src=src;
}
function settleWallpaper(){
  clearTimeout(wallCleanup);wallCleanup=0;
  document.querySelectorAll('#wall .wallScene:not(.current)').forEach(node=>node.remove());
}
export function showWallpaper(ref = '') {
  const wall=$('#wall');
  const src=state.edition?.layout.wallMode==='plain'?'':(mediaUrl(ref)||asset(ref));
  showAuraBanner(src);
  if(src===sceneRef)return;
  sceneRef=src;
  settleWallpaper();
  const duration=motionDuration(motionLevel(document.body.dataset.quality,motionReduced()||document.hidden),'wallpaper');
  const old=wall.querySelector('.wallScene.current');
  if(old){
    old.classList.remove('current');
    if(duration)wallCleanup=setTimeout(settleWallpaper,duration+40);
    else old.remove();
  }
  if(!src)return;
  const scene=el('div',{class:'wallScene'});
  scene.style.backgroundImage='linear-gradient(100deg,#050507cb,#05050728),url("'+src+'")';
  wall.append(scene);
  if(duration)void scene.offsetWidth;
  scene.classList.add('current');
}
if(typeof document!=='undefined'){
  document.addEventListener('sysone:device-settings',()=>{if(motionReduced())settleWallpaper();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)settleWallpaper();});
}
export async function boot(initializer) {
  const box = $('#boot'), img = box.querySelector('img'), workspace = $('.workspace');
  // Web is a direct entry: no GIF, audio, minimum delay or full-screen exit.
  // Native launcher retains its independently configured startup experience.
  if (!window.chrome?.webview && window.__SYSONE_DESKTOP_LOCAL__!==true) {
    workspace.inert = true;
    try {
      await initializer();
    } finally {
      box.hidden = true;
      document.body.classList.remove('booting');
      workspace.inert = false;
      if (!motionReduced() && !document.hidden && document.body.dataset.quality!=='eco') {
        document.body.classList.add('auraEntered');
      }
      if (state.route==='welcome') $('.continueOrb')?.focus({preventScroll:true});
    }
    return;
  }
  let prior;
  try {
    prior = JSON.parse(localStorage.getItem('so-brand-edition'));
    if (prior?.revision > 0) validate(prior.design);
  } catch { prior = null; }
  const {settings,play,duration,visual} = bootPlan(prior,reducedMotion(),sessionStorage.getItem('so-boot-v2'));
  workspace.inert = true;
  const instant=visual==='instant-gif';
  if(!instant)img.src='../assets/brand/white.svg';
  const rest=()=>{if(instant){img.src='./assets/rest.png';box.classList.add('bootInstant');}box.classList.remove('bootLight');box.classList.add('bootStill');};
  const animate = async () => {
    if (!play) {rest();return;}
    if (settings.sound && devicePrefs().bootSound && localStorage.getItem('so-mute') !== '1') {
      const playSound=()=>{
        if(!devicePrefs().bootSound||devicePrefs().volume===0||localStorage.getItem('so-mute')==='1')return;
        const audio=new Audio();
        audio.preload='none';
        audio.volume=0.35*devicePrefs().volume/100;
        audio.src=asset(settings.audio)||'./assets/startup.ogg';
        const release=()=>{audio.pause();audio.removeAttribute('src');audio.load();};
        audio.addEventListener('ended',release,{once:true});
        audio.play().catch(release);
      };
      if(navigator.userActivation?.hasBeenActive)playSound();
      else {
        const unlock=event=>{
          if(!event.isTrusted||!navigator.userActivation?.isActive)return;
          window.removeEventListener('pointerup',unlock,true);
          window.removeEventListener('keydown',unlock,true);
          playSound();
        };
        window.addEventListener('pointerup',unlock,true);
        window.addEventListener('keydown',unlock,true);
      }
    }
    if(instant){
      box.classList.add('bootInstant');
      img.src='./assets/instant.gif';
      try{
        await Promise.race([img.decode(),sleep(800).then(()=>{throw Error('Boot image timeout');})]);
        if(!reducedMotion()&&!document.hidden){
          // The approved GIF contains 12 × 100 ms frames and loops by design.
          // Replace it with the matching final frame; never leave it running at idle.
          let settle;
          const early=new Promise(resolve=>{settle=()=>{if(reducedMotion()||document.hidden){rest();resolve();}};});
          document.addEventListener('sysone:device-settings',settle);
          document.addEventListener('visibilitychange',settle);
          try{await Promise.race([sleep(duration),early]);}
          finally{document.removeEventListener('sysone:device-settings',settle);document.removeEventListener('visibilitychange',settle);}
        }
      }catch{/* a failed asset keeps the same branded static fallback */}
      rest();return;
    }
    try {await Promise.race([img.decode(),sleep(1200)]);} catch {}
    box.style.setProperty('--boot-light-ms',Math.min(1200,duration-300)+'ms');
    box.classList.add('bootLight');
    await sleep(duration);
  };
  try {
    await Promise.all([initializer(),animate()]);
  } finally {
    sessionStorage.setItem('so-boot-v2','1');
    document.body.classList.remove('booting');
    rest();
    if (play && !reducedMotion()) {
      box.classList.add('bootExit');
      await sleep(480);
    }
    box.hidden = true;
    workspace.inert = false;
    if (state.route==='welcome') $('.continueOrb')?.focus({preventScroll:true});
  }
}
export async function updateNativeIcon() {
  if (!window.chrome?.webview) return;
  const img = new Image();
  img.src = asset(state.edition?.brand.icon) || '../assets/brand/app-512.png';
  try {
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    canvas.getContext('2d').drawImage(img, 0, 0, 64, 64);
    window.chrome.webview.postMessage({
      kind: 'brand-icon',
      png: canvas.toDataURL('image/png'),
    });
  } catch {}
}
