# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow>=11"]
# ///
"""Composite the bundled tree cutouts into one woodland atlas."""

from pathlib import Path

from PIL import Image, ImageEnhance, ImageOps

TEXTURES = Path(__file__).resolve().parents[1] / 'public/textures'
TREES = [Image.open(TEXTURES / f'tree-{i}.webp').convert('RGBA') for i in range(2)]


def clump(layers):
    image = Image.new('RGBA', (512, 256))
    for art, x, bottom, width, height, light in layers:
        tree = TREES[abs(art)]
        if art < 0:
            tree = ImageOps.mirror(tree)
        tree = tree.resize((width, height), Image.Resampling.LANCZOS)
        rgb = ImageEnhance.Brightness(tree.convert('RGB')).enhance(light)
        rgb.putalpha(tree.getchannel('A'))
        image.alpha_composite(rgb, (x - width//2, bottom - height))
    return image


atlas = Image.new('RGBA', (1024, 512))
atlas.paste(clump([
    (0, 96, 236, 185, 177, 1.30), (-1, 218, 239, 220, 230, 1.53),
    (0, 323, 236, 220, 211, 1.34), (1, 403, 243, 208, 187, 1.46),
    (1, 140, 249, 183, 154, 1.28), (-1, 301, 251, 172, 143, 1.23),
    (-1, 371, 257, 127, 89, 1.20),
]), (0, 0))
atlas.paste(clump([
    (1, 114, 241, 219, 202, 1.32), (0, 251, 235, 219, 195, 1.57),
    (-1, 359, 234, 247, 230, 1.42), (1, 92, 247, 172, 130, 1.29),
    (-1, 224, 250, 222, 170, 1.24), (0, 402, 251, 184, 166, 1.24),
    (1, 212, 258, 146, 93, 1.18), (0, 64, 255, 110, 67, 1.29),
]), (512, 0))
atlas.paste(clump([
    (0, 228, 252, 368, 170, 1.38), (1, 264, 255, 457, 240, 1.50),
]), (0, 256))
atlas.paste(clump([
    (0, 142, 248, 250, 210, 1.43), (-1, 324, 249, 344, 232, 1.43),
    (1, 255, 252, 276, 180, 1.30), (-1, 134, 255, 129, 72, 1.29),
]), (512, 256))
atlas.save(TEXTURES / 'woodland.webp', quality=88, method=6)
