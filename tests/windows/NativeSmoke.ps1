# Run only against the unpacked native preview produced by this Windows job.
[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$Archive)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName System.Windows.Forms
$expected = ((Get-Content -LiteralPath (Join-Path (Split-Path -Parent $Archive) 'SHA256SUMS') -Raw) -split '\s+')[0]
if ($expected -notmatch '^[0-9A-Fa-f]{64}$' -or $expected -ne (Get-FileHash -LiteralPath $Archive -Algorithm SHA256).Hash) {
    throw 'Native staging ZIP digest mismatch'
}
$dir = Join-Path $env:RUNNER_TEMP ("SysOne-" + [Guid]::NewGuid().ToString("N"))
Expand-Archive -LiteralPath $Archive -DestinationPath $dir
$binary = Join-Path $dir 'SysOne.exe'
$process = Start-Process -FilePath $binary -WorkingDirectory $dir -PassThru
function Wait-SysOneControl {
    param([string]$Name, [int]$Timeout = 20, [switch]$AllowDisabled)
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
                if ($null -ne $element -and ($AllowDisabled -or $element.Current.IsEnabled)) { return $element }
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
function Open-SysOneTile {
    param([string]$Name)
    $nameCondition = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty, $Name)
    $typeCondition = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::ListItem)
    $condition = [System.Windows.Automation.AndCondition]::new($nameCondition, $typeCondition)
    $rail = Wait-SysOneControl 'Home carousel'
    $tile = $rail.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $condition)
    if ($null -eq $tile) { throw "Missing Home rail item: $Name" }
    $tile.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Select()
    $tile.SetFocus()
    Send-SysOneKey '{ENTER}'
}
function Send-SysOneKey {
    param([string]$Key)
    [System.Windows.Forms.SendKeys]::SendWait($Key)
    Start-Sleep -Milliseconds 450
}
function Assert-SysOneControlGone {
    param([string]$Name)
    $condition = [System.Windows.Automation.PropertyCondition]::new(
        [System.Windows.Automation.AutomationElement]::NameProperty, $Name)
    $root = [System.Windows.Automation.AutomationElement]::FromHandle($process.MainWindowHandle)
    if ($null -ne $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $condition)) {
        throw "$Name remained visible after keyboard Back"
    }
}
try {
    [void](Wait-SysOneControl 'Home carousel' 40)
    Assert-SysOneControlGone 'Active download'
    Invoke-SysOneButton 'Switcher'
    [void](Wait-SysOneControl 'No active product session.')
    # Do not match the native title-bar Close button by its shared name.
    Invoke-SysOneButton 'Close switcher'
    Start-Sleep -Milliseconds 450
    Assert-SysOneControlGone 'Close switcher'
    Invoke-SysOneButton 'Control Center'
    [void](Wait-SysOneControl 'Current session')
    [void](Wait-SysOneControl 'Download queue')
    [void](Wait-SysOneControl 'Sound preferences')
    [void](Wait-SysOneControl 'Catalog state')
    [void](Wait-SysOneControl 'Spaces')
    $search = Wait-SysOneControl 'Search this section'
    if ($process.MainWindowTitle -cne "SysOne $([char]0xB7) Staging") { throw 'Unexpected preview window' }
    $value = $search.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
    $value.SetValue('catalog-smoke')
    if ($value.Current.Value -cne 'catalog-smoke') { throw 'Search value was not retained' }
    $value.SetValue('')
    Send-SysOneKey '{ESC}'
    [void](Wait-SysOneControl 'Library')
    [void](Wait-SysOneControl 'Refresh')
    [void](Wait-SysOneControl 'Profile')
    [void](Wait-SysOneControl 'Control Center')
    Invoke-SysOneButton 'Downloads'
    [void](Wait-SysOneControl 'Download jobs')
    [void](Wait-SysOneControl 'Open Library to connect your account and download queue.')
    Invoke-SysOneButton 'Close downloads'
    Start-Sleep -Milliseconds 450
    Assert-SysOneControlGone 'Close downloads'
    Invoke-SysOneButton 'Gallery'
    [void](Wait-SysOneControl 'Gallery captures' 40)
    [void](Wait-SysOneControl 'Open selected media' -AllowDisabled)
    Invoke-SysOneButton 'Close gallery'
    Start-Sleep -Milliseconds 450
    Assert-SysOneControlGone 'Close gallery'
    Open-SysOneTile 'Store'
    [void](Wait-SysOneControl 'Store products')
    [void](Wait-SysOneControl 'Store access')
    [void](Wait-SysOneControl 'Store category')
    [void](Wait-SysOneControl 'Store status')
    $storeSearch = Wait-SysOneControl 'Search Store'
    $storeSearch.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).SetValue('filter-smoke')
    $storeSearch.SetFocus()
    Send-SysOneKey '{END}'
    Send-SysOneKey '{BACKSPACE}'
    if ($storeSearch.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value -ne 'filter-smok') { throw 'Backspace did not edit Store search' }
    [void](Wait-SysOneControl 'Store Back')
    Invoke-SysOneButton 'Reset Store filters'
    if ($storeSearch.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value -ne '') { throw 'Store reset failed' }
    $storeBack = Wait-SysOneControl 'Store Back'
    $storeBack.SetFocus()
    Send-SysOneKey '{ESC}'
    Assert-SysOneControlGone 'Store Back'
    Open-SysOneTile 'Store'
    $storeBack = Wait-SysOneControl 'Store Back'
    $storeBack.SetFocus()
    Send-SysOneKey '{BACKSPACE}'
    Assert-SysOneControlGone 'Store Back'
    Open-SysOneTile 'Store'
    $storeBack = Wait-SysOneControl 'Store Back'
    $storeBack.SetFocus()
    Send-SysOneKey '%{LEFT}'
    Assert-SysOneControlGone 'Store Back'
    Open-SysOneTile 'Help'
    [void](Wait-SysOneControl 'Help guides')
    $helpSearch = Wait-SysOneControl 'Search help'
    $helpSearch.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).SetValue('offline')
    Invoke-SysOneButton 'Help Back'
    Start-Sleep -Milliseconds 450
    Assert-SysOneControlGone 'Help Back'
    Open-SysOneTile 'Smart Hub'
    [void](Wait-SysOneControl 'Windows system drive')
    [void](Wait-SysOneControl 'Public catalog')
    Invoke-SysOneButton 'Smart Hub Back'
    Start-Sleep -Milliseconds 450
    Assert-SysOneControlGone 'Smart Hub Back'
    Open-SysOneTile 'Library'
    [void](Wait-SysOneControl 'Owned products')
    [void](Wait-SysOneControl 'Library installation filter')
    $librarySearch = Wait-SysOneControl 'Search Library'
    $librarySearch.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).SetValue('filter-smoke')
    Invoke-SysOneButton 'Reset filters'
    if ($librarySearch.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value -ne '') { throw 'Library reset failed' }
    $libraryBack = Wait-SysOneControl 'Library Back'
    $libraryBack.SetFocus()
    Send-SysOneKey '{ESC}'
    Assert-SysOneControlGone 'Library Back'
    [void](Wait-SysOneControl 'Home carousel')
    Invoke-SysOneButton 'Commands'
    [void](Wait-SysOneControl 'Find an action')
    Invoke-SysOneButton 'Cancel'
    Send-SysOneKey '{F11}'
    Send-SysOneKey '{F11}'
    Invoke-SysOneButton 'Control Center'
    [void](Wait-SysOneControl 'Search this section')
    Invoke-SysOneButton 'Back'
    Invoke-SysOneButton 'Settings'
    $wallpaper = Wait-SysOneControl 'Hide Home artwork'
    $wallpaperToggle = $wallpaper.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern)
    $wallpaperBefore = $wallpaperToggle.Current.ToggleState
    $wallpaperToggle.Toggle()
    [void](Wait-SysOneControl 'Compact Home tiles')
    [void](Wait-SysOneControl 'Larger Home text')
    Invoke-SysOneButton 'Settings Input'
    [void](Wait-SysOneControl 'Disable Backspace navigation')
    Invoke-SysOneButton 'Settings Storage'
    [void](Wait-SysOneControl 'Keep a public catalog copy for seven days')
    Invoke-SysOneButton 'Settings System'
    $update = Wait-SysOneControl 'Check signed updates' -AllowDisabled
    if ($update.Current.IsEnabled) { throw 'Signed update check is enabled in the staging preview' }
    [void](Wait-SysOneControl 'Signed updates are unavailable in this build.')
    Invoke-SysOneButton 'Settings Audio'
    $mute = Wait-SysOneControl 'Mute SysOne sounds'
    $toggle = $mute.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern)
    $before = $toggle.Current.ToggleState
    $toggle.Toggle()
    Invoke-SysOneButton 'Save settings'
    Start-Sleep -Milliseconds 550
    Invoke-SysOneButton 'Settings'
    $wallpaper = Wait-SysOneControl 'Hide Home artwork'
    if ($wallpaper.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern).Current.ToggleState -eq $wallpaperBefore) {
        throw 'Home artwork preference was not persisted'
    }
    Invoke-SysOneButton 'Settings Audio'
    $mute = Wait-SysOneControl 'Mute SysOne sounds'
    $toggle = $mute.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern)
    if ($toggle.Current.ToggleState -eq $before) { throw 'Native settings were not saved and reopened' }
    Invoke-SysOneButton 'Settings Back'
    Start-Sleep -Milliseconds 450
    [void](Wait-SysOneControl 'Settings')
    if (!$process.CloseMainWindow() -or !$process.WaitForExit(10000) -or $process.ExitCode -ne 0) {
        throw 'Preview did not close cleanly'
    }
    Write-Output "PASS WinUI startup, unified Home rail, Help, editable search, Command Center, Library, Store category and Back navigation, fullscreen toggle, Settings persistence and staging update gate, clean exit at $env:GITHUB_SHA"
} finally {
    if (!$process.HasExited) { $process.Kill() }
    $process.Dispose()
}
