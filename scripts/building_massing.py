"""Bake exposed building faces from OSM outlines and individually tagged height intervals."""

from collections import Counter, defaultdict
from dataclasses import dataclass
from functools import lru_cache
import math

import osmium
from shapely import (
    LineString, Point, Polygon, STRtree, box, from_wkb, get_parts, orient_polygons,
    set_precision, transform, union_all,
)

from building_detail import building_form, finish
from city_projection import xy


GRID = .25
CLEARANCE = 2.4
NON_SOLID = {'no', 'roof', 'porch', 'ruins', 'construction', 'razed', 'demolished', 'stadium', 'grandstand'}


@dataclass
class Feature:
    kind: str
    id: int
    shape: Polygon
    tags: dict


def polygons(shape):
    return (p for p in get_parts(shape) if p.geom_type == 'Polygon' and p.area > 0)


def encode(point):
    return [round(c / GRID) for c in point]


def rings(polygon):
    return [polygon.exterior, *polygon.interiors]


def pack_shape(shape):
    return [[list(map(encode, ring.coords[:-1])) for ring in rings(p)] for p in polygons(shape)]


def metres(value):
    try:
        number = float(value.strip().removesuffix('m').strip())
        return number if math.isfinite(number) else None
    except (AttributeError, ValueError):
        return None


def interval(tags, *, part=False):
    low = metres(tags.get('min_height'))
    if low is None:
        if tags.get('min_height'):
            return None
        low = (metres(tags.get('building:min_level')) or 0) * 3
    top = metres(tags.get('height'))
    if top is None and (levels := metres(tags.get('building:levels'))):
        top = levels * 3 + .9
    if top is None:
        return None if part or low else (0, None)
    if not 0 <= low < top <= 160 or top - low < .3:
        return None
    return round(low, 2), round(top, 2)


def collect(pbf, playable):
    west, north, east, south = playable.bounds
    features, passages = [], []
    factory = osmium.geom.WKBFactory()
    source = osmium.FileProcessor(str(pbf)).with_locations()
    source.with_areas(osmium.filter.KeyFilter('building', 'building:part'))
    source.with_filter(osmium.filter.EntityFilter(osmium.osm.WAY | osmium.osm.AREA))
    source.with_filter(osmium.filter.KeyFilter('building', 'building:part', 'tunnel'))
    for obj in source:
        tags = obj.tags
        if obj.is_way():
            if tags.get('tunnel') != 'building_passage' or not tags.get('highway'):
                continue
            points = [xy(n.lon, n.lat) for n in obj.nodes if n.location.valid()]
            if len(points) > 1 and playable.intersects(line := LineString(points)):
                width = metres(tags.get('width')) or (1.8 if tags.get('highway') in {'footway','path','steps'} else 3.5)
                headroom = metres(tags.get('maxheight:physical')) or metres(tags.get('maxheight')) or 3.5
                passages.append((line, line.buffer(max(.9, width/2)), max(CLEARANCE, headroom)))
            continue
        part = tags.get('building:part') not in (None, 'no')
        if not part and (obj.from_way() or tags.get('building') in (None, 'no')):
            continue
        if not any(west <= x <= east and north <= z <= south
                   for ring in obj.outer_rings() for n in ring if n.location.valid()
                   for x, z in [xy(n.lon, n.lat)]):
            continue
        try:
            shape = transform(from_wkb(factory.create_multipolygon(obj)), xy, interleaved=False)
        except (RuntimeError, ValueError):
            continue
        if shape.is_valid and shape.area >= 4 and playable.covers(shape.centroid):
            shape = set_precision(shape, GRID)
            if not shape.is_empty:
                kind = 'part way' if obj.from_way() else 'part relation' if part else 'relation'
                features.append(Feature(kind, obj.orig_id(), shape, dict(tags)))
    # Relations and parts are independently keyed by their OSM entity type.
    return sorted(features, key=lambda f: (f.kind, f.id)), passages


def shell_faces(volumes):
    """Take cross sections at each tagged height. Internal faces cancel at the bake."""
    heights = sorted({h for low, top, _ in volumes for h in (low, top)})
    bands = [union_all([shape for low, top, shape in volumes if low <= bottom and top >= ceiling], grid_size=GRID)
             for bottom, ceiling in zip(heights, heights[1:])]
    walls = defaultdict(list)
    plates = []
    for i, shape in enumerate(bands):
        low, high = heights[i:i + 2]
        if shape.is_empty:
            continue
        for polygon in polygons(orient_polygons(shape)):
            for ring in rings(polygon):
                points = list(map(tuple, map(encode, ring.coords)))
                for edge in zip(points, points[1:]):
                    sections = walls[edge]
                    if sections and sections[-1][1] == low:
                        sections[-1][1] = high
                    else:
                        sections.append([low, high])
        above = bands[i + 1] if i + 1 < len(bands) else None
        below = bands[i - 1] if i else None
        top = shape if above is None else shape.difference(above)
        if not top.is_empty:
            plates.append([high, False, pack_shape(top)])
        if low > 0:
            underside = shape if below is None else shape.difference(below)
            if not underside.is_empty:
                plates.append([low, True, pack_shape(underside)])
    return [[a, b, low, high] for (a, b), sections in walls.items() for low, high in sections], plates


def add_building_massing(pbf, playable, tiles, tile_size, protected, roof_height, audit=None):
    features, passages = collect(pbf, playable)
    passage_tree = STRtree([corridor for _,corridor,_ in passages])
    parts = [f for f in features if f.kind.startswith('part')]
    relations = [f for f in features if f.kind == 'relation']
    part_tree = STRtree([f.shape for f in parts])
    relation_tree = STRtree([f.shape for f in relations])
    handled = set()
    shells = set()
    accepted_shapes = defaultdict(list)
    stats = Counter()
    decisions = []

    def keys(bounds, margin=0):
        west, north, east, south = bounds
        for i in range(math.floor((west-margin)/tile_size), math.floor((east+margin)/tile_size)+1):
            for j in range(math.floor((north-margin)/tile_size), math.floor((south+margin)/tile_size)+1):
                if (i,j) in tiles:
                    yield i,j

    @lru_cache(maxsize=None)
    def stock(key):
        records = []
        for i, row in enumerate(tiles[key]['buildings']):
            shape = Polygon([(x/2, z/2) for x,z in row[2]])
            if shape.is_valid and shape.area:
                records.append((key, i, row, shape))
        return records, STRtree([r[3] for r in records])

    @lru_cache(maxsize=None)
    def road_index(key):
        roads = [LineString([(x/2,z/2) for x,z in points]).buffer(max(.5, width/2-.5), cap_style='flat')
                 for width, _, _, _, points, heights, *_ in tiles[key]['roads'] if not heights]
        return STRtree(roads)

    def nearby_stock(shape):
        for key in keys(shape.bounds, 120):
            records, tree = stock(key)
            for n in tree.query(shape, predicate='intersects'):
                yield records[n]

    def matching_parts(shape):
        return [parts[n] for n in sorted(part_tree.query(shape, predicate='intersects'))
                if parts[n].shape.intersection(shape).area >= parts[n].shape.area*.95]

    def supported(f):
        kind = f.tags.get('building:part') if f.kind.startswith('part') else f.tags.get('building')
        return (kind not in NON_SOLID and f.tags.get('location') != 'underground' and
                (metres(f.tags.get('layer')) or 0) >= 0 and f.tags.get('roof:shape') in (None,'flat'))

    def emit(shape, source, stock_record, members):
        if protected.intersects(shape) or (stock_record and
                (stock_record[2][1] >= 4 or (len(stock_record[2]) > 3 and stock_record[2][3]))):
            return 'authored'
        if source and not supported(source):
            return 'unsupported tags'
        tagged = []
        for part in members:
            span = interval(part.tags, part=True)
            if supported(part) and span:
                tagged.append((*span, part.shape.intersection(shape), part))
        tags = source.tags if source else {}
        original = stock_record[2] if stock_record else None
        if original and not source:
            # A mapped pitched shell needs compatible roof data before it can be replaced.
            if original[1] & 2 or (len(original) > 5 and ((original[5] >> 3) & 7) not in (0,4)):
                return 'pitched shell'
            if not tagged:
                return 'missing tagged height'
        ground_parts = union_all([p for low, _, p, _ in tagged if low == 0], grid_size=GRID)
        volumes = [(low, high, p) for low, high, p, _ in tagged]
        parent = interval(tags) if source else (0, original[0])
        if parent is None:
            return 'invalid parent height'
        parent_low, parent_top = parent
        if ground_parts.area < shape.area*.91:
            if original and not source:
                return 'incomplete ground parts'
            remainder = shape.difference(ground_parts)
            volumes.append((parent_low, parent_top or roof_height(tags, shape.area), remainder))
        if not source and not any(abs(high-original[0]) >= 1.25 or low > 0 for low, high, _, _ in tagged):
            return 'same mass as stock'
        if not volumes:
            return 'missing tagged height'
        # Elevated parts must connect to lower mass. Keep their tagged floor so overhangs remain open.
        for low, _, part in sorted(volumes, key=lambda volume: volume[0]):
            if low and not any(base < low <= top and p.distance(part) <= GRID
                               for base, top, p in volumes):
                return 'unsupported elevated part'
        envelope = union_all([p for _, _, p in volumes], grid_size=GRID)
        # A tagged building passage supplies evidence for an opening through a solid outline.
        for n in passage_tree.query(envelope, predicate='intersects'):
            line, corridor, headroom = passages[n]
            if line.intersection(envelope).length < 1:
                continue
            corridor = set_precision(corridor,GRID)
            cut = []
            for low, high, volume in volumes:
                outside = volume.difference(corridor)
                if not outside.is_empty:
                    cut.append((low, high, outside))
                if high > max(low,headroom) and not (roof := volume.intersection(corridor)).is_empty:
                    cut.append((max(low,headroom), high, roof))
            volumes = cut
        if not volumes:
            return 'open passage covers shell'
        old = stock_record[3] if stock_record else Polygon()
        ground = union_all([p for low, _, p in volumes if low < CLEARANCE], grid_size=GRID)
        for candidate in nearby_stock(envelope):
            if stock_record and candidate[:2] == stock_record[:2]:
                continue
            if envelope.intersection(candidate[3]).area > 2:
                return 'overlapping stock'
        for key in keys(envelope.bounds):
            if any(p.intersection(envelope).area > 1 for p in accepted_shapes[key]):
                return 'overlapping accepted'
        added = ground.difference(old)
        for key in keys(added.bounds, 12) if not added.is_empty else ():
            tree = road_index(key)
            if any(added.intersection(tree.geometries[n]).area > .75 for n in tree.query(added, predicate='intersects')):
                return 'mapped road'
        anchor = envelope.representative_point()
        owner = (math.floor(anchor.x/tile_size), math.floor(anchor.y/tile_size))
        if owner not in tiles:
            return 'outside tiles'
        meta = original if original and not source else None
        appearance = meta[1] if meta else int(tags.get('building') in {'apartments','office','retail','commercial','industrial','warehouse'})
        form = (meta[5] & 7) if meta and len(meta)>5 else building_form(tags, shape.area) & 7
        colours = meta[4] if meta and len(meta)>4 else [finish(tags.get('building:colour'),tags.get('building:material')),
                                                       finish(tags.get('roof:colour'),tags.get('roof:material'))]
        walls, plates = shell_faces(volumes)
        datum = [encode(anchor.coords[0])]
        owner_box = box(owner[0]*tile_size, owner[1]*tile_size, (owner[0]+1)*tile_size-GRID, (owner[1]+1)*tile_size-GRID)
        perimeter = [point for p in polygons(envelope) for point in p.exterior.coords[:-1] if owner_box.covers(Point(point))]
        if perimeter:
            datum = [encode(perimeter[i*len(perimeter)//min(9,len(perimeter))]) for i in range(min(9,len(perimeter)))]
        out = tiles[owner].setdefault('buildingMassing', {})
        out.setdefault('shells', []).append([datum, round(shape.area), appearance, form, colours, walls, plates])
        if stock_record:
            key, index, _, _ = stock_record
            tiles[key].setdefault('buildingMassing', {}).setdefault('omit', []).append(index)
            shells.add((key,index))
        for key in keys(ground.bounds, 4):
            tiles[key].setdefault('buildingMassing', {}).setdefault('ground', []).extend(pack_shape(ground))
        for key in keys(envelope.bounds):
            accepted_shapes[key].append(envelope)
        for _, _, _, p in tagged:
            handled.add((p.kind,p.id))
        stats['accepted shells'] += 1
        stats['accepted parts'] += len(tagged)
        stats['courtyards'] += sum(len(p.interiors) for p in polygons(ground))
        stats['raised parts'] += sum(low>0 for low, _, _, _ in tagged)
        if source:
            stats['accepted relations' if source.kind == 'relation' else 'standalone parts'] += 1
        if audit is not None:
            decisions.append({'source': [source.kind, source.id] if source else None,
                              'parts': [p.id for _, _, _, p in tagged], 'owner': owner,
                              'stock': list(stock_record[:2]) if stock_record else None,
                              'bounds': envelope.bounds, 'heights': sorted({h for low, high, _ in volumes for h in (low,high)})})
        return 'accepted'

    for f in relations:
        matches = [r for r in nearby_stock(f.shape) if r[3].intersection(f.shape).area > 2]
        record = None
        if len(matches) == 1:
            outer = union_all([Polygon(p.exterior) for p in polygons(f.shape)])
            if outer.symmetric_difference(matches[0][3]).area <= max(5, outer.area*.04):
                record = matches[0]
        result = emit(f.shape, f, record, matching_parts(f.shape))
        stats['relation ' + result] += 1
        if audit is not None and result != 'accepted':
            decisions.append({'source': [f.kind, f.id], 'excluded': result})

    for part in parts:
        if (part.kind,part.id) in handled:
            continue
        # Part groups whose relation was rejected must not work around its checks.
        if any(part.shape.intersection(relations[n].shape).area > part.shape.area*.5
               for n in relation_tree.query(part.shape, predicate='intersects')):
            stats['part under relation'] += 1
            continue
        candidates = [r for r in nearby_stock(part.shape)
                      if part.shape.intersection(r[3]).area >= part.shape.area*.95]
        if len(candidates) == 1:
            record = candidates[0]
            key, index, _, shape = record
            if (key,index) in shells:
                continue
            members = matching_parts(shape)
            result = emit(set_precision(shape, GRID), None, record, members)
            handled.update((p.kind,p.id) for p in members)
            stats['stock ' + result] += 1
        elif not candidates and supported(part) and (span := interval(part.tags, part=True)) and span[0] == 0:
            result = emit(part.shape, part, None, [])
            stats['standalone ' + result] += 1
        else:
            stats['part unsupported or ambiguous'] += 1
    if audit is not None:
        audit.extend(decisions)
    return dict(sorted(stats.items()))
