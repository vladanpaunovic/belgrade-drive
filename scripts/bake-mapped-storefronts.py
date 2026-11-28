# /// script
# requires-python = ">=3.11"
# dependencies = ["osmium>=4.3", "shapely>=2.1"]
# ///
"""Project OSM retail points onto street-facing walls in the shipped city tiles."""

import argparse
import json
import math
from collections import defaultdict
from functools import lru_cache
from pathlib import Path

import osmium
from shapely import LineString, Point, Polygon, STRtree

from city_projection import xy

ROOT = Path(__file__).resolve().parents[1]
CITY = ROOT / 'public/data/city'
SIZE = json.loads((CITY / 'manifest.json').read_text())['tileSize']
WEST, EAST, NORTH, SOUTH = json.loads((CITY.parent / 'stari-grad.json').read_text())['bounds']
SHOP_TYPES = {
    'bakery': 1, 'confectionery': 1, 'pastry': 1,
    'supermarket': 2, 'convenience': 2, 'greengrocer': 2, 'butcher': 2, 'deli': 2,
    'clothes': 3, 'shoes': 3, 'chemist': 3, 'optician': 3, 'hairdresser': 3, 'flower': 3, 'books': 3,
    'hardware': 4, 'doityourself': 4, 'car_parts': 4, 'trade': 4, 'agrarian': 4,
}
AMENITY_TYPES = {'cafe': 5, 'restaurant': 5, 'fast_food': 5, 'ice_cream': 5, 'pharmacy': 6}


def owner(x, z):
    return math.floor(x / SIZE), math.floor(z / SIZE)


def mapped_shops(pbf):
    tiles = defaultdict(list)
    stream = osmium.FileProcessor(pbf, osmium.osm.NODE | osmium.osm.WAY).with_locations()
    for obj in stream.with_filter(osmium.filter.KeyFilter('shop', 'amenity')):
        tags = obj.tags
        kind = SHOP_TYPES.get(tags.get('shop')) or AMENITY_TYPES.get(tags.get('amenity'))
        if not kind or tags.get('indoor') == 'yes' or tags.get('level') not in (None, '0'):
            continue
        if obj.is_node():
            point = Point(xy(obj.location.lon, obj.location.lat))
        elif tags.get('building') and obj.is_closed() and len(obj.nodes) >= 4 and all(n.location.valid() for n in obj.nodes):
            polygon = Polygon([xy(n.lon, n.lat) for n in obj.nodes])
            point = polygon.representative_point()
        else:
            continue
        x, z = point.coords[0]
        if x < WEST or x > EAST or z < NORTH or z > SOUTH:
            tiles[owner(x, z)].append((point, kind, obj.is_node()))
    return tiles


@lru_cache(maxsize=32)
def tile(key):
    file = CITY / ('%d_%d.json' % key)
    return json.loads(file.read_text()) if file.exists() else {}


def metres(ring):
    return [(x / 2, z / 2) for x, z in ring]


def match(point, footprints, index, roads, road_index):
    eligible = index.query(point, predicate='dwithin', distance=1.1)
    if not len(eligible):
        return
    gaps = sorted((footprints[i][0].distance(point), footprints[i][0].area, i) for i in eligible)
    gap, _, i = gaps[0]
    if gap > 0 and len(gaps) > 1 and gaps[1][0] - gap < .65:
        return
    polygon, key, ring = footprints[i]
    options = []
    for a, b in zip(ring, ring[1:] + ring[:1]):
        wall = LineString(metres([a, b]))
        if not 3.8 <= wall.length <= 44:
            continue
        mid = wall.interpolate(wall.project(point) / wall.length * .6 + .2, normalized=True)
        ax, az = wall.coords[0]
        bx, bz = wall.coords[1]
        winding = 1 if polygon.exterior.is_ccw else -1
        distances = []
        for j in road_index.query(mid, predicate='dwithin', distance=19):
            road = roads[j]
            toward = road.interpolate(road.project(mid))
            dx, dz = toward.x - mid.x, toward.y - mid.y
            distance = math.hypot(dx, dz)
            if not 1.5 < distance < 19 or winding * ((bz - az) * dx - (bx - ax) * dz) < .63 * wall.length * distance:
                continue
            approach = LineString([mid, toward])
            if any(k != i and approach.crosses(footprints[k][0]) for k in index.query(approach)):
                continue
            distances.append(distance)
        if distances:
            score = wall.distance(point) + min(distances) * .32
            fraction = wall.project(point, normalized=True)
            if b < a:
                a, b, fraction = b, a, 1 - fraction
            options.append((score, a, b, min(99, round(fraction * 100)), key))
    return min(options) if options else None


def bake(pbf):
    output = defaultdict(dict)
    for (i, j), points in sorted(mapped_shops(pbf).items()):
        if not tile((i, j)):
            continue
        footprints, roads = [], []
        for a in range(i - 1, i + 2):
            for b in range(j - 1, j + 2):
                key = (a, b)
                raw = tile(key)
                for entry in raw.get('buildings', ()):
                    _, style, ring, *metadata = entry
                    if style >= 4 or (len(metadata) > 2 and metadata[2] & 7 in (4, 5, 6)):
                        continue
                    polygon = Polygon(metres(ring))
                    if polygon.is_valid and 17 <= polygon.area <= 1800:
                        footprints.append((polygon, key, ring))
                for width, mode, name, layer, coords, heights, *_ in raw.get('roads', ()):
                    if not layer and not any(h is not None for h in heights) and name and (mode == 0 or mode == 1 and width >= 3.5):
                        roads.append(LineString(metres(coords)))
        index, road_index = STRtree([p for p, *_ in footprints]), STRtree(roads)
        for point, kind, is_node in points:
            result = match(point, footprints, index, roads, road_index)
            if result:
                score, a, b, fraction, key = result
                edge = (*a, *b)
                previous = output[key].get(edge)
                rank = (not is_node, score)
                if previous is None or rank < previous[0]:
                    output[key][edge] = (rank, fraction, kind)
    return {'%d_%d' % key: [[*edge, *hit[1:]] for edge, hit in sorted(entries.items())]
            for key, entries in sorted(output.items())}


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('pbf', type=Path)
    data = bake(cli.parse_args().pbf)
    assert data and all(len(edge) == 6 for entries in data.values() for edge in entries)
    (ROOT / 'src/mapped-storefronts.json').write_text('{\n' + ',\n'.join(
        json.dumps(key) + ': ' + json.dumps(entries, separators=(',', ':')) for key, entries in data.items()) + '\n}\n')
    print(f'{sum(map(len, data.values()))} OSM shop-facing walls in {len(data)} tiles')
