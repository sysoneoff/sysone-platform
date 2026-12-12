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

## Staging continuation · 13 December 2026

- Cloudflare OAuth restored. Connector confirmed Worker `sysone-launcher-staging` deployment `1816fdc4-30e0-41ff-a45d-b7c319ea3f71` at version `0b025bed-407a-4ee5-94a9-01fc8934f72a`, D1 `7825db0c-7f5c-4790-a28e-7c538571668b`, KV `4c0f87649b9742158437153de92731b2`, assets and existing secret names. No staging R2 binding. Wrangler D1 metadata succeeded. Production D1/KV IDs differ.
- Read-only remote D1 export saved as AES-256-GCM archive at `/home/eram-laptop/Documents/SYSONE-Start-20261213/backups/staging-20261213.enc`, mode 0600. Separate 0600 key at `backup-keys/staging-20261213.key`. Local SQL replay and archive verification both passed with 8 users, 1 product, 4 orders, 4 entitlements, 9 editions, 0 ledger rows, SHA256 `7854cb6a2f254a87d7066c50e0bb7f0b9c8dc73355807fd3065bce2170886be0`. Plaintext export removed after verification.
- Applied `database/migrations/project_one_codes.sql` twice on an isolated replay. Counts, foreign keys and integrity unchanged. Applied once to staging D1, 4 queries, bookmark `000000f5-00000006-0000513f-e70ee426e25bd7764cc5eaa9433c09d1`. Confirmed all three tables remotely. Existing staging Worker then returned health 200 and public catalog.
- Windows staging Worker candidate workflow at `d1a9b41`, run `49016385476`, pending. No Worker deploy yet. `wrangler.platform.staging.generated.json` is ignored, mode 0600 and bound to staging with `keep_vars` plus disabled CLICK.
- Windows web candidate run 49016385476 passed at source `d1a9b41f8bbc426b7b0be2cb6002c9c4df6b74ec`. Artifact ZIP SHA256 `92680ad016cc11714932d69c6adaac6c7a020a46e89d5847c202e90eb7ea302e`. Deployed that artifact through the isolated staging config. New Worker version `8a6fd9c8-1b3e-470b-b674-84f194d66116`, prior version `0b025bed-407a-4ee5-94a9-01fc8934f72a` retained as rollback candidate. HTTPS curl returned health 200, catalog 200 with one product, guest identity 200, wallet 401, owner/codes 401, redeem/history 401, purchases 401, redeem 401, owner issue 403. Form callback returned 503 merchant_unavailable. Connector confirmed OAuth, factor and package secrets remained bound. Python urllib received Cloudflare 1010 while curl succeeded. No authenticated end-to-end staging grant or Owner transaction was executed. No production deployment.
- Post-deploy D1 count check confirmed 8 users, 1 product, 4 entitlements and 9 editions, matching the encrypted export. New code table has 0 rows. Native Control Center now exposes measured connectivity state and persisted motion/cache choices plus confirmed application exit. Windows CI pending for this batch.
- Native profile selector at b6c06e3 passed Windows run 49016963394. Control Center and confirmed application exit at a0e9de0 passed Windows run 49017345871, including UI Automation for Control Center open/back. These are hosted-runner smoke tests. Owner physical Windows acceptance and production installer upgrade remain pending.

## Native navigation continuation · 13 December 2026

- At e3f4c8a, detail Back supports Escape, Backspace and Alt+Left; returning restores focus to the selected catalog tile. The product action checks the current catalog revision and access mode before opening Library, so a refreshed or withdrawn item cannot retain a stale action. Refresh clears the previous offline flag while a new request is in flight. Windows run 49020425441 native job 150780487142 compiled and passed the hosted UI Automation smoke test. Keyboard acceptance remains pending on Owner Windows hardware; no release gate changed.
- At cbd3598, Control Center shows the measured catalog request duration and the public cache rejects oversized or malformed projections. This is a request timer, not a startup, input, frame pacing or hardware performance result. [Windows run 49020768525](https://github.com/sysoneoff/sysone-platform/actions/runs/49020768525) passed both native and compatibility jobs. Owner keyboard and physical hardware acceptance remain pending.

## Product Key batch continuation · 13 December 2026

- At 87346c50eda80cfbae9eb964e7cf40974f69470d, development supports up to 20 distinct single-use Product Keys in one Owner or scoped Admin issue request. `count>1` requires `confirm=true` and `cap=1`; the existing one-key response stays compatible. Each private key is returned once, stored only as a digest, audited separately and charged against a 30-key-per-minute issuer limit. Local `node --test tests/platform/codes.test.mjs` passed 1/1, including confirmation, unique keys, grants and rate accounting. [Windows run 49021200216](https://github.com/sysoneoff/sysone-platform/actions/runs/49021200216) passed both jobs; [Android run 49021200223](https://github.com/sysoneoff/sysone-platform/actions/runs/49021200223) passed; [staging Worker candidate run 49021200244](https://github.com/sysoneoff/sysone-platform/actions/runs/49021200244) passed platform tests, typecheck and build. Live payments remain disabled.

## New staging Worker · 13 December 2026

- Candidate ZIP SHA256 `a463b169895abca351263ff72034bbcd0e4bec26568394196babeb8305d988c4` matched the workflow manifest and passed archive integrity. Wrangler confirmed prior version `8a6fd9c8-1b3e-470b-b674-84f194d66116` at 100%. Deployed the extracted candidate with the isolated 0600 staging config; new version `1906e3fb-de96-4e0a-ba08-f1a80fc38602` serves 100%. Staging D1 `7825db0c-7f5c-4790-a28e-7c538571668b`, KV `4c0f87649b9742158437153de92731b2`, assets and existing secret names were retained. No R2 binding. `SYSONE_ZERO_COST=1`, `SYSONE_CLICK_MODE=disabled`. Keep prior version for rollback.
- HTTPS smoke: health 200 with database ready, catalog 200, guest me 200; wallet, owner/codes and redeem/history GET denied 401; unauthenticated purchases, redeem and owner/codes/issue POST denied 403; CLICK callback POST 503. GET purchases returned 404 because that route requires POST, so the matching POST was checked. A read-only D1 query found 8 users, 1 product, 4 entitlements, 9 editions and 0 codes, unchanged from backup. No authenticated batch issue or redemption was executed because isolated staging credentials and Owner session are unavailable. No production deployment or payment activation.

## Owner Center batch form candidate

- The development Owner Center now offers a 2–20 single-use key form for `keys.manage` users. It requires explicit one-time display acknowledgement, fixes cap at one, and renders returned keys only in the active sheet. `node --check public/project-one/platform/owner.mjs` and `git diff --check` passed. Browser and authenticated staging acceptance remain pending. Encrypted export is not implemented.
