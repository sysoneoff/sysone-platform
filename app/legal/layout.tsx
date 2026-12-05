export default function LegalLayout({children}:Readonly<{children:React.ReactNode}>) {
 return <><header className="documentHeader"><a className="documentBrand" href="/project-one/platform/"><img src="/project-one/assets/brand/white.svg" alt=""/>SYSONE</a><a className="documentBack" href="/project-one/platform/">Launcher ↗</a></header><main>{children}</main></>;
}
