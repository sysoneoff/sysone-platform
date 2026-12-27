import type { Metadata, Viewport } from "next";
import "./launcher-document.css";
export const metadata: Metadata = {
  metadataBase: new URL("https://sysone.top"),
  title: {default:"SysOne Platform",template:"%s — SYSONE"},
  description:"SysOne Platform — your games and applications in one place.",
  applicationName:"SysOne Platform",
  icons:{icon:"/project-one/assets/brand/sysone.ico"},
};
export const viewport: Viewport={themeColor:"#10141c",colorScheme:"dark",width:"device-width",initialScale:1};
export default function RootLayout({children}:Readonly<{children:React.ReactNode}>) {
  return <html lang="uz"><body>{children}</body></html>;
}
