# SysOne production checkpoint · 2026-12-12 UTC

Development only. Branch development/native-platform-2.0 tracks its matching remote on sysoneoff/sysone-platform. No PR, promotion, deployment, data changes, release tag or update feed. Real payments disabled in development. The deployed service has not been changed. All Owner acceptance rows are pending.

## Baseline and evidence

|SHA|Change and result|
|---|---|
|6c76360|Remote minimal-glass-3.1 baseline, 183 ahead and zero behind main e20d12e. Launcher 1.0.4 pre-release, drafts launcher 1.0.5 and Android 0.4.1. Deployed source SHA unknown.|
|f059627|Enabled existing Windows job. Run 49006743732 superseded and cancelled.|
|892d4d2|WinUI catalog compilation and live CLICK lock. Windows 49007099618 passed 224 platform tests and compatibility checks.|
|2927408|Horizontal rail, compatibility projection and unsigned ZIP. Windows 49007532874 passed 224 tests and catalog fixtures.|
|596016b → 1fbfa64|Keys, discounts, wallet retirement, UZS, Android. Run 49008062529 failed the obsolete wallet assertion. Replacement checks HTTP 410 and retained paid and bonus ledger sums across two launches. Windows 49010187202 passed 227 tests. Android 49010187144 passed.|
|e7c1edc|Search, product detail, Back, reduced motion and offline catalog. Windows 49011060224 passed.|
|9e6da2f → abd5e37|Step-up and catalog.publish, scoped code histories. Run 49011501843 failed the old guard count. Replacement verifies both permissions and no edition mutation. Windows 49011759491 passed 227 tests. Android 49011759486 passed.|
|188ade3|Owner measurement helper syntax and wrong-process rejection passed 49011674736. No performance samples yet.|
|0e391b8|Staging Library, code redemption, motion and cache preferences. Windows 49012214963 passed 227 tests and native fixtures. Account tests use an injected HTTP transport.|

Linux Node 24.22.3, npm 11.19.1, .NET 10.0.116. Local checks limited to configuration, source syntax, shell hash manifest and diff hygiene. Windows Actions runs npm run platform:test, npm run typecheck, PackageTests, compatibility conformance and installer checks plus native build and packaging. The installer still contains the compatibility host. No native installer or signed RC. No AGENTS.md found. Product-Publisher.cmd remains untouched. Raw worktree and index share d6408caae317ce5aab6a7bea9176262fa8161052 despite CRLF normalization status.

## Staging and release holds

- Read-only account inventory showed staging deployment 1816fdc4-30e0-41ff-a45d-b7c319ea3f71 and production 4bc433ec-1b71-49ec-837c-94eba7ad85c1. HTTPS GET https://sysone-launcher-staging.sysoneoff.workers.dev/api/v1/health returned 200 ready schema 1. D1 and KV are separate. Ignored staging config prepared. Wrangler returned 10000 on deployment list and D1 info. No backup, restore drill or migration yet.
- Staging me reported mail=false, password=false, Google and Epic only. Existing desktop OAuth requires sysone.top. Keep staging isolated. Live Library verification requires an isolated provider and migrated staging API.
- Before deploying, complete DEPLOYMENT_RUNBOOK.md including project_one_codes.sql, restore and liability reconciliation. No ledger deletion. Review remaining historical membership and pricing paths, code bundles, offers and outstanding admin grants. Contract tests do not replace real acceptance.

## Latest native evidence · 13 December in Tashkent

- e038e69 Windows 49012708449 passed the first extracted WinUI smoke test. Android 49012708477 passed build and lint. No subsequent Android changes.
- Executable source 59147173447c8c1a19384a03797a6198fa2a20b9. [Windows run 49013211207](https://github.com/sysoneoff/sysone-platform/actions/runs/49013211207) passed both jobs. Job 150757194095 reported 227 platform passes and zero failures, typecheck, account and catalog fixtures, compatibility installer and runtime checks. [Native job 150757193843](https://github.com/sysoneoff/sysone-platform/actions/runs/49013211207/job/150757193843) verified the preview digest and passed Windows UI Automation at 19:00:35 UTC. Observed startup, search entry and clear, Library and Refresh controls, Store navigation, Settings open/cancel and clean exit. No game, live sign-in or native installer result implied.
- [Download unsigned staging ZIP](https://github.com/sysoneoff/sysone-platform/actions/runs/49013211207/artifacts/16632379978) within seven days. GitHub artifact SHA256 701ad66298365d63327ff8ec6faae68b301aa85cdbe66d37897b371120abe06c. The inner ZIP has its own SHA256SUMS. Use QA_MATRIX.md W1–W9 and S1–S6. No signed candidate.
- Next implementation task is native boot and profile selection, then navigation stack and Control Center in desktop/ProjectOne/Shell. Preserve the anonymous cache boundary. Add Windows UI Automation for keyboard Back and offline startup. Complete phase 04 package/runtime integration before replacing the installer entrypoint. Keep release gates closed.
