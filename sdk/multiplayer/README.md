# SysOne Multiplayer SDK — integration contract (phase 1)
One shared SDK implementation is intended for all first-party native games. Each standalone game has its own EOS Product, Sandbox, Deployment and restricted public-game Client. Never share trusted-server credentials with a game. One organization in Epic Developer Portal; no dedicated server is provisioned.
 
## Implemented platform boundary
Owner Center manages non-secret identifiers through GET/POST /api/v1/owner/multiplayer (catalog.write plus step-up MFA). POST /api/v1/multiplayer/config with {"product":"game-id"} is a same-origin authenticated Launcher request; it checks a live GAME edition, ownership and family launch approval. Response is configuration only, never an EOS token. runtimeVerified is deliberately false.
The game must not receive the SysOne browser session cookie. A future native launch bridge must pass configuration and product-scoped short-lived authorization securely. The current Windows runtime is not an arbitrary native EXE host.
 
## Native adapter contract (not implemented)
- initialize(config), tick(), loginWithConnect(), logout(), shutdown()
- createLobby(maxPlayers, visibility, protocol), findLobbies(), joinLobby(id), leaveLobby()
- openPeer(socket), sendPacket(peer, channel, bytes, reliability), pollPackets(), closePeer()
- Host is authoritative; validate membership, message size, protocol, input and rate. Do not trust a host for global commerce or entitlement records.
- EOS Connect authentication and PUIDs are required. A SysOne ID alone is not an EOS token. Choose a supported identity provider; native client obtains credentials using the official SDK and restricted client policy.
- EOS P2P handles NAT and relay; game simulation, snapshots, save ownership, reconnect and host migration belong to the game. Lobby ownership migration is not simulation migration.
- No global friends/chat/lobby service is restored in the Launcher. Game-specific lobbies stay separate by product/deployment/protocol.
- Start with MILLION PIECES, 2–6 players; test two independent networks, relay, host quit, version mismatch, reconnect, unauthorized join, and 6-player load.
 
## Activation gates
Epic account and organization, registered product, client policy and official native EOS SDK installation are required. Do not commit client secrets. EOS native SDK must be linked and packaged according to Epic license; no redistribution of SDK source in this repo. Browser games require a separate supported transport solution.
 
Official docs:
https://dev.epicgames.com/docs/dev-portal/product-management
https://dev.epicgames.com/docs/epic-online-services/eos-fundamentals/client-and-client-policy/client-policy-guide
https://dev.epicgames.com/docs/epic-online-services/multiplayer/nat-p2p-interface/p2p-guide/p2p-intro
https://onlineservices.epicgames.com/licensing

## V20.1 coordination increment
See ../../docs/platform/V20.1-GAME-ARCHITECTURE.md for the optional product-scoped lobby API. No native SDK bridge or EOS data transport yet. Singleplayer games do not call multiplayer APIs.

## V20.4 architecture decision
The universal multiplayer adapter plan above is superseded. Each first-party or external game owns its independently built EOS or custom SDK integration, lobby, matchmaking and gameplay transport. SysOne Runtime SDK remains common for launcher identity and license context only. No Epic credentials are transferred to SysOne. See docs/platform/V20.1-GAME-ARCHITECTURE.md for the explicit integration registry and compatibility rules.

## V20.5 Godot game integration kit
The common addon supports optional game.integration via the local native host; see ../godot/README.md. Each game's own build pins its public provider configuration and validates it against the current launcher snapshot before initializing its own provider. Do not use a global shared multiplayer implementation, transfer credentials to the launcher, or treat runtimeVerified=false as a successful EOS login. Actual native EOS integration, per-product build and real network testing remain game-specific.
