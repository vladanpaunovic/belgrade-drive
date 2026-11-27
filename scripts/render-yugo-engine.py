# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2"]
# ///
"""Build seamless mono engine loops from Milicevic01's Yugo 55 recording."""

import argparse
import subprocess
import wave
from pathlib import Path

import numpy as np


RATE = 32000
OUTPUT = Path(__file__).resolve().parents[1] / "public/audio/yugo"


def engine_loop(audio, start, duration):
    first = round(start * RATE)
    guess = first + round(duration * RATE)
    overlap = round(.085 * RATE)
    search = round(.085 * RATE)
    head = audio[first:first + overlap]
    end_region = audio[guess - search:guess + search + overlap]
    if len(head) != overlap or len(end_region) != 2 * search + overlap:
        raise ValueError("The supplied recording is shorter than the engine-loop cuts.")
    energy = np.cumsum(np.r_[0, end_region ** 2])
    tail_energy = energy[overlap:] - energy[:-overlap]
    similarity = np.correlate(end_region, head, "valid") / np.sqrt(
        np.maximum(tail_energy * np.dot(head, head), 1e-12)
    )
    last = guess - search + int(np.argmax(similarity))
    result = audio[first:last].copy()
    blend = .5 - .5 * np.cos(np.linspace(0, np.pi, overlap))
    result[:overlap] = blend * head + (1 - blend) * audio[last:last + overlap]
    rms = np.sqrt(np.mean(result ** 2))
    gain = min(.125 / rms, .81 / np.max(np.abs(result)))
    return np.round(result * gain * 32767).astype("<i2")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("recording", type=Path, help="Original Yugo 55 rad motora.webm file")
    args = parser.parse_args()
    audio = np.frombuffer(subprocess.check_output([
        "ffmpeg", "-v", "error", "-i", str(args.recording), "-vn", "-ac", "1",
        "-af", "highpass=f=23", "-ar", str(RATE), "-f", "f32le", "-",
    ]), dtype="<f4").astype(np.float64)
    OUTPUT.mkdir(parents=True, exist_ok=True)
    # The latter section places the recorder closer to the running engine.
    for name, start, duration in [("idle", 1.72, 4.23), ("engine-bay", 24.01, 4.12)]:
        loop = engine_loop(audio, start, duration)
        with wave.open(str(OUTPUT / f"{name}.wav"), "wb") as file:
            file.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
            file.writeframes(loop.tobytes())
        print(f"{name}: {len(loop) / RATE:.3f} seconds")


if __name__ == "__main__":
    main()
