# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy==2.5.5", "pillow==13.0.0", "scipy==1.18.1"]
# ///
"""Verify the Panoramax items, rectify selected wall planes and bake two lazy atlases."""

import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import math
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

import numpy as np
from PIL import Image, ImageDraw, ImageEnhance
from scipy.ndimage import map_coordinates

from city_projection import xy

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'public/data'
SIZE = 544
ATLAS = (2048, 1024)
PAD = 6
HOST = 'panoramax.osm-hr.org'
LICENSE = 'https://creativecommons.org/licenses/by-sa/4.0/'
AREAS = {
    'surcin': ('Surčin · Vojvođanska', '4c567b6f-d87a-4ef0-9128-15645fd74e58', ('-10_1', '-9_1')),
    'obrenovac': ('Obrenovac · Kralja Petra prvog and Miloša Obrenovića', '9ab3f6c6-d700-4885-83ea-14e1747c6319',
                  ('-13_11', '-14_11', '-13_12', '-14_12')),
}


def source(url, path):
    if not path.exists():
        with urlopen(Request(url, headers={'User-Agent': 'BelgradeDrive/1.0 frontage bake'}), timeout=30) as response:
            content = response.read()
        with NamedTemporaryFile(dir=path.parent, delete=False) as download:
            download.write(content)
        Path(download.name).replace(path)
    return path


def verify_item(cache, sequence, expected, texture):
    uuid = expected['id']
    url = f'https://{HOST}/api/collections/{sequence}/items/{uuid}'
    item = json.loads(source(url, cache / f'{uuid}.json').read_text())
    properties = item['properties']
    assert item['id'] == uuid and item['collection'] == sequence, url
    assert properties['license'] == 'CC-BY-SA-4.0' and any(
        link['rel'] == 'license' and 'CC-BY-SA-4.0' in link['href'] for link in item['links']), url
    assert properties['geovisio:producer'] == 'BrackoNe' and any(
        p['name'] == 'BrackoNe' and 'producer' in p['roles'] for p in item['providers']), url
    assert properties['geovisio:visibility'] == 'anyone' and properties['geovisio:status'] == 'ready', url
    assert properties['pers:interior_orientation']['field_of_view'] == 360, url
    assert properties['exif']['Xmp.GPano.ProjectionType'] == 'equirectangular', url
    gps = item['geometry']['coordinates']
    heading = properties['view:azimuth']
    assert heading == expected['heading'] and gps == expected['gps'], url
    assert properties['datetime'].startswith('2024-08-27') and properties['geovisio:rank_in_collection'] == expected['rank'], url

    asset = item['assets']['hd' if texture else 'sd']['href']
    assert urlsplit(asset).hostname == HOST, url
    file = source(asset, cache / f'{uuid}.{"hd" if texture else "sd"}.jpg')
    with Image.open(file) as image:
        assert image.width == 2 * image.height, asset
    result = {
        'creator': properties['geovisio:producer'], 'captured': properties['datetime'],
        'published': properties['created'], 'license': LICENSE, 'item': url, 'rank': expected['rank'],
        'position': gps, 'heading': heading, 'asset': asset,
    }
    if texture:
        digest = hashlib.sha256(file.read_bytes()).hexdigest()
        assert digest == expected['sha256'], f'Changed source image: {asset}'
        result['sha256'] = digest
    return file, result


def camera(frame, edge):
    location = np.array(xy(*frame['gps'])) + frame['offset']
    east, south = np.mean(edge, axis=0) - location
    azimuth = math.atan2(east, -south)
    focal = round(min(485, 380 * math.hypot(east, south) / max(math.dist(*edge), 8)))
    return location, azimuth, focal


def rectify_sphere(path, frame, edge):
    _, azimuth, focal = camera(frame, edge)
    image = np.asarray(Image.open(path).convert('RGB'))
    height, width, _ = image.shape
    axis = (np.arange(SIZE) + .5 - SIZE / 2) / focal
    x, y = np.meshgrid(axis, axis)
    # The matched street and side-wall motion place these captures' image centers 180° from EXIF.
    theta = azimuth + np.arctan(x) - math.radians(frame['heading'] + 180)
    phi = np.arctan2(y, np.sqrt(1 + x*x))
    u = ((theta / (2 * math.pi) + .5) * width - .5) % width
    v = (phi / math.pi + .5) * height - .5
    return Image.fromarray(np.stack([map_coordinates(image[:, :, c], [v, u], order=1, mode='grid-wrap')
                                      for c in range(3)], axis=-1))


def plane_measure(frame, edge, crop):
    location, azimuth, focal = camera(frame, edge)
    forward = [math.sin(azimuth), -math.cos(azimuth)]
    right = [math.cos(azimuth), math.sin(azimuth)]
    a, b = np.array(edge)
    along = b - a
    measurements = []
    for u, v in crop:
        ray = forward + np.multiply(right, (u - SIZE/2) / focal)
        depth, across = np.linalg.solve(np.stack([ray, -along], axis=1), a-location)
        assert depth > 0, (edge, frame['rank'], crop)
        measurements.append((across, (SIZE/2-v) * depth / focal))
    tl, bl, br, tr = np.array(measurements)
    width = abs((tr[0] + br[0] - tl[0] - bl[0])/2)
    margin = max(0, -min(tl[0], tr[0]), max(tl[0], tr[0])-1)
    rise = float((tl[1] + tr[1] - bl[1] - br[1])/2)
    return width, margin, rise, tl[0] > tr[0]


def perspective(view, corners, width, height):
    # Pillow's perspective coefficients map output pixels back onto the observed wall.
    equations, values = [], []
    for (x, y), (u, v) in zip([(0, 0), (0, height), (width, height), (width, 0)], corners):
        equations.extend([[x, y, 1, 0, 0, 0, -u*x, -u*y], [0, 0, 0, x, y, 1, -v*x, -v*y]])
        values.extend([u, v])
    coefficients = np.linalg.solve(equations, values)
    return view.transform((width, height), Image.Transform.PERSPECTIVE, coefficients, Image.Resampling.BICUBIC)


def pad_edges(image, padding):
    return Image.fromarray(np.pad(np.asarray(image), ((padding, padding), (padding, padding), (0, 0)), mode='edge'))


def wall_edges(keys, protected):
    result = set()
    for key in keys:
        tile = json.loads((DATA / f'city/{key}.json').read_text())
        for _, style, packed, *extra in tile['buildings']:
            if style >= 4 or (extra and extra[0]):
                continue
            ring = [tuple(n / 2 for n in point) for point in packed]
            edges = {tuple(sorted((a, b))) for a, b in zip(ring, ring[1:]+ring[:1])}
            if edges.isdisjoint(protected):
                result.update(edges)
    return result


def distance_to_segment(point, a, b):
    delta = np.subtract(b, a)
    t = np.dot(np.subtract(point, a), delta) / max(.0001, np.dot(delta, delta))
    return float(np.linalg.norm(np.array(a) + np.clip(t, 0, 1) * delta - point))


def sampled_barrier(fence, edge, frames, tiles):
    poses = [camera(frames[fence[key]], edge) for key in ('source', 'check')]
    points, heights = [], []
    for (u, top, bottom), u2 in zip(fence['corners'], fence['checkColumns']):
        rays = []
        for (_, azimuth, focal), column in zip(poses, (u, u2)):
            rays.append(np.array([math.sin(azimuth), -math.cos(azimuth)]) +
                        np.array([math.cos(azimuth), math.sin(azimuth)]) * (column-SIZE/2) / focal)
        a, b = (p[0] for p in poses)
        i, j = np.linalg.solve(np.stack([rays[0], -rays[1]], axis=1), b-a)
        assert min(i, j) > 2, fence
        points.append(a + i*rays[0])
        heights.append(i * (bottom-top) / poses[0][2])
    assert abs(heights[0]-heights[1]) < .4 and all(1 < h < 3 for h in heights), (fence, heights)
    assert 2 < math.dist(*points) < 18, fence
    midpoint = np.mean(points, axis=0)
    tile_size = json.loads((DATA/'city/manifest.json').read_text())['tileSize']
    key = '_'.join(str(math.floor(v/tile_size)) for v in midpoint)
    assert key in tiles, (key, fence)
    tile = json.loads((DATA/f'city/{key}.json').read_text())
    checks = np.linspace(*points, 12)
    clearance = min(distance_to_segment(p, a, b)-width/2 for width, _, _, _, packed, *_ in tile['roads']
                    for a,b in zip(np.array(packed)/2, np.array(packed[1:])/2) for p in checks)
    assert clearance >= 1.5, (fence, clearance)
    assert all(distance_to_segment(p, a, b) > .8 for _, packed in tile.get('realm', {}).get('barriers', [])
               for a,b in zip(np.array(packed)/2, np.array(packed[1:])/2) for p in checks), fence
    return key, [fence['type'], np.rint(np.array(points)*2).astype(int).tolist(),
                 round(float(np.mean(heights)), 2), fence['color']], round(clearance, 2)


def bake(args):
    recipe = json.loads((ROOT / 'scripts/corridor-frontage-survey.json').read_text())
    protected = {
        tuple(sorted(map(tuple, face['edge'])))
        for file in ('town-frontages.json', 'zemun-frontages.json')
        for site in json.loads((ROOT / 'src' / file).read_text()) for face in site['faces']
    }
    runtime, barriers, attribution, atlases = [], {}, {}, {}
    for area, (name, collection, tiles) in AREAS.items():
        survey = recipe[area]
        valid = wall_edges(tiles, protected)
        used = set()
        reference = {site['source'] for site in survey['sites'] if 'crop' in site}
        files = {}
        items = {}
        with ThreadPoolExecutor(max_workers=6) as pool:
            results = pool.map(lambda key: verify_item(args.cache, collection, survey['frames'][key], key in reference),
                               survey['frames'])
            for key, (file, details) in zip(survey['frames'], results):
                files[key] = file
                items[key] = details

        atlas = Image.new('RGB', ATLAS, '#a49888')
        x = y = PAD
        shelf = 0
        records = []
        for site in survey['sites']:
            edge = site['edge']
            edge_key = tuple(sorted(map(tuple, edge)))
            assert edge_key in valid and edge_key not in used, edge
            used.add(edge_key)
            first, second = (survey['frames'][site[key]] for key in ('source', 'check'))
            assert 0 < abs(first['rank'] - second['rank']) <= 12, edge
            assert math.dist(camera(first, edge)[0], camera(second, edge)[0]) <= 34, edge
            face = {'edge': edge}
            height = site.get('height')
            filename = f'textures/landmarks/{area}-panorama.webp'
            public = {'edge': edge, 'source': first['id'], 'matchFrame': second['id']}
            if 'crop' in site:
                crop = site['crop']
                assert len(crop) == 4 and all(0 <= p < SIZE for point in crop for p in point), edge
                width_ratio, margin, measured, reverse = plane_measure(first, edge, crop)
                assert .5 <= width_ratio <= 1.5 and margin <= .5, (edge, width_ratio, margin)
                clip = site.get('clip', 0)
                height = height or round(measured / (1 - clip), 1)
                assert 1.65 < height < 12, (edge, height)
                if reverse:
                    face['edge'] = edge[::-1]
                width = min(356, max(132, round(math.dist(*edge)*25)))
                total_height = round(width * height / math.dist(*edge))
                crop_height = round(total_height * (1 - clip))
                if x + width + PAD > ATLAS[0]:
                    x, y = PAD, y+shelf+2*PAD
                    shelf = 0
                assert y + total_height + PAD <= ATLAS[1], (area, edge)
                projected = rectify_sphere(files[site['source']], first, edge)
                adapted = perspective(projected, crop, width, crop_height)
                adapted = ImageEnhance.Color(adapted).enhance(.92)
                atlas.paste(pad_edges(adapted, PAD), (x-PAD, y-PAD))
                face['box'] = [x, y, width, total_height]
                if clip:
                    face['clip'] = clip
                public.update({'box': face['box'], 'visibleHeight': crop_height,
                               'match': {'widthRatio': round(width_ratio, 2), 'maxEdgeOverrun': round(margin, 2)}})
                x += width + 2*PAD
                shelf = max(shelf, total_height)
            if args.review:
                for frame, key in ((first, 'source'), (second, 'check')):
                    view = rectify_sphere(files[site[key]], frame, edge)
                    if key == 'source' and 'crop' in site:
                        draw = ImageDraw.Draw(view)
                        draw.line([tuple(p) for p in [*site['crop'], site['crop'][0]]], fill='cyan', width=2)
                    view.save(args.review / f'{area}-{site["source"]}-{key}.jpg', quality=93)
            runtime.append({
                'panorama': area+'Panorama', 'color': site['color'], 'roofColor': site['roofColor'],
                'roof': site['roof'], 'rise': site['rise'], 'height': height, 'faces': [face],
            })
            records.append(public)
        atlases[filename] = atlas
        fence_records = []
        for fence in survey.get('fences', []):
            edge = next(site['edge'] for site in survey['sites'] if site['source'] == fence['source'])
            key, row, clearance = sampled_barrier(fence, edge, survey['frames'], tiles)
            barriers.setdefault(key, []).append(row)
            fence_records.append({
                'source': survey['frames'][fence['source']]['id'], 'matchFrame': survey['frames'][fence['check']]['id'],
                'kind': 'masonry wall' if row[0] == 6 else 'closed gate', 'halfMeterEndpoints': row[1],
                'height': row[2], 'color': row[3], 'minimumMappedPathClearance': clearance,
            })
        attribution[area] = {'location': name, 'atlas': filename, 'items': {i['id']: items[k] for k, i in survey['frames'].items()},
                             'walls': records, 'fences': fence_records}

    def write(path, data):
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False)+'\n')

    for filename, atlas in atlases.items():
        atlas.save(ROOT / 'public' / filename, quality=88, method=6)
    write(ROOT / 'src/corridor-frontages.json', runtime)
    write(ROOT / 'src/corridor-barriers.json', barriers)
    write(DATA / 'panoramax-frontages.json', {
        'license': LICENSE,
        'adaptation': 'Equirectangular reprojection, perspective rectification, crop and mild color adjustment. '
                      'The atlases and their individual adapted photographs are CC BY-SA 4.0.',
        'areas': attribution,
    })


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('cache', type=Path, help='Directory for the published items and complete source images')
    parser.add_argument('--review', type=Path, help='Optional rectilinear review images for every matched pair')
    options = parser.parse_args()
    options.cache.mkdir(parents=True, exist_ok=True)
    if options.review:
        options.review.mkdir(parents=True, exist_ok=True)
    bake(options)
