// Project One Console Motion contract. Keep native MotionCurve.cs in sync.
// One compositor-friendly curve, finite geometry and no persistent animation fill.
export const MOTION_EASING = 'cubic-bezier(.333333,0,.666667,1)';
export const MOTION = Object.freeze({
  routeOpen:280, routeClose:240, balanced:180, performance:90,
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
  if(kind==='routeOpen'||kind==='routeClose')return level==='max'?MOTION[kind]:MOTION.balanced;
  return MOTION[kind]??MOTION.balanced;
}
const options=duration=>({duration,easing:MOTION_EASING,fill:'both'});
// Console routes are full-size surfaces throughout. The wallpaper remains
// behind the outgoing/incoming screens; no tile-to-window morph or clipping.
export function consoleRoutePlan(level,kind='routeOpen',direction=0) {
  if(level==='off')return null;
  const duration=motionDuration(level,kind);
  const x=level==='performance'?0:direction*(level==='max'?(kind==='balanced'?16:20):10);
  const y=level==='performance'||direction?0:(level==='max'?12:6)*(kind==='routeClose'?-1:1);
  const shift=(dx,dy)=>'translate3d('+dx+'px,'+dy+'px,0)';
  const exitDuration=Math.round(duration*.4);
  return {
    duration,kind,direction,distance:x,
    exit:[{opacity:1,transform:shift(0,0)},{opacity:0,transform:shift(-x,-y/2)}],
    enter:[{opacity:0,transform:shift(x,y)},{opacity:1,transform:shift(0,0)}],
    exitOptions:options(exitDuration),enterOptions:options(duration-exitDuration)
  };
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
