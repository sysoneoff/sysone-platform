"""Run with Python Playwright, a Chromium browser and Node 22.13+.
Usage: SYSONE_TEST_CHROMIUM=/path/to/chrome python tests/project-one/browser.py
An optional SYSONE_TEST_GALLERY directory receives screenshots of tested screens.
"""
import contextlib, json, os, re, subprocess, tempfile, time
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parents[2]
gallery=os.environ.get('SYSONE_TEST_GALLERY')
if gallery: Path(gallery).mkdir(parents=True,exist_ok=True)
checks=[]
def ok(name): checks.append(name); print('PASS',name,flush=True)
def snap(page,name):
    if gallery: page.screenshot(path=str(Path(gallery)/(name+'.png')))
@contextlib.contextmanager
def backend(directory):
    proc=subprocess.Popen(['node','tools/project-one/local.mjs'],cwd=ROOT,env={**os.environ,'SYSONE_STUDIO_DATA':directory,'SYSONE_STUDIO_PORT':'0'},text=True,stdout=subprocess.PIPE)
    try:
        assert 'Project One' in proc.stdout.readline()
        root=proc.stdout.readline().split(None,1)[1].strip()
        owner=proc.stdout.readline().split(None,1)[1].strip()
        yield root,owner
    finally: proc.terminate();proc.wait(timeout=6)
def set_text(page,path,val):page.locator('[data-bind="'+path+'"]').fill(val)
def click(page,attr,val):page.locator('['+attr+'="'+val+'"]').first.click()
def tab(page,value):click(page,'data-tab',value)
def run():
    with tempfile.TemporaryDirectory() as tmp,backend(tmp) as (base,owner),sync_playwright() as pw:
        html=Path(tmp)/'SysOne-Obsidian.html'
        subprocess.run(['node','tools/project-one/export.mjs',str(html)],cwd=ROOT,check=True)
        browser=pw.chromium.launch(executable_path=os.environ.get('SYSONE_TEST_CHROMIUM') or None,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote'])
        errors=[]
        def ctx(w=1440,h=900,reduced=True):
            c=browser.new_context(viewport={'width':w,'height':h},reduced_motion='reduce' if reduced else 'no-preference')
            c.on('page',lambda pg:pg.on('pageerror',lambda e:errors.append(str(e)[:200])))
            return c
        public=ctx();guest=public.new_page();guest.goto(base);expect(guest.locator('.tile')).to_have_count(5);expect(guest.locator('[data-act="studio"]')).to_have_count(0);snap(guest,'01-home');ok('public Home and real owner boundary')
        guest.locator('[data-select=mizon]').click();expect(guest.locator('.hero h1')).to_have_text('MIZON')
        guest.keyboard.press('ArrowLeft');expect(guest.locator('.hero h1')).to_contain_text('MILLION');guest.keyboard.press('Enter');expect(guest.get_by_role('dialog')).to_be_visible()
        click(guest,'data-act','game');expect(guest.locator('.piece')).to_have_count(9);guest.locator('.piece').nth(0).click();guest.locator('.piece').nth(1).click();expect(guest.locator('#gameboard')).to_contain_text('1 yurish');snap(guest,'02-mosaic')
        guest.keyboard.press('Escape');click(guest,'data-act','favorite');click(guest,'data-route','library');expect(guest.locator('.product-row')).to_have_count(1);click(guest,'data-route','home');click(guest,'data-act','search');guest.locator('#search-field').fill('bilim');expect(guest.locator('.search-results .product-row')).to_have_count(1);guest.keyboard.press('Escape');ok('keyboard, internal mosaic, wishlist and search')
        ownerctx=ctx();ui=ownerctx.new_page();ui.goto(owner);expect(ui.locator('#studio')).to_be_visible();expect(ui.locator('#studio')).to_contain_text('SYSONE OWNER')
        set_text(ui,'brand.name','SysOne Atelier');expect(ui.locator('.wordmark')).to_have_text('SysOne Atelier');guest.reload();expect(guest.locator('.wordmark')).to_have_text('SYSONE');ok('draft immediately previews and stays private')
        ui.locator('input[data-upload="brand.logo"]').set_input_files(str(ROOT/'public/project-one/assets/brand/glyph.svg'))
        expect(ui.locator('.brand-symbol')).to_have_attribute('src',re.compile('data:image/webp'))
        ui.locator('input[data-upload="boot.video"]').set_input_files(str(ROOT/'public/project-one/assets/startup/arc.mp4'));expect(ui.locator('[data-bind="boot.mode"]')).to_have_value('custom')
        click(ui,'data-editor','play');expect(ui.locator('#boot')).to_be_visible();click(ui,'id','boot-skip');ok('real SVG and video uploads and replacement intro')
        ui.locator('[data-choose=icon]').select_option('home');ui.locator('[data-upload="icons.home"]').set_input_files(str(ROOT/'public/project-one/assets/brand/glyph.svg'));expect(ui.locator('.navtab.active .custom-ico')).to_have_count(1)
        tab(ui,'appearance');ui.locator('[data-bind="theme.align"]').count();ui.locator('[data-bind="theme.radius"]').fill('16')
        ui.locator('[data-bind="theme.titleFont"]').select_option('serif');expect(ui.locator('.hero h1')).to_have_css('font-family',re.compile('Georgia'))
        tab(ui,'structure');ui.locator('[data-bind="layout.align"]').select_option('right');ui.locator('[data-move="blocks"][data-i="1"][data-d="-1"]').click();expect(ui.locator('#main > :first-child')).to_have_class('rail-wrap');ui.locator('[data-cta="search"]').check();expect(ui.locator('.hero [data-act="search"]')).to_be_visible();ok('live typography, layout, icon, block order and action routing')
        tab(ui,'pages');click(ui,'data-editor','page-add');set_text(ui,'pages.0.title','Mening studiyam');click(ui,'data-editor','block-add');set_text(ui,'pages.0.blocks.0.value','Mening sahifam matni');click(ui,'data-editor','page-view');expect(ui.locator('.custom-page')).to_contain_text('Mening sahifam matni');ui.locator('#edit-return').click()
        tab(ui,'products');ui.locator('[data-choose=product]').select_option('mizon');set_text(ui,'products.1.category','Mahalliy moliya');ok('custom pages, blocks and product editing')
        click(ui,'data-editor','publish');expect(ui.locator('#studio .state')).to_contain_text('Nashr 1');guest.reload();expect(guest.locator('.wordmark')).to_have_text('SysOne Atelier');expect(guest.locator('.brand-symbol')).to_have_attribute('src',re.compile('/api/project-one/media/'));expect(guest.locator('.brand-symbol')).to_be_visible()
        reader=ctx();desktop=reader.new_page();reader.set_offline(True);desktop.goto((Path(tmp)/'viewer/index.html').as_uri());expect(desktop.locator('.wordmark')).to_have_text('SysOne Atelier');expect(desktop.locator('[data-act=studio]')).to_have_count(0);expect(desktop.locator('.brand-symbol')).to_have_attribute('src',re.compile('data:image/webp'));ok('published Windows reader contains uploaded assets and has no Owner controls')
        tab(ui,'edition');expect(ui.locator('.history-row')).to_have_count(2);ui.locator('[data-editor=restore][data-rev="0"]').click();click(ui,'data-editor','publish');expect(ui.locator('#studio .state')).to_contain_text('Nashr 2');guest.reload();expect(guest.locator('.wordmark')).to_have_text('SYSONE');ok('two independent sessions, publish, immutable media, revision restore')
        tab(ui,'brand');snap(ui,'03-owner-studio');click(ui,'data-editor','close')
        for width,height in [(1280,720),(1920,1080),(2560,1440),(3840,2160),(390,844),(320,568),(720,360)]:
            guest.set_viewport_size({'width':width,'height':height});guest.goto(base);expect(guest.locator('.tile')).to_have_count(5);guest.wait_for_timeout(60)
            bounds=guest.evaluate("""()=>{const r=s=>{const x=document.querySelector(s).getBoundingClientRect();return [x.top,x.bottom,x.left,x.right]};return {doc:[document.documentElement.scrollHeight,document.documentElement.scrollWidth],hero:r('.actions'),details:r('.feature-meta'),foot:r('#foot')};}""")
            assert bounds['doc']==[height,width],(width,height,bounds)
            assert 0<=bounds['hero'][0] and bounds['hero'][1]<=height and bounds['foot'][1]<=height+1,(width,height,bounds)
            assert bounds['hero'][1]<=bounds['details'][0]+2,(width,height,bounds)
            if width==390:snap(guest,'04-mobile-home')
        ok('Home fits 720p, 1080p, 1440p, 4K, phones and short landscape')
        soloctx=ctx();solo=soloctx.new_page();solo.goto(html.as_uri());expect(solo.locator('.tile')).to_have_count(5);soloctx.set_offline(True)
        click(solo,'data-act','studio');set_text(solo,'brand.name','Offline SysOne');click(solo,'data-editor','publish');expect(solo.locator('.state')).to_contain_text('Nashr 1');solo.reload();expect(solo.locator('.wordmark')).to_have_text('Offline SysOne');ok('self-contained HTML and offline IndexedDB edition')
        click(solo,'data-act','studio');tab(solo,'edition')
        with solo.expect_download() as download:click(solo,'data-editor','export')
        pack=Path(tmp)/'design.json';download.value.save_as(pack);j=json.loads(pack.read_text());j['brand']['name']='Imported studio';pack.write_text(json.dumps(j))
        solo.locator('[data-import]').set_input_files(str(pack));expect(solo.locator('.wordmark')).to_have_text('Imported studio');ok('JSON export and import')
        device=ctx(1280,720,False);boot=device.new_page();boot.goto(html.as_uri());expect(boot.locator('#boot')).to_be_visible();boot.locator('#boot-skip').click();expect(boot.locator('#boot')).to_be_hidden();boot.reload();expect(boot.locator('.tile')).to_have_count(5);boot.wait_for_timeout(150);expect(boot.locator('#boot')).to_be_hidden();ok('sample startup, skip, once-per-session policy')
        padctx=ctx();pad=padctx.new_page()
        pad.add_init_script("""Object.defineProperty(navigator,'getGamepads',{value:()=>[window.testPad||null]});window.testPad={axes:[0,0],buttons:Array.from({length:16},()=>({pressed:false}))};""")
        pad.goto(html.as_uri());expect(pad.locator('.tile')).to_have_count(5)
        def press(i):
            pad.evaluate('(i)=>{window.testPad.buttons[i].pressed=true}',i);pad.wait_for_timeout(95);pad.evaluate('(i)=>{window.testPad.buttons[i].pressed=false}',i);pad.wait_for_timeout(95)
        press(15);expect(pad.locator('.hero h1')).to_have_text('MIZON');press(0);expect(pad.locator('#layer-title')).to_have_text('MIZON');press(1);press(9);expect(pad.locator('.sheet')).to_contain_text('Boshqaruv markazi');press(1);expect(pad.locator('.sheet')).to_have_count(0);ok('Gamepad API input, D-pad, system menu and back')
        assert not errors,errors
        browser.close();print(str(len(checks))+' browser groups passed.',flush=True)
if __name__=='__main__':run()
