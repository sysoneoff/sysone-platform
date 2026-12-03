param([string]$Output = "$PSScriptRoot/../dist")
$ErrorActionPreference = "Stop"
$Root = (Resolve-Path "$PSScriptRoot/../..").Path
$Node = (Get-Command node -ErrorAction Stop).Source
$Dotnet = (Get-Command dotnet -ErrorAction Stop).Source
$Output = [IO.Path]::GetFullPath($Output)
$Build = Join-Path $Output "build"
$Pack = Join-Path $Output "package"
& $Dotnet build "$PSScriptRoot/ProjectOne.csproj" -c Release -o $Build
if ($LASTEXITCODE -ne 0) { throw "Windows build failed" }
$Packages = if ($env:NUGET_PACKAGES) { $env:NUGET_PACKAGES } else { Join-Path $env:USERPROFILE ".nuget/packages" }
$env:SYSONE_NODE_WINDOWS = $Node
$env:SYSONE_NODE_LICENSE = Join-Path $Root "desktop/licenses/Node-24.22.3.txt"
if ((& $Node --version) -ne "v24.22.3") { throw "Install Node.js 24.22.3 x64 for this staging redistributable." }
& $Node "$Root/tools/project-one/package-windows.mjs" $Build "$Packages/microsoft.web.webview2/1.0.4370.26" $Pack
if ($LASTEXITCODE -ne 0) { throw "Packaging failed. Use a clean output directory." }
$NSIS = (Get-Command makensis -ErrorAction SilentlyContinue).Source
if ($NSIS) {
    & $NSIS "/DPAYLOAD=$Pack/SysOne" "/DUNINSTALL_FILES=$Pack/uninstall-files.nsh" "/DDESTINATION=$Output/SysOneSetup.exe" "$PSScriptRoot/installer.nsi"
    if ($LASTEXITCODE -ne 0) { throw "Installer build failed" }
}
