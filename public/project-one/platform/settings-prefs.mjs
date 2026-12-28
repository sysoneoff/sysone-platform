// Device-only preferences. No account credentials, product data or server claims.
export const DEFAULT_PREFS=Object.freeze({scale:100,cards:100,light:80,rays:true,particles:true,particleFPS:30,blur:20,volume:75,bootSound:true,uiSound:true,noticeSound:true,shortcut:'F8',wheel:100,clock:'24',quality:'balanced',motionMode:'system',hideHomeArtwork:false,compactHomeTiles:false,largeHomeText:false,backspaceNavigation:false,auraCursor:true});
export const PRESETS=Object.freeze({eco:{rays:false,particles:false,particleFPS:15,blur:6,light:45},balanced:{rays:true,particles:true,particleFPS:30,blur:20,light:80},quality:{rays:true,particles:true,particleFPS:60,blur:26,light:100}});
const choices={motionMode:['system','full'],shortcut:['F8','Ctrl+Shift+Space'],clock:['24','12'],quality:['auto','eco','balanced','quality','custom'],particleFPS:[15,30,60]};
const ranges={scale:[85,125],cards:[80,115],light:[0,100],blur:[0,26],volume:[0,100],wheel:[50,200]};
const key='so-device-settings-v1',guestKey='so-guest-settings-v1';
export function normalizePrefs(input={}){
 const out={...DEFAULT_PREFS};
 for(const k of Object.keys(out)){
   const v=input?.[k];if(typeof out[k]==='boolean'){if(typeof v==='boolean')out[k]=v;}
   else if(choices[k]){if(choices[k].includes(v))out[k]=v;}
   else if(ranges[k]&&Number.isFinite(v))out[k]=Math.round(Math.min(ranges[k][1],Math.max(ranges[k][0],v)));
 }
 return out;
}
export function devicePrefs(){try{return normalizePrefs(JSON.parse(localStorage.getItem(key)||'{}'));}catch{return normalizePrefs();}}
// Accessibility is independent of graphics quality. Explicit account reduction always wins.
export function motionPolicy(mode='system',systemReduced=false,accountReduced=false){
 const reduced=!!accountReduced||(mode!=='full'&&!!systemReduced);
 return {reduced,reason:accountReduced?'account':reduced?'system':'enabled',systemReduced:!!systemReduced};
}
export function motionStatus(p=devicePrefs()){
 let accountReduced=false;
 try{accountReduced=localStorage.getItem('so-motion')==='1';}catch{}
 const systemReduced=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
 return motionPolicy(p.motionMode,systemReduced,accountReduced);
}
export const motionReduced=()=>motionStatus().reduced;
let motionListenerInstalled=false;
export function applyMotionPrefs(p=devicePrefs()){
 const b=document.body,status=motionStatus(p);
 b.dataset.motionMode=p.motionMode;
 b.classList.toggle('reduced',status.reduced);
 if(!motionListenerInstalled&&typeof matchMedia==='function'){
  motionListenerInstalled=true;
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change',()=>{applyMotionPrefs();document.dispatchEvent(new Event('sysone:device-settings'));});
 }
 return status;
}
let adaptiveQuality='balanced';
export function effectiveDevicePrefs(p=devicePrefs()){return p.quality==='auto'?{...p,...PRESETS[adaptiveQuality],effectiveQuality:adaptiveQuality}:{...p,effectiveQuality:p.quality};}
export function setAdaptiveQuality(quality){if(!['eco','balanced'].includes(quality)||adaptiveQuality===quality)return;adaptiveQuality=quality;if(devicePrefs().quality==='auto')applyDevicePrefs();}
export function applyDevicePrefs(){
 const stored=devicePrefs(),p=effectiveDevicePrefs(stored),r=document.documentElement,b=document.body;
 b.dataset.quality=p.effectiveQuality;
 b.dataset.qualityMode=stored.quality;
 b.dataset.hideHomeArtwork=String(stored.hideHomeArtwork);
 b.dataset.largeHomeText=String(stored.largeHomeText);
 b.dataset.compactHomeTiles=String(stored.compactHomeTiles);
 applyMotionPrefs(stored);
 for(const [k,v] of Object.entries({'ui-scale':p.scale/100,'card-scale':p.cards/100,'home-compact':stored.compactHomeTiles?0.82:1,'light-level':p.light/100,'glass-blur':p.blur+'px'}))r.style.setProperty('--'+k,String(v));
 b.dataset.rays=String(p.rays);b.dataset.particles=String(p.particles);b.dataset.particleFps=String(p.particleFPS);
 document.querySelectorAll('[data-dock-shortcut]').forEach(n=>n.textContent=p.shortcut);
 document.dispatchEvent(new Event('sysone:device-settings'));return stored;
}
export function saveDevicePrefs(delta){const p=normalizePrefs({...devicePrefs(),...delta});localStorage.setItem(key,JSON.stringify(p));return applyDevicePrefs();}
export function guestPrefs(){let p={};try{p=JSON.parse(localStorage.getItem(guestKey)||'{}')||{};}catch{}return {locale:['uz','uz-Cyrl','ru','en'].includes(p.locale)?p.locale:'uz',motion:p.motion===true,contrast:p.contrast===true,mute:p.mute===true,dnd:p.dnd===true};}
export function saveGuestPrefs(delta){const p={...guestPrefs(),...delta};localStorage.setItem(guestKey,JSON.stringify(p));return guestPrefs();}
export function applyAccountPrefs(p){
 localStorage.setItem('so-motion',p.motion?'1':'0');localStorage.setItem('so-mute',p.mute?'1':'0');
 applyMotionPrefs();document.body.classList.toggle('contrast',!!p.contrast);
 document.dispatchEvent(new Event('sysone:device-settings'));
 const music=document.querySelector('#music');if(music)music.muted=!!p.mute;
}
export function isDockKey(e,shortcut='F8'){
 if(e.defaultPrevented||e.isComposing||e.altKey||e.metaKey)return false;
 if(shortcut==='Ctrl+Shift+Space')return e.code==='Space'&&e.ctrlKey&&e.shiftKey;
 return e.key==='F8'&&!e.ctrlKey&&!e.shiftKey;
}

// Browser Backspace navigation is explicitly opt-in and never handles editable fields.
export function backspaceBack(e,p,blocked=false){return !blocked&&p?.backspaceNavigation===true&&e.key==='Backspace'&&!e.defaultPrevented&&!e.repeat&&!e.isComposing&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.shiftKey&&!e.target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"]');}
