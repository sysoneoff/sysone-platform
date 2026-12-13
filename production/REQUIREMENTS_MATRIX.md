# Native production requirements

IDs reference the full numbered master sections including all subfeatures and references. Rows cover upgrade work. Existing code paths indicate reuse candidates. QA IDs identify pending gates, completed evidence lives in MASTER_PRODUCTION_STATUS. W = Windows, A = Android, B = browser/backend, * = shared. A dash indicates no known external blocker.

|ID / phase|Target|Priority|State|Scope and code|Gate / blocker|Next|
|---|---|---|---|---|---|---|
|00–01 / 00|*|P0|IN_PROGRESS|Identity, baseline, branch, infrastructure, production/|W9 / deployed SHA unknown|Map Worker versions to source|
|02 / 01|W|P0|IN_PROGRESS|WinUI, typed catalog, state migration, desktop/ProjectOne/Shell|W1–2 / Windows hardware|Migrate audited services after WinUI smoke pass|
|03 / 02|W B|P0–1|IN_PROGRESS|Boot, rail, Gaming/Programming tabs, native Store/Settings/Library surfaces, profile, Power minimize/exit candidate, Spaces, command center, all original features, Shell and public/project-one/platform|W2–3 / Windows visuals|Verify navigation, minimize/restore, focus, Back and empty states|
|04 / 03|W B|P0|IN_PROGRESS|Composition, reversible motion and fallbacks, Shell; Max persisted, rounded clip for product detail, Store, Settings and Library icons, Control Center Glass Rise, section switch, high-contrast and focus-scale reset candidates|W3–4 / Windows visuals|Verify reverse, resize, reduced motion, high contrast and source removal|
|05 / 03|W|P0–1|IN_PROGRESS|Original startup/UI/notification cues, three native ambient loops and crossfade, master/music/UI/notification levels and mute, Shell/SoundEngine.cs|W3 / Windows audio|Verify listening, game pause policy and device handling|
|06 / 03|W|P0|IN_PROGRESS|SAPE, frame pacing, caches, Freeze Guard, Shell; catalog request and shell-to-boot timers, private-memory sample, transition-only cadence adaptation, bounded median/p95/p99 and background timer candidates|W4 / real device|Verify adaptation, then measure cold startup, frame pacing and resource modes|
|07 / 05|W|P0–1|IN_PROGRESS|SIRE own-work policy: opt-in pause of SysOne downloads before product launch, tagged resume after exit/failure while respecting manual pause/cancel, ambient-audio pause; external process and streamer profiles remain open|W6 / Windows runtime|Verify pause/restore, then implement consented profiles and protected-app rules|
|08 / 05|W B|P0–1|IN_PROGRESS|Native installed EXE launch reuses WindowsExeHost.cs and ProductSdk.cs with entitlement/package lock, consented force stop and authenticated achievement/save-ticket/integration callbacks; overlay, capture, resume and broader session work open|W6 W8 / Windows runtime|Verify native launch and SDK callbacks, then extend session protocol|
|09 / 05|W|P0|IN_PROGRESS|Native installed EXE, isolated web/1 and WinUI native.canvas/1 window candidates use signed package checks; web denies external navigation/popups/downloads/permissions, canvas saves atomically under account folder|W6 / Windows runtime|Verify all three runtime paths and safe window behavior|
|10 / 04|W B|P0|IN_PROGRESS|Native signed install, persisted queue, Verify/Repair, confirmed Uninstall and OS-picker library move candidates; move copies verified packages before atomic pointer switch and retains old recovery copy; update engine still legacy|W1 W5 / release signing unverified|Verify queue/repair/uninstall/move and disconnect recovery, then migrate secure update controls|
|11a / 01+06|*|P0|IN_PROGRESS|AEGIS, MFA, RBAC, device, DRM, IPC, security center and recovery, tools/platform/common.mjs|W7 W9 / —|Check release and storage permission edges|
|11b / 09|W B|P1|BLOCKED|Per-title EOS/EAC, moderation, sdk/godot|W8 / provisioning unverified|Document integration and fixtures|
|12a / 06|*|P0|IN_PROGRESS|Product Key, discount, free grants, UZS and wallet retirement, commerce.mjs, codes.mjs; bounded bulk issue API and Owner form|W7 / isolated auth|Add bundle grants, encrypted export and reservation settlement|
|12b / 08|B|P0–1|IN_PROGRESS|CLICK first, reserve providers, orders, journal, Telegram, service.mjs billing.mjs|W9 / live DISABLED|Validate isolated callbacks and bot authorization|
|13 / 07|B|P0–1|IN_PROGRESS|All Owner Center groups, permissions, releases, experience, finance and operations, owner.mjs|W7 / —|Enforce action scopes and step-up|
|14a / 03|W|P0–1|IN_PROGRESS|Input, device, accessibility, persistent settings, Shell|W3 / —|Test persistence, Alt+Left and Backspace on Windows|
|14b / 09|*|P0–2|IN_PROGRESS|Account, family, saves, sync, media, remote, companion, support, UserStorage.cs mobile/android|W8 / —|Define conflict and consent flows|
|15 / 05|*|P0|IN_PROGRESS|Existing v1 scoped loopback ProductSdk, Godot/Python clients and fixtures; native EXE now reconnects authenticated achievement, cloud-save-ticket and integration callbacks|W6 W9 / Windows SDK|Verify Windows callback parity, then extend scoped capability negotiation and examples|
|16–18 / 10|*|P0|IN_PROGRESS|Data, operations, observability, legal, CI, .github/workflows|W1–9 / hardware|Collect automated and Owner evidence|
|19a / 11|*|P0|IN_PROGRESS|Staging isolation and rehearsal, DEPLOYMENT_RUNBOOK; code-only Worker 1906e3fb serving|W9 / isolated credentials|Verify authenticated issue/redeem and rollback rehearsal|
|19b / 12|*|P0|BLOCKED|Signed release and production promotion, release-trust|W1–9 / mandatory gates|Verify all gates before promotion|
|20 / 13|*|P0|NOT_STARTED|Verification and Uzbek handoff, production/|W1–9 / —|Attach actual evidence|
