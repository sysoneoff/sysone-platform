# SysOne upgrade boundaries

One desktop/ProjectOne/ProjectOne.csproj and SysOne.exe identity. NativeShell=true selects the WinUI build for CI during migration. Its App.xaml and Shell use an anonymous, bounded HTTPS GET against the existing staging catalog, with no redirect, cookies, checkout or native bridge. GAME and SOFTWARE map to separate sections. THEME stays outside both. The current net48 build.ps1 and installer.nsi remain the compatibility baseline until replacement passes Windows gates. Never distribute both shells. Retain shortcuts, per-user paths, product metadata and saves. Migrate protected credentials only through supported OS storage or require login.

Web public/project-one/platform and mobile/android share app/api/v1/[...resource]/route.ts → tools/platform/service.mjs → D1. Keep checkAccess at every privileged action and object, with Owner-only scope changes and step-up audit. Treat client roles, IPC, package files, remote content and payment callbacks as untrusted. Keep signing keys outside source. Revalidate package and updater signatures, secure floor and expiry before activation. No privileged WebView bridge.

Expand database/schema.sql through idempotent database/migrations after restore drill. Preserve users, products, so_editions, licenses, admin grants, orders, so_ledger, audit and save references. Compare keys, ownership joins and balances before and after. Never convert SB to UZS implicitly. Reconcile liabilities before retiring ledger writers. Replace wallet paths and dependent clients together. Activation grants atomically, discount only reserves an offer. Live provider selection is locked. CLICK remains first, Xolis and Payme deferred. Historical wallet and IDE plans are superseded.

## Native staging slice

App creates two isolated HTTP clients. Catalog sends no cookies. CatalogCache atomically stores a bounded display-only projection of public GAME and SOFTWARE rows for at most seven days. Preferences stores the staging motion and cache choices separately. The local snapshot cannot authorize launch, download or redemption. Account rejects all origins except the staging endpoint and disables redirects. Session cookies stay in process memory. Explicit sign-out calls auth/logout and expires local cookies even on network errors. Closing the app discards cookies but server sessions may remain valid until expiry.

LibraryPanel discovers password and email capabilities through me. Production OAuth callbacks remain origin-bound and cannot sign the staging preview in. Provision independent test authentication before claiming an end-to-end Library pass. AccountFixture uses a mock transport with no outbound requests. Windows UI Automation checks the visible window separately.

Native SoundEngine uses local files only. The approved startup OGG and four deterministic generated PCM cues play through Windows MediaPlayer from the executable directory, because the unpackaged staging preview cannot rely on ms-appx media URI resolution. Players are created lazily, have bounded count and focus-cue rate limiting, and are disposed on shell exit. Master/UI levels and mute are persisted in staging preferences. Sound failures do not block navigation. Music, notifications, game audio policy and device-change acceptance remain open.

An additional original notification cue uses a separate persisted level and is emitted only after the Library confirms an entitlement change. The OS controls audio output routing. Music and physical device-change acceptance remain open.

Native ambient music uses three deterministic original 8-second PCM loops for Gaming, Programming and Store. At most two local MediaPlayer instances run during a 400 ms crossfade; a rapid section change starts from the currently audible player level, and the timer stops after the fade. Music starts after the local boot overlay ends, has a separate persisted level, stops when the window deactivates, and is disposed on shell exit. Physical listening, pause policy for launched products and audio-device behavior remain open.

Native AdaptivePerformance subscribes to CompositionTarget.Rendering only while a page transition runs and removes the handler on completion, interruption or shell exit. It treats repeated intervals over 30 ms as a UI cadence warning, lowering only Max visual effects to Balanced after two slow windows and restoring after four healthy windows. This is a local heuristic, not FPS or GPU measurement. It never changes saved motion preferences or application/game performance settings.

StoreSurface is a native WinUI projection of the shared public catalog. The Shop button provides its measured source geometry to the reusable Composition transition; Max opens and reverses a rounded clip, other modes use fades or immediate navigation. Store contents are populated from the same cached or network catalog independently of the transition. Its product tiles open the existing native detail page, which returns to Store and restores list focus. This surface does not expose checkout while payments are disabled. Store visual and rapid-input behavior require physical Windows acceptance.

SettingsSurface is a native full-viewport form. Its Settings icon uses the same measured source clip and reverse transition; controls continue to read and save the existing staging preferences, then apply motion/material and audio changes immediately. A failed save stays on the page with an error. Physical Windows keyboard, focus and visual review remain open.

LibrarySurface is a native full-viewport view of authenticated owned products. It opens from the measured Library icon while account and entitlement requests run independently with a linked cancellation token. Guest, empty, loading and request-failure states use actual account responses. The existing native sign-in and Redeem Code dialogs remain the action path from this surface; paid checkout remains disabled. Closing Library cancels its request and reverses the icon transition.

Control Center uses one bounded in-app AcrylicBrush only in effective Max mode and a solid color in the other modes. High contrast selects the Windows system background color. Its content uses a short Composition opacity/vertical-offset rise; Off and reduced motion skip it.

The WinUI shell reapplies Windows high-contrast system background and theme when it opens or regains focus. Home, Store, Settings, Library, product detail and header use system colors in this mode; custom tab fills and acrylic are omitted. The dark SysOne palette resumes when high contrast is off. Physical contrast acceptance remains on Windows.

The compatibility EXE host retains Job Object ownership and its per-launch loopback SDK. Optional `session.ready` is accepted only after SDK nonce and live-session checks; it can satisfy the 25-second startup wait when a product has no visible top-level window. A visible window remains the other readiness path. This cooperative signal cannot establish process identity, secure isolation or actual rendering, and Windows product acceptance remains required before migration to WinUI.

On shell deactivation, ambient audio stops, the once-per-minute Home clock timer stops, and an active page transition completes to preserve a stable navigation state. Activation refreshes the clock, restarts its timer and reapplies accessibility materials.

The compatibility EXE host first posts a normal close message to its owned top-level window and waits four seconds. If the process remains alive, the launcher asks before force stopping its Job Object; declining keeps the product session. A cooperative headless product has no generic Windows close window and reaches the same warning. This is a controlled fallback, not a save acknowledgment.

Each EXE host receives a random session ID and records launch time after process resume. The existing launcher-only session screen displays a short ID, elapsed time and sampled process CPU/RAM. These values are local diagnostics; no game frame time, FPS or save state is inferred.

The native carousel reapplies its selected tile's target Composition scale when motion preferences are saved or the shell regains focus. Off and Windows reduced motion target scale 1 even if the previous mode left the tile enlarged.

Home records a monotonic construction-to-boot-completion interval and shows it in Control Center. This interval includes preference loading and approved boot playback but excludes process startup before Home construction and catalog readiness. Control Center also samples actual process private memory when opened; it does not infer GPU or CPU usage. Cold startup and resource profiling remain Windows hardware gates.

The transition service carries partial progress only when reversing the same active page. Switching from Store to detail starts the new surface at its closed state, and returning to Store starts at its fully open state; progress from a different page is never reused.

The same Composition service now crossfades the measured source icon or product tile opacity against the expanding page body. On an interrupted reverse it resumes from the current source visibility; on resize or a missing source it clears that visual and uses the page fade fallback.

The transition sampler retains at most 256 callback intervals, computes the last transition median/p95/p99 only after eight or more intervals, and exposes those values in Control Center as UI callback cadence. The values are not rendered-frame, input-latency or GPU measurements.

## Catalog and code contracts

New publishing surfaces mark free or key access through the existing zero/nonzero field for compatibility. Only so_prices_uzs.amount represents a publisher-entered whole UZS figure. A missing row means no confirmed amount. Never derive UZS from archived virtual values. Disabled commerce makes no provider requests. The existing provider fixtures remain for future review.

POST owner/codes/issue requires keys.manage, step-up and an existing live product. Fields are product, kind, cap, hours, optional target and value. Lifetime and gift use zero, trial and beta use duration hours, percent uses 1–99 and fixed_uzs uses positive whole UZS. Only the issue response returns the raw code. The server stores a domain-separated HMAC using existing factor key material. Rotation requires an explicit migration strategy for outstanding codes. Do not rotate this key during staging setup.

The same issue endpoint accepts optional count 1–20. More than one requires confirm=true and cap=1. The response then contains items with one-time codeId/code pairs. Each item is a distinct single-use key and consumes the issuer's weighted rate budget; the transaction inserts and audits all items together. The Owner UI displays these pairs once in the active sheet with a storage warning and does not persist them. Encrypted export remains open.

POST redeem accepts only the code as input to grant selection. Product, amount, type and target come from the stored record. Grants and claims are one DB batch with limits checked at write time. Existing entitlements, including suspended or expired rows, are never overwritten by this path. A discount reservation records interest and does not consume the global cap or authorize checkout. Future checkout must revalidate eligibility, expiry, revocation and cap. GET redeem/history is account scoped. GET owner/codes requires step-up and exposes neither digest nor secret. POST owner/codes/revoke requires codeId and confirm=true and leaves prior grants intact. Code bundles, bulk processing, independent pepper rotation, trial renewal and purchase settlement remain open.
