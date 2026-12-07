# Remaining integration gate — V11E / V12A / V13
## Implemented in this batch
- Publisher revocation regression coverage for draft mutation, distribution registration and target access, and delegated administrator cannot inspect Owner-only encrypted distribution readiness.
- Windows WebView2 test-profile cleanup uses bounded retries for delayed subprocess file locks, preserving actual assertions and failure on persistent lock.
- Separate Android signed descriptor (android.apk/1), owner/delegated registration through owner/android-package, free-only catalog publication and mobile/catalog + authenticated owned mobile/distribution/{id}. Uses existing edition/package records, no new migration. Public GitHub APKs cannot enforce paid access. Old desktop catalog/library hide mobile-only entries. Default flag SYSONE_ANDROID_DISTRIBUTION_ENABLED is OFF. Do not enable until device/client and publisher tests pass.
## Release gates not waived
- Android native Kotlin app, external-browser auth, install consent, exact SHA-256/size/APK certificate and package identity checks on device, update signing continuity, user-installed app lifecycle, signed APK publishing and actual end-to-end tests. Paid Android design is still disabled. Metadata tests do not certify a real APK.
- Windows Actions all-green at exact candidate commit; test the installed launcher on actual Windows 10/11 PC. Build next version (not overwrite 1.0.4), sign exact artifact locally with existing release key; publish only after acceptance; no Authenticode certificate currently. Existing Early Access release stays unchanged.
- Real product upload (free test product in isolated environment), live payment merchant and sandbox isolation, backup restore drill, performance/accessibility and visual acceptance. Do not enable paid distribution or sandbox credit on live customer data.
- Do not rotate keys, disclose secrets or modify existing releases. No extra paid services or migration added.
