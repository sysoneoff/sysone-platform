import {cueNames} from '../model.mjs';
import {state} from './ui.mjs';import {asset} from './design.mjs';
const notes=[330,510,250,440,270,630,150,710,560,660,370,720,530,810,450,620,200,180,415,480];let ctx,last=0;
export function cue(name){
 if(state.pref.mute||localStorage.getItem('so-mute')==='1'||!navigator.userActivation?.hasBeenActive)return;
 const index=cueNames.indexOf(name);if(index<0||performance.now()-last<60)return;last=performance.now();
 const url=asset(state.edition?.experience?.sounds?.[name]);if(url){const a=new Audio(url);a.volume=.22;a.play().catch(()=>{});return;}
 try{ctx??=new AudioContext();if(ctx.state==='suspended')ctx.resume().catch(()=>{});const oscillator=ctx.createOscillator(),gain=ctx.createGain(),at=ctx.currentTime;oscillator.frequency.setValueAtTime(notes[index],at);oscillator.frequency.exponentialRampToValueAtTime(notes[index]*(name==='back'?.79:1.13),at+.065);gain.gain.setValueAtTime(.0001,at);gain.gain.exponentialRampToValueAtTime(.032,at+.008);gain.gain.exponentialRampToValueAtTime(.0001,at+.086);oscillator.connect(gain);gain.connect(ctx.destination);oscillator.start(at);oscillator.stop(at+.09);}catch{}
}
