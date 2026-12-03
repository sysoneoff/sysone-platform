import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { standaloneHTML } from './export-lib.mjs';
import { DEFAULT } from '../../public/project-one/model.mjs';
const out = process.argv[2];
if (!out) throw Error('Usage: node tools/project-one/export.mjs output.html [--reader]');
mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
writeFileSync(
  path.resolve(out),
  standaloneHTML(process.argv.includes('--reader') ? { revision: 0, design: DEFAULT } : null),
);
