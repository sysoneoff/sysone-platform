# V8A — Windows release gate (1.0.4)

GitHub Actions Windows release QA runs on the integration branch when native/build/QA files change or on manual dispatch if available. No secrets are injected, no production deployment, no GitHub Release creation. Run is bounded to 25 minutes and superseded jobs cancel. Public repository standard hosted runner is used.

Checks: npm CI, shell integrity, platform tests, TypeScript, native physical package and encryption/HTTP mock suite, net48 Launcher compilation, staging NSIS installer, existing WebView2 runtime fixtures, isolated staging install/start/uninstall, online QA package (no staging Node or tools), version and installer SHA-256. QA artifact retention 7 days. QA installer without release public keys is NOT the distributable build. GitHub-hosted Windows Server is not evidence of Windows 10/11 physical client compatibility.

Final trusted build on Windows with the existing public package/update RSA key JSON files configured in SYSONE_PACKAGE_PUBLIC_KEY_FILE and SYSONE_UPDATE_PUBLIC_KEY_FILE:
```powershell
./desktop/ProjectOne/build.ps1 -Mode Online -Version 1.0.4 -RequireInstaller -RequireTrust -Output desktop/release-1.0.4
```
Use a clean output folder, Node 24 and .NET SDK plus NSIS. No private key is required for compilation. The public keys must match deployed trust policy; the validator checks format and RSA size, not deployed fingerprints. Installer is not Authenticode-signed; existing signed update manifest pipeline remains separate. No automatic promotion. Require passing QA and real Windows 10/11 install, upgrade, uninstall, login, update and native publisher acceptance before publication. Real game tests and live payments deferred; do not enable encrypted distribution yet.

## Runner prerequisite correction
The Windows QA runner may lack NSIS. Discover the actual compiler in PATH and both Program Files folders, otherwise install the pinned Chocolatey NSIS 3.12.0 package on the ephemeral runner (normal package checksum validation remains enabled). Check `/VERSION`, export the compiler path for both builds, and fail explicitly if unavailable. Local Windows builds also discover both standard folders or accept an explicit SYSONE_MAKENSIS path. No change to production or installer payload permissions. A successful compilation alone is not a release approval.

## Windows installer input paths
NSIS 3.12 was successfully provisioned but File /r failed to expand a mixed-separator path despite 125 prepared files. Normalize all compiler paths through Join-Path and GetFullPath and use native backslashes in icon and File directives. Verify required inputs and nonempty installer output; no /nonfatal bypass. Native tests passed 20/20, platform tests 153/153 and net48 compilation had zero errors on the previous run. Full installer and WebView2 tests remain mandatory.
