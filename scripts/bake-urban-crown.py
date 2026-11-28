# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow>=11"]
# ///
"""Fit three street-tree cards into the texel budget of the two stock cards."""

from pathlib import Path

from PIL import Image, ImageEnhance, ImageOps

TEXTURES = Path(__file__).resolve().parents[1] / 'public/textures'
side, front = [Image.open(TEXTURES / f'tree-{i}.webp').convert('RGBA') for i in range(2)]
branch = Image.open(TEXTURES / 'linden-branch.webp').convert('RGBA')

crown = Image.new('RGBA', (384, 384))
# The stock trunk's base is at (190, 369). Seat it on the ground and bury the
# sparse upper twigs in linden foliage. Foliage stays in the top half.
crown.alpha_composite(side.crop((0, 103, 384, 370)), (2, 117))
for left, top, width, height, light, mirror in (
    (5, 37, 218, 150, .77, False),
    (156, 33, 220, 140, .82, True),
    (102, 39, 184, 160, .80, True),
    (29, 38, 184, 129, .91, True),
    (175, 24, 169, 134, .96, False),
    (87, 5, 179, 141, 1.06, False),
):
    leaves = ImageOps.mirror(branch) if mirror else branch
    leaves = leaves.resize((width, height), Image.Resampling.LANCZOS)
    rgb = ImageEnhance.Brightness(leaves.convert('RGB')).enhance(light)
    rgb.putalpha(leaves.getchannel('A'))
    crown.alpha_composite(rgb, (left, top))

atlas = Image.new('RGBA', (768, 384))
atlas.paste(side.crop((76, 0, 308, 384)), (0, 0))
atlas.paste(front.crop((28, 0, 356, 384)), (232, 0))
atlas.paste(crown.resize((208, 384), Image.Resampling.LANCZOS), (560, 0))
atlas.save(TEXTURES / 'street-tree-atlas.webp', quality=87, method=6)
