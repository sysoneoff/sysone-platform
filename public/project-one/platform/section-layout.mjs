import {fadePlan} from './motion-engine.mjs';
export const isSectionRoute=route=>!!route&&!['home','apps','games','library','welcome','profiles','signin'].includes(route);
export function sectionMotion(from,to,reduced=false,level='balanced'){
 if(reduced||!from||from===to||(!isSectionRoute(from)&&!isSectionRoute(to)))return null;
 return fadePlan(level,['profile','profiles'].includes(to)?'profile':isSectionRoute(from)&&isSectionRoute(to)?'soft':'balanced');
}
export const homeDownloadVisible=(route,web)=>route==='home'&&web;
