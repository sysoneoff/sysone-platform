import {getSysOneEnv,requireBinding} from "@/lib/server/cloudflare";
import {d1Adapter} from "@/tools/platform/common.mjs";
export function desktopDB(){return d1Adapter(requireBinding(getSysOneEnv().SYSONE_DB,"SYSONE_DB"));}
export function desktopConfirmUrl(id:string){return "https://sysone.top/api/auth/desktop/confirm?request="+encodeURIComponent(id);}
