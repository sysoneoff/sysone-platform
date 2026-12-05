import type { MetadataRoute } from "next";
export default function robots():MetadataRoute.Robots{return {rules:[{userAgent:"*",allow:"/",disallow:["/api/","/control-center"]}],sitemap:"https://sysone.top/sitemap.xml"};}
