# Launcher OS — lightweight scope and product security contract

Status: first implementation increment; not a production release. This policy supersedes conflicting earlier scope in the 25-module concept.

## Platform boundary (SYS-POLICY-006)
Only distribution, catalog, identity, entitlements, Bucks, updates, launch, owner administration and platform security belong to the ecosystem. Product-owned social, multiplayer, chat, XP, achievements, media streaming and cloud saves must run on the product's own infrastructure, not the launcher. Existing records are retained pending a reviewed migration; no destructive database changes in this increment. Membership and legacy APIs need separate review. No new paid service or billable storage is authorized.

## SYS-POLICY-007: protected launch
- Owner or specifically authorized Admin alone can publish a product. No arbitrary EXE upload or untrusted publisher.
- Native product format: proposed .sopkg container, signed manifest, versioned content hashes, authenticated encrypted chunks, product-specific key wrapping, verified SDK handshake. Existing signed-package format is not yet this encrypted format. Keep signing private keys out of client, repository and public assets.
- Backend authorizes entitlement and version before issuing a short-lived, single-use, product/session/device-bound launch grant. For offline products use bounded signed offline leases and device-protected local keys. Expired, revoked (when known), mismatched and modified packages fail closed. No claim of instant offline revocation.
- Native runtime must be integrated with the product, not generic window reparenting. Do not publish unsupported native engines until Windows conformance tests pass. A custom extension alone is not protection. An administrator controlling their own PC may still extract decrypted code or bypass local checks; no absolute DRM guarantee.
- External web products remain on their own hosting. The external origin must verify a signed audience-bound exchange, redeem a one-time grant server-side and protect every private page/API. No secrets in URL, no trust in User-Agent, iframe headers or hidden links alone. Public external sites cannot be made launcher-only without their own backend changes. Browser runtime is allowed only in the authenticated SysOne shell for supported web editions, not as unrestricted direct links.
- Anti-cheat is product-managed: server-authoritative validation for competitive sessions, replay and integrity checks, rate limits, audited sanctions and appeal. Launcher checks package/entitlement integrity; it does not scan arbitrary private files or install invasive kernel drivers. Offline scores remain untrusted.
- Reject unauthenticated/unentitled launch, tampered signatures/chunks, reused tickets, wrong audience/device, expired grants, unauthorized publishing. Test independent product integration, offline expiry, product-owned server authorization and Windows native runtime before claiming completion.

## Current increment
The v1 social, global achievement and cloud endpoints return HTTP 410 before database access. Removed matching quick links, public account discovery, badge/quota owner actions, and updated shell cache integrity hashes. Seven route denial tests added. Existing cryptographic package validation and commerce remain intact. Historical data, legacy endpoints, badge triggers, external URL adapters, encrypted packages, product-side anti-cheat, provider/storage selection, native conformance and production deployment remain follow-up work.
