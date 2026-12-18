// Project One motion contract (Master Concept v3, p.17). Keep MotionCurve.cs in sync.
// One compositor-friendly curve, finite geometry and no persistent animation fill.
export const MOTION_EASING = 'cubic-bezier(.333333,0,.666667,1)';
export const MOTION = Object.freeze({
  fluidOpen:420, fluidClose:360, balanced:180, performance:90,
  focus:200, rail:250, wallpaper:450, glassMax:220, glassBalanced:170,
  soft:160, drawer:200, profile:200
});
export function motionLevel(quality, reduced=false) {
  return reduced?'off':quality==='eco'?'performance':quality==='quality'?'max':'balanced';
}
export function motionDuration(level, kind) {
  if(level==='off')return 0;
  if(level==='performance')return MOTION.performance;
  if(kind==='glass')return level==='max'?MOTION.glassMax:MOTION.glassBalanced;
  if(kind==='fluidOpen'||kind==='fluidClose')return level==='max'?MOTION[kind]:MOTION.balanced;
  return MOTION[kind]??MOTION.balanced;
}
const options=duration=>({duration,easing:MOTION_EASING,fill:'both'});
const finiteRect=r=>r&&[r.left,r.top,r.width,r.height].every(Number.isFinite)&&r.width>0&&r.height>0;
export function fluidClip(source, viewport) {
  if(!finiteRect(source)||!finiteRect(viewport))return null;
  const left=Math.max(0,source.left-viewport.left),top=Math.max(0,source.top-viewport.top);
  const right=Math.max(0,viewport.left+viewport.width-source.left-source.width);
  const bottom=Math.max(0,viewport.top+viewport.height-source.top-source.height);
  if(viewport.width-left-right<2||viewport.height-top-bottom<2)return null;
  const px=n=>Math.round(n*100)/100+'px';
  return 'inset('+[top,right,bottom,left].map(px).join(' ')+' round 14px)';
}
export const FULL_CLIP='inset(0px 0px 0px 0px round 0px)';
export function fluidPlan(source,viewport,opening,level,interrupted=null,fraction=null) {
  const clip=level==='max'?fluidClip(source,viewport):null;
  if(!clip)return null;
  const small={clipPath:clip,opacity:0.72},full={clipPath:FULL_CLIP,opacity:1};
  const start=opening?small:full,end=opening?full:small;
  const fullDuration=motionDuration(level,opening?'fluidOpen':'fluidClose');
  const duration=!opening&&interrupted&&Number.isFinite(fraction)?Math.max(60,Math.round(fullDuration*Math.min(1,Math.max(0,fraction)))):fullDuration;
  return {frames:[{...start,...(interrupted||{})},end],options:options(duration)};
}
export function fadePlan(level,kind='balanced',direction=0) {
  if(level==='off')return null;
  const duration=motionDuration(level,kind);
  const distance=level==='max'?direction*16:0;
  return {exit:[{opacity:1},{opacity:0}],enter:[{opacity:0,transform:'translateX('+distance+'px)'},{opacity:1,transform:'translateX(0px)'}],
    exitOptions:options(Math.round(duration*.36)),enterOptions:options(duration-Math.round(duration*.36))};
}
// A new navigation supersedes the current visual, not a FIFO of page changes.
// A settings/visibility/resize change settles a visual without losing the requested route.
export function createMotionController() {
  let token=0,active=null;
  const settle=()=>{const old=active;active=null;old?.cancel();};
  return {
    begin(){settle();return ++token;},
    current(id){return id===token;},
    get surface(){return active?.effect?.target??null;},
    get progress(){return active?.effect?.getComputedTiming?.().progress??null;},
    settle,
    cancel(){settle();++token;},
    async play(id,surface,frames,opts){
      if(id!==token||!opts?.duration||typeof surface?.animate!=='function')return;
      settle();
      let a;
      try {
        a=surface.animate(frames,opts);active=a;
        await a.finished;
      } catch { /* unsupported animation, cancellation or hidden surface: final state wins */ }
      finally {if(active===a){active=null;a?.cancel();}}
    },
  };
}
