/* node tools/project-one/package-windows.mjs path/to/release/output path/to/Microsoft.Web.WebView2.nuget.folder build-workspace */
import { readFileSync, writeFileSync, cpSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { DEFAULT } from '../../public/project-one/model.mjs';
import { standaloneHTML } from './export-lib.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'),
  [built, sdk, workspace] = process.argv.slice(2);
if (!workspace)
  throw Error(
    'Expected binary output directory, WebView2 SDK directory, and empty output directory.',
  );
const dest = path.resolve(workspace, 'SysOne');
if (existsSync(dest)) throw Error('Choose an empty packaging directory.');
const copy = (from, to) => {
  mkdirSync(path.dirname(to), { recursive: true });
  cpSync(from, to, { recursive: true });
};
mkdirSync(dest, { recursive: true });
for (const f of [
  'SysOne.exe',
  'SysOne.exe.config',
  'Microsoft.Web.WebView2.Core.dll',
  'Microsoft.Web.WebView2.WinForms.dll',
  'runtimes/win-x64/native/WebView2Loader.dll',
])
  copy(path.join(built, f), path.join(dest, f));
for (const f of ['LICENSE.txt', 'NOTICE.txt'])
  copy(path.join(sdk, f), path.join(dest, 'licenses', 'WebView2-' + f));
copy(path.join(root, 'public/project-one'), path.join(dest, 'public/project-one'));
if(process.env.SYSONE_BUILD_MODE==='staging'){
copy(
  path.join(root, 'database/migrations/project_one_design.sql'),
  path.join(dest, 'database/migrations/project_one_design.sql'),
);
for (const f of ['local.mjs', 'service.mjs', 'export-lib.mjs'])
  copy(path.join(root, 'tools/project-one', f), path.join(dest, 'tools/project-one', f));
copy(path.join(root, 'desktop/ProjectOne/Owner-Studio.cmd'), path.join(dest, 'Owner-Studio.cmd'));
copy(path.join(root,'tools/platform'),path.join(dest,'tools/platform'));
for(const f of ['schema.sql','migrations/project_one_platform.sql','migrations/project_one_codes.sql','migrations/project_one_external.sql','migrations/project_one_multiplayer.sql','migrations/project_one_game_lobbies.sql','migrations/project_one_game_integrations.sql']) copy(path.join(root,'database',f),path.join(dest,'database',f));
}
if(process.env.SYSONE_BUILD_MODE==='staging'&&process.env.SYSONE_NODE_WINDOWS && process.env.SYSONE_NODE_LICENSE) {
  copy(process.env.SYSONE_NODE_WINDOWS,path.join(dest,'runtime','node.exe'));
  copy(process.env.SYSONE_NODE_LICENSE,path.join(dest,'licenses','Node-LICENSE.txt'));
  writeFileSync(path.join(dest,'staging.local'),'Isolated local staging. Start with --online to use the hosted platform.\n');
}
if(process.env.SYSONE_BUILD_MODE==='online'&&process.env.SYSONE_UPDATE_PUBLIC_KEY_FILE)copy(process.env.SYSONE_UPDATE_PUBLIC_KEY_FILE,path.join(dest,'update-key.json'));
if(process.env.SYSONE_PACKAGE_PUBLIC_KEY_FILE) copy(process.env.SYSONE_PACKAGE_PUBLIC_KEY_FILE,path.join(dest,'product-key.json'));

mkdirSync(path.join(dest, 'shell'));
writeFileSync(
  path.join(dest, 'shell/index.html'),
  standaloneHTML({ revision: 0, design: DEFAULT }),
);
const files = [],
  dirs = [];
function walk(prefix = '') {
  for (const entry of readdirSync(path.join(dest, prefix), { withFileTypes: true })) {
    const relative = path.join(prefix, entry.name);
    if (entry.isDirectory()) {
      walk(relative);
      dirs.push(relative);
    } else files.push(relative);
  }
}
walk();
const win = (p) => p.split(path.sep).join('\\');
const uninstall = [
  ...files.map((p) => 'Delete "$INSTDIR\\' + win(p) + '"'),
  ...dirs.map((p) => 'RMDir "$INSTDIR\\' + win(p) + '"'),
].join('\r\n');
writeFileSync(path.join(workspace, 'uninstall-files.nsh'), uninstall + '\r\n');
console.log('Prepared ' + files.length + ' files.');
