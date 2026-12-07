import {createHash} from 'node:crypto';
export const confirmationOrigin='https://sysone.top';
export const confirmationPath='/api/auth/desktop/confirm';
const css=`
:root{color-scheme:dark;font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#101217;color:#f3f4f7;font-size:16px}
*{box-sizing:border-box}body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-items:center;padding:28px 20px}
main{width:min(100%,420px)}.brand{font-size:13px;letter-spacing:.32em;font-weight:700;color:#a5b6d3;margin:0 0 32px}
h1{font-size:clamp(26px,6vw,34px);letter-spacing:-.04em;line-height:1.15;margin:0 0 18px}
p{line-height:1.6;color:#c0c7d2;margin:12px 0;font-size:14px}
strong{color:#fff;overflow-wrap:anywhere}form{display:grid;gap:12px;margin:24px 0 16px}
label{font-size:13px;color:#d9dfe9}input{width:100%;border:1px solid #536077;background:#1b202b;border-radius:10px;color:#fff;padding:14px;font:600 24px/1.3 ui-monospace,monospace;letter-spacing:.15em;text-transform:uppercase;min-height:54px}
button{border:1px solid #a3b8dc;border-radius:10px;background:#d6e4fc;color:#111a2b;font:600 15px/1.4 system-ui,sans-serif;padding:14px 18px;min-height:48px;cursor:pointer}
button:hover{background:#edf4ff}input:focus-visible,button:focus-visible{outline:3px solid #7fafff;outline-offset:4px}.hint{font-size:13px;color:#a9b1be}
@media(forced-colors:active){input,button{border:1px solid ButtonText}}
`;
const styleHash=createHash('sha256').update(css).digest('base64');
export function escapeConfirmation(value){return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
export function confirmationPage(title,body,status=200){
 // no-referrer makes ordinary browser form POST Origin null. Keep exact
 // same-origin checks, and suppress referrers to every other origin.
 return new Response('<!doctype html><html lang="uz"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SysOne · '+escapeConfirmation(title)+'</title><style>'+css+'</style></head><body><main><p class="brand">SYSONE</p><h1>'+escapeConfirmation(title)+'</h1>'+body+'</main></body></html>',{status,headers:{
 'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store, no-transform','Referrer-Policy':'same-origin',
 'Content-Security-Policy':"default-src 'none'; style-src 'sha256-"+styleHash+"'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
 'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY'}});
}
export function confirmationForm(id,name){
 return confirmationPage('Qurilmani tasdiqlash','<p>Hisob: <strong>'+escapeConfirmation(name)+'</strong></p><p>Faqat o‘zingiz ochgan SysOne Launcher yoki Android Store oynasidagi 8 belgili kodni kiriting. Tasdiqlash ushbu qurilmaga hisobingizga kirish huquqini beradi.</p><form method="post" action="'+confirmationPath+'" autocomplete="off"><input type="hidden" name="request" value="'+escapeConfirmation(id)+'"><label for="code">Tasdiqlash kodi</label><input id="code" name="code" required pattern="[A-Fa-f0-9]{8}" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-describedby="hint"><button type="submit">Qurilmani tasdiqlash</button></form><p class="hint" id="hint">Boshqa odam yuborgan kodni kiritmang. So‘rov sizniki bo‘lmasa, oynani yoping.</p>');
}
export function validConfirmationPost(request){
 const u=new URL(request.url);
 return request.method==='POST'&&u.origin===confirmationOrigin&&u.pathname===confirmationPath&&request.headers.get('origin')===confirmationOrigin&&!['cross-site','same-site'].includes(request.headers.get('sec-fetch-site')||'')&&(request.headers.get('content-type')||'').split(';')[0].trim().toLowerCase()==='application/x-www-form-urlencoded';
}
