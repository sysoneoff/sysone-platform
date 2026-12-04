import { ASSETS, DEFAULT, validate } from '../model.mjs';
import { $, state, el } from './ui.mjs';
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
  if (d.layout.wallMode === 'plain') $('#wall').style.backgroundImage = 'none';
  else if (d.layout.wallpaper)
    $('#wall').style.backgroundImage =
      'linear-gradient(110deg,#041022cb,#07182d44),url("' +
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
  return matchMedia('(prefers-reduced-motion: reduce)').matches ||
    localStorage.getItem('so-motion') === '1' || document.body.classList.contains('reduced');
}
export function bootPlan(record, reduced, seen) {
  const edition = record?.revision > 0 ? record : baseEdition();
  const settings = edition.design.boot;
  const play = !reduced && settings.mode !== 'off' && settings.frequency !== 'manual' &&
    (!seen || settings.frequency === 'always');
  return { settings, play, duration: play ? Math.max(1650, edition.design.experience?.bootMs || 1650) : 0 };
}
let sceneRef = '';
export function showWallpaper(ref = '') {
  const wall = $('#wall');
  const src = asset(ref);
  if (src === sceneRef) return;
  sceneRef = src;
  const old = wall.querySelector('.wallScene.current');
  if (old) {
    old.classList.remove('current');
    setTimeout(() => old.remove(), 500);
  }
  if (!src) return;
  const scene = el('div', { class: 'wallScene' });
  scene.style.backgroundImage = 'linear-gradient(100deg,#041022e8,#07182d35),url("' + src + '")';
  wall.append(scene);
  // Force the initial opacity to be committed before the transition.
  void scene.offsetWidth;
  scene.classList.add('current');
}
export async function boot(initializer) {
  const box = $('#boot'), img = box.querySelector('img');
  let prior;
  try {
    prior = JSON.parse(localStorage.getItem('so-brand-edition'));
    if (prior?.revision > 0) validate(prior.design);
  } catch { prior = null; }
  const reduced = reducedMotion();
  const {settings, play, duration} = bootPlan(prior, reduced, sessionStorage.getItem('so-boot-v2'));
  const animate = async () => {
    if (!play) return;
    if (settings.sound && localStorage.getItem('so-mute') !== '1') {
      const audio = new Audio(settings.mode === 'instant' ? './assets/startup.ogg' : asset(settings.audio));
      audio.volume = 0.35;
      audio.play().catch(() => {});
    }
    if (['custom', 'arc', 'sample'].includes(settings.mode)) {
      const src = asset(settings.mode === 'custom' ? settings.video : 'asset:' + settings.mode);
      const video = el('video', { muted: true, autoplay: true, playsInline: true, src });
      video.addEventListener('error', () => video.remove());
      box.prepend(video);
      await sleep(duration);
      video.remove();
    } else if (settings.mode !== 'symbol') {
      img.src = './assets/instant.gif';
      try {
        await Promise.race([img.decode(), sleep(4000).then(() => { throw Error('boot_image_timeout'); })]);
        // The approved GIF is 12 frames at 100 ms; hold the still after one pass.
        await sleep(1200);
      } catch {}
      img.src = './assets/rest.png';
      await sleep(duration - 1200);
    } else await sleep(duration);
  };
  try {
    await Promise.all([initializer(), animate()]);
  } finally {
    sessionStorage.setItem('so-boot-v2', '1');
    box.querySelector('video')?.remove();
    img.src = './assets/rest.png';
    if (play && !reducedMotion()) {
      box.classList.add('bootExit');
      await sleep(320);
    }
    box.hidden = true;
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
