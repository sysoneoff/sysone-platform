"""Generate original, seamless low-level PCM ambient loops for native Home."""
from math import cos, pi, sin
from pathlib import Path
from struct import pack
from wave import open as wave_open

RATE = 24000
SECONDS = 8
OUT = Path(__file__).resolve().parents[2] / "desktop/ProjectOne/Shell/Assets"
CHORDS = {
    "gaming": (110.0, 165.0, 220.0),
    "programming": (123.5, 185.25, 247.0),
    "store": (130.75, 196.125, 261.5),
}


def render(frequencies: tuple[float, ...]) -> bytes:
    samples = bytearray()
    for index in range(RATE * SECONDS):
        time = index / RATE
        position = index / (RATE * SECONDS)
        pulse = 0.56 + 0.44 * sin(pi * position) ** 2
        edge = min(1.0, index / (RATE * 0.005), (RATE * SECONDS - index - 1) / (RATE * 0.005))
        signal = sum(sin(2 * pi * frequency * time) for frequency in frequencies) / len(frequencies)
        shimmer = 0.12 * cos(2 * pi * 0.25 * time) * sin(2 * pi * frequencies[1] * time)
        samples.extend(pack("<h", round(32767 * 0.08 * edge * pulse * (signal + shimmer))))
    return bytes(samples)


OUT.mkdir(parents=True, exist_ok=True)
for name, chord in CHORDS.items():
    with wave_open(str(OUT / f"ambient-{name}.wav"), "wb") as file:
        file.setnchannels(1)
        file.setsampwidth(2)
        file.setframerate(RATE)
        file.writeframes(render(chord))
