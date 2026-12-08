# Individual Game SDK Generator — V20.7

The generator emits a separate Godot integration kit for one game. It copies only the six versioned runtime addon files, generates a strict public build dictionary and emits a local SHA-256 inventory. It never downloads EOS libraries, authenticates to Epic, writes a database, signs a game, or grants publication. A separate Epic Product and provider implementation remain game-owned. First-party and external EOS identifiers are supported; custom and singleplayer do not require EOS.

## Generate
Create a JSON file outside your game with exactly the build keys agreed with Owner. Example fictional EOS configuration:
```json
{"product":"your-game","mode":"both","provider":"eos","protocol":"1.0","maxPlayers":6,"eosOwnership":"external","eosProductId":"replace-product","sandboxId":"replace-sandbox","deploymentId":"replace-deployment","clientId":"replace-client"}
```
For a first-party EOS account use eosOwnership=sysone. For custom, omit all five EOS fields, use provider=custom. For singleplayer, supply only product, mode=singleplayer and provider=none. Product IDs, protocol, player cap and deployment IDs are real values agreed with Owner, not the sample. Do not include provider secrets, tokens, enabled, revisions or account metadata.
```sh
node tools/platform/game-sdk-generator.mjs generate /path/to/config.json /path/to/new-kit
```
The output must be a new directory with an existing parent. It never modifies an existing game project; if generation fails partway, inspect the partial output and use a new directory. Review the generated files then merge addons/sysone and sysone_game into the game manually. Enable the plugin or register the existing autoload. Never overwrite your project settings or another autoload.

```gdscript
const GameBuild = preload("res://sysone_game/build_config.gd")

func can_enter_multiplayer() -> bool:
    if not GameBuild.HAS_MULTIPLAYER:
        return false
    var result := await SysOne.read_game_integration()
    if not result.get("ok", false):
        return false
    return SysOne.matches_multiplayer_build(result.integration, GameBuild.BUILD_CONFIG)
```
Use this before creating/joining a session; only on true initialize the game's own EOS/custom multiplayer. A matching snapshot is not proof of provider authentication or gameplay connection. React to lost runtime/provider connection. For singleplayer or Both, do not require this check for the singleplayer menu. Keep the explicit editor development mode independent from licensed launch. The generated inventory is informational, not signed or authoritative.

## QA
```sh
node --test tests/platform/game-sdk-generator.test.mjs tests/platform/developer-submission.test.mjs
python3 sdk/godot/tests/generated-kit.py --godot /usr/local/bin/godot
```
The headless script compiles four generated configs and checks their compatibility with the existing Godot helper, not actual provider networking. The Windows case-insensitive filename fixture uses exclusive creation and verifies original contents if the filesystem rejects the duplicate spelling. No security check has been disabled.
