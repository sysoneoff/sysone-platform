// Device-local policy: no GPU fingerprinting, telemetry or automatic game settings.
export function initialQuality(hints={}){
 return (Number.isFinite(hints.cores)&&hints.cores>0&&hints.cores<=2)||(Number.isFinite(hints.memory)&&hints.memory>0&&hints.memory<=2)?'eco':'balanced';
}
export function frameSample(intervals){
 const valid=intervals.filter(v=>Number.isFinite(v)&&v>0&&v<1000);
 if(valid.length<24)return null;
 return {slow:valid.filter(v=>v>30).length/valid.length,mean:valid.reduce((a,b)=>a+b,0)/valid.length};
}
export function nextQuality(previous,sample,ceiling='balanced'){
 const s={...previous};
 if(!sample||!Number.isFinite(sample.slow)||!Number.isFinite(sample.mean))return {...s,bad:0,good:0};
 if(ceiling==='eco')return {quality:'eco',bad:0,good:0};
 if(sample.slow>=.25||sample.mean>=35){
  s.bad=(s.bad||0)+1;s.good=0;
  if(s.bad>=2)return {quality:'eco',bad:0,good:0};
 }else if(sample.slow<=.05&&sample.mean<=22){
  s.good=(s.good||0)+1;s.bad=0;
  if(s.good>=4)return {quality:'balanced',bad:0,good:0};
 }else{s.bad=0;s.good=0;}
 return s;
}
export function startAdaptivePerformance({prefs,apply}){
 let timer=0,raf=0,epoch=0,active=false;
 const ceiling=initialQuality({cores:navigator.hardwareConcurrency,memory:navigator.deviceMemory});
 let policy={quality:ceiling,bad:0,good:0};
 const eligible=()=>prefs().quality==='auto'&&!document.hidden&&!document.body.classList.contains('booting')&&!document.body.classList.contains('reduced')&&!matchMedia('(prefers-reduced-motion: reduce)').matches&&!document.querySelector('#productRuntime');
 function cancel(){epoch++;clearTimeout(timer);if(raf)cancelAnimationFrame(raf);timer=raf=0;}
 function schedule(){if(!eligible()||ceiling==='eco')return;timer=setTimeout(sample,12000);}
 function sample(){
  timer=0;if(!eligible())return;
  const generation=epoch,intervals=[];let first=null,last=null;
  function tick(now){
   raf=0;if(generation!==epoch||!eligible())return;
   if(first===null)first=now;
   if(last!==null)intervals.push(now-last);last=now;
   if(intervals.length>=48||now-first>=2500){
    const next=nextQuality(policy,frameSample(intervals),ceiling),changed=next.quality!==policy.quality;policy=next;
    if(changed)apply(policy.quality);
    if(generation===epoch)schedule();
   }else raf=requestAnimationFrame(tick);
  }
  raf=requestAnimationFrame(tick);
 }
 function sync(){
  const auto=prefs().quality==='auto';
  if(auto!==active){active=auto;policy={quality:ceiling,bad:0,good:0};cancel();if(auto)apply(policy.quality);}
  if(!eligible()){cancel();policy.bad=policy.good=0;return;}
  if(!timer&&!raf)schedule();
 }
 document.addEventListener('sysone:device-settings',sync);
 document.addEventListener('visibilitychange',sync);
 const motion=matchMedia('(prefers-reduced-motion: reduce)');motion.addEventListener('change',sync);
 const observer=new MutationObserver(sync);observer.observe(document.body,{attributes:true,attributeFilter:['class'],childList:true});
 sync();
 return ()=>{cancel();observer.disconnect();motion.removeEventListener('change',sync);document.removeEventListener('visibilitychange',sync);document.removeEventListener('sysone:device-settings',sync);};
}
