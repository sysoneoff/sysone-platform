# Read-only sampling of one explicitly selected SysOne process. No upload.
[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][ValidateRange(1,2147483647)][int]$ProcessId,
    [Parameter(Mandatory=$true)][ValidatePattern('^[0-9a-fA-F]{7,40}$')][string]$Commit,
    [Parameter(Mandatory=$true)][ValidateSet('baseline','native')][string]$Build,
    [Parameter(Mandatory=$true)][ValidateSet('idle','navigation','download','game','soak')][string]$Workload,
    [ValidateRange(10,28800)][int]$Seconds = 60,
    [ValidateRange(1,60)][int]$Interval = 1,
    [string]$OutputDirectory = (Get-Location).Path
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
if ($Interval -gt $Seconds) { throw 'Sampling interval exceeds duration.' }
$process = Get-Process -Id $ProcessId
if ($process.ProcessName -ne 'SysOne') { throw 'Select the SysOne.exe process.' }
$start = $process.StartTime.ToUniversalTime()
$path = $process.MainModule.FileName
$hash = (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash
$machine = Get-CimInstance -ClassName Win32_ComputerSystem
$logical = [int]$machine.NumberOfLogicalProcessors
if ($logical -lt 1) { throw 'Logical processor count unavailable.' }
$os = Get-CimInstance -ClassName Win32_OperatingSystem
$stamp = [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssfffZ')
$folder = Join-Path $OutputDirectory "SysOne-$Build-$Workload-$stamp"
New-Item -ItemType Directory -Path $folder -ErrorAction Stop | Out-Null
$metadata = [ordered]@{
    declaredCommit = $Commit
    build = $Build
    workload = $Workload
    exeSha256 = $hash
    fileVersion = [Diagnostics.FileVersionInfo]::GetVersionInfo($path).FileVersion
    signatureStatus = [string](Get-AuthenticodeSignature -LiteralPath $path).Status
    os = $os.Caption
    osBuild = $os.BuildNumber
    cpu = @(Get-CimInstance -ClassName Win32_Processor | Select-Object -ExpandProperty Name)
    logicalProcessors = $logical
    ramBytes = $machine.TotalPhysicalMemory
    graphics = @(Get-CimInstance -ClassName Win32_VideoController | Select-Object Name,DriverVersion,CurrentHorizontalResolution,CurrentVerticalResolution,CurrentRefreshRate)
    requestedSeconds = $Seconds
    intervalSeconds = $Interval
    startedUtc = [DateTime]::UtcNow.ToString('o')
    scope = 'One process. CPU is machine-normalized. Private bytes and total working set are distinct.'
}
$metadata | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $folder 'device.json') -Encoding UTF8
$csv = Join-Path $folder 'samples.csv'
$process.Refresh()
$previousCpu = $process.TotalProcessorTime.TotalSeconds
$timer = [Diagnostics.Stopwatch]::StartNew()
$previousTime = 0.0
while ($previousTime -lt $Seconds) {
    $delay = [Math]::Min([double]$Interval, $Seconds - $previousTime)
    Start-Sleep -Milliseconds ([int][Math]::Ceiling($delay * 1000))
    $process.Refresh()
    if ($process.HasExited -or $process.StartTime.ToUniversalTime() -ne $start) {
        throw "Sampling interrupted. Partial results retained in $folder"
    }
    $cpu = $process.TotalProcessorTime.TotalSeconds
    $elapsed = $timer.Elapsed.TotalSeconds
    $percent = 100 * ($cpu - $previousCpu) / (($elapsed - $previousTime) * $logical)
    [pscustomobject]@{
        utc = [DateTime]::UtcNow.ToString('o')
        elapsedSeconds = [Math]::Round($elapsed,3)
        cpuPercent = [Math]::Round($percent,3)
        workingSetBytes = $process.WorkingSet64
        privateBytes = $process.PrivateMemorySize64
        handles = $process.HandleCount
        threads = $process.Threads.Count
    } | Export-Csv -LiteralPath $csv -NoTypeInformation -Append -Encoding UTF8
    $previousTime = $elapsed
    $previousCpu = $cpu
}
Write-Output "Samples saved under $folder"
