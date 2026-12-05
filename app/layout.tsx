import type { Metadata, Viewport } from "next";
import "./launcher-document.css";
export const metadata: Metadata = {
  metadataBase: new URL("https://sysone.top"),
  title: {default:"SYSONE Launcher",template:"%s — SYSONE"},
  description:"SYSONE Launcher — your games and applications in one place.",
  applicationName:"SYSONE Launcher",
  icons:{icon:"/project-one/assets/brand/sysone.ico"},
};
export const viewport: Viewport={themeColor:"#050c18",colorScheme:"dark",width:"device-width",initialScale:1};
export default function RootLayout({children}:Readonly<{children:React.ReactNode}>) {
  return <html lang="uz"><body>{children}</body></html>;
}
