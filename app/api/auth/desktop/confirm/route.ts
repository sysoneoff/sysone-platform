import {cookies} from "next/headers";
import {desktopDB} from "@/lib/server/desktop-auth";
import {desktopConfirmation,approveDesktop} from "@/tools/platform/desktop-auth.mjs";
import {session,readBody} from "@/tools/platform/common.mjs";
export const dynamic="force-dynamic";
const origin="https://sysone.top";
const escape=(v:string)=>v.replace(/[&<>"']/g,c=>(({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"} as Record<string,string>)[c]||c));
function page(title:string,body:string,status=200){
 return new Response('<!doctype html><html lang="uz"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SysOne · '+title+'</title><main><h1>SYSONE · '+title+'</h1>'+body+'</main></html>',{status,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'","X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY"}});
}
async function account(){const jar=await cookies();return session(desktopDB(),jar.get("sysone_session")?.value);}
export async function GET(request:Request){
 const u=new URL(request.url),id=u.searchParams.get("request")||"";
 if(u.origin!==origin||u.searchParams.getAll("request").length!==1)return page("So‘rov yaroqsiz","<p>Launcherdan qayta boshlang.</p>",400);
 try{
  const user=await account();await desktopConfirmation(desktopDB(),id,user);
  return page("Windows Launcher tasdiqlash",'<p>Hisob: <strong>'+escape(String(user.name))+'</strong></p><p>Faqat o‘zingiz ochgan SysOne Launcher oynasida ko‘rsatilgan 8 belgili kodni kiriting. Boshqa odam yuborgan kodni kiritmang. Tasdiqlash ushbu Launcherga hisobingizga kirish huquqini beradi.</p><form method="post" action="/api/auth/desktop/confirm"><input type="hidden" name="request" value="'+escape(id)+'"><label>Launcher kodi <input name="code" required pattern="[A-Fa-f0-9]{8}" maxlength="8" autocomplete="off" autocapitalize="characters"></label><button type="submit">Launcherni tasdiqlash</button></form><p>Bu so‘rov sizniki bo‘lmasa, oynani yoping.</p>');
 }catch{return page("So‘rov eskirgan","<p>Launcherdan qayta boshlang.</p>",403);}
}
export async function POST(request:Request){
 if(new URL(request.url).origin!==origin||request.headers.get("origin")!==origin||["cross-site","same-site"].includes(request.headers.get("sec-fetch-site")||"")||!request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded"))return page("Ruxsat yo‘q","<p>Launcherdan qayta boshlang.</p>",403);
 try{
  const fields=new URLSearchParams((await readBody(request,1024)).toString());
  if(fields.getAll("request").length!==1||fields.getAll("code").length!==1)throw Error();
  const id=fields.get("request")||"",code=(fields.get("code")||"").toUpperCase();
  await approveDesktop(desktopDB(),id,await account(),code);
  return page("Tasdiqlandi","<p>SysOne Launcher oynasiga qayting. Ushbu sahifani yopishingiz mumkin.</p>");
 }catch{return page("Tasdiqlanmadi","<p>Kod noto‘g‘ri yoki so‘rov eskirgan. Orqaga qayting yoki Launcherdan qayta boshlang.</p>",403);}
}
