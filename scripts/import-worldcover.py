# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2", "osmium>=4.3", "rasterio>=1.4", "shapely>=2.1"]
# ///
"""Bake ESA WorldCover 2021 v200 into the existing Belgrade city tiles."""

import argparse
import base64
import json
from contextlib import ExitStack
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
import osmium
import rasterio
from rasterio.windows import Window
from shapely import STRtree, distance, make_valid, points, transform, wkb
from shapely.geometry import LineString, Polygon, box

from city_projection import lonlat, xy


ROOT = Path(__file__).resolve().parents[1] / 'public/data'
CELL = 24
TREE_COVER, CROPLAND, OPEN_LAND = 10, 40, [20, 30, 60]
CANOPY_RADIUS = [0, 6.5, 10.5, 15]
PROTECTED = [('leisure', tag) for tag in ('park', 'pitch', 'playground', 'golf_course', 'garden')]
WOODS = [('natural', 'wood'), ('landuse', 'forest')]


class WorldCover:
    def __init__(self, paths, bounds):
        self.windows = []
        west, north = lonlat(*bounds[:2])
        east, south = lonlat(*bounds[2:])
        with ExitStack() as stack:
            for path in paths:
                src = stack.enter_context(rasterio.open(path))
                tags = src.tags()
                if (not src.crs or src.crs.to_epsg() != 4326 or src.count != 1 or src.dtypes[0] != 'uint8'
                        or tags.get('product_version') != 'V2.0.0' or not tags.get('time_end', '').startswith('2021-')):
                    raise ValueError(f'Expected a WGS84 WorldCover 2021 v200 Map GeoTIFF: {path}')
                x0, y0 = (~src.transform) * (west, north)
                x1, y1 = (~src.transform) * (east, south)
                left, top = np.maximum(np.floor([x0, y0]).astype(int), 0)
                right, bottom = np.minimum(np.ceil([x1, y1]).astype(int), [src.width, src.height])
                if left < right and top < bottom:
                    window = Window(left, top, right-left, bottom-top)
                    self.windows.append((~src.window_transform(window), src.read(1, window=window)))

    def sample(self, x, z):
        lon, lat = np.broadcast_arrays(*lonlat(x, z))
        result = np.full(lon.shape, 255, dtype=np.uint8)
        for transform, raster in self.windows:
            u, v = transform * (lon, lat)
            valid = (u >= 0) & (v >= 0) & (u < raster.shape[1]) & (v < raster.shape[0])
            result[valid] = raster[v[valid].astype(int), u[valid].astype(int)]
        if np.any(result == 255):
            raise ValueError('WorldCover inputs do not span all city tiles and their 24 m margins')
        return result


def polygon(rings):
    outer, *holes = [np.array(ring) / 2 for ring in rings]
    shape = Polygon(outer, holes)
    return shape if shape.is_valid else make_valid(shape)


def protected_areas(pbf, bounds):
    # The tile's parks bucket mixes woods and parks and loses holes that straddle tile edges.
    tags = osmium.filter.TagFilter(*PROTECTED, *WOODS)
    factory = osmium.geom.WKBFactory()
    extent = box(*bounds)
    source = osmium.FileProcessor(str(pbf)).with_locations().with_areas(tags).with_filter(tags)
    for area in source:
        if not area.is_area():
            continue
        try:
            shape = transform(wkb.loads(factory.create_multipolygon(area), hex=True), xy, interleaved=False)
        except (RuntimeError, ValueError):
            continue
        if not extent.intersects(shape.envelope):
            continue
        if any(area.tags.get(key) == value for key, value in PROTECTED):
            yield shape if shape.is_valid else make_valid(shape)
        else:
            for part in shape.geoms:
                for ring in part.interiors:
                    yield Polygon(ring)


class Clearances:
    def __init__(self, tiles, core, protected):
        buildings, roads, road_margins = [], [], []
        west, east, north, south = core
        areas = [box(west, north, east, south), *protected]
        planting = []
        for tile in tiles:
            buildings.extend(polygon([building[2]]) for building in tile['buildings'])
            for width, mode, _, _, coords, *_ in tile['roads']:
                line = LineString(np.array(coords) / 2)
                roads.append(line)
                road_margins.append(width/2 + (2.5 if mode == 0 else 1.5))
            areas.extend(polygon(rings) for rings in tile['water'])
            realm = tile.get('realm', {})
            areas.extend(polygon(rings) for _, rings in realm.get('surfaces', []))
            planting.extend(p[:2] for field in ('trees', 'treeRows') for p in tile.get(field, []))
            planting.extend(p[:2] for p in realm.get('planting', []))
        self.buildings = STRtree(buildings)
        self.roads = STRtree(roads)
        self.road_margins = np.array(road_margins)
        self.areas = STRtree(areas)
        self.planting = STRtree(points(np.array(planting).reshape(-1, 2)))

    def allowed(self, coords, radius):
        samples = points(coords)
        allowed = np.ones(len(samples), dtype=bool)
        for index, margin in ((self.buildings, radius + 1), (self.areas, radius), (self.planting, radius + 3)):
            hits, _ = index.query(samples, predicate='dwithin', distance=margin)
            allowed[hits] = False
        hits, roads = self.roads.query(samples, predicate='dwithin', distance=radius + self.road_margins.max(initial=0))
        gap = distance(samples[hits], self.roads.geometries[roads])
        allowed[hits[gap <= radius + self.road_margins[roads]]] = False
        return allowed


def encode_grid(grid):
    packed = np.zeros((grid.size + 3) // 4, dtype=np.uint8)
    for shift in range(4):
        values = grid.ravel()[shift::4]
        packed[:len(values)] |= values << (2 * shift)
    return base64.b64encode(packed.tobytes()).decode()


def tree_disk(source, x, z, radius):
    # Check the whole footprint against WorldCover. Uprating a clump is cheap only in continuous woods.
    angles = np.arange(12) * (np.pi / 6)
    offsets = np.vstack((np.column_stack((np.cos(angles), np.sin(angles))) * radius,
                         [(dx, dz) for dx in range(-10, 11, 5) for dz in range(-10, 11, 5)
                          if 0 < dx*dx + dz*dz < radius*radius]))
    is_tree = np.ones(len(x), dtype=bool)
    for dx, dz in offsets:
        active = np.flatnonzero(is_tree)
        if not len(active):
            break
        is_tree[active] = source.sample(x[active]+dx, z[active]+dz) == TREE_COVER
    return is_tree


def bake_tile(source, clearances, left, top, size):
    # Sample one overlapping cell at each edge so neighbouring vertex colours agree.
    centers = np.arange(-CELL/2, size+CELL, CELL)
    ground = source.sample(left + centers[None, :], top + centers[:, None])
    cover = np.select([ground == CROPLAND, np.isin(ground, OPEN_LAND), ground == TREE_COVER],
                      [1, 2, 3], default=0).astype(np.uint8)
    # The runtime reconstructs this global grid even at negative coordinates and on tile edges.
    grid = np.arange(0, size, CELL, dtype=np.int64)
    hash_value = ((left + grid[None, :]) * 73856093 ^ (top + grid[:, None]) * 19349663).astype(np.uint32)
    hash_value = (hash_value ^ (hash_value >> 16)) * np.uint32(0x45d9f3b)
    x = (left + grid[None, :] + 8 + (hash_value % 9)).ravel()
    z = (top + grid[:, None] + 8 + ((hash_value >> 8) % 9)).ravel()
    candidates = np.flatnonzero(source.sample(x, z) == TREE_COVER)
    planted = np.zeros(len(x), dtype=np.uint8)
    for tier in (3, 2, 1):
        radius = CANOPY_RADIUS[tier]
        supported = candidates[tree_disk(source, x[candidates], z[candidates], radius)]
        allowed = supported[clearances.allowed(np.column_stack((x[supported], z[supported])), radius)]
        planted[allowed] = tier
        candidates = candidates[planted[candidates] == 0]
    if np.any(planted):
        # Keep the second slot reserved for the older individual-tree bitmask.
        return [encode_grid(cover), None, encode_grid(planted)], np.bincount(planted, minlength=4)[1:]
    return ([encode_grid(cover)] if np.any(cover) else None), np.zeros(3, dtype=int)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--osm', required=True, type=Path, help='The same Serbia OSM PBF used to bake the city')
    parser.add_argument('worldcover', type=Path, nargs='+')
    args = parser.parse_args()
    directory = ROOT / 'city'
    manifest = json.loads((directory / 'manifest.json').read_text())
    core = json.loads((ROOT / 'stari-grad.json').read_text())['bounds']
    size = manifest['tileSize']
    if size % CELL:
        raise ValueError('City tile size must be a multiple of the land cover cell size')
    keys = manifest['tiles']
    tile_paths = [directory / (key + '.json') for key in keys]
    tiles = [json.loads(path.read_text()) for path in tile_paths]
    ix, iz = np.array([key.split('_') for key in keys], dtype=int).T
    bounds = [ix.min()*size-CELL, iz.min()*size-CELL, (ix.max()+1)*size+CELL, (iz.max()+1)*size+CELL]
    source = WorldCover(args.worldcover, bounds)
    clearances = Clearances(tiles, core, protected_areas(args.osm, bounds))
    result = [bake_tile(source, clearances, i*size, j*size, size) for i,j in zip(ix,iz)]
    updated = 0
    with TemporaryDirectory(dir=directory) as staging:
        for path, tile, (cover, _) in zip(tile_paths, tiles, result):
            if cover == tile.get('cover'):
                continue
            if cover is None:
                tile.pop('cover', None)
            else:
                tile['cover'] = cover
            staged = Path(staging) / path.name
            staged.write_text(json.dumps(tile, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
            staged.replace(path)
            updated += 1
    counts = np.stack([counts for _, counts in result])
    print(dict(updatedTiles=updated, tiles=sum(bool(cover) for cover, _ in result),
               canopyTiers=counts.sum(axis=0).tolist(), maxClustersInTile=int(counts.sum(axis=1).max())))


if __name__ == '__main__':
    main()
