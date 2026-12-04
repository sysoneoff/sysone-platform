"""Isolated Chromium UI+form POST conformance. External HTTPS origin is a test fixture,
intercepted by Playwright; its redemption calls the actual local SysOne backend.
Run from repository root: python3 tests/platform/external-browser.py
Requires Python Playwright and Chromium; does not contact the external Internet.
"""
import hashlib, json, os, subprocess, tempfile, urllib.parse, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
KEY = 'b' * 64  # fixture only
PRODUCT = 'qa-external-browser'
TARGET = 'https://product.example.com/launch'

def run():
    with tempfile.TemporaryDirectory(prefix='sysone-ext-browser-') as tmp:
        script = """
import { serve } from './tools/platform/local.mjs';
import { hash } from './tools/platform/common.mjs';
const s = await serve({dir:process.env.QA_DIR,port:0});
for(const [u,r] of [['owner','OWNER'],['buyer','USER']]) await s.db.batch([
  ['INSERT INTO users(id,name,role) VALUES(?,?,?)',u,u,r],
  [\"INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES(?,?,?,datetime('now','+1 hour'))\",u+'-session',u,hash(u+'-test-token')],
]);
await s.db.batch([['INSERT INTO so_stepups VALUES(?,unixepoch()+3600)','owner-session']]);
console.log(s.url);
"""
        server = subprocess.Popen(['node','--input-type=module','-e',script], cwd=ROOT, env={**os.environ,'QA_DIR':tmp}, stdout=subprocess.PIPE,text=True)
        try:
            base=server.stdout.readline().strip(); assert base.startswith('http://127.0.0.1:'),base
            def redeem(body):
                req=urllib.request.Request(base+'/api/v1/external/redeem',data=json.dumps(body).encode(),headers={'Content-Type':'application/json'})
                with urllib.request.urlopen(req,timeout=5) as res: return json.load(res)
            with sync_playwright() as p:
                browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
                try:
                    ctx=browser.new_context(service_workers='block',reduced_motion='reduce')
                    ctx.add_cookies([{'name':'sysone_session','value':'owner-test-token','url':base,'httpOnly':True,'sameSite':'Lax'}])
                    page=ctx.new_page(); page.set_default_timeout(10000)
                    page.goto(base+'/project-one/platform/index.html')
                    page.get_by_role('button',name='Boshqaruv markazi',exact=True).click()
                    page.get_by_role('button',name='Owner Center',exact=True).click()
                    page.get_by_role('button',name='Katalog va paketlar',exact=True).click()
                    page.get_by_role('button',name='Tashqi Web mahsulot qo‘shish',exact=True).click()
                    page.locator('input[name=product]').fill(PRODUCT)
                    page.locator('input[name=name]').fill('QA External Browser')
                    page.locator('textarea[name=about]').fill('Test only')
                    page.locator('input[name=url]').fill(TARGET)
                    page.locator('input[name=keyHash]').fill(hashlib.sha256(KEY.encode()).hexdigest())
                    page.locator('select[name=state]').select_option('live')
                    page.get_by_role('button',name='Saqlash',exact=True).click()
                    page.get_by_text('QA External Browser',exact=True).wait_for()
                    ctx.close()
                    ctx=browser.new_context(service_workers='block',reduced_motion='reduce')
                    ctx.add_cookies([{'name':'sysone_session','value':'buyer-test-token','url':base,'httpOnly':True,'sameSite':'Lax'}])
                    received=[]
                    def fixture(route):
                        req=route.request
                        assert req.method=='POST',req.method
                        assert req.url==TARGET,req.url
                        fields=urllib.parse.parse_qs(req.post_data)
                        assert fields['product']==[PRODUCT]
                        ticket=fields['ticket'][0]; assert len(ticket)==32
                        assert ticket not in req.url
                        result=redeem({'product':PRODUCT,'ticket':ticket,'key':KEY})
                        received.append(result)
                        route.fulfill(status=200,content_type='text/html',headers={'Content-Security-Policy':f"frame-ancestors {base}; default-src 'none'"},body='<h1>Protected external product authorized</h1>')
                    ctx.route('https://product.example.com/**',fixture)
                    page=ctx.new_page(); page.set_default_timeout(10000)
                    page.goto(base+'/project-one/platform/index.html')
                    page.locator('nav').get_by_role('button',name='Do‘kon',exact=True).click()
                    page.get_by_role('button',name='Batafsil',exact=True).click()
                    page.get_by_role('button',name='Kutubxonaga olish',exact=True).click()
                    page.get_by_role('button',name='Xaridni tasdiqlash',exact=True).click()
                    page.get_by_role('button',name='Batafsil',exact=True).click()
                    page.get_by_role('button',name='Tashqi mahsulotni ochish',exact=True).click()
                    outer=page.frame_locator('#productRuntime iframe')
                    outer.frame_locator('iframe').get_by_text('Protected external product authorized').wait_for()
                    assert len(received)==1 and received[0]['product']==PRODUCT
                    assert page.locator('.workspace').evaluate('(el)=>el.inert')
                    page.get_by_role('button',name='Mahsulotni yopish',exact=True).click()
                    assert page.locator('#productRuntime').count()==0
                    assert not page.locator('.workspace').evaluate('(el)=>el.inert')
                    print('PASS: Owner UI publication, Store acquisition, nested HTTPS iframe POST, real one-time redemption, close/focus isolation')
                finally: browser.close()
        finally:
            server.terminate(); server.wait(timeout=10)

if __name__=='__main__': run()
