"""Run the Godot SDK in a real Godot process against bounded mock loopback replies."""
import argparse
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

def run_case(godot, mode):
    env = {k: v for k, v in os.environ.items() if not k.startswith("SYSONE_")}
    expected = "unavailable" if mode in ("absent", "malformed") else ("connected" if mode == "fragmented" else "disconnected")
    env["SYSONE_TEST_EXPECTED"] = expected
    listener = None
    worker = None
    errors = []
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
                        # Subsequent refresh cannot establish a new connection.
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
                except (OSError, ValueError, AssertionError) as exc:
                    errors.append(type(exc).__name__)

            worker = threading.Thread(target=serve, daemon=True)
            worker.start()
        try:
            result = subprocess.run([godot, "--headless", "--path", str(ROOT)], env=env,
                                    capture_output=True, text=True, timeout=20)
        finally:
            if listener:
                listener.close()
            if worker:
                worker.join(timeout=6)
        if result.returncode != 0 or "SYSONE_GODOT_PASS " + expected not in result.stdout or "SCRIPT ERROR" in result.stderr or errors:
            raise RuntimeError(f"{mode}: test failed; mock errors={errors}\n{result.stdout}\n{result.stderr}")
        print("PASS", mode)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--godot", default="godot")
    args = parser.parse_args()
    for mode in ("fragmented", "wrong-id", "wrong-context", "denied", "oversized", "closed", "absent", "malformed"):
        run_case(args.godot, mode)

if __name__ == "__main__":
    main()
