# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow==13.0.0"]
# ///
"""Rectify the credited Zemun originals into two localized façade sheets."""
import hashlib
import io
import json
import subprocess
import sys
from bisect import bisect
from pathlib import Path
from urllib.parse import quote

from PIL import Image, ImageEnhance

ROOT = Path(__file__).resolve().parents[1]
FILES = {
    'Karamata panorama': 'Kuća porodice Karamata, panorama.jpg',
    'Franjo Jenc 8': 'Franjo Jenc 8.jpg',
    'Glavna 7': 'Kuca u Ul. Glavnoj 7, Zemun.jpg',
    'Spirtina kuca': 'Spirtina kuca, Zemun.jpg',
    'Zemunska posta': 'Zemunska pošta.jpg',
    'Magistrat': 'Magistrat - Zemun.jpg',
}


def original(name):
    if len(sys.argv) > 1:
        return Image.open(Path(sys.argv[1])/FILES[name]).convert('RGB')
    slug = FILES[name].replace(' ', '_')
    digest = hashlib.md5(slug.encode()).hexdigest()
    url = f'https://upload.wikimedia.org/wikipedia/commons/{digest[0]}/{digest[:2]}/{quote(slug)}'
    data = subprocess.check_output(['curl', '-fsSL', '--max-time', '40', '--retry', '2',
                                    '-A', 'BelgradeDrive/1.0 facade asset bake', url])
    return Image.open(io.BytesIO(data)).convert('RGB')


def rectify(image, crop, width, height, panorama):
    if not panorama:
        corners = tuple(coord*dimension/100 for point in crop for coord,dimension in zip(point,image.size))
        return image.transform((width,height),Image.Transform.QUAD,corners,Image.Resampling.BICUBIC)

    # This stitched panorama bends the cornice and plinth. Unwrap their measured image curves.
    positions = [10, 20, 30, 40, 50, 60, 70, 80, 90, 97]
    cornice = [30.2, 26.9, 24.3, 22.8, 22.9, 23.8, 26.4, 30.2, 35.0, 39.6]
    plinth = [80.3, 83.0, 85.1, 86.4, 86.8, 86.2, 85.0, 82.4, 78.7, 74.8]
    left, right = crop[0][0], crop[3][0]

    def column(i):
        x = left + (right-left)*i/width
        k = min(len(positions)-2,bisect(positions,x)-1)
        t = (x-positions[k])/(positions[k+1]-positions[k])
        y0 = cornice[k]+t*(cornice[k+1]-cornice[k])
        y1 = plinth[k]+t*(plinth[k+1]-plinth[k])
        return (x*image.width/100,y0*image.height/100), (x*image.width/100,y1*image.height/100)

    regions = []
    for i in range(0,width,16):
        j = min(width,i+16)
        tl,bl = column(i)
        tr,br = column(j)
        regions.append(((i,0,j,height),(*tl,*bl,*br,*tr)))
    return image.transform((width,height),Image.Transform.MESH,regions,Image.Resampling.BICUBIC)


sheets = {license: Image.new('RGB', (2048, 1024), '#918676') for license in (3, 4)}
for site in json.loads((ROOT/'src/zemun-frontages.json').read_text()):
    image = original(site['file'])
    sheet = sheets[site['atlas']]
    for face in site['faces']:
        x, y, width, height = face['box']
        panel = rectify(image,face['crop'],width,height,site['file']=='Karamata panorama')
        panel = ImageEnhance.Color(panel).enhance(.87)
        panel = ImageEnhance.Contrast(panel).enhance(.94)
        sheet.paste(panel,(x,y))
for license,sheet in sheets.items():
    sheet.save(ROOT/f'public/textures/landmarks/zemun-frontages-{license}.webp',quality=90,method=6)
