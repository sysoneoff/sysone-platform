# V11 — Product Publisher preflight
1. Update development/product-integration-1.0.4, run platform:assets, platform:test, typecheck.
2. In an authenticated browser on sysone.top open /api/v1/runtime/key. Save the JSON response as runtime-key.json, not the HTML page. This endpoint returns only the public modulus and exponent; never export browser cookies or private keys.
3. Run node tools/project-one/validate-public-key.mjs --match release-trust/product-key.json "$HOME/Downloads/runtime-key.json". This validates the schema and RSA policy and compares SHA-256 SPKI fingerprints. Mismatch, invalid data or missing file stops preflight; do not rotate keys automatically.
4. In Owner Center complete the MFA challenge, then inspect /api/v1/owner/distribution-readiness in the authenticated browser. signingTrust and keySchema must be true. For free products the wrappingKey/configured/enabled flags may remain false. Do not enable encrypted distribution or sandbox payments on customer data.
5. Check Distribution Server Manager registry and public repository probes. A probe is not proof of actual asset availability or write access. Do not publish synthetic products to the live store. Real payload acceptance and Windows device testing remain deferred.
6. Android APK publishing is a separate artifact/runtime flow; never register an APK as a Windows executable. See ANDROID-STORE-ROADMAP.md.
