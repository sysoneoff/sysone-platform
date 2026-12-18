# Only on an ephemeral hosted Windows runner. No keys, stable installer or production feed.
[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][string]$Archive,
    [Parameter(Mandatory=$true)][ValidatePattern('^1\.1\.[1-9][0-9]{0,3}$')][string]$Version,
    [Parameter(Mandatory=$true)][string]$Output
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'Native QA install smoke is restricted to the hosted runner.' }
$Archive = (Resolve-Path -LiteralPath $Archive).Path
$Output = [IO.Path]::GetFullPath($Output)
if (Test-Path -LiteralPath $Output) { throw 'Native QA output must be new.' }
$expected = ((Get-Content (Join-Path (Split-Path -Parent $Archive) 'SHA256SUMS') -Raw) -split '\s+')[0]
if ($expected -notmatch '^[0-9A-Fa-f]{64}$' -or (Get-FileHash $Archive -Algorithm SHA256).Hash -ne $expected) { throw 'Native preview archive digest mismatch.' }
function Find-NSIS {
    $cmd = Get-Command makensis.exe -CommandType Application -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    foreach ($base in @(${env:ProgramFiles(x86)}, $env:ProgramFiles)) {
        if ($base) {
            $candidate = Join-Path $base 'NSIS\makensis.exe'
            if (Test-Path -LiteralPath $candidate -PathType Leaf) { return $candidate }
        }
    }
}
$compiler = Find-NSIS
if (!$compiler) {
    choco install nsis --version=3.12.0 --yes --no-progress --source=https://community.chocolatey.org/api/v2/
    if ($LASTEXITCODE -notin @(0,1641,3010)) { throw 'Cannot provision NSIS.' }
    $compiler = Find-NSIS
}
if (!$compiler) { throw 'NSIS unavailable.' }
$root = (Resolve-Path "$PSScriptRoot/../..").Path
$work = Join-Path $env:RUNNER_TEMP ("native-qa-" + [guid]::NewGuid().ToString('N'))
$payload = Join-Path $work 'payload'
$install = Join-Path $env:LOCALAPPDATA "Programs\SysOne\ProjectOne-NativeQA-$Version"
if (Test-Path -LiteralPath $install) { throw 'Native QA install target must not exist.' }
New-Item -ItemType Directory -Path $Output,$work | Out-Null
Expand-Archive -LiteralPath $Archive -DestinationPath $payload
$exe = Get-Item (Join-Path $payload 'SysOne.exe')
if ($exe.VersionInfo.FileVersion -ne "$Version.0") { throw 'Native executable version mismatch.' }
foreach ($name in 'update-key.json','product-key.json','Uninstall.exe') {
    if (Test-Path -LiteralPath (Join-Path $payload $name)) { throw "Forbidden staging payload: $name" }
}
Set-Content -LiteralPath (Join-Path $payload 'staging.local') -Value 'Unsigned native QA only. Stable updates disabled.' -Encoding ascii
Copy-Item "$root/public/project-one/assets/brand/sysone.ico" (Join-Path $payload 'sysone.ico')
$files = @(Get-ChildItem -LiteralPath $payload -Recurse -Force -File)
$dirs = @(Get-ChildItem -LiteralPath $payload -Recurse -Force -Directory | Sort-Object { $_.FullName.Length } -Descending)
function Relative([string]$name) {
    $rel = $name.Substring($payload.Length+1)
    if ($rel -match '[\r\n"$]' -or !$rel) { throw 'Unsafe NSIS payload path.' }
    return $rel
}
$inventory = @($files | ForEach-Object {
    if ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Redirected native payload.' }
    [pscustomobject]@{path=(Relative $_.FullName); sha256=(Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash; bytes=$_.Length}
})
$uninstall = Join-Path $work 'uninstall-files.nsh'
$lines = @($inventory | ForEach-Object { 'Delete "$INSTDIR\' + $_.path + '"' })
$lines += @($dirs | ForEach-Object { 'RMDir "$INSTDIR\' + (Relative $_.FullName) + '"' })
$lines | Set-Content -LiteralPath $uninstall -Encoding utf8
$setup = Join-Path $Output 'SysOneNativeQASetup.exe'
& $compiler "/DPAYLOAD=$payload" "/DDESTINATION=$setup" "/DRELEASE_VERSION=$Version" "/DUNINSTALL_FILES=$uninstall" "$root/desktop/ProjectOne/native-qa-installer.nsi"
if ($LASTEXITCODE -ne 0 -or !(Test-Path -LiteralPath $setup)) { throw 'Native QA installer build failed.' }
function Verify-Payload {
    foreach ($file in $inventory) {
        $path = Join-Path $install $file.path
        if (!(Test-Path -LiteralPath $path -PathType Leaf) -or (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -ne $file.sha256) { throw "Installed payload mismatch: $($file.path)" }
    }
}
$p = Start-Process -FilePath $setup -ArgumentList '/S' -Wait -PassThru
if ($p.ExitCode -ne 0) { throw "Native QA setup failed: $($p.ExitCode)" }
Verify-Payload
$duplicate = Start-Process -FilePath $setup -ArgumentList '/S' -Wait -PassThru
if ($duplicate.ExitCode -ne 2) { throw 'Native QA unexpectedly allowed in-place replacement.' }
Verify-Payload
# Real installed process, not the unpacked preview.
$app = Start-Process -FilePath (Join-Path $install 'SysOne.exe') -WorkingDirectory $install -PassThru
try {
    $deadline = (Get-Date).AddSeconds(45)
    do { Start-Sleep -Milliseconds 250; $app.Refresh(); if ($app.HasExited) { throw 'Installed native launcher exited.' } }
    until ($app.MainWindowTitle -ceq "SysOne $([char]0xB7) Staging" -or (Get-Date) -gt $deadline)
    if ($app.MainWindowTitle -cne "SysOne $([char]0xB7) Staging") { throw 'Installed native window unavailable.' }
    if (!$app.CloseMainWindow() -or !$app.WaitForExit(15000) -or $app.ExitCode -ne 0) { throw 'Installed native launcher did not close cleanly.' }
} finally {
    if (!$app.HasExited) { $app.Kill(); $app.WaitForExit() }
    $app.Dispose()
}
$unknownFile = Join-Path $install 'qa-unmanaged-file.txt'
Set-Content -LiteralPath $unknownFile -Value 'preserve-me'
$stateRoot = Join-Path $env:LOCALAPPDATA 'SysOne\ProjectOne'
New-Item -ItemType Directory -Force -Path $stateRoot | Out-Null
$state = Join-Path $stateRoot ("native-qa-preserve-" + [guid]::NewGuid().ToString('N') + '.txt')
Set-Content -LiteralPath $state -Value 'preserve-me'
$remove = Start-Process -FilePath (Join-Path $install 'Uninstall.exe') -ArgumentList '/S' -Wait -PassThru
if ($remove.ExitCode -ne 0) { throw "Native QA uninstall failed: $($remove.ExitCode)" }
foreach ($file in $inventory) {
    if (Test-Path -LiteralPath (Join-Path $install $file.path)) { throw "Native QA uninstall retained owned file: $($file.path)" }
}
if (!(Test-Path -LiteralPath $unknownFile) -or !(Test-Path -LiteralPath $state)) { throw 'Uninstall removed unmanaged state.' }
Remove-Item -LiteralPath $unknownFile,$state
if (Test-Path -LiteralPath $install) {
    if (@(Get-ChildItem -LiteralPath $install -Force).Count -ne 0) { throw "Unexpected remaining QA files." }
    Remove-Item -LiteralPath $install
}
$record = [ordered]@{commit=$env:GITHUB_SHA;version=$Version;previewSha256=$expected.ToLowerInvariant();installerSha256=(Get-FileHash $setup).Hash.ToLowerInvariant();installerBytes=(Get-Item $setup).Length;payloadFiles=$inventory.Count;cleanInstall='PASS';duplicateRefused='PASS';installedStartAndClose='PASS';uninstallPreservesState='PASS';scope='Unsigned isolated native QA only. No production migration, signature or stable updater activation.'}
$record | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $Output 'native-installer-evidence.json') -Encoding utf8
Write-Output 'PASS isolated native QA installer: file digests, duplicate refusal, installed startup and clean exit, owned-file uninstall and preserved state.'
