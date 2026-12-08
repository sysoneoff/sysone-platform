# V14–V15 final acceptance gate
Do not publish automatically. Both CI workflows must pass at the same exact commit. Windows version 1.0.5 trusted candidate, Android 0.4.1 debug QA. Download the candidate artifacts into fresh directories. From repository root:
node tools/project-one/verify-release-candidate.mjs windows /path/to/windows EXACT_COMMIT 1.0.5
node tools/project-one/verify-release-candidate.mjs android /path/to/android EXACT_COMMIT 0.4.1
Integrity verification is not device acceptance or code signing. Windows clean install and 1.0.4 upgrade, authentication, native product installation, delta update, rollback and uninstall; Android device API 28 and recent API, background pause/resume, process death, free/paid isolated test APK, signer rejection, revoked entitlement, refund, and OS install consent. Android APK release needs a persistent operator-owned signing keystore; debug cannot be published as production. Windows signed update manifest requires offline release private key; do not publish over 1.0.4 or promote untested 1.0.5. Existing public release stays unchanged. No merchant secrets in repo. Before enabling live Click, confirm merchant contract, official response semantics, fiscal receipts, real small payment and refund/reconciliation with provider; separate sandbox DB. No Telegram bot credentials provided. Backup and restore in a clean room; never restore over live DB. Test on target UHD630 for real FPS, no claims from CI. Real products not yet provided; no fabricated Store entries. Paid Android distribution protects encrypted downloads only; product-specific license integration remains required if independent launch must be restricted.

## Local release signing
Android CI additionally compiles an unsigned non-debug APK, with lintRelease and unsigned evidence. The new CI commit may differ from the earlier Windows candidate due to tooling-only edits. Record both exact commits and never substitute a different binary. Download SysOne-Android-UNSIGNED-RELEASE from a successful run into a fresh directory; use Android SDK build-tools 35.0.0 and JDK 17 locally. Run:
bash tools/project-one/sign-android-release.sh UNSIGNED_DIR EXACT_COMMIT 0.4.1 NEW_OUTPUT_DIR
The script creates or reuses a persistent PKCS12 signing key outside the repository, pins the certificate, prompts locally for passwords, verifies zip alignment, APK identity, signature, and writes separate signed evidence. Keep the keystore and certificate pin backed up offline. Never upload keys or passwords. An installed debug APK has a different certificate; uninstalling it to install the release may remove local application data. No automatic uninstall, publish or deployment.
Windows 1.0.5: verify the existing candidate from b848dc500f04ad65f55ccd9495c1590718e888fe, create a separate output directory, and use sign-launcher-update.mjs with the existing release-private.pem; compare exported public key to the pinned release trust. This signs the update manifest, not Authenticode. Do not activate stable.json before device acceptance and public release asset byte verification. The existing 1.0.4 signed manifest expires December 21, 2026; renew if promotion is deferred.

## V18.1 — Refresh candidate after Owner Studio V2
The 1.0.5 draft uploaded before Owner Studio V2 is retained as historical evidence, not approved for publication. Windows packages embed the web shell, so trigger QA for public/project-one changes and release tooling changes. Both workflows also trigger on either workflow definition change. Windows QA must reject stale committed shell hashes and compare the packaged Owner Studio shell files byte-for-byte to the checkout. Download a new trusted candidate only from a successful Windows run at the exact new commit and run verify-release-candidate.mjs; do not overwrite the old local candidate, draft asset or signed update manifest. Test the new binary on physical Windows before replacing draft bytes, then re-sign its update manifest with the existing offline key. A version label alone does not identify a candidate. Android existing signed candidate remains unchanged and unapproved; if a newer binary is selected, sign and verify it separately and update pinned approval metadata only after acceptance. No release publication, deployment or live payment activation in this change.

## V18.1 checkout integrity correction
Windows QA run 47993994184 stopped during shell verification because Git checkout converted text shell files to CRLF. Pin LF for hashed text assets in repository .gitattributes, preserving binary bytes. Continue to hash raw files and retain the committed hash diff gate. Do not bypass checks or regenerate an alternative platform-specific manifest. A new CI run and physical acceptance are mandatory before any draft replacement.

## V19.2 — Release readiness record (2026-12-08, operator logs)
Status: **HOLD — physical acceptance and real product integration pending.** This record supersedes older candidate references above, not the publication gates.

| Component | Evidence | Status |
| --- | --- | --- |
| Windows 1.0.5 trusted candidate | CI run 47994533804, commit 9832f80f32c49f5c0c2c1d7dec82afb94de3e47e; 3858563 bytes; SHA-256 6bd78efaaa4e5742737de4286e447fe5af22c6d067041e1423247e4c2f51197c | CI and local byte verification passed; physical acceptance pending |
| Android 0.4.1 (code 5) | CI run 47994533806, same commit; signed APK 2127157 bytes; SHA-256 c9e938d800ef345e1b1da78ca541e4f68e9406da0195a00f8d9e3f7f6a501387 | Signed candidate verified locally and recovered from draft; physical acceptance pending |
| Platform regression | db82edb23df0adcc2694745a419023198d509614, operator reported 194/194 and TypeScript pass | Automated only |
| Live backend | 60f7fa702cc1f393b449dc6ff83c254de95cb853; deployment b230f3cd-1b18-40e3-aaea-3f07dbc902a2; health returned connected DB on 2026-12-08 | Health only, not full production acceptance |
| Backup | Encrypted D1 export verified by isolated SQLite replay | No live restore; KV, secrets and external assets not covered |
| Dependencies | npm audit --omit=dev --audit-level=high reported 0 vulnerabilities on 2026-12-08 | Snapshot, not independent pentest |
| Trust | Separate RSA 3072-bit product and update keys; live 1.0.4 manifest verified | Existing stable manifest expires 2026-12-21 03:07:14 UTC |
| Drafts | Both launcher-v1.0.5 and android-store-v0.4.1 still drafts | Do not publish or overwrite |

Candidate-source to regression-source comparison contains distribution publisher CLI, external backend authorization, tests and documentation changes; no embedded shell or Android source changes. Do not relabel candidate binary provenance with the newer test commit. Any future embedded client or relevant build dependency change requires new candidate QA.

Recovered binaries are byte-verified, not a complete evidence bundle. Keep the exact successful CI evidence, APK signature evidence and signed manifest alongside the binaries in protected operator storage. If the signed candidate update envelope is missing or expires, regenerate it with the existing offline release key, never a replacement trust key. Before changing the public stable pointer, compare the public downloaded installer against the signed manifest and complete device acceptance. If promotion is deferred, renew the current 1.0.4 manifest against its exact existing public installer bytes before expiry; do not promote a different version as a workaround.

### Outstanding acceptance
- [ ] Physical Windows clean installation, 1.0.4 upgrade, login, native runtime install/launch/update/rollback/uninstall and performance.
- [ ] Physical Android installation, supported API range, lifecycle, free/paid product and signature/refund tests.
- [ ] Real product-specific SDK/license integration, beginning with one actual product supplied by the operator; no live QA catalog entries.
- [ ] Independent security review and production IAM review; live CLICK merchant contract and payment/refund reconciliation before enabling paid top-ups.
- [ ] Operator acceptance tied to exact candidate digests; public release and update pointer verified before enabling downloads.

No automatic publication, deployment, payment activation, database mutation or client rebuild is authorized by this readiness record.
