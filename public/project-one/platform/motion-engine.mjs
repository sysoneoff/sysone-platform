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
// Native View Transitions interpolate the actual old tile and new window geometry.
// Do not substitute a clip of an already full-size page. Older browsers use fadePlan.
export function sharedCardPlan(source,viewport,opening,level,supported=true) {
  if(!supported||!['max','balanced'].includes(level)||!finiteRect(source)||!finiteRect(viewport))return null;
  const w=Math.min(source.left+source.width,viewport.left+viewport.width)-Math.max(source.left,viewport.left);
  const h=Math.min(source.top+source.height,viewport.top+viewport.height)-Math.max(source.top,viewport.top);
  if(w<2||h<2)return null;
  return {direction:opening?'open':'close',duration:motionDuration(level,opening?'fluidOpen':'fluidClose')};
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
