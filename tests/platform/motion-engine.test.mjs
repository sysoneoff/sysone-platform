import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {MOTION,MOTION_EASING,motionLevel,motionDuration,consoleRoutePlan,createMotionController} from '../../public/project-one/platform/motion-engine.mjs';
test('Web and native use the same v3 timing and curve contract',()=>{
 const cs=readFileSync(new URL('../../desktop/ProjectOne/Shell/MotionCurve.cs',import.meta.url),'utf8');
 for(const [key,value] of Object.entries(MOTION)){
  const name=key[0].toUpperCase()+key.slice(1);
  assert.match(cs,new RegExp('\\b'+name+'\\s*=\\s*'+value+'\\b'));
 }
 assert.equal(MOTION_EASING,'cubic-bezier(.333333,0,.666667,1)');
 assert.equal(motionLevel('quality'), 'max');
 assert.equal(motionLevel('eco'), 'performance');
 assert.equal(motionLevel('auto'), 'balanced');
 assert.equal(motionLevel('quality',true),'off');
 assert.equal(motionDuration('off','routeOpen'),0);
 assert.equal(motionDuration('performance','glass'),90);
 assert.equal(motionDuration('balanced','routeOpen'),180);
 assert.equal(motionDuration('max','routeClose'),240);
 assert.equal(consoleRoutePlan('off'),null);
 assert.equal(consoleRoutePlan('performance').exitOptions.duration+consoleRoutePlan('performance').enterOptions.duration,90);
});
test('console motion uses unscaled full-size pages, fades and directional shifts',()=>{
 const open=consoleRoutePlan('max','routeOpen'),close=consoleRoutePlan('max','routeClose');
 assert.equal(open.exitOptions.duration+open.enterOptions.duration,280);
 assert.equal(close.exitOptions.duration+close.enterOptions.duration,240);
 assert.equal(open.enter[0].transform,'translate3d(0px,12px,0)');
 assert.equal(close.enter[0].transform,'translate3d(0px,-12px,0)');
 assert.equal(consoleRoutePlan('max','routeOpen',1).enter[0].transform,'translate3d(20px,0px,0)');
 assert.equal(consoleRoutePlan('max','routeOpen',-1).enter[0].transform,'translate3d(-20px,0px,0)');
 for(const level of ['max','balanced','performance']){
  const plan=consoleRoutePlan(level,'routeOpen');
  for(const frame of [...plan.exit,...plan.enter]){
   assert.doesNotMatch(frame.transform,/scale|clip/);
   assert.equal('clipPath' in frame,false);
  }
  assert.equal(plan.exit[1].opacity,0);assert.equal(plan.enter[1].opacity,1);
 }
 assert.equal(consoleRoutePlan('performance','routeOpen',1).enter[0].transform,'translate3d(0px,0px,0)');
 assert.equal(consoleRoutePlan('off'),null);
 const native=readFileSync(new URL('../../desktop/ProjectOne/Shell/Transition.cs',import.meta.url),'utf8');
 assert.doesNotMatch(native,/RectangleClip|CreateRectangleClip|geometric/);
 assert.match(native,/Animate\(pageVisual, "Opacity", progress, destination, duration\)/);
});
function mockSurface(){
 const animations=[];
 const surface={animations,animate(frames,opts){
   let resolve,reject;
   const finished=new Promise((yes,no)=>{resolve=yes;reject=no});
   const a={frames,opts,finished,effect:{target:surface},cancelled:0,cancel(){this.cancelled++;reject(new Error('cancelled'));},finish:resolve};
   animations.push(a);return a;
 }};
 return surface;
}
test('rapid navigation cancellation, resize settle and cleanup leave no stale fill',async()=>{
 const controller=createMotionController(),surface=mockSurface(),plan=consoleRoutePlan('max');
 const a=controller.begin();
 const old=controller.play(a,surface,plan.exit,plan.exitOptions);
 assert.equal(controller.surface,surface);
 const b=controller.begin();
 await old;assert.equal(controller.current(a),false);assert.equal(surface.animations[0].cancelled,1);
 const next=controller.play(b,surface,plan.enter,plan.enterOptions);
 controller.settle();await next;assert.equal(controller.current(b),true);assert.equal(controller.surface,null);
 const done=controller.play(b,surface,plan.enter,plan.enterOptions);surface.animations.at(-1).finish();await done;
 assert.equal(controller.surface,null);assert.equal(surface.animations.at(-1).cancelled,1);
 for(let i=0;i<1000;i++){
   const token=controller.begin(),p=controller.play(token,surface,plan.enter,plan.enterOptions);
   controller.cancel();await p;assert.equal(controller.surface,null);assert.equal(controller.current(token),false);
 }
});
