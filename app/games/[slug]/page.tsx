import {redirect,notFound} from "next/navigation";
export default async function Page({params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 if(!/^[A-Za-z0-9][\w-]{0,95}$/.test(slug))notFound();
 redirect('/products/'+encodeURIComponent(slug));
}
