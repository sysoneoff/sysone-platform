import { desktopDB, desktopConfirmUrl } from "@/lib/server/desktop-auth";
import {bindDesktop} from "@/tools/platform/desktop-auth.mjs";
import { NextResponse } from "next/server";
import { getSysOneEnv } from "@/lib/server/cloudflare";
import { epicConfig,epicAuthorize,epicState,EPIC_COOKIE,EPIC_TTL,EPIC_ORIGIN } from "@/tools/platform/epic-oauth.mjs";
export const dynamic="force-dynamic";
export async function GET(request:Request) {
  if(new URL(request.url).origin!==EPIC_ORIGIN) return NextResponse.redirect(EPIC_ORIGIN+"/project-one/platform/?auth=epic-retry",302);
  const config=epicConfig(getSysOneEnv());
  if(!config) return NextResponse.redirect(EPIC_ORIGIN+"/project-one/platform/?auth=epic-unavailable",302);
  const state=epicState();
  const desktop=new URL(request.url).searchParams.get('desktop');
  if(desktop!==null){try{await bindDesktop(desktopDB(),desktop,'epic',state);}catch{return NextResponse.json({error:'desktop_request_expired'},{status:409,headers:{'Cache-Control':'no-store'}});}}
  const r=NextResponse.redirect(epicAuthorize(config,state),{status:302,headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
  r.cookies.set(EPIC_COOKIE,state,{httpOnly:true,secure:true,sameSite:"lax",path:"/",maxAge:EPIC_TTL});
  return r;
}
