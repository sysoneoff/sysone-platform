"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
type Health={ok?:boolean;database?:string;bindings?:{kv?:boolean;assets?:boolean;downloads?:boolean};timestamp?:string};
export default function StatusPage(){
 const [state,setState]=useState<Health|null>(null),[failed,setFailed]=useState(false),[attempt,setAttempt]=useState(0);
 useEffect(()=>{let active=true;const c=new AbortController();setState(null);setFailed(false);const timer=setTimeout(()=>{c.abort();if(active)setFailed(true)},12000);fetch("/api/health",{cache:"no-store",signal:c.signal}).then(async r=>{if(!r.ok)throw Error("health");return r.json()}).then(v=>{if(active)setState(v)}).catch(()=>{if(active)setFailed(true)}).finally(()=>clearTimeout(timer));return()=>{active=false;clearTimeout(timer);c.abort()}},[attempt]);
 return <main className="legalPage"><Link href="/">← SysOne</Link><p className="eyebrow">SYSONE / SERVICE STATUS</p><h1>Xizmat holati</h1><p role="status">{failed?"Server holatini tasdiqlab bo‘lmadi.":state?state.ok?"Asosiy xizmat javob bermoqda.":"Asosiy xizmatda muammo mavjud.":"Tekshirilmoqda…"}</p>{state&&<ul><li>Ma’lumotlar bazasi: {state.database==="connected"?"Ulangan":"Tasdiqlanmagan"}</li><li>Konfiguratsiya: {state.bindings?.kv?"Ulangan":"Tasdiqlanmagan"}</li><li>Fayl xotirasi: {state.bindings?.assets?"Ulangan":"Tasdiqlanmagan"}</li><li>Yuklamalar xotirasi: {state.bindings?.downloads?"Ulangan":"Tasdiqlanmagan"}</li></ul>}<button className="documentBack" onClick={()=>setAttempt(a=>a+1)}>Qayta tekshirish</button> <Link href="/support">Yordam olish</Link></main>
}
