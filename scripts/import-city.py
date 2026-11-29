# /// script
# requires-python = ">=3.11"
# dependencies = ["osmium>=4.3", "shapely>=2.1", "numpy>=2", "pillow>=11"]
# ///
"""Build the offline citywide map from a Serbia OSM PBF, OSM relation 1677007 and GLO-30 tiles."""

import argparse
import base64
import gzip
import json
import math
from collections import defaultdict
from pathlib import Path

import numpy as np
import osmium
from PIL import Image, ImageDraw
from shapely import box, get_parts, prepare, transform, wkb
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import polygonize, unary_union
from navigation_data import extract_navigation
from street_detail import StreetDetail
from building_detail import building_form, finish, roof_ground
from building_height import apartment_sample, estimate_apartment_height, fit_apartment_heights
from building_massing import add_building_massing
from public_realm import add_public_realm
from tram_tracks import import_tram_tracks
from city_projection import lonlat, xy
from curb_parking import fit_curbs, lane_sources, sources as curb_sources


ROOT = Path(__file__).resolve().parents[1]
LANDMARKS = {way_id: site['id']
             for catalog in ('landmark-sites.json','skyline-sites.json')
             for site in json.loads((ROOT/'src'/catalog).read_text())
             for way_id in site['buildingIds']}
PILOT = json.loads((ROOT/"scripts/usce-survey.json").read_text())
USCE_BUILDINGS = {27705962: 4, 669787192: 5, 38460862: 6}
PILOT_LANES = {int(key): count for key, count in PILOT["lanes"].items()}
USCE_ROOFS = unary_union([Polygon(ring) for ring in PILOT["buildings"].values()])
# Nearby open streets on the bundled GLO-30 grid, in local metres. The DSM
# includes the shopping centre roof, which otherwise becomes a hill under it.
USCE_GROUND = [(-1490,243,-48.35),(-1510,133,-48.64),(-1592,6,-50.0),
               (-1650,339,-47.14),(-1750,330,-48.66),(-1820,278,-49.92),
               (-1790,70,-49.05),(-1710,0,-47.11),(-1830,145,-47.68)]
TILE = 1536
STEP = 48
WIDTHS = {
    'motorway': 15, 'motorway_link': 6.5, 'trunk': 12, 'trunk_link': 6,
    'primary': 10, 'primary_link': 5.8, 'secondary': 8.6, 'secondary_link': 5.4,
    'tertiary': 7.4, 'tertiary_link': 4.8, 'residential': 5.8, 'unclassified': 5.6,
    'living_street': 4.7, 'service': 3.5, 'track': 3.1, 'pedestrian': 4.2,
    'footway': 1.55, 'cycleway': 1.75, 'path': 1.35, 'steps': 1.65,
}
MAJOR = {'motorway', 'trunk', 'primary', 'secondary', 'tertiary'}
PATHS = {'pedestrian', 'footway', 'cycleway', 'path', 'steps'}
STONE_PAVING = {'sett', 'cobblestone', 'unhewn_cobblestone', 'cobblestone:flattened'}
# Map labels and approximate search points. The game snaps each to a mapped road.
DESTINATIONS = [
    ('Stari Grad', 44.81691, 20.46009),
    ('Novi Beograd', 44.81983, 20.41544),
    ('Zemun', 44.84412, 20.40965),
    ('Vračar', 44.79992, 20.47048),
    ('Savski Venac', 44.80598, 20.44365),
    ('Palilula', 44.81291, 20.47578),
    ('Zvezdara', 44.79649, 20.51373),
    ('Voždovac', 44.77292, 20.47494),
    ('Rakovica', 44.74143, 20.42483),
    ('Čukarica', 44.77800, 20.41680),
    ('Surčin', 44.79459, 20.28041),
    ('Obrenovac', 44.65549, 20.19713),
    ('Barajevo', 44.57851, 20.41798),
    ('Grocka', 44.67273, 20.71628),
    ('Sopot', 44.52234, 20.57415),
    ('Mladenovac', 44.43836, 20.69616),
    ('Lazarevac', 44.38668, 20.25567),
    ('Nikola Tesla Airport', 44.82111, 20.30402),
    ('Avala', 44.69491, 20.51712),
    ('Ada Ciganlija', 44.78882, 20.41302),
    ('Borča', 44.87147, 20.45668),
]
CYRILLIC = dict(zip(
    'АБВГДЂЕЖЗИЈКЛЉМНЊОПРСТЋУФХЦЧЏШ',
    ['A','B','V','G','D','Đ','E','Ž','Z','I','J','K','L','Lj','M','N','Nj','O','P','R','S','T','Ć','U','F','H','C','Č','Dž','Š'],
))
CYRILLIC.update({key.lower(): value.lower() for key, value in list(CYRILLIC.items())})
TRANSLITERATE = str.maketrans(CYRILLIC)

def street_form(tags, highway):
    """Encode sidewalk sides, paving, highway verges, and concrete construction."""
    general = tags.get('sidewalk')
    sides = [1 if general in {'both',side,'yes'} else 2 if general in {'no','none','separate','left','right'} else 0
             for side in ('left','right')]
    for i,side in enumerate(('left','right')):
        value = tags.get(f'sidewalk:{side}') or tags.get('sidewalk:both')
        sides[i] = {'yes':1,'no':2,'none':2,'separate':2}.get(value,sides[i])
    if tags.get('oneway') == '-1':
        sides.reverse()
    surface = tags.get('surface')
    paving = 1 if surface in STONE_PAVING else 2 if surface == 'paving_stones' else 0
    verge = int(highway in {'motorway','trunk','motorway_link','trunk_link'})
    concrete = 0 if highway in PATHS or highway == 'track' or tags.get('bridge') not in (None,'no') else {
        'concrete':1, 'concrete:plates':2, 'concrete:lanes':3}.get(surface,0)
    return sides[0] | (sides[1] << 2) | (paving << 4) | (verge << 6) | (concrete << 7)


def packed(data):
    return json.dumps(data, ensure_ascii=False, separators=(',', ':'))


def plain(data, file):
    file.write_text(packed(data) + '\n')


def load_boundary(path):
    elements = json.loads(path.read_text())['elements']
    relation = next(el for el in elements if el['type'] == 'relation' and el['id'] == 1677007)
    nodes = {el['id']: xy(el['lon'], el['lat']) for el in elements if el['type'] == 'node'}
    ways = {el['id']: el for el in elements if el['type'] == 'way'}

    def assemble(role):
        lines = [LineString([nodes[node] for node in ways[member['ref']]['nodes']])
                 for member in relation['members'] if member['type'] == 'way' and member['role'] == role]
        return unary_union(list(polygonize(lines)))

    boundary = assemble('outer').difference(assemble('inner')).simplify(12, preserve_topology=True)
    if not 3.0e9 < boundary.area < 3.6e9:
        raise ValueError(f'Incomplete City of Belgrade boundary ({boundary.area / 1e6:.1f} km²)')
    return boundary


class Elevation:
    def __init__(self, paths, origin):
        self.origin = origin
        self.grids = []
        for path in paths:
            with Image.open(path) as image:
                sx, sy, _ = image.tag_v2[33550]
                _, _, _, west, north, _ = image.tag_v2[33922]
                grid = np.asarray(image, dtype=np.float32)
            # Soften roof/vegetation spikes before sampling street-scale grades.
            padded = np.pad(grid, 1, mode='edge')
            smoothed = sum(padded[dy:dy+grid.shape[0], dx:dx+grid.shape[1]]
                           for dy in range(3) for dx in range(3)) / 9
            self.grids.append((west, north, sx, sy, smoothed))

    def sample(self, x, z):
        x, z = np.broadcast_arrays(x, z)
        lon, lat = lonlat(x, z)
        result = np.full(x.shape, np.nan)
        # Include the outer half-pixel of each geographic raster.
        for west, north, sx, sy, grid in self.grids:
            u, v = (lon - west) / sx, (north - lat) / sy
            h, w = grid.shape
            valid = (u >= -0.04) & (u <= w + 0.04) & (v >= -0.04) & (v <= h + 0.04)
            u, v = np.clip(u[valid] - .5, 0, w - 1.00001), np.clip(v[valid] - .5, 0, h - 1.00001)
            i, j = u.astype(int), v.astype(int)
            fu, fv = u-i, v-j
            result[valid] = ((grid[j,i]*(1-fu) + grid[j,i+1]*fu)*(1-fv) +
                             (grid[j+1,i]*(1-fu) + grid[j+1,i+1]*fu)*fv)
        if np.isnan(result).any():
            raise ValueError('DEM does not cover the full map tiles')
        return result - self.origin


def slices(bounds):
    west, north, east, south = bounds
    for z in range(math.floor(north / TILE), math.floor(south / TILE) + 1):
        for x in range(math.floor(west / TILE), math.floor(east / TILE) + 1):
            yield x, z


def remove_usce_rooftops(height, i, j):
    west, north = i*TILE, j*TILE
    if USCE_ROOFS.distance(box(west,north,west+TILE,north+TILE)) >= STEP:
        return height
    result = height.copy()
    for row,col in np.ndindex(result.shape):
        x,z = west+col*STEP, north+row*STEP
        distance = USCE_ROOFS.distance(Point(x,z))
        if distance >= STEP:
            continue
        weights = [1/max(1, (x-a)**2+(z-b)**2) for a,b,_ in USCE_GROUND]
        grade = sum(w*c for w,(_,_,c) in zip(weights,USCE_GROUND))/sum(weights)
        mix = 1-distance/STEP
        result[row,col] -= max(0,result[row,col]-grade)*mix
    return result


def half_meter(coords):
    return [[round(x*2), round(z*2)] for x, z in coords]


def number(value, default=0):
    try:
        return float(value.split()[0])
    except (ValueError, AttributeError, IndexError):
        return default


def name(tags):
    label = tags.get('name:sr-Latn') or tags.get('name') or tags.get('ref') or ''
    return label.translate(TRANSLITERATE)


def polygons(geometry):
    for part in get_parts(geometry):
        if part.geom_type == 'Polygon' and not part.is_empty:
            yield part


def outline(polygon):
    return [half_meter(list(ring.coords)[:-1]) for ring in [polygon.exterior, *polygon.interiors]]


def roof_height(tags, area):
    height = number(tags.get('height'))
    levels = number(tags.get('building:levels'))
    kind = tags.get('building')
    if height <= 0:
        if levels > 0:
            height = levels * 3.0 + .9
        elif kind in {'garage', 'garages', 'shed', 'roof', 'kiosk', 'service'}:
            height = 3
        elif kind in {'industrial', 'warehouse', 'retail', 'commercial'}:
            height = 7 if area < 900 else 10
        else:
            height = 5.6 if area < 210 else 8.6 if area < 460 else 14
    return min(160, round(height, 1))


def import_map(pbf, boundary, terrain, core, *, buildings_only=False):
    playable = boundary.buffer(125)
    tiles = {}
    for i, j in slices(playable.bounds):
        rect = box(i*TILE, j*TILE, (i+1)*TILE, (j+1)*TILE)
        if playable.intersects(rect):
            tiles[i, j] = dict(roads=[], buildings=[], parks=[], water=[], trees=[])
    prepare(playable)
    west, north, east, south = playable.bounds
    def in_box(loc):
        x, z = xy(loc.lon, loc.lat)
        return west <= x <= east and north <= z <= south
    def in_extent(coords):
        return (min(p[0] for p in coords) <= east and max(p[0] for p in coords) >= west
                and min(p[1] for p in coords) <= south and max(p[1] for p in coords) >= north)

    detail = None if buildings_only else StreetDetail(PILOT,core,TILE)
    overview = {key: [] for key in ('roads', 'water', 'parks')}
    totals = defaultdict(int)
    apartment_references = []
    apartment_targets = []
    parked_ids = {b['id'] for b in core['buildings']}
    for tag in tiles:
        tiles[tag]['inside'] = playable.covers(box(tag[0]*TILE, tag[1]*TILE, (tag[0]+1)*TILE, (tag[1]+1)*TILE))
    source = osmium.FileProcessor(str(pbf)).with_locations()
    if buildings_only:
        source.with_filter(osmium.filter.EntityFilter(osmium.osm.WAY))
        source.with_filter(osmium.filter.KeyFilter('building','building:part'))
    else:
        source.with_areas(osmium.filter.TagFilter(('natural','water'), ('natural','wood'), ('waterway','riverbank'),
                                                  ('landuse','forest'), ('leisure','park')))
    factory = osmium.geom.WKBFactory()
    for obj in source:
        tags = obj.tags
        if obj.is_node():
            if (tags.get('highway') or tags.get('amenity') or tags.get('public_transport') or tags.get('crossing')) and obj.location.valid() and in_box(obj.location):
                detail.node(obj.id,tags,*xy(obj.location.lon,obj.location.lat),name)
            if tags.get('natural') == 'tree' and obj.location.valid() and in_box(obj.location):
                x, z = xy(obj.location.lon, obj.location.lat)
                tile = tiles.get((math.floor(x/TILE), math.floor(z/TILE)))
                if tile is not None and playable.covers(Point(x,z)):
                    tile['trees'].append([round(x),round(z)])
            continue

        if obj.is_area():
            water = tags.get('natural') == 'water' or tags.get('waterway') == 'riverbank'
            park = tags.get('leisure') == 'park' or tags.get('natural') == 'wood' or tags.get('landuse') == 'forest'
            if not (water or park):
                continue
            if not any(in_box(n.location) for ring in obj.outer_rings() for n in ring if n.location.valid()):
                continue
            try:
                shape = transform(wkb.loads(factory.create_multipolygon(obj), hex=True), xy, interleaved=False)
            except (RuntimeError, ValueError):
                continue
            if not shape.is_valid:
                shape = shape.buffer(0)
            if not playable.intersects(shape):
                continue
            field = 'water' if water else 'parks'
            if shape.area > 8500:
                overview[field].extend(p.exterior.coords[:] for p in polygons(shape.simplify(13)))
            for key in slices(shape.bounds):
                if key in tiles:
                    i,j = key
                    part = shape.intersection(box(i*TILE,j*TILE,(i+1)*TILE,(j+1)*TILE)).simplify(1.4, preserve_topology=True)
                    tiles[key][field].extend(outline(p) for p in polygons(part) if p.area > 8)
            continue

        if not obj.is_way():
            continue
        highway = tags.get('highway')
        landmark = LANDMARKS.get(obj.id)
        building = tags.get('building') or (landmark and tags.get('building:part'))
        road = not buildings_only and highway in WIDTHS and tags.get('area') != 'yes' and tags.get('tunnel') in (None,'no')
        building = building and building != 'no' and obj.id not in parked_ids and tags.get('location') != 'underground'
        platform = not buildings_only and (highway=='platform' or tags.get('public_transport')=='platform' or
                                          tags.get('shelter_type')=='public_transport')
        tree_row = not buildings_only and tags.get('natural') == 'tree_row'
        if not (road or building or platform or tree_row):
            continue
        nodes = [n.location for n in obj.nodes if n.location.valid()]
        if len(nodes) != len(obj.nodes) or len(nodes) < 2:
            continue
        coords = [xy(n.lon,n.lat) for n in nodes]
        if not in_extent(coords):
            continue

        if platform:
            detail.platform_way(tags,coords,name)

        if tree_row:
            row = LineString(coords)
            count = max(1,round(row.length / 8.5))
            for index in range(count):
                point = row.interpolate((index + .5) / count, normalized=True)
                key = (math.floor(point.x/TILE),math.floor(point.y/TILE))
                if key in tiles and playable.covers(point):
                    tiles[key].setdefault('treeRows',[]).append([round(point.x),round(point.y)])

        if building and obj.is_closed() and len(coords) > 3:
            shape = LineString(coords)
            if playable.intersects(shape):
                center = shape.centroid
                owner = (math.floor(center.x/TILE),math.floor(center.y/TILE))
                if owner in tiles:
                    ring = half_meter(shape.simplify(.38).coords[:-1])
                    if len(set(map(tuple,ring))) >= 3:
                        area = abs(sum(a[0]*b[1]-b[0]*a[1] for a,b in zip(ring, ring[1:]+ring[:1]))) / 8
                        if area > 3:
                            modern = tags.get('building') in {'apartments','industrial','warehouse','office','retail','commercial'}
                            pitched = tags.get('roof:shape') in {'gabled','hipped','pyramidal'} or (
                                not modern and 24 < area < 330 and len(ring) == 4 and tags.get('roof:shape') != 'flat')
                            entry = [roof_height(tags,area), USCE_BUILDINGS.get(obj.id, int(modern)+2*int(pitched)), ring]
                            wall = finish(tags.get('building:colour'),tags.get('building:material'))
                            roof = finish(tags.get('roof:colour'),tags.get('roof:material'))
                            if wall or roof:
                                if tags.get('building:material')=='glass' and entry[1]<4: entry[1] |= 1
                                totals['mappedBuildingFinishes'] += 1
                            form = building_form(tags,area)
                            if form or wall or roof:
                                entry.extend([landmark,[wall,roof] if wall or roof else None])
                                if form:
                                    entry.append(form)
                            elif landmark:
                                entry.append(landmark)
                            if not landmark and obj.id not in USCE_BUILDINGS:
                                sample = apartment_sample(tags,area,ring,core['bounds'])
                                if sample is not None:
                                    band, height = sample
                                    if height is None:
                                        apartment_targets.append((owner,band,len(tiles[owner]['buildings'])))
                                    else:
                                        apartment_references.append((owner,band,height))
                            tiles[owner]['buildings'].append(entry)
                            totals['buildings'] += 1

        if not road:
            continue
        if tags.get('oneway') == '-1':
            coords.reverse()
        geometry = LineString(coords)
        if not playable.intersects(geometry):
            continue
        width = max(WIDTHS[highway], min(21, number(tags.get('width')) or number(tags.get('lanes')) * 2.9))
        mode = 1 if highway in PATHS else 2 if highway == 'track' or tags.get('surface') in {
            'unpaved','gravel','ground','dirt','compacted','grass','fine_gravel'} else 0
        label = name(tags)
        layer = int(number(tags.get('layer')))
        bridge = tags.get('bridge') not in (None,'no') and geometry.length > 1
        level = None
        if bridge:
            ends = [float(terrain.sample(*coords[0])),float(terrain.sample(*coords[-1]))]
            level = ends
            totals['bridges'] += 1
        if mode == 0:
            detail.way(obj.id,tags,geometry,width,level,[k for k in slices(geometry.bounds) if k in tiles])
        if highway in MAJOR:
            overview['roads'].append((highway, geometry.simplify(12).coords[:]))
        for key in slices(geometry.bounds):
            if key not in tiles:
                continue
            i,j = key
            part = geometry.intersection(box(i*TILE,j*TILE,(i+1)*TILE,(j+1)*TILE))
            for line in get_parts(part):
                if line.geom_type != 'LineString' or line.length < .15:
                    continue
                points = half_meter(line.coords)
                if len(set(map(tuple,points))) < 2:
                    continue
                heights = []
                if level:
                    for p in line.coords:
                        t = geometry.project(Point(p), normalized=True)
                        heights.append(round(level[0]+(level[1]-level[0])*t, 2))
                road = [round(width,1), mode, label, layer, points, heights]
                lanes = number(tags.get('lanes')) or PILOT_LANES.get(obj.id)
                if mode == 0 and lanes and 1 <= lanes <= 10 and int(lanes) == lanes:
                    road.append(int(lanes))
                form = street_form(tags, highway)
                if form:
                    if len(road) == 6:
                        road.append(None)
                    road.append(form)
                tiles[key]['roads'].append(road)
                totals['roadMeters'] += round(line.length)
        totals['roads'] += 1
    grades = {}
    if not buildings_only:
        totals['streetFeatures'] = detail.finish(tiles,playable)
        grades, corrected = roof_ground(tiles,detail.tile_roads,terrain,core['bounds'],USCE_ROOFS,STEP)
        totals['roofGroundBuildings'] = corrected
    apartment_model = fit_apartment_heights(apartment_references)
    height_edits = defaultdict(dict)
    for owner,band,index in apartment_targets:
        fallback = tiles[owner]['buildings'][index][0]
        height = estimate_apartment_height(apartment_model,owner,band,fallback)
        if height != fallback:
            height_edits[owner][index] = height
    return tiles, overview, totals, grades, height_edits


def refresh_building_heights(directory, tiles, height_edits):
    pending = {}
    for owner, edits in height_edits.items():
        i,j = owner
        path = directory/f'{i}_{j}.json'
        raw = path.read_bytes()
        buildings = json.loads(raw)['buildings']
        imported = tiles[owner]['buildings']
        if [row[2] for row in buildings] != [row[2] for row in imported]:
            raise ValueError(f'Building footprints differ from the source import in {path}')
        before = ('"buildings":' + packed(buildings)).encode()
        for index,height in edits.items():
            if buildings[index][0] not in (imported[index][0], height):
                raise ValueError(f'Existing height differs from the source import in {path} at building {index}')
            buildings[index][0] = height
        after = ('"buildings":' + packed(buildings)).encode()
        if raw.count(before) != 1:
            raise ValueError(f'Expected one compact buildings field in {path}')
        if before != after:
            pending[path] = raw.replace(before, after, 1)
    for path,raw in pending.items():
        path.write_bytes(raw)
    print(f"Applied {sum(map(len,height_edits.values())):,} apartment height estimates across "
          f"{len(height_edits):,} tiles ({len(pending):,} tiles updated)",flush=True)


def build_massing(pbf, boundary, tiles, core, audit=None):
    west,east,north,south = core['bounds']
    sites = [site for catalog in ('landmark-sites.json','skyline-sites.json')
             for site in json.loads((ROOT/'src'/catalog).read_text())]
    surveyed = [LineString(face['edge']).buffer(.5)
                for catalog in ('zemun-frontages.json','town-frontages.json','corridor-frontages.json')
                for site in json.loads((ROOT/'src'/catalog).read_text()) for face in site['faces']]
    shops = json.loads((ROOT/'src/mapped-storefronts.json').read_text())
    surveyed.extend(LineString([(x/2,z/2),(a/2,b/2)]).buffer(.25)
                    for rows in shops.values() for x,z,a,b,*_ in rows)
    protected = unary_union([box(west,north,east,south).buffer(8), USCE_ROOFS.buffer(25),
                             *(Point(*site['point']).buffer(32) for site in sites), *surveyed])
    return add_building_massing(pbf,boundary.buffer(125),tiles,TILE,protected,roof_height,audit)


def draw_overview(path, boundary, bounds, overview):
    west, east, north, south = bounds
    w = 1040
    scale = (w-36) / (east-west)
    h = round((south-north)*scale) + 36
    resolution = 3
    image = Image.new('RGB',(w*resolution,h*resolution),'#1a2726')
    draw = ImageDraw.Draw(image)
    def pixels(points):
        return [((18+(x-west)*scale)*resolution, (18+(z-north)*scale)*resolution) for x,z in points]
    for part in polygons(boundary):
        draw.polygon(pixels(part.exterior.coords), fill='#2d3a31', outline='#829181')
    for field,color in [('parks','#3d5540'),('water','#244554')]:
        for points in overview[field]:
            draw.polygon(pixels(points),fill=color)
    for highway,color,stroke in [('tertiary','#47574a',1),('secondary','#637161',1),('primary','#8c9070',1),
                                  ('trunk','#9d9c78',2),('motorway','#b7aa7d',2)]:
        for kind,points in overview['roads']:
            if kind == highway:
                draw.line(pixels(points),fill=color,width=stroke*resolution)
    image.save(path,quality=88)
    return [w,h,18,scale]


def add_curb_parking(pbf, tiles, playable, core):
    west,east,north,south = core
    protected = box(west,north,east,south).buffer(12).union(USCE_ROOFS.buffer(15))
    roads, access = curb_sources(pbf,playable.bounds,xy,name,TILE,slices)
    return fit_curbs(tiles,TILE,STEP,protected,playable,roads,access)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('pbf',type=Path)
    parser.add_argument('boundary',type=Path)
    parser.add_argument('dem',type=Path,nargs='*')
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--navigation-only',action='store_true',help='Refresh address search and driving routes without rebuilding the scenery.')
    mode.add_argument('--scenery-only',action='store_true',help='Rebuild the scenery while retaining the routing and address indexes.')
    mode.add_argument('--public-realm-only',action='store_true',help='Refresh ground-level details in existing tiles.')
    mode.add_argument('--curb-parking-only',action='store_true',help='Refresh curbside parking without rebuilding the ground layer.')
    mode.add_argument('--curb-lanes-only',action='store_true',help='Bake the independent in-carriageway parking layer.')
    mode.add_argument('--building-heights-only',action='store_true',help='Refresh inferred apartment heights in existing tiles using the same source inputs.')
    mode.add_argument('--tram-tracks-only',action='store_true',help='Refresh street-visible tram tracks in existing tiles.')
    mode.add_argument('--building-massing-only',action='store_true',help='Refresh mapped building parts and multipolygons in existing tiles.')
    parser.add_argument('--building-massing-audit',type=Path,help='Write OSM IDs and acceptance decisions for the building massing bake.')
    args = parser.parse_args()
    directory = ROOT/'public/data/city'
    directory.mkdir(exist_ok=True)
    partial_scenery = any((args.public_realm_only, args.curb_parking_only, args.curb_lanes_only, args.building_heights_only,
                           args.tram_tracks_only, args.building_massing_only))
    if not (args.navigation_only or partial_scenery or args.dem):
        parser.error('provide the GLO-30 tiles for a scenery rebuild')
    boundary = load_boundary(args.boundary)
    if not (args.scenery_only or partial_scenery):
        roads, search = extract_navigation(args.pbf,boundary,xy,name,lambda value: value.translate(TRANSLITERATE))
        for kind, data in [('roads', roads), ('search', search)]:
            output = directory/f'navigation-{kind}.json.gz'
            output.write_bytes(gzip.compress(json.dumps(data,ensure_ascii=False,separators=(',',':')).encode(),
                                             compresslevel=6,mtime=0))
        print(f"Navigation · {len(roads['ways'])} road ways · {len(roads['turns'])} turn rules · {len(search['addresses'])} addresses",flush=True)
    if args.navigation_only:
        return
    if args.tram_tracks_only:
        tram_tracks = import_tram_tracks(args.pbf,boundary.buffer(125),TILE)
        manifest = json.loads((directory/'manifest.json').read_text())
        for key in manifest['tiles']:
            path = directory/f'{key}.json'
            tile = json.loads(path.read_text())
            tracks = tram_tracks.get(tuple(map(int,key.split('_'))))
            if tracks:
                tile['tramTracks'] = tracks
            elif tile.pop('tramTracks', None) is None:
                continue
            plain(tile,path)
        return
    core = json.loads((ROOT/'public/data/stari-grad.json').read_text())
    audit = [] if args.building_massing_audit else None
    if args.building_massing_only:
        keys = json.loads((directory/'manifest.json').read_text())['tiles']
        paths = {tuple(map(int,key.split('_'))):directory/f'{key}.json' for key in keys}
        tiles = {key:json.loads(path.read_text()) for key,path in paths.items()}
        old = {key:packed(tile.pop('buildingMassing',None)) for key,tile in tiles.items()}
        totals = build_massing(args.pbf,boundary,tiles,core,audit)
        for key,tile in tiles.items():
            if packed(tile.get('buildingMassing')) != old[key]:
                plain(tile,paths[key])
        if audit is not None:
            plain(audit,args.building_massing_audit)
        print(totals,flush=True)
        return
    if args.building_heights_only or args.public_realm_only:
        imported, _, _, _, height_edits = import_map(args.pbf,boundary,None,core,buildings_only=True)
    if args.building_heights_only:
        refresh_building_heights(directory,imported,height_edits)
        return
    if args.curb_lanes_only:
        manifest = json.loads((directory/'manifest.json').read_text())
        tiles = {tuple(map(int,key.split('_'))):json.loads((directory/f'{key}.json').read_text())
                 for key in manifest['tiles']}
        playable = boundary.buffer(125)
        west,east,north,south = core['bounds']
        protected = box(west,north,east,south).buffer(30).union(USCE_ROOFS.buffer(15))
        roads, access = lane_sources(args.pbf,playable.bounds,xy,name,TILE,slices,directory.parent/'transit-fleet.json.gz')
        lane_tiles = {}
        totals = fit_curbs(tiles,TILE,STEP,protected,playable,roads,access,lane_tiles=lane_tiles)
        plain(lane_tiles,ROOT/'src/curb-lanes.json')
        print(totals,flush=True)
        return
    if args.public_realm_only or args.curb_parking_only:
        path = directory/'manifest.json'
        manifest = json.loads(path.read_text())
        tiles = {tuple(map(int,key.split('_'))): json.loads((directory/f'{key}.json').read_text())
                 for key in manifest['tiles']}
        if args.curb_parking_only:
            manifest['curbParking'] = add_curb_parking(args.pbf,tiles,boundary.buffer(125),core['bounds'])
            for (i,j),tile in tiles.items():
                file = directory/f'{i}_{j}.json'
                if packed(tile)+'\n' != file.read_text():
                    plain(tile,file)
            plain(manifest,path)
            print(manifest['curbParking'],flush=True)
            return
        # Reuse pre-inference heights when the ground detail heuristics test for low-rise homes.
        inferred = []
        for owner,edits in height_edits.items():
            existing = tiles.get(owner, {}).get('buildings', [])
            source = imported[owner]['buildings']
            for index,height in edits.items():
                if index < len(existing) and existing[index][0] == height and existing[index][2] == source[index][2]:
                    inferred.append((existing[index], height))
                    existing[index][0] = source[index][0]
        totals = add_public_realm(args.pbf,tiles,boundary.buffer(125),xy,TILE,core['bounds'],USCE_ROOFS)
        for entry,height in inferred:
            entry[0] = height
        manifest['curbParking'] = add_curb_parking(args.pbf,tiles,boundary.buffer(125),core['bounds'])
        for (i,j),tile in tiles.items():
            plain(tile,directory/f'{i}_{j}.json')
        manifest['publicRealm'] = totals
        plain(manifest,path)
        print(totals,flush=True)
        return
    origin = json.loads((ROOT/'public/data/elevation.json').read_text())['originMeters']
    terrain = Elevation(args.dem,origin)
    tiles, overview, totals, grades, height_edits = import_map(args.pbf,boundary,terrain,core)
    totals['publicRealm'] = add_public_realm(args.pbf,tiles,boundary.buffer(125),xy,TILE,core['bounds'],USCE_ROOFS)
    tram_tracks = import_tram_tracks(args.pbf,boundary.buffer(125),TILE)
    # The existing terrain and public-realm bakes use the original height fallback.
    for owner,edits in height_edits.items():
        for index,height in edits.items():
            tiles[owner]['buildings'][index][0] = height
    massing = build_massing(args.pbf,boundary,tiles,core,audit)
    if audit is not None:
        plain(audit,args.building_massing_audit)
    print(massing,flush=True)
    west,north,east,south = boundary.bounds
    bounds = [math.floor(west),math.ceil(east),math.floor(north),math.ceil(south)]
    map_scale = draw_overview(directory/'overview.webp',boundary,bounds,overview)
    axis = np.arange(0,TILE+1,STEP)
    grade_tiles = defaultdict(list)
    stride = TILE//STEP
    for (x,z),grade in grades.items():
        i,j = x//stride,z//stride
        for a in ({i,i-1} if x%stride==0 else {i}):
            for b in ({j,j-1} if z%stride==0 else {j}):
                grade_tiles[a,b].append((z-b*stride,x-a*stride,grade))
    for (i,j),tile in tiles.items():
        height = terrain.sample(i*TILE+axis[None,:], j*TILE+axis[:,None])
        # Apply shared grid keys on both sides of a tile seam.
        if grade_cells := grade_tiles.get((i,j)):
            for row,col,grade in grade_cells: height[row,col] = grade
        height = remove_usce_rooftops(np.rint(height*10)/10,i,j)
        tile['height'] = base64.b64encode(np.rint(height*10).astype('<i2').tobytes()).decode()
    totals['curbParking'] = add_curb_parking(args.pbf,tiles,boundary.buffer(125),core['bounds'])
    for (i,j),tile in tiles.items():
        if tracks := tram_tracks.get((i,j)):
            tile['tramTracks'] = tracks
        plain(tile,directory/f'{i}_{j}.json')
    locations = [[label,*map(round,xy(lon,lat))] for label,lat,lon in DESTINATIONS]
    manifest = dict(tileSize=TILE, step=STEP, bounds=bounds, coverage=[outline(p) for p in polygons(boundary.buffer(125).simplify(18))],
                    tiles=[f'{i}_{j}' for i,j in tiles], locations=locations, mapScale=map_scale,
                    areaKm2=round(boundary.area/1e6), **totals)
    plain(manifest,directory/'manifest.json')
    print(f"{len(tiles)} tiles · {manifest['areaKm2']} km² · {dict(totals)}",flush=True)


if __name__ == '__main__':
    main()
