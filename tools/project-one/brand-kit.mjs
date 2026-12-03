/* Export ready-to-use SVG artwork and glyphs alongside the native application icon. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { glyphs } from '../../public/project-one/icons.mjs';
import { DEFAULT } from '../../public/project-one/model.mjs';
const dest = process.argv[2];
if (!dest) throw Error('Provide a destination directory.');
const assets = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../public/project-one/assets',
);
for (const d of ['Logo', 'App-Icon', 'UI-Icons', 'Intro'])
  fs.mkdirSync(path.join(dest, d), { recursive: true });
for (const [from, to] of [
  ['brand/original.webp', 'Logo/Asl-logo.webp'],
  ['brand/symbol.svg', 'Logo/SysOne-symbol.svg'],
  ['brand/wordmark.svg', 'Logo/SysOne-wordmark.svg'],
  ['brand/horizontal.svg', 'Logo/SysOne-horizontal.svg'],
  ['brand/glyph.svg', 'App-Icon/SysOne-app.svg'],
  ['brand/app-512.png', 'App-Icon/SysOne-512.png'],
  ['brand/sysone.ico', 'App-Icon/SysOne-Windows.ico'],
  ['startup/arc.mp4', 'Intro/SysOne-Arc.mp4'],
  ['startup/arrival.wav', 'Intro/SysOne-Arrival.wav'],
  ['startup/sample.mp4', 'Intro/SysOne-namuna.mp4'],
])
  fs.copyFileSync(path.join(assets, from), path.join(dest, to));
for (const [k, d] of Object.entries(glyphs)) {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="' +
    k +
    '"><path d="' +
    d +
    '"/></svg>';
  fs.writeFileSync(path.join(dest, 'UI-Icons', k + '.svg'), svg);
}
fs.writeFileSync(path.join(dest, 'SysOne-palette.json'), JSON.stringify(DEFAULT.theme, null, 2));
