# SYSONE v3 implementation checkpoint
Authoritative design: SYSONE Master Concept v3.0 / SYSONE-v3/DECISIONS.md and FEATURES.json in the user-provided Handoff Pack. Baseline UI-01 d16b217 passed CI 49631678564 but failed Owner visual acceptance. No static Home category tabs. Store, Help, Library and products share one rail. All scope remains mandatory where supported; unsupported hardware/provider features must be clearly blocked rather than simulated.

|Batch|Scope|State|
|---|---|---|
|V3-01|A03–A06, A10, B01–B04, C01/C05 — native shell, unified Home, Help, Store category, bottom controls|CI PASS 49642665207 (259bcd2); Owner acceptance pending|
|V3-02|A01/A02/A07–A09, B05–B06, C — Boot, profiles, artwork transitions, Smart Hub, product hub, Control Center cards|IN PROGRESS: V3-02a source candidate|
|V3-03|B07–B10, D/K — Library collections, complete Store, Settings, input, accessibility, sound and motion|OPEN|
|V3-04|E/F/G — runtime, SDK, capture, media, storage, downloads, updates and SIRE|OPEN|
|V3-05|H/I/J — AEGIS, social, multiplayer, saves, family, companion|OPEN / provider gates|
|V3-06|L/M/N/O — all 25 Owner modules, commerce locked, shared API, infrastructure|OPEN|
|V3-07|P + QA_MATRIX/DEPLOYMENT_RUNBOOK — signed release, staging, recovery, device QA, production|BLOCKED pending gates|

The grouped batch list is sequencing, not a substitute for the 160 feature dossiers. Verify exact feature IDs in the handoff before implementation. Existing WinUI build, compatibility host, SDK and backend are reuse candidates; CI success is not production acceptance. Windows CMD is the Owner's local command interface. No Codex call or production deployment in V3-01. Keep existing signed package trust and account rules. Do not change router progress for manual UI commits.

## V3-02a
- A09: Smart Hub typed Home tile and native snapshot surface, actual OS drive space (worker), catalog freshness, active-session flag, trust-key availability and motion; direct Library/Settings routes. No simulated metrics or private account details. Custom widget layouts, live downloads/battery/social widgets remain open.
- B06: validated public screenshots (max 8), publisher minimum/recommended fields and trailer availability projected into Product Hub. Bounded existing artwork loader; clears on Back. No trailer streaming, autoplay or compatibility claims. Persisted catalog strips media URLs and metadata.
- A02/C06: corrected profile Back label, existing credential login retained; sign-out through Library waits for queue retirement and clears previous account display/ownership state, blocks active product/storage mutation. Persistent multi-account selector and secure token vault remain open.
- A01: current original BootOverlay retains Skip, 2.5 s safety fallback and reduced-motion behavior. No replacement artwork. A07 crossfade, A08 spaces, richer B05/C cards and C03–C10 remain open. CI and Owner tests required. No deploy or router progress changes.
