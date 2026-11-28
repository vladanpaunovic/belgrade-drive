# /// script
# requires-python = ">=3.11"
# dependencies = ["osmium>=4.3", "rasterio>=1.4", "scipy>=1.15", "shapely>=2.1"]
# ///
"""Derive street-reachable trees from Meta/WRI CHMv2 height windows."""

import argparse
import base64
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
from functools import lru_cache
import json
import math
from pathlib import Path
from typing import NamedTuple

import numpy as np
import osmium
import rasterio
from rasterio.windows import Window
from scipy.ndimage import gaussian_filter, label, maximum_filter, maximum_position, uniform_filter
from shapely import STRtree, make_valid, points, transform, unary_union, wkb
from shapely.geometry import LineString, Polygon, box

from city_projection import lonlat, xy
from parking_detail import parking_bay_clearance

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ('https://dataforgood-fb-data.s3.amazonaws.com/'
          'forests/v2/global/dinov3_global_chm_v2_ml3/chm')
STEP = 2
PAD = 16
CELL = 24
STAND_RADIUS = [0, 6.5, 10.5, 15]
SPORTS = [('leisure', kind) for kind in ('pitch', 'playground', 'track', 'golf_course')]
MATURE_HEIGHT = 8
TRUNK_CLEARANCE = .75
ROAD_CLEARANCE = 4.5
# Width from the centre of the rendered mature card below each fraction of its height.
# Includes both rotated planes, alpha-test edges and room for texture filtering.
MATURE_CARD_PROFILE = ((.29,.05), (.42,.09), (.50,.29), (.56,.37), (.59,.45))


class Geometry(NamedTuple):
    buildings: list
    homes: list
    roads: list
    streets: list
    blocked: list
    mapped: list
    low_clearances: list
    ground: np.ndarray | None
    parking: list
    hard_roads: list
    trunk_space: list
    inferred: list
    landmarks: list
    terrain: np.ndarray


def read(path):
    return json.loads(path.read_bytes())


def write(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')


def tile_at(x, z, size):
    return math.floor(x/size), math.floor(z/size)


def quadkey(x, y):
    return ''.join(str(((x >> n) & 1) + 2*((y >> n) & 1)) for n in reversed(range(10)))


def window(cache, x, z, size):
    cached = cache / f'v2-masked-{x}_{z}_{size}.npz'
    if cached.exists():
        with np.load(cached) as data:
            return data['height']
    grid = np.arange(-PAD, size+PAD, STEP)
    lon, lat = lonlat(x+grid, z+grid)
    u = (lon+180)/360*1024
    v = (1-np.arcsinh(np.tan(np.deg2rad(lat)))/np.pi)/2*1024
    height = np.zeros((len(grid), len(grid)), dtype=np.uint8)
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', GDAL_HTTP_MAX_RETRY=3, GDAL_HTTP_TIMEOUT=30):
        for qy in range(int(v[0]), int(v[-1])+1):
            rows = np.flatnonzero((qy <= v) & (v < qy+1))
            for qx in range(int(u[0]), int(u[-1])+1):
                cols = np.flatnonzero((qx <= u) & (u < qx+1))
                if not len(rows) or not len(cols):
                    continue
                with rasterio.open(f'{SOURCE}/{quadkey(qx,qy)}.tif') as src:
                    if src.crs.to_epsg() != 3857 or src.count != 1 or src.dtypes[0] != 'uint8':
                        raise ValueError(f'Unexpected CHMv2 raster {src.name}')
                    # The product's pixel edges coincide with zoom-10 Web Mercator tile edges.
                    c = np.floor((u[cols]-qx)*src.width).astype(int)
                    r = np.floor((v[rows]-qy)*src.height).astype(int)
                    pixel_window = Window(c[0], r[0], c[-1]-c[0]+1, r[-1]-r[0]+1)
                    data = src.read(1, window=pixel_window, masked=True).filled(0)
                    height[np.ix_(rows, cols)] = data[np.ix_(r-r[0], c-c[0])]
    tmp = cached.with_suffix('.tmp.npz')
    np.savez_compressed(tmp, height=height)
    tmp.replace(cached)
    return height


def polygon(rings, units_per_meter=2):
    outer, *holes = [np.asarray(ring)/units_per_meter for ring in rings]
    shape = Polygon(outer, holes)
    return shape if shape.is_valid else make_valid(shape)


def scenery(raw, x, z, size):
    massing = raw.get('buildingMassing', {})
    buildings = [polygon(rings, 4) for rings in massing.get('ground', [])]
    replaced = set(massing.get('omit', []))
    homes, roads, streets, blocked, mapped, low_clearances = [], [], [], [], [], []
    parking, hard_roads, trunk_space, landmarks = [], [], [], []
    approaches = defaultdict(set)
    for _, track, *_ in raw.get('tramTracks', []):
        # At-grade tracks can follow a separate reservation outside the street.
        blocked.append(LineString(np.asarray(track)/100).buffer(1.34))
    for index, (meters, _, ring, *details) in enumerate(raw['buildings']):
        shape = polygon([ring])
        if index not in replaced:
            buildings.append(shape)
        landmark = details[0] if details else None
        use = details[2] & 7 if len(details) > 2 else 0
        if not landmark and (use in (1, 2) or (use == 0 and 3.8 <= meters <= 13 and 45 <= shape.area <= 350)):
            homes.append(shape)
    for width, mode, name, layer, coords, elevated, *details in raw['roads']:
        line = LineString(np.asarray(coords)/2)
        form = details[1] if len(details) > 1 else 0
        if mode == 0 and width >= 3.5 and not layer and not elevated and not form & 64:
            streets.append(line)
        if mode == 0 and not layer and not elevated:
            for a,b in zip(coords,coords[1:]):
                approaches[tuple(a)].add(tuple(b))
                approaches[tuple(b)].add(tuple(a))
        if mode == 1 and not layer and not elevated:
            path = line.buffer(width/2+.6)
            low_clearances.append(path)
            trunk_space.append(path)
        elif mode == 0 and not layer and not elevated:
            roads.append(line.buffer(width/2))
            low_clearances.append(line.buffer(width/2+2.4))
            trunk_space.extend(parking_bay_clearance(line, width, mode, name, form, elevated))
            if form & 64:
                hard_roads.append(roads[-1])
        else:
            roads.append(line.buffer(width/2+(2.4 if mode == 0 else .6)))
            hard_roads.append(roads[-1])
    landmarks.extend(points(qx/2,qz/2).buffer(8) for (qx,qz), branches in approaches.items() if len(branches) >= 3)
    for kind, px, pz, *_ in raw.get('street', []):
        if kind in ('signal', 'stop', 'crossing'):
            landmarks.append(points(px,pz).buffer(8))
        elif kind in ('lamp', 'bench', 'bin'):
            landmarks.append(points(px,pz).buffer(1.15 if kind == 'bench' else .35))
    realm = raw.get('realm', {})
    for kind, rings in realm.get('surfaces', []):
        if kind == 0:
            parking.append(polygon(rings))
        elif kind in (1, 4, 5):
            blocked.append(polygon(rings))
    parking.extend(polygon(rings) for _, rings in realm.get('parkingBays', []))
    for qx, qz, heading, _, *style in realm.get('parking', []):
        angle = math.radians(heading)
        c, s = math.cos(angle), math.sin(angle)
        paint = style[0] if style else 0
        half_width, half_length = [(1.1,2.55),(1.3,2.6),(1.25,3.1)][paint]
        parking.append(Polygon([(qx/4+c*u+s*v, qz/4-s*u+c*v)
                                for u,v in ((-half_width,-half_length),(half_width,-half_length),
                                            (half_width,half_length),(-half_width,half_length))]))
    # Curb parking offsets the footway on this side of the road segment.
    for road, vertex, side, start, end, depth, *_ in realm.get('curbParking', []):
        width, _, _, _, coords, *_ = raw['roads'][road]
        a, b = np.asarray(coords[vertex:vertex+2])/2
        tangent = b-a
        length = math.hypot(*tangent)
        if not length:
            continue
        tangent /= length
        normal = np.array([-tangent[1],tangent[0]])*side
        first = a+tangent*max(0,start/4)+normal*width/2
        last = a+tangent*min(length,end/4)+normal*width/2
        edge = normal*depth/20
        bay = Polygon([first,last,last+edge,first+edge])
        parking.append(bay)
        low_clearances.append(bay.buffer(2.4))
        trunk_space.append(bay.buffer(2.4))
    for _, coords, *_ in realm.get('barriers', []):
        barrier = LineString(np.asarray(coords)/2).buffer(.5)
        low_clearances.append(barrier)
        trunk_space.append(barrier)
    for rings in raw['water'] + raw['parks']:
        blocked.append(polygon(rings))
    for field in ('trees', 'treeRows'):
        mapped.extend(row[:2] for row in raw.get(field, []))
    mapped = list(points(np.asarray(mapped).reshape(-1, 2)))
    inferred = list(points(np.asarray([row[:2] for row in realm.get('planting', [])]).reshape(-1, 2)))
    cover = raw.get('cover') or []
    ground = None
    if cover:
        stride = size//CELL
        ground = unpack(cover[0], stride+2)
        for field in (1, 2):
            if len(cover) <= field or not cover[field]:
                continue
            values = unpack(cover[field], stride, bits=1 if field == 1 else 2)
            rows, cols = np.nonzero(values)
            cx, cz = x+cols*CELL, z+rows*CELL
            seed = (cx*73856093 ^ cz*19349663).astype(np.uint32)
            seed = (seed ^ (seed >> 16))*np.uint32(0x45d9f3b)
            if field == 1:
                for point in points(cx+3+seed%19, cz+3+(seed>>8)%19):
                    mapped.append(point)
            else:
                for point, tier in zip(points(cx+8+seed%9, cz+8+(seed>>8)%9), values[rows,cols]):
                    blocked.append(point.buffer(STAND_RADIUS[tier]))
    terrain = np.frombuffer(base64.b64decode(raw['height']), dtype='<i2')
    return Geometry(buildings, homes, roads, streets, blocked, mapped, low_clearances, ground,
                    parking, hard_roads, trunk_space, inferred, landmarks, terrain)


def unpack(packed, width, bits=2):
    data = np.frombuffer(base64.b64decode(packed), dtype=np.uint8)
    i = np.arange(width*width)
    return ((data[i*bits//8] >> (i*bits%8)) & ((1 << bits)-1)).reshape(width, width)


def sports_surfaces(pbf, bounds):
    tags = osmium.filter.TagFilter(*SPORTS)
    source = osmium.FileProcessor(str(pbf)).with_locations().with_areas(tags).with_filter(tags)
    factory = osmium.geom.WKBFactory()
    shapes = []
    for area in source:
        if not area.is_area():
            continue
        try:
            shape = transform(wkb.loads(factory.create_multipolygon(area), hex=True), xy, interleaved=False)
        except (RuntimeError, ValueError):
            continue
        if bounds.intersects(shape.envelope):
            shapes.append(shape if shape.is_valid else make_valid(shape))
    return STRtree(shapes)


def dimensions(smooth, r, c):
    h = np.clip(np.rint(smooth[r,c]), 5, 19).astype(int)
    # Estimate the crown width along the four axes at about half its peak height.
    arms = []
    for dr, dc in ((1,0),(-1,0),(0,1),(0,-1)):
        samples = [smooth[np.clip(r+dr*n, 0, smooth.shape[0]-1),
                          np.clip(c+dc*n, 0, smooth.shape[1]-1)] >= np.maximum(3, smooth[r,c]*.5)
                   for n in range(1, 5)]
        arms.append(np.logical_and.accumulate(samples, axis=0).sum(axis=0))
    width = (sum(arms[:2])+sum(arms[2:]))*STEP/2+STEP
    width = np.round(np.clip(width, 3.5, np.minimum(11, h*1.15)) * 2).astype(int)
    return h, width


def crowns(height, anchors, x, z, size):
    smooth = gaussian_filter(height.astype(np.float32), .85)
    local = (smooth == maximum_filter(smooth, size=7)) & (smooth >= 4.5)
    local &= uniform_filter(smooth, size=3) >= 3.9
    labels, count = label(local)
    estimates = np.empty((0, 5), dtype=int)
    if count:
        r, c = np.array(maximum_position(height, labels, np.arange(1, count+1))).T
        estimates = np.column_stack((c*STEP-PAD,r*STEP-PAD,*dimensions(smooth,r,c),np.zeros(count,dtype=int)))
    if not anchors:
        return estimates
    # A mapped stem anchors the geometry. Read the local crown profile within
    # one raster cell of it, even where overlapping crowns share a higher peak.
    anchors = np.unique(np.asarray(anchors)-[x,z],axis=0)
    anchors = anchors[np.all((anchors >= 0) & (anchors < size),axis=1)]
    c, r = np.rint((anchors+PAD)/STEP).astype(int).T
    offsets = np.array([(i,j) for i in (-1,0,1) for j in (-1,0,1)]).T
    rr, cc = r[:,None]+offsets[0], c[:,None]+offsets[1]
    choice = smooth[rr,cc].argmax(axis=1)
    best_r, best_c = rr[np.arange(len(r)),choice],cc[np.arange(len(c)),choice]
    support = (smooth[r,c] >= 6) & (smooth[best_r,best_c] >= MATURE_HEIGHT)
    upgrades = np.column_stack((anchors[support],*dimensions(smooth,best_r[support],best_c[support]),
                                np.ones(support.sum(),dtype=int)))
    return np.concatenate((estimates,upgrades))


def query(index, samples, margin):
    return index.query(samples, predicate='dwithin', distance=margin)[0]


def grade_bound(terrain, step, size, candidates, radius):
    grid = terrain.reshape((size//step+1, size//step+1)).astype(np.float32)
    a, b, c, d = grid[:-1,:-1], grid[:-1,1:], grid[1:,:-1], grid[1:,1:]
    # Both triangles in the game's terrain cell have constant slopes.
    slope = np.maximum(np.hypot(b-a,c-a), np.hypot(d-c,d-b)) / (10*step)
    i, j = (candidates[:,:2]//step).T
    return maximum_filter(slope, size=3)[j,i]*radius


def clearance_radius(height, width, rise):
    fraction = (ROAD_CLEARANCE + .4 + rise) / height
    profile = np.select([fraction <= limit for limit,_ in MATURE_CARD_PROFILE],
                        [reach for _,reach in MATURE_CARD_PROFILE], default=.5)
    return np.maximum(TRUNK_CLEARANCE, profile*width+.25)


def fit(candidates, x, z, size, neighbour, protected, cover, coverage, terrain, step, blend):
    candidates = candidates[np.all((candidates[:,:2] >= 0)&(candidates[:,:2] < size), axis=1)]
    if not len(candidates):
        return candidates[:,:4], candidates[:,:4]
    samples = points(candidates[:,0]+x, candidates[:,1]+z)
    radius = candidates[:,3]/4
    def index(field):
        return STRtree([feature for tile in neighbour for feature in getattr(tile, field)])

    buildings, homes, roads, streets, blocked, mapped, low_clearances, parking, inferred = [
        index(field) for field in ('buildings','homes','roads','streets','blocked','mapped','low_clearances','parking','inferred')]
    allowed = np.zeros(len(samples), dtype=bool)
    # Tagged housing and house-sized unclassified footprints anchor the street envelope.
    allowed[query(streets, samples, 68)] = True
    nearby = np.bincount(query(homes, samples, 83), minlength=len(samples))
    allowed &= nearby >= 3
    if cover is not None:
        allowed &= cover[candidates[:,1]//CELL+1,candidates[:,0]//CELL+1] != 1
    if coverage is not None:
        allowed &= coverage.covers(samples)

    def exclude(mask, exclusions):
        for features, margin in exclusions:
            active = np.flatnonzero(mask)
            mask[active[query(features,samples[active],margin if np.isscalar(margin) else margin[active])]] = False

    anchored = candidates[:,4].astype(bool)
    exclude(allowed, ((buildings,radius+1.4), (blocked,radius), (protected,radius)))
    legacy = allowed & ~anchored
    exclude(legacy, ((mapped,radius+4),))
    low_margin = np.where(candidates[:,2] >= MATURE_HEIGHT, TRUNK_CLEARANCE, radius+.25)
    exclude(legacy, ((roads,radius+.25), (low_clearances,low_margin), (parking,radius), (inferred,radius+4)))

    # Recover only supported mature crowns near a street. Existing mapped trees
    # and high obstructions remain authoritative.
    added = allowed & ~legacy & (candidates[:,2] >= MATURE_HEIGHT)
    verges = np.zeros(len(samples), dtype=bool)
    verges[query(streets,samples,22)] = True
    added &= verges
    if added.any():
        rise = grade_bound(terrain,step,size,candidates,radius)
        paved_margin = clearance_radius(candidates[:,2],candidates[:,3]/2,rise)
        # Elevation blends and tile seams may use another height sampler.
        border = np.min(np.column_stack((candidates[:,:2],size-candidates[:,:2])),axis=1)
        reliable = (border > radius+.25) & ~blend.covers(samples)
        paved_margin = np.where(reliable,paved_margin,radius+.25)
        disallowed = added & ~anchored
        exclude(disallowed, ((mapped,radius+4),))
        added &= anchored | disallowed
        exclude(added, ((roads,paved_margin), (parking,paved_margin),
                        (index('hard_roads'),radius+.25), (index('trunk_space'),TRUNK_CLEARANCE),
                        (index('landmarks'),radius)))
    return candidates[legacy,:4], candidates[added,:4]


def thin(tiles, size):
    picked, occupied, quota = defaultdict(list), defaultdict(list), defaultdict(int)
    # Keep the existing choices and fill gaps with the stricter of the remaining
    # roadside estimates. A block can add up to four verge trees.
    for pass_index, cap in ((0,9), (1,13)):
        rank = [(int(h),int(w),int(x+i*size),int(z+j*size))
                for (i,j), choices in tiles for x,z,h,w in choices[pass_index]]
        extra = defaultdict(int)
        for height,width,x,z in sorted(rank, reverse=True):
            ix,iz = tile_at(x,z,16)
            limit = tile_at(x,z,96)
            if quota[limit] >= cap or (pass_index and extra[limit] >= 4):
                continue
            if any((x-a)**2+(z-b)**2 < max(6, (width+other)/4+.5)**2
                   for i in range(ix-1,ix+2) for j in range(iz-1,iz+2) for a,b,other in occupied[i,j]):
                continue
            quota[limit] += 1
            extra[limit] += 1
            occupied[ix,iz].append((x,z,width))
            picked[tile_at(x,z,size)].append((x%size,z%size,height,width))
    return picked


def pack(rows):
    rows = np.asarray(sorted(rows, key=lambda row:(row[1],row[0])), dtype=np.uint32)
    x,z,h,w = rows.T
    values = x | (z << 11) | (h << 22) | (w << 27)
    return base64.b64encode(values.astype('<u4').tobytes()).decode()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', required=True, type=Path, help='Local CHMv2 raster window cache')
    parser.add_argument('--osm', required=True, type=Path, help='The same Serbia OSM PBF used for the city')
    parser.add_argument('--city-tiles', type=Path, default=ROOT/'public/data/city',
                        help='City geometry to fit against, including any newer mapped parking bays')
    parser.add_argument('--tiles', nargs='+', help='Limit to selected tiles for a feasibility run')
    parser.add_argument('--jobs', type=int, default=8)
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    data = ROOT/'public/data'
    manifest = read(args.city_tiles/'manifest.json')
    size = manifest['tileSize']
    step = manifest['step']
    assert size <= 2048 and size % CELL == 0
    keys = {tuple(map(int,key.split('_'))):key for key in manifest['tiles']}
    core = read(data/'stari-grad.json')['bounds']
    coverage = unary_union([polygon(rings) for rings in manifest['coverage']])
    protected = sports_surfaces(args.osm, coverage.envelope)
    west, east, north, south = core
    protected = STRtree([*protected.geometries, box(west,north,east,south)])
    blend = box(west,north,east,south).buffer(172)
    selected = set(args.tiles or keys.values())
    assert selected <= set(keys.values()), 'Unknown tile in --tiles'

    @lru_cache(maxsize=80)
    def tile(i,j):
        raw = read(args.city_tiles/f'{keys[i,j]}.json')
        # The same positions the renderer already uses, excluding garden inference.
        anchors = raw['trees'] + raw.get('treeRows',[])
        return scenery(raw,i*size,j*size,size), raw['inside'], anchors

    def run(item):
        i,j = item
        here, inside, anchors = tile(i,j)
        x,z = i*size,j*size
        if not here.streets or len(here.homes) < 10:
            empty = np.empty((0,4), dtype=int)
            return item, (empty,empty)
        neighbours = [tile(a,b)[0] for a in range(i-1,i+2) for b in range(j-1,j+2) if (a,b) in keys]
        height = window(args.cache, x,z,size)
        return item, fit(crowns(height,anchors,x,z,size), x,z,size,neighbours,protected,here.ground,None if inside else coverage,
                         here.terrain,step,blend)

    items = [key for key,value in keys.items() if value in selected]
    with ThreadPoolExecutor(args.jobs) as executor:
        rows = []
        for index, item in enumerate(executor.map(run, items), 1):
            rows.append(item)
            if index % 100 == 0:
                print(f'Scanned {index}/{len(items)} tiles', flush=True)
    picked = thin(rows,size)
    counts = {keys[tile]:len(trees) for tile,trees in picked.items()}
    print(dict(trees=sum(counts.values()), tiles=len(counts), max=max(counts.values(), default=0)), flush=True)
    if args.tiles:
        write(args.cache/'sample.json', {keys[key]:rows for key,rows in picked.items()})
        print(counts)
        return
    for tile_key, filename in keys.items():
        path = args.city_tiles/f'{filename}.json'
        raw = read(path)
        previous = raw.pop('urbanCanopy', None)
        trees = picked.get(tile_key)
        if trees:
            raw['urbanCanopy'] = pack(trees)
        if previous != raw.get('urbanCanopy'):
            write(path, raw)


if __name__ == '__main__':
    main()
