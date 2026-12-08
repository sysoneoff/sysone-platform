# External Developer Distribution Kit (V20.6)
External developers may deliver their own Windows game build, with an independent EOS Product or custom multiplayer. This is a local intake tool, not a developer account or upload portal. Only authorized Owner/Admin may register and publish; the platform signing key stays with the authorized signer.

## Developer
1. Export the Windows x64 game into a clean standalone directory (EXE, PCK/DLL/assets as needed). Use the common runtime SDK if desired. Include the game's own licensed provider libraries and its own public configuration. Do not include source-control metadata, signing keys, server credentials, .env files, or debug tokens. Filename checks are not a complete secret scanner.
2. Make request.json outside the build using the sample below. Product and version must be agreed with Owner. All distribution mirrors must be dedicated to this game; GitHub release repos must be public, or propose canonical HTTPS origins (not yet enabled for live publication).
3. Run from the SysOne repository:
   node tools/platform/developer-submission.mjs prepare /path/to/build /path/to/request.json /path/to/submission.json
4. Transfer build directory and submission.json through a trusted private channel to Owner. No platform signing key or SysOne API token is needed. This command makes no remote writes.

## Owner/Admin
Run node tools/platform/developer-submission.mjs verify /path/to/received-build /path/to/submission.json
This only rehashes a local build and checks the inventory. The report is unsigned; it cannot authenticate the developer, prove domain/EOS ownership, scan malware, prove a valid PE executable or establish real gameplay. Review ownership and distribution rights, inspect and scan the build in an isolated environment, and obtain independent Windows/provider QA. Use a stable, access-controlled copy for signing; the inventory tool is not hardened against a concurrently hostile filesystem.
For supported GitHub targets use existing authorized Product Publisher or distribution-publish.mjs prepare/prepare-encrypted, verify and upload procedures. Do not share signing keys or private registration JSON with developers. Use encrypted packaging for paid products; never publicly upload raw paid builds. HTTPS preparation stays offline until the backend release gate and physical QA are approved.
Owner creates/registers the signed package and catalog entry through the existing authorized workflow. The current game registry requires a live GAME; after publication explicitly record developer name, mode and provider in Owner Center, with current revision and legacyBase from the live registry, and enable multiplayer only after provider acceptance. Until then the game must gate its multiplayer on the optional runtime snapshot and build binding. The unsigned report does not set revisions, enable multiplayer or automatically publish anything.

## Example request.json (fictional IDs; replace all values)
```json
{
  "schema": 1,
  "product": "your-game",
  "version": "1.0.0",
  "entry": "Game.exe",
  "distribution": {
    "provider": "github-releases",
    "repositories": [
      "your-studio/your-game"
    ]
  },
  "integration": {
    "developerName": "Your Studio",
    "mode": "both",
    "provider": "eos",
    "protocol": "1.0",
    "maxPlayers": 6,
    "eosOwnership": "external",
    "eosProductId": "replace-product",
    "sandboxId": "replace-sandbox",
    "deploymentId": "replace-deployment",
    "clientId": "replace-client"
  }
}
```
For singleplayer, integration contains only developerName, mode=singleplayer, provider=none. For custom multiplayer, use mode=multiplayer or both, provider=custom, protocol and maxPlayers, no EOS fields. For EOS use the exact game-owned public identifiers. No developer can self-enable or change live settings through the kit.

This increment adds offline intake and verification, not a remote submission service, actual EOS SDK build, publisher key delegation or release. No new schema or deployment required for the tool.
