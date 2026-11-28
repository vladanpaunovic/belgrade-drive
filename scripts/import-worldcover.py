# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2", "rasterio>=1.4", "shapely>=2.1"]
# ///
"""Bake ESA WorldCover 2021 v200 into the existing Belgrade city tiles."""

import argparse
import base64
import json
from contextlib import ExitStack
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
import rasterio
from rasterio.windows import Window
from shapely import STRtree, distance, make_valid, points
from shapely.geometry import LineString, Polygon, box

from city_projection import lonlat


ROOT = Path(__file__).resolve().parents[1] / 'public/data'
CELL = 24
TREE_LIMIT = 480
TREE_COVER, CROPLAND, OPEN_LAND = 10, 40, [20, 30, 60]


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


class Clearances:
    def __init__(self, tiles, core):
        buildings, roads, road_margins, driveable = [], [], [], []
        west, east, north, south = core
        areas = [box(west, north, east, south)]
        planting = []
        for tile in tiles:
            buildings.extend(polygon([building[2]]) for building in tile['buildings'])
            for width, mode, _, _, coords, *_ in tile['roads']:
                line = LineString(np.array(coords) / 2)
                roads.append(line)
                road_margins.append(width/2 + (9 if mode == 0 else 6.5))
                if mode != 1 and width >= 4.6:
                    driveable.append(line)
            areas.extend(polygon(rings) for field in ('parks', 'water') for rings in tile[field])
            realm = tile.get('realm', {})
            areas.extend(polygon(rings) for _, rings in realm.get('surfaces', []))
            planting.extend(p[:2] for field in ('trees', 'treeRows') for p in tile.get(field, []))
            planting.extend(p[:2] for p in realm.get('planting', []))
        self.buildings = STRtree(buildings)
        self.roads = STRtree(roads)
        self.driveable = STRtree(driveable)
        self.road_margins = np.array(road_margins)
        self.areas = STRtree(areas)
        self.planting = STRtree(points(np.array(planting).reshape(-1, 2)))

    def allowed(self, coords):
        samples = points(coords)
        allowed = np.ones(len(samples), dtype=bool)
        for index, margin in ((self.buildings, 6.5), (self.areas, 6.5), (self.planting, 10)):
            hits, _ = index.query(samples, predicate='dwithin', distance=margin)
            allowed[hits] = False
        hits, roads = self.roads.query(samples, predicate='dwithin', distance=self.road_margins.max())
        gap = distance(samples[hits], self.roads.geometries[roads])
        allowed[hits[gap <= self.road_margins[roads]]] = False
        return allowed

    def near_road(self, coords):
        near = np.zeros(len(coords), dtype=bool)
        hits, _ = self.driveable.query_nearest(points(coords), max_distance=240, all_matches=False)
        near[hits] = True
        return near


def encode(data):
    return base64.b64encode(data.tobytes()).decode()


def bake_tile(source, clearances, left, top, size):
    # Sample one overlapping cell at each edge so neighbouring vertex colours agree.
    centers = np.arange(-CELL/2, size+CELL, CELL)
    ground = source.sample(left + centers[None, :], top + centers[:, None])
    cover = np.select([ground == CROPLAND, np.isin(ground, OPEN_LAND), ground == TREE_COVER],
                      [1, 2, 3], default=0).astype(np.uint8)
    packed = np.zeros((cover.size + 3) // 4, dtype=np.uint8)
    for shift in range(4):
        values = cover.ravel()[shift::4]
        packed[:len(values)] |= values << (2 * shift)

    # Jitter each 24 m cell in integer metres. Check the actual 10 m pixels at the
    # candidate and around it so isolated detections aren't planted as stands.
    grid = np.arange(0, size, CELL, dtype=np.int64)
    hash_value = ((left + grid[None, :]) * 73856093 ^ (top + grid[:, None]) * 19349663).astype(np.uint32)
    hash_value = (hash_value ^ (hash_value >> 16)) * np.uint32(0x45d9f3b)
    x = grid[None, :] + 3 + (hash_value % 19)
    z = grid[:, None] + 3 + ((hash_value >> 8) % 19)
    exact = source.sample(left+x, top+z) == TREE_COVER
    x, z = x[exact], z[exact]
    votes = np.zeros(len(x), dtype=np.uint8)
    for dx, dz in [(7, 0), (-7, 0), (0, 7), (0, -7)]:
        votes += source.sample(left+x+dx, top+z+dz) == TREE_COVER
    fits = votes >= 2
    world_candidates = np.column_stack((x[fits]+left, z[fits]+top))
    allowed = clearances.allowed(world_candidates)
    candidates = np.flatnonzero(exact)[fits][allowed]
    rank = np.argsort(hash_value.ravel()[candidates], kind='stable')
    if len(candidates) > TREE_LIMIT:
        # Reserve a share of the tile budget for stands drivers can actually see.
        near = clearances.near_road(world_candidates[allowed])
        priority = rank[near[rank]][:TREE_LIMIT * 3 // 4]
        remaining = rank[~np.isin(rank, priority)][:TREE_LIMIT-len(priority)]
        rank = np.concatenate((priority, remaining))
    chosen = candidates[rank]
    if len(chosen):
        planted = np.zeros(exact.size, dtype=np.uint8)
        planted[chosen] = 1
        return [encode(packed), encode(np.packbits(planted, bitorder='little'))], len(chosen)
    return ([encode(packed)] if np.any(cover) else None), 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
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
    clearances = Clearances(tiles, core)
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
    print(dict(updatedTiles=updated, tiles=sum(bool(cover) for cover, _ in result),
               canopyTrees=sum(trees for _, trees in result), maxTreesInTile=max(trees for _, trees in result)))


if __name__ == '__main__':
    main()
