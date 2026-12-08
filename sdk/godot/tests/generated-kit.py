"""Compile and check actual generated Godot kits in isolated temporary projects."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[3]
EOS = dict(product="fixture-eos", mode="both", provider="eos", protocol="1.0", maxPlayers=6,
           eosOwnership="external", eosProductId="product-eos1", sandboxId="sandbox-eos1",
           deploymentId="deploy-eos1", clientId="client-eos1")
CASES = [EOS, dict(EOS, product="fixture-first", eosOwnership="sysone"),
         dict(product="fixture-custom", mode="multiplayer", provider="custom", protocol="2", maxPlayers=4),
         dict(product="fixture-solo", mode="singleplayer", provider="none")]
SCRIPT = """extends SceneTree
const Build = preload("res://sysone_game/build_config.gd")
const Integration = preload("res://addons/sysone/game_integration.gd")
func _initialize() -> void:
	var config: Dictionary = Build.BUILD_CONFIG
	if config.product != Build.PRODUCT or config.mode != Build.MODE or config.provider != Build.PROVIDER:
		quit(1)
		return
	var snapshot := config.duplicate(true)
	snapshot.merge({"status": "configured", "revision": 1, "enabled": Build.HAS_MULTIPLAYER, "transport": "game-managed", "runtimeVerified": false})
	if not Integration.valid(snapshot, Build.PRODUCT) or Integration.matches_build(snapshot, config) != Build.HAS_MULTIPLAYER:
		quit(2)
		return
	snapshot["product"] = "wrong-game"
	if Integration.matches_build(snapshot, config):
		quit(3)
		return
	print("GENERATED_KIT_PASS ", Build.PRODUCT)
	quit()
"""
def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--godot", required=True)
    args = parser.parse_args()
    env = {k: v for k, v in os.environ.items() if not k.startswith("SYSONE_")}
    for config in CASES:
        with tempfile.TemporaryDirectory(prefix="sysone-generated-") as directory:
            root = Path(directory)
            source, kit = root / "config.json", root / "kit"
            source.write_text(json.dumps(config), encoding="utf-8")
            subprocess.run(["node", str(ROOT / "tools/platform/game-sdk-generator.mjs"), "generate", str(source), str(kit)], check=True, timeout=15, env=env)
            (kit / "project.godot").write_text('config_version=5\n[application]\nconfig/name="Generated SDK Fixture"\n', encoding="utf-8")
            (kit / "check.gd").write_text(SCRIPT, encoding="utf-8")
            result = subprocess.run([args.godot, "--headless", "--path", str(kit), "--script", "res://check.gd", "--max-fps", "60", "--quit-after", "600"],
                                    capture_output=True, text=True, errors="replace", timeout=25, env=env)
            combined = result.stdout + "\n" + result.stderr
            if result.returncode or "GENERATED_KIT_PASS " + config["product"] not in result.stdout or any(x in combined for x in ("SCRIPT ERROR", "Parse Error", "Failed to load script")):
                raise RuntimeError(combined[-12000:])
            print("PASS", config["product"], flush=True)
    print(f"GENERATED GODOT KITS: {len(CASES)}/{len(CASES)} PASS")
if __name__ == "__main__":
    main()
