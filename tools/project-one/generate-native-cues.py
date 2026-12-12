"""Generate original, bounded SysOne UI cues as deterministic PCM WAV files."""
from math import pi, sin
from pathlib import Path
from struct import pack
from wave import open as wave_open

RATE = 48000
OUT = Path(__file__).resolve().parents[2] / "desktop/ProjectOne/Shell/Assets"
CUES = {
    "focus": (0.085, 620, 780, 0.115),
    "confirm": (0.160, 520, 760, 0.145),
    "back": (0.125, 610, 390, 0.120),
    "error": (0.210, 310, 230, 0.105),
    "notification": (0.190, 480, 670, 0.095),
}


def render(seconds: float, start: int, end: int, level: float) -> bytes:
    count = round(seconds * RATE)
    phase = 0.0
    samples = bytearray()
    for index in range(count):
        position = index / max(1, count - 1)
        phase += 2 * pi * (start + (end - start) * position) / RATE
        envelope = min(1.0, position / 0.055) * (1.0 - position) ** 2
        signal = (sin(phase) + 0.16 * sin(2 * phase)) / 1.16
        samples.extend(pack("<h", round(32767 * level * envelope * signal)))
    return bytes(samples)


OUT.mkdir(parents=True, exist_ok=True)
for name, values in CUES.items():
    with wave_open(str(OUT / f"{name}.wav"), "wb") as file:
        file.setnchannels(1)
        file.setsampwidth(2)
        file.setframerate(RATE)
        file.writeframes(render(*values))
