import {consoleRoutePlan} from './motion-engine.mjs';
export const isSectionRoute=route=>!!route&&!['home','apps','games','library','welcome','profiles','signin'].includes(route);
export function sectionMotion(from,to,reduced=false,level='balanced',back=false){
 if(reduced||!from||from===to||(!isSectionRoute(from)&&!isSectionRoute(to)))return null;
 return consoleRoutePlan(level,isSectionRoute(from)&&isSectionRoute(to)?'soft':back||!isSectionRoute(to)?'routeClose':'routeOpen');
}
export const homeDownloadVisible=(route,web)=>route==='home'&&web;
