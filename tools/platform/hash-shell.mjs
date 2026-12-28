import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../public/project-one/platform',
  ),
  hash = (b) => createHash('sha256').update(b).digest('hex');
const names = (await readdir(root))
  .filter(
    (n) => n.endsWith('.mjs') || n === 'boot-watch.js' || n === 'index.html' || n.endsWith('.css'),
  )
  .map((n) => './' + n);
names.push(
  ...(await readdir(path.join(root, 'assets'))).map((n) => './assets/' + n),
  '../icons.mjs',
  '../model.mjs',
  '../assets/brand/original.webp',
  '../assets/brand/white.svg',
  '../assets/brand/aura-diamond.webp',
  '../assets/brand/symbol.svg',
  '../assets/brand/sysone.ico',
);
const table = {};
for (const name of names.sort())
  table[name] = hash(await readFile(path.join(root, name)));
const data = JSON.stringify(table);
await writeFile(
  path.join(root, 'shell-hashes.js'),
  'self.SHELL_VERSION="' +
    hash(data).slice(0, 16) +
    '";\nself.SHELL_FILES=' +
    data +
    ';\n',
);
console.log('Verified shell assets: ' + names.length);
