import {cookies} from "next/headers";
import {desktopDB} from "@/lib/server/desktop-auth";
import {desktopConfirmation,approveDesktop} from "@/tools/platform/desktop-auth.mjs";
import {session,readBody} from "@/tools/platform/common.mjs";
import {confirmationOrigin as origin,confirmationPage as page,confirmationForm,validConfirmationPost} from "@/tools/platform/desktop-confirmation-page.mjs";
export const dynamic="force-dynamic";
async function account(){const jar=await cookies();return session(desktopDB(),jar.get("sysone_session")?.value);}
export async function GET(request:Request){
 const u=new URL(request.url),id=u.searchParams.get("request")||"";
 if(u.origin!==origin||u.searchParams.getAll("request").length!==1)return page("So‘rov yaroqsiz","<p>SysOne dasturidan qayta boshlang.</p>",400);
 try{
  const user=await account();await desktopConfirmation(desktopDB(),id,user);
  return confirmationForm(id,user.name);
 }catch{return page("So‘rov eskirgan","<p>SysOne dasturidan qayta boshlang.</p>",403);}
}
export async function POST(request:Request){
 if(!validConfirmationPost(request))return page("Ruxsat yo‘q","<p>SysOne dasturidan yangi tasdiqlash so‘rovini boshlang.</p>",403);
 try{
  const fields=new URLSearchParams((await readBody(request,1024)).toString());
  if(fields.getAll("request").length!==1||fields.getAll("code").length!==1||[...fields.keys()].length!==2)throw Error();
  const id=fields.get("request")||"",code=(fields.get("code")||"").toUpperCase();
  await approveDesktop(desktopDB(),id,await account(),code);
  return page("Tasdiqlandi","<p>Hisobingiz qurilmaga ulanish uchun tasdiqlandi. SysOne dasturiga qayting. Ushbu sahifani yopishingiz mumkin.</p>");
 }catch{return page("Tasdiqlanmadi","<p>Kod noto‘g‘ri yoki so‘rov eskirgan. Orqaga qayting yoki SysOne dasturidan qayta boshlang.</p>",403);}
}
