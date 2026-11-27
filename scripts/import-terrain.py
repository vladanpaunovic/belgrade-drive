# /// script
# requires-python = ">=3.10"
# dependencies = ["pillow>=10"]
# ///
"""Sample and smooth the Copernicus GLO-30 tile containing Stari Grad."""

import json
import math
import sys
from pathlib import Path

from PIL import Image

west, north, step, columns, rows = -1320, -1320, 24, 107, 106
lon0, lat0 = 20.458, 44.8175
image = Image.open(sys.argv[1])
lon_scale, lat_scale, _ = image.tag_v2[33550]
_, _, _, tie_lon, tie_lat, _ = image.tag_v2[33922]
pixels = image.load()
# Reduce the influence of roofs and trees in the surface model. This is
# deliberately a neighborhood-scale grade, rather than a surveyed road level.
weights = [(dx, dz, math.exp(-(dx * dx + dz * dz) / 3.8))
           for dz in range(-3, 4) for dx in range(-3, 4)]


def elevation(x, z):
    gx = (lon0 + x / 78830 - tie_lon) / lon_scale - 0.5
    gz = (tie_lat - (lat0 - z / 111130)) / lat_scale - 0.5
    left, top = math.floor(gx), math.floor(gz)
    fx, fz = gx - left, gz - top
    value, total = 0, 0
    for dx, dz, weight in weights:
        for ox, wx in ((0, 1 - fx), (1, fx)):
            for oz, wz in ((0, 1 - fz), (1, fz)):
                w = weight * wx * wz
                value += pixels[left + dx + ox, top + dz + oz] * w
                total += w
    return value / total


origin = elevation(165, 66)
values = [round(elevation(west + col * step, north + row * step) - origin, 2)
          for row in range(rows) for col in range(columns)]
result = dict(west=west, north=north, step=step, columns=columns, rows=rows,
              originMeters=round(origin, 2), values=values)
out = Path(__file__).resolve().parent.parent / "public/data/elevation.json"
out.write_text(json.dumps(result, separators=(",", ":")) + "\n")
print(f"Saved {columns} × {rows} terrain samples. Elevation range {min(values) + origin:.1f}–{max(values) + origin:.1f} m.")
