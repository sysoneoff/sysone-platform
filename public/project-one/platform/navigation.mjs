// Route history stays in memory: never store credentials, auth errors or prior account pages.
export function routeSnapshot(route,params={},railKey=null){
 if(!route)return null;
 const safe={};
 if(route==='settings'&&typeof params.section==='string'&&/^[a-z]{1,24}$/.test(params.section))safe.section=params.section;
 if(route==='owner'&&['design','publisher','achievements','distribution','storage','design-history','legacy-catalog','multiplayer','tickets','audit','admins','billing','verify','catalog','users','finance','design-group','support','security','backup'].includes(params.section)){
  safe.section=params.section;
  if(safe.section==='achievements'&&typeof params.product==='string'&&/^[A-Za-z0-9][\w-]{0,95}$/.test(params.product))safe.product=params.product;
 }
 if(route==='guide'&&typeof params.id==='string'&&/^guide\.[A-Za-z0-9][\w-]{0,95}$/.test(params.id))safe.id=params.id;
 if(route==='ticket'&&typeof params.id==='string'&&/^[A-Za-z0-9][\w-]{0,95}$/.test(params.id)){safe.id=params.id;if(params.admin===true)safe.admin=true;}
 if(route==='signin'&&params.mode==='register')safe.mode='register';
 if(route==='product'&&typeof params.product==='string'&&/^[A-Za-z0-9][\w-]{0,95}$/.test(params.product))safe.product=params.product;
 return {name:route,params:safe,railKey:typeof railKey==='string'?railKey:null};
}
export function recordRoute(stack,current,next,{accountChanged=false,back=false,nextParams={}}={}){
 if(accountChanged||next==='welcome'||next==='home')return [];
 if(back||!current)return stack.slice();
 if(current.name===next){
  if(next!=='owner')return stack.slice();
  const destination=routeSnapshot(next,nextParams);
  const wasSection=!!current.params.section,willSection=!!destination.params.section;
  if(!wasSection&&willSection)return [...stack,current].slice(-32);
  // Explicit Owner Center return consumes the parent entry, not the prior outside screen.
  if(wasSection&&!willSection&&stack.at(-1)?.name==='owner'&&!stack.at(-1)?.params.section)return stack.slice(0,-1);
  return stack.slice();
 }
 return [...stack,current].slice(-32);
}
export function previousRoute(stack,route,params={}){
 if(route==='welcome')return null;
 const last=stack[stack.length-1];
 if(route==='owner'&&routeSnapshot(route,params).params.section){
  if(last?.name==='owner'&&!last.params.section)return last;
  return routeSnapshot('owner');
 }
 if(last)return last;
 if(route==='profiles')return routeSnapshot('welcome');
 if(route==='signin')return routeSnapshot('profiles');
 if(route==='home'||!route)return null;
 return routeSnapshot('home');
}
export function railIndex(index,delta,count){return count>0?Math.max(0,Math.min(count-1,index+delta)):0;}


// One same-document browser checkpoint; route history stays authoritative in memory.
// At Home/Welcome there is no re-arm, so the browser can leave the site normally.
// Forward into a checkpoint never replays a stale account or privileged page.
const browserBackKey='sysoneBackV1';
export function createBrowserBackBridge({history,events,canBack,onBack,onError=()=>{}}){
 let armed=false,busy=false;
 const marker=state=>state?.[browserBackKey];
 function sync(){
  try{
   if(!canBack())return;
   if(marker(history.state)==='active'){armed=true;return;}
   if(marker(history.state)!=='anchor')history.replaceState({[browserBackKey]:'anchor'},'');
   history.pushState({[browserBackKey]:'active'},'');
   armed=true;
  }catch(error){armed=false;onError(error);}
 }
 async function pop(event){
  const kind=marker(event.state);
  if(kind==='active'){armed=true;return;}
  if(kind!=='anchor'||!armed)return;
  armed=false;
  if(!canBack())return;
  if(busy){sync();return;}
  busy=true;
  try{await onBack();}
  catch(error){onError(error);}
  finally{busy=false;sync();}
 }
 events.addEventListener('popstate',pop);
 return {sync,dispose:()=>events.removeEventListener('popstate',pop)};
}
