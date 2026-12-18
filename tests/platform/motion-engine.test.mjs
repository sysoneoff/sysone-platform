import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {MOTION,MOTION_EASING,motionLevel,motionDuration,fluidClip,fluidPlan,fadePlan,createMotionController,FULL_CLIP} from '../../public/project-one/platform/motion-engine.mjs';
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
 assert.equal(motionDuration('off','fluidOpen'),0);
 assert.equal(motionDuration('performance','glass'),90);
 assert.equal(motionDuration('balanced','fluidOpen'),180);
 assert.equal(motionDuration('max','fluidClose'),360);
 assert.equal(fadePlan('off'),null);
 assert.equal(fadePlan('performance').exitOptions.duration+fadePlan('performance').enterOptions.duration,90);
});
const viewport={left:10,top:20,width:1000,height:700};
const source={left:60,top:500,width:140,height:180};
test('fluid expand uses actual source rect, exact reverse and clipping for off-screen geometry',()=>{
 assert.equal(fluidClip(source,viewport),'inset(480px 810px 40px 50px round 14px)');
 const open=fluidPlan(source,viewport,true,'max'),close=fluidPlan(source,viewport,false,'max');
 assert.equal(open.options.duration,420);
 assert.equal(close.options.duration,360);
 assert.deepEqual(open.frames,close.frames.slice().reverse());
 assert.equal(open.frames[1].clipPath,FULL_CLIP);
 assert.equal(fluidPlan(source,viewport,true,'balanced'),null);
 assert.equal(fluidClip({...source,left:-1000},viewport),null);
 assert.equal(fluidClip({...source,width:0},viewport),null);
 assert.equal(fluidClip({...source,height:NaN},viewport),null);
 assert.equal(fluidClip({...source,left:0},viewport),'inset(480px 870px 40px 0px round 14px)');
 const frame={clipPath:'inset(200px 300px 20px 20px round 7px)',opacity:.9};
 assert.deepEqual(fluidPlan(source,viewport,false,'max',frame).frames[0],frame);
 assert.equal(fluidPlan(source,viewport,false,'max',frame,.5).options.duration,180);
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
 const controller=createMotionController(),surface=mockSurface(),plan=fadePlan('max');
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
