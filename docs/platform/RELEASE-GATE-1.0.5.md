# SYSONE Windows 1.0.5 — candidate gate
This replaces the build target only. Public Early Access 1.0.4 and its signed manifest are unchanged. Do not overwrite the 1.0.4 release or reuse its signature.
- Exact branch commit must pass platform, physical C# and WebView2 tests, staging install/uninstall, online build and independent pinned key checks.
- Download SysOne-1.0.5-TRUSTED-CANDIDATE artifact with its release-evidence.json; independently compare bytes, SHA-256, version, source commit and both public key fingerprints.
- Real Windows test: clean install, sign-in, Store, native/free test product install/launch/update/repair/rollback, close/reopen, uninstall keeping saves. Test 1.0.4 upgrade separately; no auto-update publication before approval.
- Sign exact accepted installer offline with existing release-private.pem; use tools/platform/sign-launcher-update.mjs version 1.0.5 and verifyUpdate. Never copy private keys into repo. Publish tag launcher-v1.0.5 only after approval, re-download and compare public asset before replacing stable.json. Existing Authenticode limitation remains.
- Android is independent debug QA; no production Android APK or mobile flag promotion. Android signer is separate from product RSA trust.
