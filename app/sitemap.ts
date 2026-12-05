import type { MetadataRoute } from "next";
export default function sitemap():MetadataRoute.Sitemap{return ["/","/legal/privacy","/legal/terms"].map(path=>({url:"https://sysone.top"+path}));}
