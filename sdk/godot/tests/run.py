"""Run the Godot SDK in a real Godot process against bounded mock loopback replies."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import secrets
import socket
import subprocess
import tempfile
import threading
import time

ROOT = Path(__file__).resolve().parents[1]

BASE_CASES = ("fragmented", "wrong-id", "wrong-context", "denied", "oversized", "closed", "absent", "malformed")
INTEGRATION_CASES = ("integration-eos", "integration-custom", "integration-disabled", "integration-solo", "integration-legacy", "integration-wrong-product", "integration-invalid", "integration-extra", "integration-denied")


CHECKPOINT_CASES = ("checkpoint-flow", "checkpoint-invalid", "checkpoint-disconnect")
CAPTURE_CASES = ("capture-accept", "capture-deny")


def checkpoint_exchange(listener, nonce, directory, mode):
    def exchange(method, response, fields=None):
        client, _ = listener.accept()
        with client:
            client.settimeout(5)
            with client.makefile("rb") as reader:
                request = json.loads(reader.readline(4097))
            assert request["v"] == 1 and request["nonce"] == nonce and request["method"] == method
            expected = {"v", "id", "nonce", "method"}
            if fields:
                expected.update(fields)
                assert all(request.get(k) == v for k, v in fields.items())
            assert set(request) == expected
            if response is not None:
                if method == "session.saved":
                    assert (Path(directory) / "fixture-checkpoint.txt").read_text(encoding="utf-8") == "checkpoint-fixture"
                client.sendall(json.dumps({"v": 1, "id": request["id"], **response}).encode("utf-8") + b"\n")

    exchange("hello", {"ok": True, "methods": ["hello", "context", "session.ready", "session.poll", "session.saved", "session.restored"]})
    cap = {"capability": "save-exit/1"}
    if mode == "checkpoint-disconnect":
        exchange("session.poll", None, cap)
        return
    if mode == "checkpoint-invalid":
        exchange("session.poll", {"ok": True, "session": {"resumeSlot": "../invalid"}}, cap)
        exchange("session.poll", {"ok": False, "error": "fixture_denied"}, cap)
        return
    exchange("session.poll", {"ok": True, "session": {"resumeSlot": "previous"}}, cap)
    exchange("session.restored", {"ok": False}, {**cap, "slot": "wrong"})
    exchange("session.restored", {"ok": True}, {**cap, "slot": "previous"})
    exchange("session.ready", {"ok": True})
    exchange("session.poll", {"ok": True, "session": {"saveRequest": "b" * 32}}, cap)
    exchange("session.saved", {"ok": True}, {**cap, "saveRequest": "b" * 32, "slot": "main"})
    exchange("session.poll", {"ok": True, "session": {}}, cap)


def safe_output(value, nonce):
    if isinstance(value, bytes):
        value = value.decode('utf-8', errors='replace')
    value = value or ''
    if nonce:
        value = value.replace(nonce, '[REDACTED]')
    return value[-16000:]

def run_case(godot, mode):
    env = {k: v for k, v in os.environ.items() if not k.startswith("SYSONE_")}
    integration_case = mode.startswith("integration-")
    checkpoint_case = mode in CHECKPOINT_CASES
    capture_case = mode in CAPTURE_CASES
    expected = "unavailable" if mode in ("absent", "malformed") else ("connected" if mode == "fragmented" or integration_case or checkpoint_case or capture_case else "disconnected")
    env["SYSONE_TEST_MODE"] = mode
    env["SYSONE_TEST_EXPECTED"] = expected
    listener = None
    worker = None
    errors = []
    nonce = ''
    print('RUN', mode, flush=True)
    with tempfile.TemporaryDirectory() as directory:
        if mode == "malformed":
            env["SYSONE_SDK_VERSION"] = "1"
        elif mode != "absent":
            listener = socket.socket()
            listener.bind(("127.0.0.1", 0))
            listener.listen(1)
            listener.settimeout(8)
            nonce = secrets.token_hex(32)
            env.update(SYSONE_SDK_VERSION="1", SYSONE_SDK_PORT=str(listener.getsockname()[1]),
                       SYSONE_SDK_NONCE=nonce, SYSONE_PRODUCT="sdk-fixture",
                       SYSONE_SAVE_DIR=directory, SYSONE_RUNTIME="windows.exe/1")

            def serve():
                try:
                    with listener:
                        client, _ = listener.accept()
                        # Integration fixtures accept a second, independent request.
                        if not integration_case and not checkpoint_case and not capture_case:
                            listener.close()
                        with client:
                            client.settimeout(5)
                            with client.makefile("rb") as reader:
                                request = json.loads(reader.readline(4097))
                            assert request["nonce"] == nonce and request["v"] == 1 and request["method"] == "context"
                            if mode == "closed":
                                return
                            if mode == "oversized":
                                client.sendall(b"x" * 8192)
                                return
                            reply = {"v": 1, "id": "wrong" if mode == "wrong-id" else request["id"], "ok": mode != "denied",
                                     "context": {"product": "other-game" if mode == "wrong-context" else "sdk-fixture", "version": "1.0",
                                                 "player": "a" * 64, "saveDirectory": directory,
                                                 "runtime": "windows.exe/1"}}
                            raw = json.dumps(reply).encode("utf-8") + b"\n"
                            for part in (raw[:17], raw[17:81], raw[81:]):
                                client.sendall(part)
                                if part != raw[81:]:
                                    time.sleep(0.025)
                            # Match the native host: close immediately after the complete response.
                        if capture_case:
                            capture_client, _ = listener.accept()
                            with capture_client:
                                capture_client.settimeout(5)
                                with capture_client.makefile("rb") as reader:
                                    request = json.loads(reader.readline(4097))
                                assert set(request) == {"v", "id", "nonce", "method", "capability", "slot", "size", "digest"}
                                assert request["v"] == 1 and request["nonce"] == nonce and request["method"] == "capture.submit"
                                assert request["capability"] == "capture-png/1"
                                slot = request["slot"]
                                assert len(slot) == 32 and all(ch in "0123456789abcdef" for ch in slot)
                                png = (Path(directory) / (".sysone-capture-" + slot + ".png")).read_bytes()
                                assert png.startswith(b"\x89PNG\r\n\x1a\n") and len(png) == request["size"]
                                assert hashlib.sha256(png).hexdigest() == request["digest"]
                                capture_client.sendall(json.dumps({"v": 1, "id": request["id"], "ok": mode == "capture-accept"}).encode("utf-8") + b"\n")
                        if checkpoint_case:
                            checkpoint_exchange(listener, nonce, directory, mode)
                        if integration_case:
                            second, _ = listener.accept()
                            listener.close()
                            with second:
                                second.settimeout(5)
                                with second.makefile("rb") as reader:
                                    request = json.loads(reader.readline(4097))
                                assert request["nonce"] == nonce and request["v"] == 1 and request["method"] == "game.integration"
                                assert set(request) == {"v", "id", "nonce", "method"}
                                snapshot = {"product": "sdk-fixture", "mode": "both", "provider": "eos", "enabled": True,
                                            "revision": 1, "status": "configured", "transport": "game-managed", "runtimeVerified": False,
                                            "protocol": "1.0", "maxPlayers": 6, "eosOwnership": "external",
                                            "eosProductId": "product-eos1", "sandboxId": "sandbox-eos1",
                                            "deploymentId": "deploy-eos1", "clientId": "client-eos1"}
                                if mode in ("integration-custom", "integration-disabled", "integration-solo", "integration-legacy"):
                                    for key in ("eosOwnership", "eosProductId", "sandboxId", "deploymentId", "clientId"):
                                        snapshot.pop(key)
                                if mode == "integration-custom":
                                    snapshot.update(provider="custom", mode="multiplayer")
                                if mode in ("integration-disabled", "integration-solo", "integration-legacy"):
                                    snapshot.pop("protocol")
                                    snapshot.pop("maxPlayers")
                                    snapshot["enabled"] = False
                                if mode == "integration-solo":
                                    snapshot.update(provider="none", mode="singleplayer")
                                if mode == "integration-legacy":
                                    snapshot.update(status="legacy", revision=0, mode="multiplayer")
                                if mode == "integration-wrong-product":
                                    snapshot["product"] = "other-game"
                                if mode == "integration-invalid":
                                    snapshot["maxPlayers"] = 65
                                if mode == "integration-extra":
                                    snapshot["unexpected"] = "fixture"
                                response = {"v": 1, "id": request["id"], "ok": mode != "integration-denied", "integration": snapshot}
                                second.sendall(json.dumps(response).encode("utf-8") + b"\n")
                except (OSError, ValueError, AssertionError) as exc:
                    errors.append(type(exc).__name__)

            worker = threading.Thread(target=serve, daemon=True)
            worker.start()
        try:
            # Bound frame rate and lifetime even when the fixture script cannot parse.
            result = subprocess.run([godot, "--headless", "--path", str(ROOT), "--max-fps", "60", "--quit-after", "1200"], env=env,
                                    capture_output=True, text=True, errors="replace", timeout=35)
        except subprocess.TimeoutExpired as exc:
            raise RuntimeError(
                f"{mode}: Godot timed out; no test pass recorded.\n"
                f"STDOUT:\n{safe_output(exc.stdout, nonce)}\nSTDERR:\n{safe_output(exc.stderr, nonce)}"
            ) from None
        finally:
            if listener:
                listener.close()
            if worker:
                worker.join(timeout=6)
        combined = result.stdout + "\n" + result.stderr
        if result.returncode != 0 or "SYSONE_GODOT_PASS " + expected not in result.stdout or any(marker in combined for marker in ("SCRIPT ERROR", "Parse Error", "Failed to load script")) or errors:
            raise RuntimeError(f"{mode}: test failed; exit={result.returncode}; mock errors={errors}\nSTDOUT:\n{safe_output(result.stdout, nonce)}\nSTDERR:\n{safe_output(result.stderr, nonce)}")
        print("PASS", mode, flush=True)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--godot", default="godot")
    parser.add_argument("--case", action="append", choices=BASE_CASES + INTEGRATION_CASES + CHECKPOINT_CASES + CAPTURE_CASES,
                        help="Run a selected fixture; repeat to select multiple")
    args = parser.parse_args()
    version_env = {k: v for k, v in os.environ.items() if not k.startswith("SYSONE_")}
    version = subprocess.run([args.godot, "--version"], env=version_env, capture_output=True,
                             text=True, errors="replace", timeout=10, check=True)
    print("GODOT VERSION:", version.stdout.strip(), flush=True)
    selected = args.case or (BASE_CASES + INTEGRATION_CASES + CHECKPOINT_CASES + CAPTURE_CASES)
    for mode in selected:
        run_case(args.godot, mode)
    print(f"GODOT FIXTURES: {len(selected)}/{len(selected)} PASS", flush=True)

if __name__ == "__main__":
    main()
