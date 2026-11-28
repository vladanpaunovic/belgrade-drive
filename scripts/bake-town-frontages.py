# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow==13.0.0"]
# ///
"""Rectify the credited outer-town façade photographs onto one streamed sheet."""

import hashlib
import io
import json
import subprocess
import sys
from pathlib import Path
from urllib.parse import quote

from PIL import Image, ImageEnhance

ROOT = Path(__file__).resolve().parents[1]
atlas = Image.new('RGB', (2048, 1024), '#a39b8b')
for building in json.loads((ROOT / 'src/town-frontages.json').read_text()):
    file = building['file']
    if len(sys.argv) > 1:
        picture = Image.open(Path(sys.argv[1]) / file)
    else:
        name = file.replace(' ', '_')
        hash_ = hashlib.md5(name.encode()).hexdigest()
        url = f'https://upload.wikimedia.org/wikipedia/commons/thumb/{hash_[0]}/{hash_[:2]}/{quote(name)}/960px-{quote(name)}'
        picture = Image.open(io.BytesIO(subprocess.check_output([
            'curl', '-4', '-fsSL', '--max-time', '25', '-A', 'BelgradeDrive/1.0 frontage bake', url
        ])))
    picture = picture.convert('RGB')
    for wall in building['faces']:
        x, y, w, h = wall['box']
        crop = tuple(coordinate * dimension / 100 for point in wall['crop'] for coordinate, dimension in zip(point, picture.size))
        width, height = (w, h) if 'clip' not in wall else (w, round(h * (1 - wall['clip'])))
        image = picture.transform((width, height), Image.Transform.QUAD, crop, Image.Resampling.BICUBIC)
        image = ImageEnhance.Contrast(ImageEnhance.Color(image).enhance(.87)).enhance(.93)
        atlas.paste(image, (x, y))
atlas.save(ROOT / 'public/textures/landmarks/town-frontages.webp', quality=88, method=6)
