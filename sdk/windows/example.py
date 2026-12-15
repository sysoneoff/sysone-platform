import json
import os
from pathlib import Path
import time
import uuid

from sysone import SysOne, SysOneError


def main():
    try:
        sdk = SysOne()
        context = sdk.context()
        if not {"session.poll", "session.saved", "session.restored"}.issubset(sdk.hello()):
            raise SysOneError("Save and exit is unavailable")
        folder = Path(context["saveDirectory"]) / "sdk-timer-example"
        folder.mkdir(exist_ok=True)
        request, resume = sdk.poll_save_session()
        elapsed = 0
        if resume:
            with (folder / (resume + ".json")).open("rb") as stream:
                elapsed = json.loads(stream.read(256))["elapsed"]
            if type(elapsed) is not int or elapsed < 0:
                raise ValueError("Invalid timer checkpoint")
            sdk.acknowledge_restore(resume)
        started = time.monotonic()
        sdk.ready()
        print(f"Timer started at {elapsed}s. Use Library > Close product > Save and exit.")
        while True:
            if request:
                slot = uuid.uuid4().hex
                temp = folder / (slot + ".tmp")
                try:
                    with temp.open("x", encoding="utf-8") as stream:
                        json.dump({"elapsed": elapsed + int(time.monotonic() - started)}, stream)
                        stream.flush()
                        os.fsync(stream.fileno())
                    temp.rename(folder / (slot + ".json"))
                finally:
                    temp.unlink(missing_ok=True)
                sdk.acknowledge_save(request, slot)
                return 0
            time.sleep(0.5)
            request, _ = sdk.poll_save_session()
    except (SysOneError, OSError, ValueError, KeyError, TypeError):
        print("The SysOne session or timer checkpoint could not be opened.")
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
