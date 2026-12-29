import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const get=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const app=get('desktop/ProjectOne/Shell/App.cs'),xaml=get('desktop/ProjectOne/App.xaml'),web=get('public/project-one/platform/app.mjs');
test('Native home uses responsive wrapping AURA cards before the minimal selected product description',()=>{
  assert.match(web,/railViewport[\s\S]*?, hero\)/);
  assert.match(xaml,/x:Key="RailPanel">\s*<ItemsWrapGrid Orientation="Horizontal"/);
  assert.match(xaml,/CornerRadius="20,8,20,8"/);
  const card=xaml.slice(xaml.indexOf('x:Key="HomeProductTile"'));
  assert.doesNotMatch(card,/Binding Subtitle/);
  assert.match(card,/Binding CoverUrl/);
  assert.match(app,/header, products, featureSurface, quickActions, bottom/);
  assert.match(app,/grid\.ItemWidth[\s\S]*grid\.ItemHeight/);
  assert.match(app,/PointerEntered \+= SelectHoveredTile/);
  assert.match(app,/routeWallpaper\.Show\(HomeArtwork\(routeProduct\)\)/);
  assert.doesNotMatch(app,/Welcome to SysOne|Catalog & workspace actions/);
});
test('Native card palette matches the web roles, without changing product trust',()=>{
 const converter=get('desktop/ProjectOne/Shell/AuraTileBrushConverter.cs');
 for(const role of ['store','help','library']) assert.ok(converter.includes('system:'+role));
 assert.match(converter,/HighContrast/);
 assert.match(app,/OpenProduct\(product, products, home\)/);
 assert.match(app,/nativePackages\.Installed/);
});
