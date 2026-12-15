"""SysOne Windows SDK v1 reference client (Python 3, standard library only)."""
import json
import os
import re
import socket
import time
import uuid
from urllib.parse import urlsplit

class SysOneError(RuntimeError):
    pass

class SysOne:
    METHODS = ("hello", "ping", "context", "session.ready", "session.poll", "session.saved", "session.restored",
               "achievement.report", "cloud.ticket", "game.integration")
    SAVE_LIMIT = 16 * 1024 * 1024

    @staticmethod
    def _valid_id(value):
        return isinstance(value, str) and re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]{0,95}", value) is not None

    def __init__(self):
        version = os.environ.get("SYSONE_SDK_VERSION")
        port = os.environ.get("SYSONE_SDK_PORT", "")
        nonce = os.environ.get("SYSONE_SDK_NONCE", "")
        if version != "1" or not re.fullmatch(r"[0-9]{1,5}", port) or not 1 <= int(port) <= 65535 or not re.fullmatch(r"[0-9a-f]{64}", nonce):
            raise SysOneError("SysOne runtime unavailable")
        self._port = int(port)
        self._nonce = nonce

    def call(self, method, achievement=None, progress=1):
        fields = {}
        if method == "achievement.report":
            if not self._valid_id(achievement) or type(progress) is not int or not 1 <= progress <= 1000000000:
                raise SysOneError("Invalid achievement progress")
            fields.update(achievement=achievement, progress=progress)
        return self._call(method, fields)

    def _call(self, method, fields):
        if method not in self.METHODS:
            raise SysOneError("Unsupported SDK method")
        request_id = uuid.uuid4().hex
        request = {"v": 1, "id": request_id, "nonce": self._nonce, "method": method}
        request.update(fields)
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
        methods = self.call("hello").get("methods", [])
        return [method for method in methods if method in self.METHODS] if isinstance(methods, list) else []

    def poll_save_session(self):
        """Opt in to save and exit. Return the optional request ID and resume slot."""
        state = self._call("session.poll", {"capability": "save-exit/1"}).get("session")
        if not isinstance(state, dict):
            raise SysOneError("Invalid session state")
        request = state.get("saveRequest")
        slot = state.get("resumeSlot")
        if ("saveRequest" in state and (not isinstance(request, str) or not re.fullmatch(r"[a-f0-9]{32}", request))
                or "resumeSlot" in state and not self._valid_id(slot)):
            raise SysOneError("Invalid session state")
        return request, slot

    def acknowledge_save(self, request, slot):
        if not isinstance(request, str) or not re.fullmatch(r"[a-f0-9]{32}", request) or not self._valid_id(slot):
            raise SysOneError("Invalid checkpoint")
        return self._call("session.saved", {
            "capability": "save-exit/1", "saveRequest": request, "slot": slot,
        })["ok"]

    def acknowledge_restore(self, slot):
        if not self._valid_id(slot):
            raise SysOneError("Invalid checkpoint")
        return self._call("session.restored", {"capability": "save-exit/1", "slot": slot})["ok"]

    def cloud_ticket(self, operation, slot, *, base_version="", version="", size=0, digest=""):
        """Request a scoped storage ticket. Keep it private and validate the bytes on download."""
        if operation not in ("upload", "download") or not self._valid_id(slot):
            raise SysOneError("Invalid save request")
        fields = {"operation": operation, "slot": slot}
        if operation == "upload":
            if (base_version != "" and not self._valid_id(base_version)
                    or type(size) is not int or not 1 <= size <= self.SAVE_LIMIT
                    or not isinstance(digest, str) or not re.fullmatch(r"[a-f0-9]{64}", digest)):
                raise SysOneError("Invalid upload")
            fields.update(baseVersion=base_version, size=size, digest=digest)
        elif version != "":
            if not self._valid_id(version):
                raise SysOneError("Invalid download version")
            fields["version"] = version
        ticket = self._call("cloud.ticket", fields).get("save")
        if not isinstance(ticket, dict):
            raise SysOneError("Invalid save ticket")
        if operation == "download" and ticket.get("missing") is True:
            return {"missing": True}
        try:
            if not isinstance(ticket.get("url"), str):
                raise SysOneError("Invalid save ticket")
            url = urlsplit(ticket["url"])
            if (url.scheme != "https" or not url.hostname or url.port not in (None, 443) or url.username is not None
                    or url.path != "/v1/save" or url.query or url.fragment
                    or not re.fullmatch(r"[A-Za-z0-9_-]{32}", ticket["ticket"])
                    or type(ticket["expires"]) is not int or ticket["expires"] <= time.time()
                    or type(ticket["size"]) is not int or not 1 <= ticket["size"] <= self.SAVE_LIMIT
                    or not self._valid_id(ticket["version"]) or not re.fullmatch(r"[a-f0-9]{64}", ticket["digest"])):
                raise SysOneError("Invalid save ticket")
        except (KeyError, ValueError, TypeError):
            raise SysOneError("Invalid save ticket") from None
        if operation == "upload" and (ticket.get("base") != base_version or ticket["size"] != size or ticket["digest"] != digest):
            raise SysOneError("Upload ticket does not match")
        if operation == "download" and version and ticket["version"] != version:
            raise SysOneError("Download ticket does not match")
        return ticket

    def report_achievement(self, achievement, progress=1):
        return self.call('achievement.report', achievement, progress)['ok']

    def game_integration(self):
        """Read this game's current integration; never authenticate to EOS here."""
        result = self.call("game.integration").get("integration")
        if not isinstance(result, dict) or result.get("product") != os.environ.get("SYSONE_PRODUCT") or result.get("transport") != "game-managed" or result.get("runtimeVerified") is not False:
            raise SysOneError("Invalid game integration")
        return result
