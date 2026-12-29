# Run only against the unpacked native preview produced by this Windows job.
[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][string]$Archive,
    [ValidateRange(0,100)][int]$StressCycles = 0,
    [string]$EvidenceDirectory
)
if ($StressCycles -gt 0 -and !$EvidenceDirectory) { throw 'Stress cycles require an evidence directory.' }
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
    param([string]$Name, [int]$Timeout = 20, [switch]$AllowDisabled, [int]$PollMs = 250)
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
        Start-Sleep -Milliseconds $PollMs
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "Timed out waiting for $Name"
}
function Invoke-SysOneButton {
    param([string]$Name)
    $dockNames = @('Browse Store','Your Library','Home','Profile','Settings','Help and support','Refresh','Power','Downloads','Gallery','Achievements','Switcher','Toggle fullscreen','Commands','Control Center')
    if ($Name -in $dockNames) {
        $root = [System.Windows.Automation.AutomationElement]::FromHandle($process.MainWindowHandle)
        $dockCondition = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty,'Show workspace navigation')
        $toggle = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants,$dockCondition)
        if ($null -ne $toggle) { $toggle.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke() }
    }
    $button = Wait-SysOneControl $Name
    $button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
}
function Open-SysOneTile {
    param([string]$Name, [switch]$Immediate)
    $nameCondition = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty, $Name)
    $typeCondition = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::ListItem)
    $condition = [System.Windows.Automation.AndCondition]::new($nameCondition, $typeCondition)
    $rail = Wait-SysOneControl 'Home carousel'
    $tile = $rail.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $condition)
    if ($null -eq $tile) { throw "Missing Home rail item: $Name" }
    $tile.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Select()
    $tile.SetFocus()
    if ($Immediate) { [System.Windows.Forms.SendKeys]::SendWait('{ENTER}') }
    else { Send-SysOneKey '{ENTER}' }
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
function Wait-SysOneControlGone {
    param([string]$Name)
    $condition = [System.Windows.Automation.PropertyCondition]::new(
        [System.Windows.Automation.AutomationElement]::NameProperty, $Name)
    $deadline = [DateTime]::UtcNow.AddSeconds(15)
    do {
        $process.Refresh()
        if ($process.HasExited) { throw "Preview exited before $Name closed" }
        try {
            $root = [System.Windows.Automation.AutomationElement]::FromHandle($process.MainWindowHandle)
            if ($null -eq $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $condition)) { return }
        } catch [System.Windows.Automation.ElementNotAvailableException] {}
        Start-Sleep -Milliseconds 50
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "Timed out waiting for $Name to close"
}
function Assert-SysOneRailSelection {
    param([string]$Name)
    $rail = Wait-SysOneControl 'Home carousel'
    $nameCondition = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty, $Name)
    $typeCondition = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::ListItem)
    $condition = [System.Windows.Automation.AndCondition]::new($nameCondition, $typeCondition)
    $deadline = [DateTime]::UtcNow.AddSeconds(5)
    do {
        $tile = $rail.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $condition)
        if ($null -ne $tile -and $tile.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Current.IsSelected) { return }
        Start-Sleep -Milliseconds 50
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "Source tile selection was not restored: $Name"
}
function Invoke-SysOneNavigationStress {
    # Only the existing guest shell and public catalog are exercised. No account credentials.
    # UIA wall clock observations are not compositor FPS or input-presentation latency.
    Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class SysOneQaWindow {
    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll", SetLastError=true)]
    public static extern bool GetWindowRect(IntPtr window, out RECT rect);
    [DllImport("user32.dll", SetLastError=true)]
    public static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int w, int h, uint flags);
}
"@
    [void](New-Item -ItemType Directory -Force -Path $EvidenceDirectory)
    $path = Join-Path $EvidenceDirectory 'navigation-stress.json'
    $samples = New-Object 'System.Collections.Generic.List[object]'
    $process.Refresh()
    $hwnd = $process.MainWindowHandle
    $original = New-Object SysOneQaWindow+RECT
    if (![SysOneQaWindow]::GetWindowRect($hwnd, [ref]$original)) { throw 'Cannot read preview window bounds' }
    $originalWidth = $original.Right - $original.Left
    $originalHeight = $original.Bottom - $original.Top
    $targetWidth = if ($originalWidth -gt 920) { 840 } else { 1040 }
    $targetHeight = if ($originalHeight -gt 650) { 600 } else { 700 }
    $result = 'FAIL'
    try {
        for ($i = 0; $i -lt $StressCycles; $i++) {
            $tileName = @('Store','Help','Library')[$i % 3]
            $backName = "$tileName Back"
            $kind = if ($i % 4 -eq 0) { 'resize-during-route' } elseif ($i % 4 -eq 1) { 'settled-route' } else { 'early-back' }
            $timer = [Diagnostics.Stopwatch]::StartNew()
            Open-SysOneTile $tileName -Immediate
            $backButton = Wait-SysOneControl $backName -PollMs 25
            $openObserved = $timer.ElapsedMilliseconds
            $observedWidth = $null
            $observedHeight = $null
            if ($kind -eq 'resize-during-route') {
                if (![SysOneQaWindow]::SetWindowPos($hwnd, [IntPtr]::Zero, 0, 0, $targetWidth, $targetHeight, 0x16)) { throw 'Native resize request failed' }
                Start-Sleep -Milliseconds 120
                $rect = New-Object SysOneQaWindow+RECT
                if (![SysOneQaWindow]::GetWindowRect($hwnd, [ref]$rect)) { throw 'Cannot verify native resized bounds' }
                $observedWidth = $rect.Right - $rect.Left
                $observedHeight = $rect.Bottom - $rect.Top
                if ($observedWidth -eq $originalWidth -and $observedHeight -eq $originalHeight) { throw 'Preview window did not resize' }
                $backButton = Wait-SysOneControl $backName -PollMs 25
            } elseif ($kind -eq 'settled-route') { Start-Sleep -Milliseconds 500 }
            $backRequested = $timer.ElapsedMilliseconds
            $backButton.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
            Wait-SysOneControlGone $backName
            Assert-SysOneRailSelection $tileName
            if ($kind -eq 'resize-during-route') {
                if (![SysOneQaWindow]::SetWindowPos($hwnd, [IntPtr]::Zero, 0, 0, $originalWidth, $originalHeight, 0x16)) { throw 'Cannot restore preview window bounds' }
                Start-Sleep -Milliseconds 150
            }
            $process.Refresh()
            if ($process.HasExited -or !$process.Responding) { throw 'Preview is not responsive after navigation' }
            $samples.Add([pscustomobject]@{
                cycle=($i+1); route=$tileName; scenario=$kind; openObservedMs=$openObserved
                backRequestedMs=$backRequested; resizedWidth=$observedWidth; resizedHeight=$observedHeight
                roundTripObservedMs=$timer.ElapsedMilliseconds; privateBytes=$process.PrivateMemorySize64
                workingSetBytes=$process.WorkingSet64; handles=$process.HandleCount
            })
            if (($i+1) % 6 -eq 0) { Write-Output "PASS native navigation stress $($i+1)/$StressCycles" }
        }
        $result = 'PASS'
    } finally {
        [ordered]@{
            commit=$env:GITHUB_SHA; archiveSha256=$expected; os=[Environment]::OSVersion.VersionString
            result=$result; requestedCycles=$StressCycles; completedCycles=$samples.Count
            initialWidth=$originalWidth; initialHeight=$originalHeight; resizedWidthRequested=$targetWidth; resizedHeightRequested=$targetHeight
            scope='Hosted Windows UI Automation, guest route/selection and process responsiveness; not FPS, physical-device or signed release evidence.'
            samples=@($samples.ToArray())
        } | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $path -Encoding UTF8
    }
}
try {
    [void](Wait-SysOneControl 'Home carousel' 40)
    Assert-SysOneControlGone 'Skip intro'
    Assert-SysOneControlGone 'Smart Hub'
    # Workspace dock is explicitly accessible without hover.
    Start-Sleep -Milliseconds 1500
    $root = [System.Windows.Automation.AutomationElement]::FromHandle($process.MainWindowHandle)
    $guestCondition = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty,'Continue as guest')
    $guest = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants,$guestCondition)
    if ($null -ne $guest) { $guest.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke() }
    [void](Wait-SysOneControl 'Show workspace navigation')
    $workspaceSearch = Wait-SysOneControl 'Search workspace products'
    $workspaceValue = $workspaceSearch.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
    $workspaceValue.SetValue('workspace-smoke')
    if ($workspaceValue.Current.Value -cne 'workspace-smoke') { throw 'Workspace search input failed' }
    $workspaceValue.SetValue('')
    Invoke-SysOneButton 'Browse Store'
    [void](Wait-SysOneControl 'Store products')
    Invoke-SysOneButton 'Your Library'
    [void](Wait-SysOneControl 'Owned products')
    Assert-SysOneControlGone 'Store Back'
    Invoke-SysOneButton 'Home'
    Wait-SysOneControlGone 'Library Back'
    [void](Wait-SysOneControl 'Search workspace products')
    # AURA parity: the three system tiles must appear side by side at a desktop viewport.
    $rail = Wait-SysOneControl 'Home carousel'
    $tileBounds = @()
    foreach ($label in @('Store','Help','Library')) {
        $nameFilter = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty,$label)
        $typeFilter = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty,[System.Windows.Automation.ControlType]::ListItem)
        $tile = $rail.FindFirst([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.AndCondition]::new($nameFilter,$typeFilter))
        if ($null -eq $tile) { throw "Missing AURA card $label" }
        $tileBounds += $tile.Current.BoundingRectangle
    }
    if ($rail.Current.BoundingRectangle.Width -ge 600) {
        if ($tileBounds[0].X -ge $tileBounds[1].X -or $tileBounds[1].X -ge $tileBounds[2].X -or
            [Math]::Abs($tileBounds[2].Y - $tileBounds[0].Y) -gt 4 -or $tileBounds[0].Height -lt 100) {
            throw 'AURA cards do not match web desktop grid'
        }
    }
    $hero = Wait-SysOneControl 'Selected Home destination'
    $fixedHome = Wait-SysOneControl 'Return to Home'
    if ($hero.Current.BoundingRectangle.Bottom -gt $tileBounds[0].Top + 2 -or
        $fixedHome.Current.BoundingRectangle.Top -lt $tileBounds[0].Bottom - 2) {
        throw 'Native AURA selected heading/cards/footer overlap at the desktop viewport'
    }
    # AURA logo is decorative but packaged; validate the approved native crystal resource.
    $auraMark = Join-Path $dir 'aura-diamond.png'
    if (!(Test-Path -LiteralPath $auraMark) -or (Get-Item -LiteralPath $auraMark).Length -lt 1024) {
        throw 'AURA brand artwork missing from native package'
    }
    $expectedAura = '98a267d41d1ad02268c6f71b88ebc5aa7a3c658d84ea1750809a44877260b52f'
    if ((Get-FileHash -LiteralPath $auraMark -Algorithm SHA256).Hash.ToLowerInvariant() -ne $expectedAura) {
        throw 'Native Purple Crystal does not match the approved package asset'
    }
    $rootElement = [System.Windows.Automation.AutomationElement]::FromHandle($process.MainWindowHandle)
    $quickCondition = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty, 'Quick Store')
    if ($null -ne $rootElement.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $quickCondition)) {
        Invoke-SysOneButton 'Quick Store'
        [void](Wait-SysOneControl 'Store products')
        Invoke-SysOneButton 'Home'
        Wait-SysOneControlGone 'Store Back'
    }

    Assert-SysOneControlGone 'Active download'
    Invoke-SysOneButton 'Switcher'
    [void](Wait-SysOneControl 'No active product session.')
    # Do not match the native title-bar Close button by its shared name.
    Invoke-SysOneButton 'Close switcher'
    Start-Sleep -Milliseconds 450
    Assert-SysOneControlGone 'Close switcher'
    Send-SysOneKey '{F8}'
    [void](Wait-SysOneControl 'Current session')
    Assert-SysOneControlGone 'Display & motion'
    Invoke-SysOneButton 'Quick settings'
    [void](Wait-SysOneControl 'Display & motion')
    [void](Wait-SysOneControl 'Download queue')
    [void](Wait-SysOneControl 'Sound preferences')
    [void](Wait-SysOneControl 'Catalog state')
    [void](Wait-SysOneControl 'Gallery')
    $search = Wait-SysOneControl 'Search this section'
    if ($process.MainWindowTitle -cne "SysOne $([char]0xB7) Staging") { throw 'Unexpected preview window' }
    $value = $search.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
    $value.SetValue('catalog-smoke')
    if ($value.Current.Value -cne 'catalog-smoke') { throw 'Search value was not retained' }
    $value.SetValue('')
    Send-SysOneKey '{F8}'
    Wait-SysOneControlGone 'Quick settings'
    Invoke-SysOneButton 'Show workspace navigation'
    [void](Wait-SysOneControl 'Your Library')
    [void](Wait-SysOneControl 'Refresh')
    [void](Wait-SysOneControl 'Profile')
    [void](Wait-SysOneControl 'Control Center')
    Send-SysOneKey '{ESC}'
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
    Invoke-SysOneButton 'Control Center'
    Invoke-SysOneButton 'Catalog state'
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
    [void](Wait-SysOneControl 'Show workspace navigation')
    if ($StressCycles -gt 0) {
        Wait-SysOneControlGone 'Settings Back'
        Invoke-SysOneNavigationStress
    }
    if (!$process.CloseMainWindow() -or !$process.WaitForExit(10000) -or $process.ExitCode -ne 0) {
        throw 'Preview did not close cleanly'
    }
    Write-Output "PASS WinUI startup, persistent desktop workspace, responsive AURA card grid and vertically scrolling catalog, Help, editable search, Command Center, Library, Store category and Back navigation, fullscreen toggle, Settings persistence and staging update gate, clean exit at $env:GITHUB_SHA"
} finally {
    if (!$process.HasExited) { $process.Kill() }
    $process.Dispose()
}
