"""SysOne Windows SDK v1 reference client (Python 3, standard library only)."""
import json
import os
import re
import socket
import time
import uuid

class SysOneError(RuntimeError):
    pass

class SysOne:
    METHODS = ("hello", "ping", "context", "session.ready", "achievement.report", "game.integration")

    def __init__(self):
        version = os.environ.get("SYSONE_SDK_VERSION")
        port = os.environ.get("SYSONE_SDK_PORT", "")
        nonce = os.environ.get("SYSONE_SDK_NONCE", "")
        if version != "1" or not re.fullmatch(r"[0-9]{1,5}", port) or not 1 <= int(port) <= 65535 or not re.fullmatch(r"[0-9a-f]{64}", nonce):
            raise SysOneError("SysOne runtime unavailable")
        self._port = int(port)
        self._nonce = nonce

    def call(self, method, achievement=None, progress=1):
        if method not in self.METHODS:
            raise SysOneError("Unsupported SDK method")
        request_id = uuid.uuid4().hex
        request = {"v": 1, "id": request_id, "nonce": self._nonce, "method": method}
        if method == "achievement.report":
            if not isinstance(achievement, str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]{0,95}", achievement) or type(progress) is not int or not 1 <= progress <= 1000000000:
                raise SysOneError("Invalid achievement progress")
            request.update(achievement=achievement, progress=progress)
        frame = json.dumps(request, separators=(",", ":")).encode("utf-8") + b"\n"
        deadline = time.monotonic() + 4
        try:
            with socket.create_connection(("127.0.0.1", self._port), timeout=4) as connection:
                connection.settimeout(max(0.001, deadline-time.monotonic()))
                connection.sendall(frame)
                buffer = bytearray()
                while len(buffer) < 8192:
                    left = deadline-time.monotonic()
                    if left <= 0:
                        raise SysOneError("SDK timeout")
                    connection.settimeout(left)
                    part = connection.recv(min(4096, 8192-len(buffer)))
                    if not part:
                        break
                    buffer.extend(part)
                    if b"\n" in buffer:
                        break
                if b"\n" not in buffer:
                    raise SysOneError("Invalid SDK frame")
                payload = json.loads(buffer.split(b"\n", 1)[0].decode("utf-8"))
        except (OSError, ValueError) as error:
            raise SysOneError("SDK connection failed") from error
        if not isinstance(payload, dict) or payload.get("v") != 1 or payload.get("id") != request_id or payload.get("ok") is not True:
            raise SysOneError("SDK request rejected")
        return payload

    def context(self):
        result = self.call("context").get("context")
        if not isinstance(result, dict):
            raise SysOneError("Invalid SDK context")
        return result

    def ping(self):
        return self.call("ping")["ok"]

    def ready(self):
        """Call after the product has initialized; the launcher still checks process liveness."""
        return self.call("session.ready")["ok"]

    def hello(self):
        return self.call("hello").get("methods", [])

    def report_achievement(self, achievement, progress=1):
        return self.call('achievement.report', achievement, progress)['ok']

    def game_integration(self):
        """Read this game's current integration; never authenticate to EOS here."""
        result = self.call("game.integration").get("integration")
        if not isinstance(result, dict) or result.get("product") != os.environ.get("SYSONE_PRODUCT") or result.get("transport") != "game-managed" or result.get("runtimeVerified") is not False:
            raise SysOneError("Invalid game integration")
        return result
