import { desktopDB, desktopConfirmUrl } from "@/lib/server/desktop-auth";
import {completeDesktop} from "@/tools/platform/desktop-auth.mjs";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSysOneEnv } from "@/lib/server/cloudflare";
import { createUserWithIdentity,getUserByIdentity } from "@/lib/server/user-identities";
import { createUserSession,USER_SESSION_COOKIE,userSessionCookieOptions } from "@/lib/server/user-auth";
import { epicConfig,epicProfile,validEpicState,EPIC_COOKIE,EPIC_ORIGIN } from "@/tools/platform/epic-oauth.mjs";
export const dynamic="force-dynamic";
function finish(status:string,desktop:string|null=null){
 const r=NextResponse.redirect(desktop?desktopConfirmUrl(desktop):EPIC_ORIGIN+"/project-one/platform/?auth="+status,{status:302,headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
 r.cookies.set(EPIC_COOKIE,"",{httpOnly:true,secure:true,sameSite:"lax",path:"/",maxAge:0});
 return r;
}
export async function GET(request:Request){
 const url=new URL(request.url);
 if(url.origin!==EPIC_ORIGIN)return finish("epic-failed");
 const jar=await cookies();
 if(!validEpicState(jar.get(EPIC_COOKIE)?.value,url.searchParams.get("state"))||url.searchParams.getAll("state").length!==1)return finish("epic-state");
 if(url.searchParams.has("error"))return finish("epic-cancelled");
 const code=url.searchParams.get("code");
 const config=epicConfig(getSysOneEnv());
 if(!config)return finish("epic-unavailable");
 if(!code||url.searchParams.getAll("code").length!==1)return finish("epic-token");
 let stage="epic-token";
 try{
  const profile=await epicProfile(config,code);
  stage="epic-account";
  let user=await getUserByIdentity("EPIC",profile.providerAccountId);
  if(!user){
   try{user=await createUserWithIdentity({provider:"EPIC",...profile,email:null,locale:"uz"});}
   catch(e){user=await getUserByIdentity("EPIC",profile.providerAccountId);if(!user)throw e;}
  }
  stage="epic-session";
  const session=await createUserSession(user.id,{deviceLabel:"Epic Games Sign-in"});
  const desktop=await completeDesktop(desktopDB(),"epic",url.searchParams.get("state")!,session.id);
  const r=finish("epic-success",desktop);
  r.cookies.set(USER_SESSION_COOKIE,session.token,{...userSessionCookieOptions(),secure:true});
  return r;
 }catch(error){
  const message=error instanceof Error?error.message:"";
  if(stage==="epic-token" && /^epic_profile_/.test(message))stage="epic-profile";
  const safe=/^epic_(token|profile)_(failed|invalid|network)(?:_[1-5][0-9]{2})?$/.test(message)?message:"internal_failure";
  console.warn("epic_auth_failure",{stage,reason:safe});
  return finish(stage);
 }
}
