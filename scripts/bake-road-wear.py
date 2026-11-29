"""Bake measured road details. Run with uv run --with pillow --with numpy."""
from io import BytesIO
from pathlib import Path
from urllib.request import Request, urlopen
import numpy as np
from PIL import Image, ImageFilter

SIZE = 512
ROOT = Path(__file__).resolve().parents[1]
PANORAMAX = "https://panoramax.osm-hr.org/permanent/"


def photo(url, mode="L"):
    with urlopen(Request(url, headers={"User-Agent": "Belgrade Drive texture baker"}), timeout=45) as source:
        return Image.open(BytesIO(source.read())).convert(mode)


def project(url, center, heading, width, length):
    """Project a road-only rectangle onto the panorama using a level 1.65 m camera."""
    pano = photo(PANORAMAX + url)
    grid = (np.arange(SIZE) + .5) / SIZE - .5
    across, along = np.meshgrid(grid * width, grid * length)
    angle = np.deg2rad(heading)
    right = center[0] + across * np.cos(angle) + along * np.sin(angle)
    forward = center[1] - across * np.sin(angle) + along * np.cos(angle)
    x = ((.5 + np.arctan2(right, forward) / (2*np.pi)) % 1) * pano.width - .5
    y = (.5 + np.arctan2(1.65, np.hypot(right, forward)) / np.pi) * pano.height - .5
    x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int)
    fx, fy = x-x0, y-y0
    pixels = np.asarray(pano)
    values = ((1-fy)*((1-fx)*pixels[y0,x0] + fx*pixels[y0,(x0+1)%pano.width]) +
              fy*((1-fx)*pixels[y0+1,x0] + fx*pixels[y0+1,(x0+1)%pano.width]))
    return values


def pavement(url, center, heading, width, length):
    values = project(url, center, heading, width, length)
    # Remove the broad lighting gradient, retaining the tar seam and changed aggregate.
    light = Image.fromarray(values.astype('uint8')).filter(ImageFilter.GaussianBlur(SIZE*.20))
    return np.clip(128 + (values - np.asarray(light)) * 6.5, 0, 255).astype('uint8')


obrenovac = pavement("4d/da/f5/cc/f029-4352-bf4e-a60053857647.jpg",
                     (3.06,-4.84), 0, 2.82, 3.16)
borca = pavement("52/0e/31/14/c97f-465b-86fb-6aa1af6962f2.jpg",
                 (-2.73,2.86), 126, 2.05, 3.15)
scan = photo("https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_02/asphalt_02_diff_1k.jpg")
stone = np.asarray(scan.resize((SIZE,SIZE),Image.Resampling.LANCZOS),dtype=float)
cracks = np.clip(128 + (stone-np.median(stone))*3.3, 0, 255).astype('uint8')
weathered = photo("https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/road_damaged/road_damaged_diff_1k.jpg")
wear = np.asarray(weathered.resize((SIZE,SIZE),Image.Resampling.LANCZOS),dtype=float)
# Keep alpha away from zero so browser decoding preserves the other three data channels.
erosion = np.clip(128 + (wear-np.median(wear))*5.2, 28, 242).astype('uint8')
asset = Image.fromarray(np.stack([obrenovac,borca,cracks,erosion],axis=-1))
asset.save(ROOT / 'public/textures/road-wear.webp', quality=90, method=6, exact=True)

# Paint coverage inside one Obrenovac zebra stripe. Asphalt between flakes stays transparent in-game.
stripe = project("1a/51/6e/f8/97ac-4ea7-b459-9fdd286c07af.jpg", (1.72,-2.45), 0, .45, 3.11)
coverage = np.clip((stripe - 95) / 78, 0, 1)
Image.fromarray((coverage*255).astype('uint8')).resize((64,384),Image.Resampling.LANCZOS).save(
    ROOT / 'public/textures/crosswalk-wear.webp', quality=92)

leaves = photo("https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/leaf_scattered_gravel/leaf_scattered_gravel_diff_1k.jpg", "RGB")
leaves.resize((512,512),Image.Resampling.LANCZOS).save(ROOT / 'public/textures/roadside-leaves.webp', quality=88)
