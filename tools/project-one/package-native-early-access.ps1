# Builds a manual Early Access candidate, never publishes or activates the stable feed.
# Test the exact installed bytes, legacy coexistence and selective uninstall on a disposable runner.
[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][string]$Built,
    [Parameter(Mandatory=$true)][ValidatePattern('^1\.1\.[1-9][0-9]{0,3}$')][string]$Version,
    [Parameter(Mandatory=$true)][string]$Output
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'Release candidate installation test requires a disposable hosted runner.' }
$Built = (Resolve-Path -LiteralPath $Built).Path
$Output = [IO.Path]::GetFullPath($Output)
$root = (Resolve-Path "$PSScriptRoot/../..").Path
$work = Join-Path $env:RUNNER_TEMP ("native-ea-" + [guid]::NewGuid().ToString('N'))
$payload = Join-Path $work 'payload'
$install = Join-Path $env:LOCALAPPDATA "Programs\SysOne\ProjectOne-NativeEA-$Version"
$legacy = Join-Path $env:LOCALAPPDATA 'Programs\SysOne\ProjectOne'
$legacyMenu = Join-Path ([Environment]::GetFolderPath('Programs')) 'SysOne\Project One.lnk'
foreach ($dir in $Output,$install,$legacy) {
    if (Test-Path -LiteralPath $dir) { throw "Runner target must be fresh: $dir" }
}
if (Test-Path -LiteralPath $legacyMenu) { throw 'Runner contains a previous legacy shortcut.' }
New-Item -ItemType Directory -Path $Output,$work,$payload | Out-Null
Get-ChildItem -LiteralPath $Built -Force | Copy-Item -Destination $payload -Recurse -Force
$exe = Get-Item (Join-Path $payload 'SysOne.exe')
if ($exe.VersionInfo.FileVersion -ne "$Version.0") { throw 'Stable binary version mismatch.' }
foreach ($name in 'staging.local','update-key.json','product-key.json','Uninstall.exe') {
    if (Test-Path -LiteralPath (Join-Path $payload $name)) { throw "Forbidden prepackaged payload: $name" }
}
$pins = [ordered]@{
    'product-key.json' = 'b3f12755324c5dea00982d06bbd260b8ec198a53b364d10a1fe94eebd750a015'
    'update-key.json' = 'ba3cfda96b477acaeeff7be20e5fc78e2b290639ef198c7d21752666966c8567'
}
foreach ($name in $pins.Keys) {
    $source = Join-Path "$root/release-trust" $name
    if ((Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash.ToLowerInvariant() -ne $pins[$name]) { throw 'Public trust pin mismatch.' }
    Copy-Item -LiteralPath $source -Destination (Join-Path $payload $name)
}
Copy-Item "$root/public/project-one/assets/brand/sysone.ico" (Join-Path $payload 'sysone.ico')
$files = @(Get-ChildItem -LiteralPath $payload -Recurse -Force -File)
$dirs = @(Get-ChildItem -LiteralPath $payload -Recurse -Force -Directory | Sort-Object { $_.FullName.Length } -Descending)
function Relative([string]$name) {
    $rel = $name.Substring($payload.Length + 1)
    if ($rel -match '[\r\n"$]' -or !$rel) { throw 'Unsafe NSIS payload path.' }
    return $rel
}
$inventory = @($files | ForEach-Object {
    if ($_.Attributes -band [IO.FileAttributes]::ReparsePoint -or $_.Extension -in '.pem','.pfx','.p12') { throw 'Unsafe release payload.' }
    [pscustomobject]@{path=(Relative $_.FullName); sha256=(Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash; bytes=$_.Length}
})
$uninstall = Join-Path $work 'uninstall-files.nsh'
$lines = @($inventory | ForEach-Object { 'Delete "$INSTDIR\' + $_.path + '"' })
$lines += @($dirs | ForEach-Object { 'RMDir "$INSTDIR\' + (Relative $_.FullName) + '"' })
$lines | Set-Content -LiteralPath $uninstall -Encoding utf8
$compiler = $null
$cmd = Get-Command makensis.exe -CommandType Application -ErrorAction SilentlyContinue
if ($cmd) { $compiler = $cmd.Source }
if (!$compiler) {
    foreach ($base in @(${env:ProgramFiles(x86)},$env:ProgramFiles)) {
        if ($base) {
            $candidate = Join-Path $base 'NSIS\makensis.exe'
            if (Test-Path -LiteralPath $candidate -PathType Leaf) { $compiler = $candidate; break }
        }
    }
}
if (!$compiler) { throw 'NSIS required from native QA.' }
$setup = Join-Path $Output 'SysOneSetup.exe'
& $compiler "/DEARLY_ACCESS" "/DPAYLOAD=$payload" "/DDESTINATION=$setup" "/DRELEASE_VERSION=$Version" "/DUNINSTALL_FILES=$uninstall" "$root/desktop/ProjectOne/native-qa-installer.nsi"
if ($LASTEXITCODE -ne 0 -or !(Test-Path -LiteralPath $setup)) { throw 'Native Early Access candidate build failed.' }
# A synthetic legacy install/shortcut and saves marker represent the data that must not be overwritten.
New-Item -ItemType Directory -Path $legacy -Force | Out-Null
$legacyFile = Join-Path $legacy 'SysOne.exe'
Set-Content -LiteralPath $legacyFile -Value 'legacy fixture; not executable' -Encoding ascii
New-Item -ItemType Directory -Path (Split-Path -Parent $legacyMenu) -Force | Out-Null
$shell = New-Object -ComObject WScript.Shell
$link = $shell.CreateShortcut($legacyMenu)
$link.TargetPath = $legacyFile
$link.Save()
$stateRoot = Join-Path $env:LOCALAPPDATA 'SysOne\ProjectOne\Accounts\release-fixture\Saves'
New-Item -ItemType Directory -Path $stateRoot -Force | Out-Null
$save = Join-Path $stateRoot 'save-fixture.json'
Set-Content -LiteralPath $save -Value '{"preserve":true}' -Encoding ascii
$legacyHash = (Get-FileHash -LiteralPath $legacyFile).Hash
$menuHash = (Get-FileHash -LiteralPath $legacyMenu).Hash
$saveHash = (Get-FileHash -LiteralPath $save).Hash
function Verify-Legacy {
    if ((Get-FileHash -LiteralPath $legacyFile).Hash -ne $legacyHash -or
        (Get-FileHash -LiteralPath $legacyMenu).Hash -ne $menuHash -or
        (Get-FileHash -LiteralPath $save).Hash -ne $saveHash) { throw 'Legacy installation or save was changed.' }
}
function Verify-Payload {
    foreach ($file in $inventory) {
        if ((Get-FileHash -LiteralPath (Join-Path $install $file.path) -Algorithm SHA256).Hash -ne $file.sha256) { throw "Installed payload mismatch: $($file.path)" }
    }
}
$p = Start-Process -FilePath $setup -ArgumentList '/S' -Wait -PassThru
if ($p.ExitCode -ne 0) { throw "Early Access candidate install failed: $($p.ExitCode)" }
Verify-Payload
Verify-Legacy
$eaMenu = Join-Path ([Environment]::GetFolderPath('Programs')) "SysOne Early Access\SysOne Native Early Access $Version.lnk"
if (!(Test-Path -LiteralPath $eaMenu) -or $shell.CreateShortcut($eaMenu).TargetPath -ne (Join-Path $install 'SysOne.exe')) { throw 'Early Access shortcut not isolated.' }
$duplicate = Start-Process -FilePath $setup -ArgumentList '/S' -Wait -PassThru
if ($duplicate.ExitCode -ne 2) { throw 'Duplicate Early Access version was not refused.' }
Verify-Payload
# Do not launch the production-connected binary on the CI host.
$remove = Start-Process -FilePath (Join-Path $install 'Uninstall.exe') -ArgumentList '/S' -Wait -PassThru
if ($remove.ExitCode -ne 0) { throw "Early Access uninstall failed: $($remove.ExitCode)" }
foreach ($file in $inventory) {
    if (Test-Path -LiteralPath (Join-Path $install $file.path)) { throw "Owned file retained: $($file.path)" }
}
if (Test-Path -LiteralPath $eaMenu) { throw 'Early Access shortcut retained.' }
Verify-Legacy
# Fixture cleanup only, no actual customer data on this runner.
Remove-Item -LiteralPath $legacyFile,$legacyMenu,$save
$record = [ordered]@{
    commit=$env:GITHUB_SHA; version=$Version; channel='native-early-access'; tag="launcher-v$Version"
    bytes=(Get-Item $setup).Length; sha256=(Get-FileHash -LiteralPath $setup -Algorithm SHA256).Hash.ToLowerInvariant()
    trust=$pins; payloadFiles=$inventory.Count
    install='PASS'; duplicateRefused='PASS'; selectiveUninstall='PASS'; legacyAndSavesPreserved='PASS'
    authenticode=[string](Get-AuthenticodeSignature -LiteralPath $setup).Status
    scope='Manual Early Access candidate; no stable activation, no automatic migration, no production account used in CI.'
}
$record | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $Output 'release-evidence.json') -Encoding utf8
Write-Output 'PASS native Early Access candidate install, exact bytes, version coexistence, legacy shortcut/save preservation and selective uninstall.'
