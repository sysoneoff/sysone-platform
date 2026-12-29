import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const get=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const app=get('desktop/ProjectOne/Shell/App.cs'),xaml=get('desktop/ProjectOne/App.xaml'),web=get('public/project-one/platform/app.mjs');
test('Native home uses responsive wrapping AURA cards beneath the selected product description and fixed shell bars',()=>{
  assert.match(web,/railViewport[\s\S]*?, hero\)/);
  assert.match(xaml,/x:Key="RailPanel">\s*<ItemsWrapGrid Orientation="Horizontal"/);
  assert.match(xaml,/CornerRadius="20,8,20,8"/);
  const card=xaml.slice(xaml.indexOf('x:Key="HomeProductTile"'));
  assert.doesNotMatch(card,/Binding Subtitle/);
  assert.match(card,/Binding CoverUrl/);
  assert.match(app,/featureSurface, products, quickActions, bottom/);
  assert.match(app,/surface.Margin = new Thickness\(0, 64, 0, 46\)/);
  assert.match(app,/HomeRailTile.Build\(homeEligible/);
  assert.match(app,/grid\.ItemWidth[\s\S]*grid\.ItemHeight/);
  assert.match(app,/PointerEntered \+= SelectHoveredTile/);
  assert.match(app,/routeWallpaper\.Show\(HomeArtwork\(routeProduct\),/);
  assert.doesNotMatch(app,/Welcome to SysOne|Catalog & workspace actions/);
});
test('Native card palette matches the web roles, without changing product trust',()=>{
 const converter=get('desktop/ProjectOne/Shell/AuraTileBrushConverter.cs');
 for(const role of ['store','help','library']) assert.ok(converter.includes('system:'+role));
 assert.match(converter,/HighContrast/);
 assert.match(app,/OpenProduct\(product, products, home\)/);
 assert.match(app,/nativePackages\.Installed/);
});

test('Showroom has real poster art, responsive focus lift, blurred banner and native filters',()=>{
 const css=get('public/project-one/platform/aura.css'),store=get('desktop/ProjectOne/Shell/StoreSurface.cs');
 assert.match(css,/storeCard:is\(:hover,:focus-visible\)[\s\S]*?rotateX\(3deg\)/);
 assert.match(css,/data-aura-route=store[^\n]*auraWallBanner img\{filter:blur\(15px\)/);
 assert.match(store,/PreviewChanged\?\.Invoke\(product\)/);
 assert.match(store,/CreateVector3KeyFrameAnimation/);
 assert.match(store,/All platforms/);
 assert.match(xaml,/Width="212" Height="294"/);
});

test('Native Store uses the finalized web poster foreground and bounded real blur',()=>{
 const catalog=get('desktop/ProjectOne/Shell/Catalog.cs'),art=get('desktop/ProjectOne/Shell/NativeArtwork.cs'),store=get('desktop/ProjectOne/Shell/StoreSurface.cs');
 assert.match(catalog,/Read\("foreground"\)/);assert.match(xaml,/PosterForeground[\s\S]*?Binding ForegroundUrl/);
 assert.match(art,/BlurPreview/);assert.match(art,/240.0 \/ Math.Max/);assert.match(store,/RotationAngleInDegrees/);assert.match(store,/PreviewMotion is MotionMode.Off or MotionMode.Performance/);
});
