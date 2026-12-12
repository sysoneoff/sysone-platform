# Production checkpoint · 2026-12-12 UTC

Branch development/native-platform-2.0 tracks matching origin. Baseline 6c76360 matches remote development/minimal-glass-3.1, 183 ahead and zero behind main e20d12e. GitHub sysoneoff. Pre-release launcher 1.0.4, drafts launcher 1.0.5 and Android 0.4.1. CI allocates 1.1.run_number for compatibility builds. Deployed source SHA unknown. No AGENTS.md found. Product-Publisher.cmd remains untouched, index and raw worktree both d6408caae317ce5aab6a7bea9176262fa8161052, CRLF normalization shows modified.

Linux Node 24.22.3, npm 11.19.1, .NET 10.0.116. Local checks limited to JS syntax, YAML/XML parsing and diff checks. Functional tests and builds run only on Actions Windows.

- 00 · f059627 enabled Windows CI. Run 49006743732 superseded and cancelled during compatibility checks. No overall pass.
- 01 · 892d4d2 run 49007099618 job 150737203393 compiled net10.0 WinUI x64 successfully. Windows job 150737203128 succeeded, npm run platform:test 224 passed, 0 failed, typecheck and compatibility installer checks passed. Application configuration excludes live CLICK even with historical activation flags. Existing wallet paths and key migration remain open.
- 02 · Horizontal rail, compatibility projection, per-section selection and unsigned staging packaging. Verify latest native and compatibility jobs, then address failures and implement focus centering and navigation. No native runtime evidence yet.

Observed before deployment via Cloudflare account connector, staging deployment 1816fdc4-30e0-41ff-a45d-b7c319ea3f71, production 4bc433ec-1b71-49ec-837c-94eba7ad85c1. HTTPS GET https://sysone-launcher-staging.sysoneoff.workers.dev/api/v1/health returned 200 ready schema 1. No deployment, migration, backup, release, signing, PR or production changes. Manual gates W1–W9 pending. See DEPLOYMENT_RUNBOOK for blockers.

- 02 · 2927408 run 49007532874 passed both jobs. 224 platform tests passed, zero failed. PackageTests passed guest catalog projection, malformed input and cancellation. Unsigned staging artifact 16630717677 outer SHA256 c7708d266e74dccbc300f8af99843757a511c8783c08b3904ce093ef0e5f6a39, retention seven days. Manual checks pending.
- 06/07 · Additive project_one_codes.sql required before routes. keys.manage plus MFA, issue/revoke and single input for product and discount codes. Legacy transaction fixtures remain isolated in tests/platform/flows.test.mjs and d1.mjs. Historical ledger and receipt records retained. No migration applied. Next verify Windows codes.test.mjs and review remaining publisher, Android, finance and membership surfaces. Bundle, bulk, collection, price migration and stacking rules remain open.

- 06 · 596016b Windows run 49008062529 native job passed, platform 224 passed and one failed. Obsolete migration test expected HTTP 200 for wallet. Replacement requires 410 and checks preserved nonzero paid and bonus ledger sums on second launch. Added explicit per-revision integer UZS metadata without converting legacy values. Android profile and product flow now use the same redemption API. No merchant checkout.
