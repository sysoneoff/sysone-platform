# Run only against the unpacked native preview produced by this Windows job.
[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$Archive)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$expected = ((Get-Content -LiteralPath (Join-Path (Split-Path -Parent $Archive) 'SHA256SUMS') -Raw) -split '\s+')[0]
if ($expected -notmatch '^[0-9A-Fa-f]{64}$' -or $expected -ne (Get-FileHash -LiteralPath $Archive -Algorithm SHA256).Hash) {
    throw 'Native staging ZIP digest mismatch'
}
$dir = Join-Path $env:RUNNER_TEMP ("SysOne-" + [Guid]::NewGuid().ToString("N"))
Expand-Archive -LiteralPath $Archive -DestinationPath $dir
$binary = Join-Path $dir 'SysOne.exe'
$process = Start-Process -FilePath $binary -WorkingDirectory $dir -PassThru
function Wait-SysOneControl {
    param([string]$Name, [int]$Timeout = 20)
    $condition = [System.Windows.Automation.PropertyCondition]::new(
        [System.Windows.Automation.AutomationElement]::NameProperty, $Name)
    $deadline = [DateTime]::UtcNow.AddSeconds($Timeout)
    do {
        $process.Refresh()
        if ($process.HasExited) { throw "Preview exited with code $($process.ExitCode) before $Name" }
        if ($process.MainWindowHandle -ne [IntPtr]::Zero) {
            try {
                $root = [System.Windows.Automation.AutomationElement]::FromHandle($process.MainWindowHandle)
                $element = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $condition)
                if ($null -ne $element -and $element.Current.IsEnabled) { return $element }
            } catch [System.Windows.Automation.ElementNotAvailableException] {
                # The initial XAML visual tree may have changed.
            }
        }
        Start-Sleep -Milliseconds 250
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "Timed out waiting for $Name"
}
function Invoke-SysOneButton {
    param([string]$Name)
    $button = Wait-SysOneControl $Name
    $button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
}
try {
    $search = Wait-SysOneControl 'Search this section' 40
    if ($process.MainWindowTitle -cne "SysOne $([char]0xB7) Staging") { throw 'Unexpected preview window' }
    $value = $search.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
    $value.SetValue('catalog-smoke')
    if ($value.Current.Value -cne 'catalog-smoke') { throw 'Search value was not retained' }
    $value.SetValue('')
    [void](Wait-SysOneControl 'Library')
    [void](Wait-SysOneControl 'Refresh')
    [void](Wait-SysOneControl 'Profile')
    [void](Wait-SysOneControl 'Control Center')
    Invoke-SysOneButton 'Open Store'
    [void](Wait-SysOneControl 'Store products')
    Invoke-SysOneButton 'Store Back'
    Start-Sleep -Milliseconds 450
    [void](Wait-SysOneControl 'Search this section')
    Invoke-SysOneButton 'Commands'
    [void](Wait-SysOneControl 'Find an action')
    Invoke-SysOneButton 'Cancel'
    $sections = Wait-SysOneControl 'Catalog section'
    $sections.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern).Expand()
    $store = Wait-SysOneControl 'Store'
    $store.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Select()
    [void](Wait-SysOneControl 'Store access')
    $combo = $sections.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern)
    if ($combo.Current.ExpandCollapseState -eq [System.Windows.Automation.ExpandCollapseState]::Expanded) { $combo.Collapse() }
    Invoke-SysOneButton 'Control Center'
    [void](Wait-SysOneControl 'Power')
    Invoke-SysOneButton 'Back'
    Invoke-SysOneButton 'Settings'
    [void](Wait-SysOneControl 'Keep a public catalog copy for seven days')
    [void](Wait-SysOneControl 'Mute SysOne sounds')
    Invoke-SysOneButton 'Cancel'
    [void](Wait-SysOneControl 'Settings')
    if (!$process.CloseMainWindow() -or !$process.WaitForExit(10000) -or $process.ExitCode -ne 0) {
        throw 'Preview did not close cleanly'
    }
    Write-Output "PASS WinUI startup, editable search, Command Center, Library and Refresh controls, Store navigation, Settings open/cancel, clean exit at $env:GITHUB_SHA"
} finally {
    if (!$process.HasExited) { $process.Kill() }
    $process.Dispose()
}
