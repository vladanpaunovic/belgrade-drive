"""Import ground surfaces and barriers, then fit sparse inferred residential frontages."""

import math
from collections import Counter, defaultdict
from itertools import groupby

import osmium
from shapely import STRtree, box, get_parts, make_valid, transform, wkb
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union

from parking_detail import fit_parking


SURFACES = {
    ('amenity', 'parking'): 0, ('area:highway', 'parking'): 0,
    ('area:highway', 'pedestrian'): 1, ('area:highway', 'footway'): 1,
    ('highway', 'pedestrian'): 1, ('highway', 'footway'): 1,
    ('landuse', 'grass'): 2, ('landuse', 'village_green'): 2,
    ('leisure', 'garden'): 3, ('landuse', 'allotments'): 3, ('natural', 'scrub'): 3,
}
BARRIERS = {'fence': 0, 'wall': 1, 'retaining_wall': 1, 'hedge': 2}
# Metres. Keep the widest rendered barrier inside the reserved clearance.
BARRIER_HALF_WIDTH = .45
UNPAVED = {'grass', 'grass_paver', 'ground', 'dirt', 'earth', 'gravel', 'fine_gravel', 'compacted', 'unpaved'}


def ground(tags):
    return tags.get('layer', '0') in {'0', ''} and tags.get('location') not in {'underground', 'roof'} \
        and tags.get('tunnel') in {None, 'no'} and tags.get('bridge') in {None, 'no'}


def surface_kind(tags):
    if not ground(tags):
        return None
    for (key, value), kind in SURFACES.items():
        if tags.get(key) != value:
            continue
        if key == 'highway' and tags.get('area') != 'yes':
            continue
        if kind == 0 and tags.get('parking') in {'underground', 'multi-storey', 'rooftop', 'garage_boxes', 'lane', 'street_side'}:
            continue
        return 4 if kind < 2 and tags.get('surface') in UNPAVED else kind


def local_sources(pbf, bounds, xy):
    west, north, east, south = bounds

    def local(loc):
        x, z = xy(loc.lon, loc.lat)
        return west <= x <= east and north <= z <= south

    barriers, surfaces, residential, surcin_arterial, bays = [], [], [], [], []
    factory = osmium.geom.WKBFactory()
    source = osmium.FileProcessor(str(pbf)).with_locations().with_areas(osmium.filter.TagFilter(*SURFACES))
    source = source.with_filter(osmium.filter.EntityFilter(osmium.osm.WAY | osmium.osm.AREA))
    for obj in source:
        tags = obj.tags
        if obj.is_area():
            kind = surface_kind(tags)
            bay = tags.get('amenity') == 'parking' and tags.get('parking') == 'street_side' \
                and ground(tags) and tags.get('surface') not in UNPAVED and tags.get('access') != 'no'
            if (kind is None and not bay) or not any(local(node.location) for ring in obj.outer_rings()
                                       for node in ring if node.location.valid()):
                continue
            try:
                shape = transform(wkb.loads(factory.create_multipolygon(obj), hex=True), xy, interleaved=False)
            except (RuntimeError, ValueError):
                continue
            shape = shape if shape.is_valid else make_valid(shape)
            if bay:
                bays.append((shape,tags.get('orientation')))
            else:
                surfaces.append((kind,shape))
            continue
        kind = BARRIERS.get(tags.get('barrier'))
        street = tags.get('highway') in {'residential', 'unclassified', 'living_street'} and tags.get('area') != 'yes'
        surcin = tags.get('ref:RS:ulica') == '703907084422' and tags.get('highway') == 'secondary'
        if (kind is None and not street and not surcin) or not ground(tags) or len(obj.nodes) < 2:
            continue
        if not all(node.location.valid() for node in obj.nodes) or not any(local(node.location) for node in obj.nodes):
            continue
        line = LineString([xy(node.lon, node.lat) for node in obj.nodes])
        if line.length < 2:
            continue
        if kind is not None:
            barriers.append((kind, line))
        if street:
            residential.append(line)
        if surcin:
            # Vojvođanska continues past the surveyed neighborhood.
            surcin_arterial.extend(part for part in get_parts(line.intersection(box(-14630,2430,-12980,2970)))
                                   if part.geom_type == 'LineString')
    return barriers, surfaces, residential, surcin_arterial, bays


def tile_keys(shape, size):
    x0, z0, x1, z1 = shape.bounds
    for j in range(math.floor(z0/size), math.floor(z1/size)+1):
        for i in range(math.floor(x0/size), math.floor(x1/size)+1):
            yield i, j


def stamp(coords):
    return [point for point, _ in groupby((round(x*2), round(z*2)) for x,z in coords)]


def polygon(rings):
    rings = [[(x/2, z/2) for x, z in ring] for ring in rings]
    shape = Polygon(rings[0], rings[1:])
    return shape if shape.is_valid else make_valid(shape)


def hit(tree, shape, predicate='intersects', **kwargs):
    return len(tree.query(shape, predicate=predicate, **kwargs)) > 0


def fit_frontages(homes, residential, surcin_arterial, roads, widths, occupied, mapped_trees, mapped_barriers, protected, size, add):
    road_index = STRtree(roads)
    streets = residential + surcin_arterial
    residential_index = STRtree(streets)
    occupied_index = STRtree(occupied)
    tree_index = STRtree(mapped_trees)
    barrier_index = STRtree(mapped_barriers)
    accepted = defaultdict(list)
    garden_plants = defaultdict(list)
    for home in homes:
        center = home.centroid
        idx = residential_index.nearest(center)
        if idx is None:
            break
        street = streets[idx]
        surcin = idx >= len(residential)
        at = street.project(center)
        if street.length < 6 or home.distance(street) > 27:
            continue
        foot = street.interpolate(at)
        sample = min(max(at,3),street.length-3)
        a = street.interpolate(sample-3)
        b = street.interpolate(sample+3)
        dx, dz = b.x-a.x, b.y-a.y
        length = math.hypot(dx,dz)
        if length < 5.8:
            continue
        dx, dz = dx/length, dz/length
        side = 1 if (center.x-foot.x)*-dz + (center.y-foot.y)*dx > 0 else -1
        nx, nz = -dz*side, dx*side
        edge = min((x-foot.x)*nx + (z-foot.y)*nz for x,z in home.exterior.coords)
        nearest = road_index.nearest(foot)
        if nearest is None or roads[nearest].distance(foot) > .75:
            continue
        width = widths[nearest][0]
        offset = width/2 + 3.5
        if surcin:
            offset = max(offset, min(edge-1.55, width/2+9))
            # A separate footway can be deeper than the carriageway's sidewalk reserve.
            for k in road_index.query(foot,predicate='dwithin',distance=27):
                if widths[k][2] != 1:
                    continue
                path = roads[k]
                along_path = path.project(foot)
                near = path.interpolate(along_path)
                lateral = (near.x-foot.x)*nx + (near.y-foot.y)*nz
                if not width/2+.8 < lateral < edge+.8 or abs((near.x-foot.x)*dx+(near.y-foot.y)*dz) > 2:
                    continue
                first, last = path.interpolate(max(0,along_path-2)), path.interpolate(min(path.length,along_path+2))
                tx, tz = last.x-first.x, last.y-first.y
                if abs(tx*dx+tz*dz) >= math.hypot(tx,tz)*.81:
                    offset = max(offset,lateral+widths[k][1]+.65)
        depth = edge-offset
        if depth > 22 or edge < width/2-.5:
            continue
        # Match the house width loosely, leaving an access gap at one end.
        along = [(px-foot.x)*dx+(pz-foot.y)*dz for px,pz in home.exterior.coords]
        span = max(4.5, min(8, (max(along)-min(along))*.58+1.2 if surcin else math.sqrt(home.area)*.64))
        seed = (round(center.x)*73856093) ^ (round(center.y)*19349663)
        handed = 1 if seed & 1 else -1
        x, z = foot.x+offset*nx, foot.y+offset*nz

        def point(along, inward):
            return x+dx*along+nx*inward, z+dz*along+nz*inward

        i,j = math.floor(x/12),math.floor(z/12)
        if depth > 1.3 and 3 <= at <= street.length - 3:
            outline = stamp([point(-handed*span,0), point(handed*(span-3.5),0)])
            line = LineString([(u/2,v/2) for u,v in outline])
            neighbors = [other for col in range(i-1,i+2) for row in range(j-1,j+2)
                         for other in accepted.get((col,row),())]
            if not any(line.distance(other) < 3.5 for other in neighbors) and not protected.intersects(line) \
                    and not hit(occupied_index,line,'dwithin',distance=.85) \
                    and not hit(barrier_index,line,'dwithin',distance=5) \
                    and not any(line.distance(roads[k]) < widths[k][1] + BARRIER_HALF_WIDTH
                                for k in road_index.query(line, predicate='dwithin', distance=15)):
                kind = [6,4,7,6,4,7][seed % 6] if surcin else 5 if seed % 5 == 0 else 4 if seed % 5 < 4 else 3
                if add(line.centroid, 'barriers', [kind, outline]):
                    accepted[i,j].append(line)
                    # Keep the paved apron inside the access gap and off the carriageway.
                    apron_start = width/2+.64-offset if surcin else -2.86
                    pad = stamp([point(handed*p,q) for p,q in ((span-3.1,apron_start),(span-.2,apron_start),
                                                              (span-.2,min(depth-.5,8)),(span-3.1,min(depth-.5,8)))])
                    apron = polygon([pad])
                    if not protected.intersects(apron) and not hit(occupied_index,apron) \
                            and not any(apron.distance(roads[k]) < widths[k][0]/2+.35
                                        for k in road_index.query(apron,predicate='dwithin',distance=12)) \
                            and len(list(tile_keys(apron,size))) == 1:
                        add(apron.centroid, 'surfaces', [5,[pad]])

        # Look beside the house as well as in front when the road-facing setback is shallow.
        # A shrub fits a smaller gap than a small tree. Both are visual planting.
        for radius in (2.3,.95):
            if radius > 1 and seed % 7 == 0:
                continue
            for u,v in [(-handed*(span-1.1),max(radius,depth-radius-.5)),
                        (min(along)-radius-.5,max(radius,depth+.6)),
                        (max(along)+radius+.5,max(radius,depth+.6))]:
                px,pz = map(round,point(u,v))
                tree = Point(px,pz)
                if protected.intersects(tree) or not 1 < home.distance(tree) < 10 \
                        or hit(occupied_index,tree,'dwithin',distance=radius+.25) \
                        or hit(tree_index,tree,'dwithin',distance=radius+2.5):
                    continue
                col,row = math.floor(px/8),math.floor(pz/8)
                if any(math.hypot(px-ax,pz-az)<5.5 for a in range(col-1,col+2) for b in range(row-1,row+2)
                       for ax,az in garden_plants.get((a,b),())):
                    continue
                if any(tree.distance(roads[k]) < widths[k][1]+radius*.8
                       for k in road_index.query(tree,predicate='dwithin',distance=17)):
                    continue
                if not add(tree, 'planting', [px,pz] if radius > 1 else [px,pz,1]):
                    continue
                garden_plants[col,row].append((px,pz))
                break
            else:
                continue
            break


def add_public_realm(pbf, tiles, playable, xy, size, core, pilot):
    counts = Counter()
    west,east,north,south = core
    protected = box(west,north,east,south).buffer(12).union(pilot.buffer(15))
    barriers, surfaces, residential, surcin_arterial, bays = local_sources(pbf, playable.bounds, xy)
    roads, widths, occupied, homes, trees = [], [], [], [], []

    def add(point, field, row):
        tile = tiles.get((math.floor(point.x/size), math.floor(point.y/size)))
        if tile is None or not playable.covers(point):
            return False
        tile.setdefault('realm', {}).setdefault(field, []).append(row)
        counts[field, row[0] if field != 'planting' else int(len(row) == 3)] += 1
        return True

    for tile in tiles.values():
        tile.pop('realm', None)
        for width,mode,_,_,coords,*_ in tile['roads']:
            line = LineString([(x/2,z/2) for x,z in coords])
            # Reserve the full widest sidewalk plus quantization clearance.
            margin = width/2 + (2.85 if mode != 1 else .8)
            roads.append(line)
            widths.append((width,margin,mode))
        for height,style,ring,*extra in tile['buildings']:
            shape = polygon([ring])
            if shape.is_empty:
                continue
            occupied.append(shape)
            use = extra[2] & 7 if len(extra) > 2 else 0
            if use <= 2 and 4 <= height <= 10 and style < 4 and 30 <= shape.area < 225 \
                    and shape.geom_type == 'Polygon' and not protected.intersects(shape):
                homes.append(shape)
        occupied.extend(polygon(rings) for rings in tile['water'])
        trees.extend(Point(x,z) for x,z in (*tile['trees'], *tile.get('treeRows', [])))

    road_index = STRtree(roads)
    building_index = STRtree(occupied)
    mapped = []
    for kind, line in barriers:
        if not playable.intersects(line):
            continue
        # Clip rather than shift the signed geometry. Junctions, paths and bridges all reserve space.
        exclusions = [protected]
        for k in road_index.query(line, predicate='dwithin', distance=15):
            exclusions.append(roads[k].buffer(widths[k][1]+BARRIER_HALF_WIDTH+.4, quad_segs=4))
        for k in building_index.query(line,predicate='dwithin',distance=1):
            exclusions.append(occupied[k].buffer(.8, quad_segs=2))
        clear = line.intersection(playable).difference(unary_union(exclusions)).simplify(.4)
        for piece in get_parts(clear):
            if piece.geom_type != 'LineString' or piece.length < 2:
                continue
            for i,j in tile_keys(piece,size):
                bounds = box(i*size,j*size,(i+1)*size,(j+1)*size)
                for part in get_parts(piece.intersection(bounds)):
                    if part.geom_type != 'LineString' or part.length < 2:
                        continue
                    points = stamp(part.coords)
                    if len(points) < 2:
                        continue
                    rounded = LineString([(x/2,z/2) for x,z in points])
                    if any(rounded.distance(roads[k]) < widths[k][1]+BARRIER_HALF_WIDTH
                           for k in road_index.query(rounded,predicate='dwithin',distance=15)):
                        continue
                    if add(part.interpolate(.5,normalized=True),'barriers',[kind, points]):
                        mapped.append(rounded)

    for kind, shape in surfaces:
        if shape.is_empty or not playable.intersects(shape):
            continue
        min_area = 25 if kind < 2 or kind == 4 else 45
        shape = shape.intersection(playable).difference(protected)
        for i,j in tile_keys(shape,size) if not shape.is_empty else ():
            bounds = box(i*size,j*size,(i+1)*size,(j+1)*size)
            clipped = shape.intersection(bounds).simplify(.65, preserve_topology=True)
            for part in get_parts(clipped):
                if part.geom_type != 'Polygon' or part.area < min_area:
                    continue
                rings = [stamp(ring.coords[:-1]) for ring in (part.exterior,*part.interiors)]
                if len(rings[0]) < 3:
                    continue
                rings = [ring for ring in rings if len(ring) >= 3]
                if not Polygon(rings[0],rings[1:]).is_valid:
                    continue
                add(part.representative_point(), 'surfaces', [kind, rings])
                if kind in {0,1,4}:
                    occupied.append(part)

    fit_frontages(homes, residential, surcin_arterial, roads, widths, occupied, trees, mapped, protected, size, add)
    parking = fit_parking(tiles, size, protected, playable, bays)
    return {
        'parking': parking,
        'mappedBarriers': sum(counts['barriers',k] for k in range(3)),
        'mappedSurfaces': sum(counts['surfaces',k] for k in range(5)),
        'inferredFrontages': sum(counts['barriers',k] for k in range(3,8)),
        'inferredAprons': counts['surfaces',5],
        'inferredTrees': counts['planting',0],
        'inferredShrubs': counts['planting',1],
    }
