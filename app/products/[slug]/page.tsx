import PlatformHome from "@/components/PlatformHome";
import {notFound} from "next/navigation";
export default async function Page({params}:{params:Promise<{slug:string}>}) {
 const {slug:product}=await params;
 if(!/^[A-Za-z0-9][\w-]{0,95}$/.test(product))notFound();
 return <PlatformHome productId={product}/>;
}
