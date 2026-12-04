# SYSONE Launcher OS — 1.0.3 development gate

This branch supersedes the previous global social/cloud scope. Do not promote to main or deploy to production until the applicable gates pass. Existing database records are preserved. No paid resources are authorized.

## External Web product

Owner Center → Katalog va paketlar → Tashqi Web mahsulot qo‘shish. Enter the external HTTPS launch endpoint and SHA-256 of the product server's secret, not the secret. Create a draft first. Publish only after the product backend enforces access on every protected route. Runtime uses a same-origin bridge POST with the one-time ticket in a form body, then the registered external HTTPS origin in a sandboxed iframe. The bridge has a per-response nonce and origin-specific CSP. It does not download the product to SysOne. Direct browser entry to the bridge is rejected; fetch metadata is defense-in-depth, not hardware attestation. A five-minute status check closes the shell on detected loss of entitlement; the external product must independently expire/revoke its own session. A stolen bearer ticket remains a risk until used or expired. Cross-site cookie/storage and frame policy require real integration tests. Do not place the product secret in a browser or in the SysOne catalog.

## Local verification

Use Node 24.22.3 as pinned by `.nvmrc`; the local Node 22.16.0 runner does not expose Argon2id. Do not replace Argon2id with an insecure fallback to make a test pass. Run `npm ci`, `npm run verify`, `npm run typecheck`, `npm run platform:test`, `npm run build`, `npm run platform:assets`. Changes to shell files must include regenerated `shell-hashes.js`. Run `python3 tests/platform/external-browser.py` with Python Playwright and Chromium. The browser test uses an intercepted external HTTPS test origin and real local backend exchange; real product server conformance is a separate gate. The sandbox browser blocked local navigation with ERR_BLOCKED_BY_ADMINISTRATOR during development; no browser PASS is claimed.

## Isolated staging (manual account access)

Select the SysOne Cloudflare account; never touch BilimUZ bindings. Confirm the free plan, existing resources, and domain before creating anything. Do not enable R2 or another service that can charge automatically under the zero-cost policy. Provision staging DB/KV/Worker only after checking the account's quota. Keep no billable resources enabled; the existing production wrangler configuration must not be used for isolated testing. Staging migrations must include `database/schema.sql`, `database/migrations/project_one_design.sql`, `database/migrations/project_one_platform.sql` and `database/migrations/project_one_external.sql` in order for a new empty database. For an existing database, take and verify a backup, inspect its existing schema, and apply only reviewed pending migrations. The external migration removes the global XP trigger, not historical awards. `tools/platform/staging-config.mjs` still expects R2 resources and requires a separate zero-cost deployment revision; do not run it blindly. External Web products need no launcher-side package storage. Product-specific hosting, multiplayer, anti-cheat and data remain with the product. Never add actual BilimUZ or paid packages before integration acceptance.

## Release blockers

Real Node 24 full suite, full build, browser test, Cloudflare account access, actual isolated D1 migration, product backend adapter (including BilimUZ), package storage policy, protected Windows native runtime/key delivery/offline lease and product-side anti-cheat. The development branch is not production-ready. No live payment, production deployment or real Windows validation is claimed.
