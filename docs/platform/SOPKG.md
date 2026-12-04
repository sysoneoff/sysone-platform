# SOPKG v1 — cryptographic container foundation (experimental)

`tools/platform/sopkg.mjs` provides a real, streaming, non-executable encrypted package container. It is not yet a distributable SysOne product or an integrated Windows DRM engine. Existing signed schema-1 packages remain readable and unchanged. Never publish content keys or publisher private keys in Git, release assets, browser code or logs.

## Format

- Magic `SOPKG001` (8 bytes), big-endian manifest length and signature length (4 bytes each).
- UTF-8 JSON manifest (up to 4096 bytes), RSA-PSS/SHA-256 signature, then AES-256-GCM encrypted records.
- Manifest includes product, version, random 128-bit package ID, random 64-bit nonce prefix, plaintext size, 1 MiB chunk size, and plaintext SHA-256. Only the payload is confidential; manifest metadata is visible.
- Each package has a fresh random 256-bit content key. Each record uses nonce prefix + 32-bit big-endian index. AAD is SHA-256 of signed manifest bytes + index; each record has a 128-bit GCM tag. Maximum payload 64 GiB. Files are streamed rather than buffered in full.
- RSA-OAEP/SHA-256 can wrap the content key for a registered device key, with package ID in the OAEP label. The wrap operation does not itself prove ownership or device identity.
- Metadata inspection verifies the publisher signature and total size, not every encrypted record. Full authenticated decryption and final digest verification must succeed before activation. The extraction helper creates a new private staging file and removes incomplete output on failure; unlink is not secure erasure. Never extract to a public or untrusted directory.

## API

`sealPackage({source,output,product,version,signingKey})` returns `{manifest,contentKey}`. The caller must persist the key separately in a protected owner-side key vault or an approved secret store. `inspectPackage({source,publisherKey,expected})` verifies signed metadata. `wrapContentKey(contentKey,devicePublicKey,packageId)` and `unwrapContentKey(wrapped,devicePrivateKey,packageId)` use RSA-OAEP. `decryptPackage({source,output,publisherKey,expected,contentKey})` verifies and extracts a payload into a new private file. Pass expected product, version and package ID from a verified entitlement; never trust user-provided metadata alone.

Run `node --test tests/platform/sopkg.test.mjs` with the pinned Node version. Test covers multi-chunk round trip, wrong signer, wrong product, wrong device, incorrect package binding, wrong key, modified ciphertext/header, truncation, cleanup and overwrite prevention.

## Not yet integrated

Owner package publication, signed external-storage manifest, encrypted key vault, entitlement-based key delivery, device enrollment and proof of possession, signed offline leases, key rotation/revocation, Windows DPAPI/TPM-backed key storage, and Godot/other native SDK adapters require additional implementation and real Windows qualification. No arbitrary EXE execution is enabled. No server or paid storage has been provisioned. A device administrator can inspect decrypted code/memory; absolute DRM or anti-cheat is not guaranteed. Product multiplayer remains product-owned.
