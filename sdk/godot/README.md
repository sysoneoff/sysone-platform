# SYSONE Godot SDK v1
Targets Godot 4.3+ using built-in GDScript and StreamPeerTCP; no native extension, external library, provider SDK or additional server. Windows desktop products use the existing signed windows.exe/1 runtime and the local capability protocol in ../windows/README.md. Linux/editor development is supported only as a separate local mode, not as Windows EXE compatibility or a licensed session.

## Install into your game
1. Copy the entire addons/sysone directory into your Godot project's addons directory.
2. Enable SysOne SDK in Project > Project Settings > Plugins. The plugin registers the SysOne autoload. Alternatively register res://addons/sysone/sysone.gd manually as SysOne; do not overwrite another autoload.
3. Use a windowed Windows x64 export for the existing Launcher runtime. Package and sign the exported EXE and PCK together using the distribution CLI. Do not copy this test project's project.godot over your game.
4. Read the current context after status becomes connected. Signals may already have fired by the time a scene enters: check get_status() first and connect to status_changed for later changes.

After your scene or service initializes, a product without a visible top-level window may call `await SysOne.signal_ready()`. This cooperative signal is accepted only for the live launcher session. A visible window remains the normal readiness path; see ../windows/README.md.

## Example
```gdscript
func _ready() -> void:
    SysOne.status_changed.connect(_on_sysone_status)
    _on_sysone_status(SysOne.get_status())

func _on_sysone_status(status: String) -> void:
    if status == "connected":
        var context := SysOne.get_context()
        print("Product: ", context.product)
        # Use SysOne.get_player_id() for game-local player identity.
        # Save under SysOne.get_save_directory(), not the installation folder.
    elif status == "development":
        # Only local test saves; no purchase, identity or cloud entitlement.
        pass
    elif status in ["disconnected", "unavailable"]:
        # Pause or show your game's launcher-required screen if desired.
        pass
```

Methods: get_status(), is_connected_to_launcher(), is_development(), get_context(), get_player_id(), get_save_directory(), await refresh_context(). Signals: status_changed(status), context_ready(context), connection_lost. Startup reads a valid environment and requests context asynchronously; real-time heartbeat every 15 seconds, independent of game time scale, max 4-second request, no overlapping requests, no frame-by-frame network requests while idle. On failure context is cleared; automatic reconnection uses the same per-launch capability. The SDK has no direct cloud or admin APIs. No account cookie, raw account ID or encryption key is supplied. Nonce is memory-only; never log it. This is cooperative integration, not an OS sandbox, DRM or proof of process identity. The game decides how to react to lost connection; local saves are not encrypted or uploaded by this addon.

## Cooperative checkpoints

After connecting, call `await SysOne.discover_methods()` and check for `session.poll`, `session.saved` and `session.restored`. If your game supports checkpoints, call `await SysOne.poll_save_session()` from a real-time timer about twice per second. Each successful result has `saveRequest` and `resumeSlot` strings, either of which can be empty. Retry a busy poll on the next timer tick. A transport failure during a cooperative session request clears the cached context immediately; a well-formed rejected request does not. After reconnection, validate the current context before using it. Supporting launchers require a poll within the last eight seconds for Save and exit; after a pause, resume polling when your save handler is ready. No outstanding save deadline is extended.

On a nonempty `resumeSlot`, load and validate the matching local save, call `await SysOne.acknowledge_restore(slot)`, and signal ready after initializing the restored scene. On a nonempty `saveRequest`, write the checkpoint with your game's save code. Call `await SysOne.acknowledge_save(request_id, slot)` with the new local slot and call `get_tree().quit(0)` after confirmation. Keep any prior checkpoint usable when a new attempt fails. Once restore acknowledgement succeeds, supporting launchers stop returning `resumeSlot` in later polls; save-and-exit is blocked until a requested restore is acknowledged. Duplicate acknowledgement for the same slot is safe. [Windows session contract](../windows/README.md#save-and-exit-and-quick-resume)

## Development
Explicitly enable boolean project setting sysone/allow_editor_standalone (default false) in a debug editor run; in project.godot add [sysone] and allow_editor_standalone=true (merge with an existing section if present). When all Launcher variables are absent, status is development and save directory is user://sysone-development; create the directory in your game before writing. Malformed or partial launcher context does not fall back to development. Exported games do not get this editor-only mode.

## Headless tests on Linux or Windows
From repository root:
```bash
python3 sdk/godot/tests/run.py --godot godot
```
Supply the actual Godot 4 binary path with --godot if it is not on PATH. Tests launch the isolated fixture project, not your game, and exercise fragmented success, wrong reply ID, wrong product context, denied response, oversized response, closed connection, and absent/malformed environment. The opt-in editor development mode is documented but needs a separate editor test. The mock host is loopback only and uses a fresh test nonce. These tests verify client protocol behavior, not Windows embedding or real entitlement checks. Native end-to-end Windows test and integration into individual game repositories are separate.

## Achievements
After Owner defines the achievement for this product, call `var confirmed = await SysOne.report_achievement("first", 1)` when the target progress changes. A false result can be retried later with the same absolute value; not an increment. No offline queue or reward authorization. See ../../docs/platform/ACHIEVEMENTS.md.

## Cloud Save
Enable the account consent in Profile > Cloud Save. Owner must assign the product to a configured private storage pool. `await SysOne.cloud_upload("main", bytes, last_confirmed_version)` returns a confirmed revision, digest and size. `await SysOne.cloud_download("main")` returns verified bytes and revision, or `missing: true`. Optional version selects the current/previous snapshot. Save locally first; keep the last confirmed cloud revision in your game's local metadata. On a rejected or unconfirmed commit, fetch the cloud copy and resolve the conflict before retrying. Never blindly replace local progress; no automatic merge or filesystem writes. Transfers are asynchronous and directly target the configured storage Worker, not the Launcher API. Game controls checkpoint timing and retries; don't upload every frame. This SDK is not a background autosave service. Live Windows/Godot/R2 testing required.

## V20.5 — Individual game integration
The common SysOne addon remains a launcher context client, not an EOS SDK. Each game builds its own provider implementation and config. After `connected`, request a live snapshot when entering the multiplayer menu:
```gdscript
var result := await SysOne.read_game_integration()
if not result.get("ok", false):
    # Old Launcher, busy, disconnected or server rejection: multiplayer unavailable.
    return
if not SysOne.matches_multiplayer_build(result.integration, GAME_BUILD_CONFIG):
    # Disabled, wrong provider/IDs/protocol/cap, legacy or mismatched product.
    return
# Only now initialize the game's own EOS or custom integration.
```
Define GAME_BUILD_CONFIG inside your own game. Required exact keys: product, mode, provider, protocol, maxPlayers; EOS additionally requires eosOwnership, eosProductId, sandboxId, deploymentId, clientId. Values must match Owner Center. No secrets in this dictionary. The helper does not initialize EOS, authenticate users, create lobbies, prove entitlement independently or implement gameplay. Build-specific IDs and official SDK binaries remain the developer's responsibility. Use a fresh snapshot before starting/joining multiplayer; a previous match does not guarantee ongoing service. Treat connection_lost and provider failures appropriately in your game. Do not call this for standalone singleplayer gameplay. The headless fixture covers success, disabled, legacy, singleplayer, wrong product, wrong protocol/deployment, malformed and denied snapshots using a mock host only.

### V20.5 diagnostic retry
The fixture runner prints the engine version and active case, caps frame rate and process lifetime, rejects parse/load errors even on exit code zero and prints redacted stdout/stderr on timeout. Use `python3 sdk/godot/tests/run.py --godot /usr/local/bin/godot --case fragmented` to isolate the initial handshake, then omit --case for all 22 fixtures. The internal transport method is named request_runtime rather than call to avoid collision with Object.call. A timeout is not a passed fixture. This change does not by itself establish the original timeout's root cause.

## V20.7 — Generate a game-specific kit
See ../../docs/platform/INDIVIDUAL-SDK-GENERATOR.md. The offline generator copies the common addon and creates a separate public build configuration for each game. It does not provision or compile EOS itself.

### Cooperative checkpoint fixtures
Run `python3 sdk/godot/tests/run.py --godot /path/to/godot --case checkpoint-flow --case checkpoint-invalid --case checkpoint-disconnect`. These headless client tests cover discovery, restore confirmation, readiness, save request, fixture file written before acknowledgement, empty fields, malformed slot, denied request and disconnect. The host is a test double; no real game save format, Windows license, or packaged-game acceptance is asserted.

### Continuous compatibility QA
The native-platform development branch's Windows release QA workflow includes an independent Ubuntu 24.04 job that downloads the official Godot 4.5.1 stable Linux engine with a pinned SHA-256, checks its version, runs the full SDK fixture suite and compiles/checks the four generated game kits. This version is a pinned compatibility target, not a replacement for the engine used by individual games. A failed download, checksum, parser, fixture or generated kit fails the job. A pass establishes the tested headless client behavior only; real signed Windows game integration and provisioned multiplayer/storage services require separate acceptance.

### Cooperative EXE screenshot submission
When a player explicitly requests a screenshot in a native SysOne-launched Godot game, wait for `RenderingServer.frame_post_draw`, read the game's viewport image and call `await SysOne.submit_screenshot(get_viewport().get_texture().get_image())`. First check that discovery includes `capture.submit`. No automatic capture or global shortcut is installed. The addon writes a randomized temporary PNG under the current game save directory, submits its ID, byte count and SHA-256 through the scoped loopback SDK, then attempts to remove the handoff file. Host checks dimensions (at most 8.4M pixels), 8 MiB input limit and digest, enforces a two-second submission interval, and copies to the existing account/product Gallery with the capture writer budget. The game must provide an actual user-triggered action; the SDK is cooperative, not proof of user intent or an OS security sandbox. A timeout/rejected reply is not a confirmed capture; a completed copy can exist if the reply was lost. No arbitrary EXE capture or desktop capture. Real signed-game integration is still required.
