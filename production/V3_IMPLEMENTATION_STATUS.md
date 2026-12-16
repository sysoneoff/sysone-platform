# SYSONE v3 implementation checkpoint
Authoritative design: SYSONE Master Concept v3.0 / SYSONE-v3/DECISIONS.md and FEATURES.json in the user-provided Handoff Pack. Baseline UI-01 d16b217 passed CI 49631678564 but failed Owner visual acceptance. No static Home category tabs. Store, Help, Library and products share one rail. All scope remains mandatory where supported; unsupported hardware/provider features must be clearly blocked rather than simulated.

|Batch|Scope|State|
|---|---|---|
|V3-01|A03–A06, A10, B01–B04, C01/C05 — native shell, unified Home, Help, Store category, bottom controls|CI PASS 49642665207 (259bcd2); Owner acceptance pending|
|V3-02|A01/A02/A07–A09, B05–B06, C — Boot, profiles, artwork transitions, Smart Hub, product hub, Control Center cards|IN PROGRESS: V3-02a/b/c CI PASS; remaining subfeatures open|
|V3-03|B07–B10, D/K — Library collections, complete Store, Settings, input, accessibility, sound and motion|IN PROGRESS: V3-03a/b CI PASS; V3-03c source candidate|
|V3-04|E/F/G — runtime, SDK, capture, media, storage, downloads, updates and SIRE|OPEN|
|V3-05|H/I/J — AEGIS, social, multiplayer, saves, family, companion|OPEN / provider gates|
|V3-06|L/M/N/O — all 25 Owner modules, commerce locked, shared API, infrastructure|OPEN|
|V3-07|P + QA_MATRIX/DEPLOYMENT_RUNBOOK — signed release, staging, recovery, device QA, production|BLOCKED pending gates|

The grouped batch list is sequencing, not a substitute for the 160 feature dossiers. Verify exact feature IDs in the handoff before implementation. Existing WinUI build, compatibility host, SDK and backend are reuse candidates; CI success is not production acceptance. Linux Bash is the Owner's current local command interface; Windows CI remains on GitHub Actions. No Codex call or production deployment in V3-01. Keep existing signed package trust and account rules. Do not change router progress for manual UI commits.

## V3-02a
- A09: Smart Hub typed Home tile and native snapshot surface, actual OS drive space (worker), catalog freshness, active-session flag, trust-key availability and motion; direct Library/Settings routes. No simulated metrics or private account details. Custom widget layouts, live downloads/battery/social widgets remain open.
- B06: validated public screenshots (max 8), publisher minimum/recommended fields and trailer availability projected into Product Hub. Bounded existing artwork loader; clears on Back. No trailer streaming, autoplay or compatibility claims. Persisted catalog strips media URLs and metadata.
- A02/C06: corrected profile Back label, existing credential login retained; sign-out through Library waits for queue retirement and clears previous account display/ownership state, blocks active product/storage mutation. Persistent multi-account selector and secure token vault remain open.
- A01: current original BootOverlay retains Skip, 2.5 s safety fallback and reduced-motion behavior. No replacement artwork. A07 crossfade, A08 spaces, richer B05/C cards and C03–C10 remain open. CI and Owner tests required. No deploy or router progress changes.

## V3-02b
- V3-02a exact SHA b97851a5155819f37bbc3a24f668e8428f4467b2 CI 49644329855: windows 152899472911 and native 152899473533 passed all steps. Owner visual acceptance deferred.
- A07: two-layer artwork transition. Old artwork fades out and is released within 90/160/220 ms; a validated decoded replacement fades in. Superseding selections cancel old requests through the existing bounded loader; reduced-motion snaps. No wallpaper downloads outside existing validation/bounds.
- C: bottom dock exposes real Switcher, Achievements, Downloads and Audio settings. Switcher uses existing revalidated runtime-window picker; no session has an explicit empty state. Achievements uses authenticated API, guest message and existing pager. Downloads and audio route to existing Library and Settings, not fake dedicated implementations. Four clickable Control Center cards use current session, account queue snapshot, audio preferences and public catalog state. No mock friends, activity or notifications.
- Scope remaining: full PS5-style context cards and activity feeds, persistent multi-account profile vault, live queue widget, dedicated audio/media controls, Spaces, trailer playback and further visual polish. CI/Owner acceptance pending; no production or staging deploy.

- V3-02b CI 49703501465 (da311f1): Windows job passed; native compile and unsigned packaging passed, UI Automation failed because the preview exited normally after the test invoked the ambiguous "Close" name in the Switcher empty state. Most likely the native title-bar Close button was selected. Corrective candidate uses unique "Close switcher" action and verifies its dismissal before exercising Control Center. All prior assertions remain. Re-run exact-SHA Windows CI; no release acceptance yet. Local Owner terminal is now Linux Bash; WinUI validation still runs on Windows CI.

## V3-02c
- V3-02b corrective SHA 116048bc1ca49c8dd012004746d5235375f7d3f3 CI 49733767532 reported success by Owner. Linux Bash is the local terminal, native Windows CI remains mandatory.
- A08 bounded profile-scoped Spaces: All, Gaming, Work, Education, Creative, Personal and custom named collections (max 12 spaces, 16 pins each), add/remove/reorder/reset, one rail with unchanged system tiles. Control Center and command access, no header category tabs. Guest layout session-only. Existing authenticated account is rechecked before storing account-scoped preference; sign-out clears active scope; no stored credentials or entitlement modification. Settings preserves the added preferences; 64 KiB file cap. Catalog unavailable IDs are not rendered as products.
- Added pure projection/validation fixture and Control Center Spaces UIA discovery. Full multi-account welcome/token vault, wallpaper themes per space, authenticated cross-profile acceptance, dedicated reorder affordances on Home and remaining V3-02 work still open. No deployment, no modification of Product-Publisher.cmd, no router completion.

## V3-03a
- V3-02c SHA 9ea0050ad1c39fb657ebf228736774ff97787b5b CI 49744193892: native and windows jobs verified successful. Remaining V3-02 scope stays open, not accepted or removed.
- Store changes from a fixed-height horizontal rail to a vertically scrollable wrapping catalog with access/price text, search reset, stable selection by product ID, keyboard Enter, and accessible names. Home remains one horizontal carousel.
- Library compact controls and owned-only search, installation filter and name ordering. Existing row actions, storage/queue controls and resource profiles retained. Pure LibraryProjection fixture verifies unowned disk packages cannot become owned entries. New filter UI reset smoke checks. Filters are presentation only; no acquisition or launch policy changes. No server/production change. CI and visual acceptance pending; full Library collections/favorites, dedicated queue panel, Settings/input work and remaining features open.

## V3-03b
- V3-03a exact SHA 8ce3bf57f46091eb8e79f2ad02436cf3479d2f5f CI run 49745800506: native 153245038508 and windows 153245038887 passed all steps (Owner terminal evidence). Existing warnings are nonblocking; hide-inherited-member warning explicitly addressed in LibrarySurface.
- Five native Settings sections (Display, Audio, Storage, Input, System) preserve existing signed-update gate, all download and audio preferences, and Spaces. New persisted device-local Home artwork hide, compact rail, larger Home text and optional Backspace navigation settings; OS high contrast/reduced motion still takes priority. Backspace in editable fields cannot trigger shell Back. Audio shortcuts open the Audio section directly. Native UIA coverage for section navigation and wallpaper/mute persistence. Existing settings save semantics retained.
- Still open: full controller/remapping and device support, accessibility validation with real assistive tools, full-shell scalable typography, complete motion/resize profiling, remaining V3-02 and V3-03 subfeatures. No release or deployment; CI and Owner visual acceptance pending. Local Product-Publisher.cmd untouched.

## V3-03c
- V3-03b exact SHA b6737ade17aa067d22660681aa4d27768b3984b7 CI 49746723957: native 153248021898 and windows 153248022658 passed (Owner terminal log). Existing nonblocking warnings retained.
- Native directional navigation for dock and Control Center, Home A/select and D-pad down routes, dock up returns to selected Home tile, B/back and Menu handling for routed Windows gamepad input. No global polling or synthetic game input; Menu gated to foreground Home. Control Center blocks underlying Home pointer input and restores it on close. Settings documents supported input routes. Native Windows input mapping reference: https://learn.microsoft.com/en-us/windows/apps/develop/input/gamepad-and-remote-interactions
- Fluid Motion compositor easing uses cubic control points (1/3,0), (2/3,1), with the same smoothstep CPU progress estimate for interruption/reversal. Reset source/Home opacity at completion and stop residual rise/switch animation in Off mode. Different-page transitions settle before starting next. Pure curve fixture and editable Store Backspace UIA check added. This is a bounded improvement, not proof of exact compositor synchronization or all resize/reverse cases.
- Real controller hardware, custom remapping, focus containment, assistive technology and SAPE performance profiling remain open. CI and Owner acceptance pending. No deployment or modification of local publisher script.
