export const isSectionRoute=route=>!!route&&!['home','apps','games','library','welcome','profiles','signin'].includes(route);
export function sectionMotion(from,to,reduced=false){
 if(reduced||!from||from===to||(!isSectionRoute(from)&&!isSectionRoute(to)))return null;
 return {exit:[{opacity:1},{opacity:0}],enter:[{opacity:0,transform:'translateX(-24px)'},{opacity:1,transform:'translateX(0)'}],exitOptions:{duration:150,easing:'ease-in',fill:'both'},enterOptions:{duration:230,easing:'cubic-bezier(.2,.75,.25,1)',fill:'both'}};
}
export const homeDownloadVisible=(route,web)=>route==='home'&&web;
