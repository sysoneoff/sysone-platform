import { ASSETS, validate } from '../model.mjs';
import { $, state, el } from './ui.mjs';
export function asset(ref) {
  if (typeof ref !== 'string') return '';
  if (/^media:[a-f0-9]{64}$/.test(ref))
    return '/api/project-one/media/' + ref.slice(6);
  if (ref.startsWith('asset:') && Object.hasOwn(ASSETS, ref.slice(6)))
    return '/project-one/assets/' + ASSETS[ref.slice(6)];
  return '';
}
export function useEdition(record) {
  if (!record?.revision) return;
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
    d.brand.logo === 'asset:symbol'
      ? '../assets/brand/original.webp'
      : asset(d.brand.logo);
  $('#brandLogo').src = logo;
  $('#brandName').textContent = d.brand.name;
  $('#favicon').href = asset(d.brand.icon) || '../assets/brand/sysone.ico';
  document.title = d.brand.name + ' · ' + d.brand.line;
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
    if (record.revision)
      localStorage.setItem(
        'so-brand-edition',
        JSON.stringify({ revision: record.revision, design: record.design }),
      );
  } catch {
    try {
      useEdition(JSON.parse(localStorage.getItem('so-brand-edition')));
    } catch {}
  }
}
export async function boot(initializer) {
  const box = $('#boot'),
    img = box.querySelector('img');
  const reduced =
    matchMedia('(prefers-reduced-motion: reduce)').matches ||
    localStorage.getItem('so-motion') === '1';
  let prior;
  try {
    prior = JSON.parse(localStorage.getItem('so-brand-edition'));
    if (prior) validate(prior.design);
  } catch {
    prior = null;
  }
  const boot = prior?.design?.boot,
    seen = sessionStorage.getItem('so-boot'),
    manual = boot?.frequency === 'manual',
    play =
      !manual &&
      (!seen || boot?.frequency === 'always') &&
      boot?.mode !== 'off';
  const duration =
    play && !reduced ? prior?.design?.experience?.bootMs || 1200 : 0;
  if (play && !reduced) {
    if (['custom', 'arc', 'sample'].includes(boot?.mode)) {
      const src = asset(
        boot.mode === 'custom' ? boot.video : 'asset:' + boot.mode,
      );
      const v = el('video', {
        muted: true,
        autoplay: true,
        playsInline: true,
        src,
      });
      v.addEventListener('error', () => v.remove());
      box.prepend(v);
    } else if (boot?.mode !== 'symbol') {
      img.src = './assets/instant.gif';
      setTimeout(() => {
        img.src = './assets/rest.png';
      }, 1200);
    }
    if (boot?.sound !== false && localStorage.getItem('so-mute') !== '1') {
      const a = new Audio(
        boot?.audio ? asset(boot.audio) : './assets/startup.ogg',
      );
      a.volume = 0.35;
      a.play().catch(() => {});
    }
  }
  img.onerror = () => {
    img.onerror = null;
    img.src = '../assets/brand/original.webp';
  };
  try {
    await Promise.all([
      initializer(),
      new Promise((r) => setTimeout(r, duration)),
    ]);
  } finally {
    sessionStorage.setItem('so-boot', '1');
    box.hidden = true;
    box.querySelector('video')?.remove();
    img.src = './assets/rest.png';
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
