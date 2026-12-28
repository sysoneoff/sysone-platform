import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {createHash} from 'node:crypto';
const read = file => readFileSync(new URL('../../'+file, import.meta.url), 'utf8');
const app = read('desktop/ProjectOne/Shell/App.cs');
const mark = read('desktop/ProjectOne/Shell/AuraMark.cs');
const gate = read('desktop/ProjectOne/Shell/StartupGate.cs');
const rail = read('desktop/ProjectOne/Shell/HomeRailTile.cs');
test('Native startup has no blocking splash or forced startup audio', () => {
    assert.match(app,/private readonly StartupGate boot = new\(\)/);
    assert.doesNotMatch(app,/View\.Children\.Add\(boot\)|boot\.Start\(|sound\.Play\(Cue\.Startup\)/);
    assert.match(app,/preferencesLoaded = true;[\s\S]*?boot\.Stop\(\);/);
    assert.match(gate,/if \(IsFinished\) return;\s*IsFinished = true;\s*Completed\?\.Invoke\(\);/);
    assert.doesNotMatch(gate,/DispatcherTimer|Task\.Delay/);
});
test('Native crystal is exact packaged image without stale glint and honors preferences', () => {
    assert.match(mark,/ms-appx:\/\/\/aura-diamond\.png/);
    assert.doesNotMatch(mark,/aura-glint\.png/);
    assert.match(mark,/if \(!attached \|\| !Children\.Contains\(halo\)\) return;/);
    assert.match(app,/var visible = !preferences\.HideHomeWallpaper && !highContrast/);
    assert.match(app,/visible && shellForeground && home\.Visibility == Visibility\.Visible/);
    const file=readFileSync(new URL('../../public/project-one/assets/brand/aura-diamond.png',import.meta.url));
    assert.equal(file.readUInt32BE(16),768);
    assert.equal(file.readUInt32BE(20),768);
    assert.equal(createHash('sha256').update(file).digest('hex'),'98a267d41d1ad02268c6f71b88ebc5aa7a3c658d84ea1750809a44877260b52f');
});
test('Smart Hub is not a home tile or sidebar but real diagnostics are retained', () => {
    assert.doesNotMatch(rail,/system:hub/);
    assert.doesNotMatch(app,/var hubNav = IconButton/);
    assert.match(app,/ContextCard\("Catalog state", 1, 1, OpenSmartHub\)/);
    assert.match(app,/CenterAction\("Smart Hub", OpenSmartHub\)/);
});
