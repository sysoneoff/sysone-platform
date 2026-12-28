'use client';
import {useEffect,useRef} from 'react';
import styles from './PlatformHome.module.css';
export default function AuraDiamond({motion=true}:{motion?:boolean}){
 const canvas=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{
  const c=new AbortController();let dispose:undefined|(()=>void);
  if(motion&&canvas.current){
   const element=canvas.current;
   const start=()=>{if(c.signal.aborted)return;const renderer=(window as Window & {sysoneMountDiamond?: (canvas:HTMLCanvasElement,opts:{signal:AbortSignal})=>Promise<()=>void>}).sysoneMountDiamond;renderer?.(element,{signal:c.signal}).then(d=>{if(c.signal.aborted)d();else dispose=d;}).catch(()=>{});};
   const existing=document.querySelector<HTMLScriptElement>('script[data-aura-renderer]');
   if(existing){start();existing.addEventListener('load',start,{once:true,signal:c.signal});}
   else{const script=document.createElement('script');script.type='module';script.src='/project-one/assets/brand/aura-diamond.mjs';script.dataset.auraRenderer='true';script.addEventListener('load',start,{once:true,signal:c.signal});document.head.append(script);}

  }
  return()=>{c.abort();dispose?.();};
 },[motion]);
 return <div className={styles.diamond} data-aura-diamond aria-hidden="true"><div className={styles.orbit}/><div className={styles.orbit2}/><img src="/project-one/assets/brand/aura-diamond.webp" alt="" width="800" height="800" fetchPriority="high"/><canvas ref={canvas} data-ready="false"/><span className={styles.reflection}/></div>;
}
