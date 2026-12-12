# Windows Owner acceptance

All rows pending. Record result, UTC, SHA, installer hash, OS build, hardware, display scale, network, steps, expected vs actual, redacted screenshot or trace per row. Use isolated accounts and staging only. Mark missing features blocked. Never use customer data or real payments.

|ID|Procedure and required outcome|
|---|---|
|W1|Verify signature and SHA256. Install clean as standard user. Upgrade previous build with settings, installed game and saves. Repair, rollback to trusted build, uninstall. Check one shortcut, preserved ownership, documents and saves. Reject unsigned, expired, replayed and downgraded updates.|
|W2|Boot online, offline and throttled. Switch Gaming/Programming, empty catalog, search, Store, Library, product, profile, settings, Back/Home, tray, exit and cancel. Check focus restoration, retry, no stale privileges, no IDE or Bucks. No OS shutdown on exit.|
|W3|Use keyboard, mouse, Xbox, compatible DualSense, touch, Narrator, high contrast, text scaling, UZ/RU/EN, 1366×768 and mixed DPI monitors. Resize, minimize and reverse mid-transition in each motion mode. Remove source, enable reduced motion, change audio device, mute each bus. Check focus, no clipping, stuck panels or doubled cues.|
|W4|On i7-9700/UHD630/24GB Windows 11 compare old/new with same workload via WPR/WPA. Record cold/warm startup, idle and in-game CPU/GPU/private RAM, median/p95/p99 frames, drops and input p95. Target cold ≤3s, idle CPU ≤3%, GPU ≤5%, RAM <300MB, input ≤50ms and 16.67ms at 60Hz. Exercise 120/144Hz if available, 1000 transitions, 8h soak, large catalog and memory pressure.|
|W5|Queue concurrent installs, throttle, pause, restart, change ETag, disconnect disk, deny writes, exhaust disk, corrupt a test package, repair and move. Require verified resume or clean restart, no partial activation, intact saves and safe rollback.|
|W6|Launch EXE, web and dual products repeatedly. Test SDK ready/timeout, switch, overlay, capture consent, OBS and Discord, stream privacy, save acknowledgment, cancel exit, crash and restart. Verify protected processes unchanged, restore resource settings, no update restart during play.|
|W7|Use guest, user, scoped/revoked Admin and Owner. Try direct privileged links, publish draft, grant/revoke scopes, MFA, recovery, logout, private diagnostics. Verify denial, audit, no draft leakage. Race two redemptions, expire/revoke unused keys, try discount alone. Require one valid grant, retained ownership and no checkout.|
|W8|Compare web, Android and Windows catalog and licenses. Disconnect trusted device, expire offline license, conflict local/cloud saves and retain both. Check quota, pairing revocation, family, privacy, export, support and deletion on fixtures. Test lobby invite, disconnect/reconnect, mute/report and unlink only with provisioned services.|
|W9|Review Actions evidence for malformed IPC, auth, package traversal, signature failures, secrets/dependencies, migration restore, duplicate/reordered/refund callback fixtures and payment lock. Require staging smoke and rollback rehearsal before approval.|

## Early WinUI preview only

Download the matching SysOne-WinUI-UNSIGNED-staging artifact from the native Actions job. Extract the outer artifact into an empty folder. In PowerShell run the following from that folder on an isolated test machine. Compare with the job summary as well. Respect Windows security prompts. This unsigned preview covers only the catalog subset of W2 and W3.

```powershell
$actual = (Get-FileHash .\SysOne-staging.zip -Algorithm SHA256).Hash
if ($actual -ne ((Get-Content .\SHA256SUMS -Raw) -split '\s+')[0]) { throw 'Hash mismatch' }
Expand-Archive .\SysOne-staging.zip -DestinationPath .\preview
.\preview\SysOne.exe
```

Confirm staging title, logo, section labels, published products or honest empty state. Select a second item when available, change sections and return. Require previous selection and matching details. Disconnect and refresh, expect retry within 15 seconds. Reconnect and refresh. Close during a request. Record any crash, focus loss, clipped labels or network error without retry.

For the search and offline build, enter a partial name and open an item, press Escape or Back and verify focus returns to the same item. Clear search and verify the original rail selection. Toggle Windows animation effects off and repeat. Exit after a successful refresh, disconnect, restart and check the last sync timestamp. Cached data is display-only and must never authorize a launch. Repeat after removing the staging cache on a disposable profile and verify retry remains available.

## Windows resource evidence

Use PowerShell on the Owner PC. Start the identified build manually, leave the same display, power and background workload on both runs and wait 60 seconds at Home. Run from the repository root. Pick the PID from the first command. Enter the commit matching the tested artifact, without guessing the installed baseline SHA.

```powershell
Get-Process -Name SysOne | Select-Object Id,ProcessName,StartTime
$target = [int](Read-Host 'SysOne process ID')
$sha = Read-Host 'Tested commit SHA'
.\production\Measure-SysOne.ps1 -ProcessId $target -Commit $sha -Build native -Workload idle -Seconds 120 -Interval 2 -OutputDirectory $env:TEMP
```

Repeat for baseline and native using each matching PID and SHA. Use navigation during 1000 cycles, download during concurrent transfers, game during supported play and soak for 28800 seconds with a 30-second interval. Keep the output directory for each workload. The supplied SHA is a label, verify the executable hash separately. device.json and samples.csv contain local hardware and process statistics. Review before sharing. A stopped process leaves partial data. The script excludes subprocesses and does not measure private working set, GPU, input latency, frame pacing or startup. Use WPR/WPA traces for those. No hardware test is complete until matched evidence and deviations are reviewed.

For the staging Library build, open Settings, switch motion to Off, disable the catalog copy, restart offline and check that the staging cache is absent. Re-enable the copy and refresh online. Expect the Library to report unavailable when staging advertises neither email nor password. With isolated credentials provisioned, verify email code cancellation and expiry, failed login, library visibility, discount-only response, Product Key grant and sign-out. Reopen Library after sign-out and relaunch. No private titles or account data may be served from the public catalog cache. Do not enter production credentials.

### Interpreting automated evidence

The Windows compatibility job exercises the existing installer and WebView2 host. Its UI results do not cover WinUI. The native job builds the staging preview. The NativeSmoke.ps1 step uses the extracted ZIP and a new process, waits for named controls, writes and clears a search query, opens Settings, cancels, closes the window and requires exit code zero. Require that exact step to pass on the matching SHA. An artifact may already exist if this step failed. It does not prove network data, signed installation, credentials, game launch or physical-device performance.

## Store acceptance on Windows

Use an isolated staging catalog with one free game, one software product with an explicit UZS price and one key-only product without an amount. If fixtures or sign-in are unavailable, mark only the dependent rows blocked.

|ID|Owner action|Pass condition|
|---|---|---|
|S1|Switch Gaming → Programming → Store. Search by partial name. Clear the query.|Only matching categories in the first two sections. Both categories in Store. Themes excluded.|
|S2|Select Free and Product Key in turn. Toggle ascending and descending price.|Free is zero. Unknown UZS appears last in either direction. Historical virtual values never appear as UZS.|
|S3|Open a free item and cancel the confirmation. Repeat and confirm once. Refresh Library.|No grant on cancel. Exactly one entitlement on confirm, no debit. An existing entitlement is retained.|
|S4|Open a key-only product. Use a discount, then a valid activation key, then reuse the key.|No paid checkout. A discount alone leaves Library unchanged. The activation adds the intended product once.|
|S5|Disconnect after a successful sync and restart. Repeat after turning the catalog copy off.|Cached information shows the last sync. No acquisition controls on stale results. Disabling persistence removes the staging snapshot.|
|S6|Open product details during a refresh and press Back. Change display scale and use keyboard navigation.|No wrong product action, focus returns to the rail, and empty filters do not strand navigation.|

For each manual case record the row ID, result (PASS, FAIL, BLOCKED), UTC time, machine, artifact SHA256, observed outcome and evidence location. Do not include account secrets, key strings, session cookies or private content.

Control Center acceptance on Windows. Open it during online and offline catalog states. Verify the displayed connection and stored motion setting. Choose Settings and cancel. Choose Power and cancel, then choose Exit application. Confirm cancellation leaves SysOne running and Exit closes only SysOne. Windows must continue running. Repeat with keyboard and Narrator and check focus after returning.
