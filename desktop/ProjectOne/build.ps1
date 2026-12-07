param([string]$Output = "$PSScriptRoot/../dist", [ValidateSet("Online","Staging")][string]$Mode = "Online", [ValidatePattern("^(0|[1-9][0-9]{0,3})\.(0|[1-9][0-9]{0,3})\.(0|[1-9][0-9]{0,3})$")][string]$Version = "1.0.5", [switch]$RequireInstaller, [switch]$RequireTrust)
$ErrorActionPreference = "Stop"
$Root = (Resolve-Path "$PSScriptRoot/../..").Path
$Node = (Get-Command node -ErrorAction Stop).Source
$Dotnet = (Get-Command dotnet -ErrorAction Stop).Source
$Output = [IO.Path]::GetFullPath($Output)
if (Test-Path (Join-Path $Output "package/SysOne")) { throw "Choose a clean output directory." }
if ($RequireTrust) {
    if ($Mode -ne "Online") { throw "Release trust is for Online builds only." }
    foreach ($keyPath in @($env:SYSONE_PACKAGE_PUBLIC_KEY_FILE, $env:SYSONE_UPDATE_PUBLIC_KEY_FILE)) {
        if (!$keyPath -or !(Test-Path -LiteralPath $keyPath -PathType Leaf)) { throw "Both public trust keys are required." }
    }
    & $Node "$Root/tools/project-one/validate-public-key.mjs" $env:SYSONE_PACKAGE_PUBLIC_KEY_FILE $env:SYSONE_UPDATE_PUBLIC_KEY_FILE
    if ($LASTEXITCODE -ne 0) { throw "Independent public trust key validation failed" }
}
$Build = Join-Path $Output "build"
$Pack = Join-Path $Output "package"
& $Dotnet build "$PSScriptRoot/ProjectOne.csproj" -c Release -o $Build "-p:Version=$Version" "-p:AssemblyVersion=$Version.0" "-p:FileVersion=$Version.0" "-p:InformationalVersion=$Version"
if ($LASTEXITCODE -ne 0) { throw "Windows build failed" }
$Packages = if ($env:NUGET_PACKAGES) { $env:NUGET_PACKAGES } else { Join-Path $env:USERPROFILE ".nuget/packages" }
$env:SYSONE_BUILD_MODE = $Mode.ToLowerInvariant()
if ($Mode -eq "Staging") {
    $env:SYSONE_NODE_WINDOWS = $Node
    $env:SYSONE_NODE_LICENSE = Join-Path $Root "desktop/licenses/Node-24.22.3.txt"
    if ((& $Node --version) -ne "v24.22.3") { throw "Install Node.js 24.22.3 x64 for this staging redistributable." }
} else {
    Remove-Item Env:SYSONE_NODE_WINDOWS -ErrorAction SilentlyContinue
    Remove-Item Env:SYSONE_NODE_LICENSE -ErrorAction SilentlyContinue
}
& $Node "$Root/tools/platform/hash-shell.mjs"
if ($LASTEXITCODE -ne 0) { throw "Shell asset manifest failed" }
& $Node "$Root/tools/project-one/package-windows.mjs" $Build "$Packages/microsoft.web.webview2/1.0.4370.26" $Pack
if ($LASTEXITCODE -ne 0) { throw "Packaging failed. Use a clean output directory." }
$NSIS = $env:SYSONE_MAKENSIS
if ($NSIS) {
    if (!(Test-Path -LiteralPath $NSIS -PathType Leaf)) { throw "SYSONE_MAKENSIS does not point to an installer compiler." }
} else {
    $NSIS = (Get-Command makensis.exe -CommandType Application -ErrorAction SilentlyContinue).Source
    if (!$NSIS) {
        foreach ($baseDir in @([Environment]::GetEnvironmentVariable('ProgramFiles(x86)'), $env:ProgramFiles)) {
            if (!$baseDir) { continue }
            $candidate = Join-Path $baseDir 'NSIS\makensis.exe'
            if (Test-Path -LiteralPath $candidate -PathType Leaf) { $NSIS = $candidate; break }
        }
    }
}
if ($RequireInstaller -and !$NSIS) { throw "NSIS makensis is required. Install NSIS or set SYSONE_MAKENSIS." }
if ($NSIS) {
    # NSIS File /r requires Windows-native path separators for wildcard expansion.
    $Payload = [IO.Path]::GetFullPath((Join-Path $Pack 'SysOne'))
    $UninstallFiles = [IO.Path]::GetFullPath((Join-Path $Pack 'uninstall-files.nsh'))
    $Destination = [IO.Path]::GetFullPath((Join-Path $Output 'SysOneSetup.exe'))
    $InstallerScript = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'installer.nsi'))
    foreach ($requiredFile in @((Join-Path $Payload 'SysOne.exe'), (Join-Path $Payload 'public\project-one\assets\brand\sysone.ico'), $UninstallFiles, $InstallerScript)) {
        if (!(Test-Path -LiteralPath $requiredFile -PathType Leaf)) { throw "Installer input missing: $requiredFile" }
    }
    if (Test-Path -LiteralPath $Destination) { throw "Choose a clean installer output." }
    $installerArgs = @("/DPAYLOAD=$Payload", "/DUNINSTALL_FILES=$UninstallFiles", "/DDESTINATION=$Destination", "/DRELEASE_VERSION=$Version")
    if ($Mode -eq "Online") { $installerArgs += "/DONLINE_RELEASE" }
    & $NSIS @installerArgs $InstallerScript
    if ($LASTEXITCODE -ne 0) { throw "Installer build failed" }
    if (!(Test-Path -LiteralPath $Destination -PathType Leaf) -or (Get-Item -LiteralPath $Destination).Length -lt 1) { throw "Installer output missing or empty." }
}
