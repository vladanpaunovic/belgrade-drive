"""Fit signed roadside parking outside the shipped carriageway and retain the footway."""

import base64
import gzip
import math
import struct
from collections import Counter, defaultdict
from pathlib import Path
import json
from zlib import crc32

import osmium
from shapely import LineString, Point, Polygon, STRtree, box, get_parts
from shapely.ops import substring

from parking_detail import shape

SIDES = ('left', 'right')
POSITIONS = {'lane', 'street_side'}
ORIENTATIONS = {'parallel', 'perpendicular', 'diagonal'}
STREETS = {'primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street', 'service'}
PAVED = {'asphalt', 'paved', 'concrete', 'paving_stones', 'sett', 'cobblestone', 'unhewn_cobblestone'}
ALLOWED_ACCESS = {None, 'yes', 'public', 'permissive'}
BAY = {'parallel': (2.75, 6.4), 'perpendicular': (5.45, 2.7), 'diagonal': (5.4, 4.1)}
SURVEYS = Path(__file__).with_name('curb-parking-surveys.json')
LANE_SURVEYS = Path(__file__).with_name('curb-lane-surveys.json')
PARALLEL_LANE = 2.2
LANE_TRANSITION = 8



def side_tags(tags, side):
    modern = tags.get(f'parking:{side}', tags.get('parking:both'))
    old = tags.get(f'parking:lane:{side}', tags.get('parking:lane:both'))
    for scope in (side, 'both'):
        prefix = f'parking:{scope}:'
        if (tags.get(prefix+'access') not in ALLOWED_ACCESS
                or tags.get(prefix+'restriction') not in {None, 'none', 'no'}
                or tags.get(prefix+'staggered') not in {None, 'no'}
                or tags.get(prefix+'orientation') == 'back_in'
                or tags.get(f'parking:condition:{scope}') not in {None, 'free', 'ticket', 'disc', 'free_of_charge'}
                or any((key.startswith(prefix) and key.endswith(':conditional') and ':fee' not in key)
                       or key.startswith(f'parking:condition:{scope}:')
                       for key in tags)):
            return False
    if modern is not None:
        if modern not in POSITIONS:
            return False
        orientation = tags.get(f'parking:{side}:orientation', tags.get('parking:both:orientation', 'parallel'))
        position = modern
    elif old is not None:
        if old not in ORIENTATIONS:
            return False
        orientation = old
        detail = tags.get(f'parking:lane:{side}:{old}', tags.get(f'parking:lane:both:{old}'))
        if detail not in {None, 'on_street', 'street_side', 'painted_area_only'}:
            return False
        position = 'street_side' if detail == 'street_side' else 'lane'
    else:
        return None
    if orientation not in ORIENTATIONS:
        return False
    if tags.get('highway') == 'living_street' and position != 'street_side':
        return False
    width = tags.get(f'parking:{side}:width', tags.get('parking:both:width'))
    if width:
        try:
            limit = float(width.removesuffix(' m'))
        except ValueError:
            return False
        if not math.isfinite(limit) or limit < BAY[orientation][0]:
            return False
    return orientation, position


def access_radius(tags):
    if tags.get('public_transport') in {'stop_position', 'platform'} or tags.get('highway') in {'bus_stop', 'platform'}             or tags.get('railway') in {'tram_stop', 'platform'} or tags.get('amenity') == 'taxi':
        return 19
    if tags.get('highway') in {'crossing', 'traffic_signals', 'stop', 'give_way', 'turning_circle', 'turning_loop'}:
        return 9
    if tags.get('barrier') in {'gate', 'lift_gate', 'swing_gate', 'bollard', 'entrance'}             or tags.get('entrance') not in {None, 'no'} or tags.get('kerb') in {'lowered', 'flush'}:
        return 3.2
    return 0


def sources(pbf, bounds, xy, names, size, slices, *, in_lane=False):
    surveys = defaultdict(list)
    for row in json.loads((LANE_SURVEYS if in_lane else SURVEYS).read_text()):
        surveys[row['way']].append(row)
    keys = [f'parking:{prefix}{side}' for prefix in ('', 'lane:') for side in (*SIDES, 'both')]
    # Street references also let a documented, bounded survey match its exact OSM way.
    feature_filter = osmium.filter.KeyFilter(*keys, 'ref:RS:ulica', 'barrier', 'entrance',
                                             'public_transport', 'highway', 'railway', 'kerb', 'amenity')
    source = osmium.FileProcessor(str(pbf)).with_locations().with_filter(
        osmium.filter.EntityFilter(osmium.osm.WAY | osmium.osm.NODE)).with_filter(feature_filter)
    roads, access = defaultdict(dict), []
    west, north, east, south = bounds

    def local(x, z):
        return west <= x <= east and north <= z <= south

    for obj in source:
        tags = obj.tags
        radius = access_radius(tags)
        if obj.is_node():
            if radius and obj.location.valid():
                x, z = xy(obj.lon, obj.lat)
                if local(x, z):
                    access.append((Point(x, z), radius))
            continue
        highway = tags.get('highway')
        source_rows = surveys.get(obj.id, ())
        parking = highway in STREETS and (source_rows or any(key in tags for key in keys))
        if not radius and not parking and not (in_lane and tags.get('railway') in {'tram', 'rail', 'light_rail'}):
            continue
        if (tags.get('layer', '0') not in {'0', ''} or tags.get('bridge') not in {None, 'no'}
                or tags.get('tunnel') not in {None, 'no'} or tags.get('location') in {'underground', 'roof'}
                or len(obj.nodes) < 2 or not all(n.location.valid() for n in obj.nodes)):
            continue
        points = [xy(n.lon, n.lat) for n in obj.nodes]
        if not any(local(*p) for p in points):
            continue
        reverse = tags.get('oneway') == '-1'
        line = LineString(points[::-1] if reverse else points)
        if radius >= 9:
            access.append((line, radius))
        if in_lane and tags.get('railway') in {'tram', 'rail', 'light_rail'}:
            access.append((line, 9))
        if not parking:
            continue
        tags = dict(tags)
        if (tags.get('area') == 'yes' or tags.get('junction') is not None
                or tags.get('service') in {'driveway', 'parking_aisle', 'emergency_access'}
                or tags.get('surface') not in PAVED | {None}
                or tags.get('access') not in ALLOWED_ACCESS or tags.get('motor_vehicle') not in ALLOWED_ACCESS
                or tags.get('motorroad') == 'yes' or tags.get('embedded_rails')
                or tags.get('parking') in {'no', 'no_stopping', 'no_parking'}
                or any(key.startswith(('turn:lanes', 'busway', 'bus:lanes', 'psv:lanes', 'lanes:psv'))
                       for key in tags)):
            continue
        sides = []
        if in_lane:
            sides = lane_specs(tags, line, source_rows, reverse)
        else:
            for index, side in enumerate(SIDES):
                setting = side_tags(tags, side)
                sign = (-1 if index == 0 else 1) * (-1 if reverse else 1)
                if setting:
                    if setting[1] != 'lane' or not tags.get('width'):
                        sides.append((sign, *setting, line, 'mapped'))
                elif setting is None:
                    sides.extend(survey_specs(line, source_rows, side, sign, 'street_side'))

        if not sides:
            continue
        for i,j in slices(line.bounds):
            clip = box(i*size,j*size,(i+1)*size,(j+1)*size)
            for part in get_parts(line.intersection(clip)):
                if part.geom_type == 'LineString':
                    stamped = tuple((round(x*2),round(z*2)) for x,z in part.coords)
                    roads[i,j][names(obj.tags),stamped] = (obj.id,sides,
                        (metres(tags.get('width')), int(tags['lanes']) if tags.get('lanes') else 1) if in_lane else None)
    return roads, access


def metres(value):
    try:
        parsed = float(value.removesuffix(' m'))
        return parsed if math.isfinite(parsed) and parsed > 0 else None
    except (ValueError, AttributeError):
        return None


def survey_specs(line, rows, side, sign, position):
    for row in rows:
        if row['side'] != side:
            continue
        limits = [Point(*point) for point in row['ends']]
        if all(line.distance(p) < 2 for p in limits):
            begin, end = sorted(map(line.project, limits))
            if begin < end:
                yield sign, row['orientation'], position, substring(line, begin, end), 'surveyed'


def lane_specs(tags, line, surveys, reverse):
    """Use an explicit lane count, or a single lane visible in a bounded survey."""
    one_way = tags.get('oneway') in {'yes', 'true', '1', '-1'}
    if (tags.get('highway') not in {'residential', 'unclassified', 'tertiary', 'secondary'}
            or tags.get('oneway') not in {None, 'no', 'yes', 'true', '1', '-1'}
            or tags.get('vehicle') not in ALLOWED_ACCESS or tags.get('motorcar') not in ALLOWED_ACCESS
            or tags.get('maxspeed') not in {None, '20', '30', '40', '50', 'RS:urban'}
            or tags.get('parking:restriction') not in {None, 'none', 'no'}
            or any(key.startswith(('cycleway', 'lanes:backward', 'lanes:forward'))
                   or key.endswith(':conditional') and ':fee' not in key and key != 'maxspeed:conditional'
                   or key.startswith(('psv', 'bus:', 'parking:condition:both:')) for key in tags)):
        return []
    lanes = tags.get('lanes')
    if lanes not in ({None, '1'} if one_way else {'2'}):
        return []
    result = []
    for side, sign in zip(SIDES, (-1, 1)):
        sign *= -1 if reverse else 1
        setting = side_tags(tags, side)
        if setting == ('parallel', 'lane') and lanes:
            result.append((sign, 'parallel', 'lane', line, 'tagged'))
        elif setting in {None, ('parallel', 'lane')} and one_way:
            result.extend(survey_specs(line, surveys, side, sign, 'lane'))
    return result


def lane_sources(pbf, bounds, xy, names, size, slices, transit):
    roads, access = sources(pbf, bounds, xy, names, size, slices, in_lane=True)
    # The scheduled fleet follows the published shape centreline without a lane offset.
    shapes = json.loads(gzip.decompress(transit.read_bytes()))['shapes']
    access.extend((LineString(points), 4.5) for _, points in shapes if len(points) > 1)
    return roads, access


def sidewalk_limit(width, form, side, name):
    mapped = (form >> (0 if side < 0 else 2)) & 3
    if mapped == 1:
        return 2.15 if width >= 7 else 1.5
    if mapped == 2 or form & 64 or not name or width < 5.4:
        return 0
    return 1.75 if width >= 7.3 else 1.25


def available_ranges(segment, band, obstacles, start, end):
    blocked = []
    for obstacle in obstacles:
        for part in get_parts(band.intersection(obstacle)):
            if part.is_empty:
                continue
            # Project all polygon vertices, including taper/overlap with slanted features.
            hull = part.convex_hull
            coords = hull.exterior.coords if hull.geom_type == 'Polygon' else hull.coords
            distances = [segment.project(Point(x,z)) for x,z in coords]
            blocked.append((min(distances)-.35,max(distances)+.35))
    for a,b in sorted(blocked):
        if a >= end:
            break
        if a > start:
            yield start, min(a,end)
        start = max(start,b)
    if start < end:
        yield start,end


def raster_height(data, size, step, i, j):
    stride = size//step+1
    grid = struct.unpack(f'<{stride**2}h', base64.b64decode(data))

    def height(x,z):
        u,v = (x-i*size)/step,(z-j*size)/step
        a,b = math.floor(u),math.floor(v)
        s,t = u-a,v-b
        k = b*stride+a
        if s+t <= 1:
            return .1*(grid[k]+s*(grid[k+1]-grid[k])+t*(grid[k+stride]-grid[k]))
        return .1*(grid[k+stride+1]+(1-s)*(grid[k+stride]-grid[k+stride+1])
                   +(1-t)*(grid[k+1]-grid[k+stride+1]))

    return height


def parked_footprint(qx,qz,bearing):
    theta = math.radians(bearing)
    c,s = math.cos(theta),math.sin(theta)
    return Polygon([(qx/4+u*c+v*s,qz/4-u*s+v*c)
                    for u,v in ((-.91,-2.29),(.91,-2.29),(.91,2.29),(-.91,2.29))])


def fit_curbs(tiles, size, step, protected, playable, sources, access, *, lane_tiles=None, lane_fill=.46):
    in_lane = lane_tiles is not None
    counts = Counter()
    ways = set()
    access_index = STRtree([geom for geom,_ in access])
    for tile in (() if in_lane else tiles.values()):
        if 'realm' in tile:
            realm = tile['realm']
            realm.pop('curbParking', None)
            if 'parking' in realm:
                parking = [row for row in realm['parking'] if row[5:] != [2]]
                if parking:
                    realm['parking'] = parking
                else:
                    realm.pop('parking')
            if not realm:
                tile.pop('realm')
    for (i,j),candidates in sorted(sources.items()):
        if not candidates or (i,j) not in tiles:
            continue
        tile = tiles[i,j]
        height = raster_height(tile["height"],size,step,i,j)
        bounds = box(i*size+.25,j*size+.25,(i+1)*size-.25,(j+1)*size-.25)
        nearby = [(key, tiles[key]) for key in ((i+a,j+b) for a in (-1,0,1) for b in (-1,0,1)) if key in tiles]
        solids, drives, all_roads, road_refs = [], [], [], []
        for key, neighbor in nearby:
            realm = neighbor.get('realm', {})
            for rid,(width,mode,name,layer,points,heights,*_) in enumerate(neighbor['roads']):
                if layer < 0 or heights:
                    continue
                for n,(a,b) in enumerate(zip(points, points[1:])):
                    if a == b:
                        continue
                    all_roads.append(LineString([(a[0]/2,a[1]/2),(b[0]/2,b[1]/2)]))
                    road_refs.append((key,rid,n,width,mode))
            solids.extend(shape([row[2]]).buffer(.45) for row in neighbor['buildings'])
            solids.extend(shape(rings,4).buffer(.45) for rings in neighbor.get('buildingMassing',{}).get('ground',[]))
            solids.extend(shape(rings).buffer(.35) for rings in (*neighbor['water'], *neighbor['parks']))
            solids.extend(shape(rings).buffer(.25) for _,rings in (*realm.get('surfaces', []), *realm.get('parkingBays', [])))
            if in_lane:
                solids.extend(parked_footprint(qx,qz,bearing).buffer(.3)
                              for qx,qz,bearing,variant,*_ in realm.get('parking', []) if variant >= 0)
            solids.extend(Point(x,z).buffer(1.2) for x,z,*_ in
                          (*neighbor['trees'], *neighbor.get('treeRows', []), *realm.get('planting', [])))
            for (word,) in struct.iter_unpack('<I',base64.b64decode(neighbor.get('urbanCanopy',''))):
                x = key[0]*size+(word & 2047)
                z = key[1]*size+((word >> 11) & 2047)
                solids.append(Point(x,z).buffer(1.1))
            solids.extend(LineString([(x/2,z/2) for x,z in points]).buffer(.8)
                          for _,points in realm.get('barriers', []))
            for kind,x,z,*_ in neighbor.get('street', []):
                radius = {'stop':19, 'crossing':9, 'signal':9, 'lamp':.8, 'bench':1.1, 'bin':.8}.get(kind,0)
                if radius:
                    drives.append((Point(x,z),radius))
        stop_tree = STRtree([geom for geom,_ in drives])
        obstacles = STRtree(solids)
        roads = STRtree(all_roads)
        accepted = []
        for rid,(width,mode,name,layer,points,heights,*rest) in enumerate(tile['roads']):
            candidate = candidates.get((name,tuple(map(tuple,points))))
            if not candidate or mode != 0 or layer or heights:
                continue
            way, specs, section = candidate
            form = rest[1] if len(rest) > 1 else 0
            half = width/2
            for n,(a,b) in enumerate(zip(points, points[1:])):
                segment = LineString([(a[0]/2,a[1]/2),(b[0]/2,b[1]/2)])
                length = segment.length
                if length < (2*LANE_TRANSITION+15 if in_lane else 9):
                    continue
                if in_lane and any(c % size == 0 for p in segment.coords for c in p):
                    continue
                x,z = segment.coords[0]
                dx,dz = ((b[0]-a[0])/2/length, (b[1]-a[1])/2/length)

                def point(u,v):
                    return x+dx*u-dz*v,z+dz*u+dx*v

                active = []
                for spec in specs:
                    side, _, _, evidence, origin = spec
                    if origin == 'surveyed' and segment.distance(evidence) > .5:
                        continue
                    if in_lane and any(r == rid and v == n and s == side
                                       for r,v,s,*_ in tile.get('realm',{}).get('curbParking', [])):
                        continue
                    active.append(spec)
                if in_lane:
                    measured, lanes = section
                    travel_min = 2.8 if lanes == 1 else 2.9*lanes
                    reserve = PARALLEL_LANE*len({spec[0] for spec in active})
                    if not active or min(width, measured or width) - reserve < travel_min - 1e-8:
                        continue
                for side,orientation,position,evidence,origin in active:
                    depth, stall = (PARALLEL_LANE, 6.1) if in_lane else BAY[orientation]
                    walk = 0 if in_lane else sidewalk_limit(width,form,side,name)
                    inner = half-depth if in_lane else half
                    outer = inner+depth+walk
                    setback = LANE_TRANSITION+2 if in_lane else .75
                    start,end = setback,length-setback
                    if origin == 'surveyed':
                        start = max(start,min(segment.project(Point(p)) for p in evidence.coords))
                        end = min(end,max(segment.project(Point(p)) for p in evidence.coords))
                        if end - start < 9 or segment.distance(evidence) > .5:
                            continue
                    band = Polygon([point(u,v*side) for u,v in
                                    ((start,inner+.04),(end,inner+.04),(end,outer+(.06 if in_lane else .25)),(start,outer+(.06 if in_lane else .25)))])
                    corridor = segment.buffer(outer+18)
                    blocked = [solids[k] for k in obstacles.query(band,predicate='intersects')]
                    blocked.extend([band.difference(bounds), protected, band.difference(playable), *accepted])
                    for k in roads.query(band,predicate='dwithin',distance=15):
                        key, other, vertex, other_width, other_mode = road_refs[k]
                        other_line = all_roads[k]
                        if key == (i,j) and other == rid and abs(vertex-n) <= 1:
                            continue
                        junction = other_line.distance(segment) < .4
                        margin = 5 if junction else (1.0 if other_mode == 1 else 1.95)
                        blocked.append(other_line.buffer(other_width/2+margin))
                    for access_data, index in ((access,access_index),(drives,stop_tree)):
                        for k in index.query(corridor,predicate='intersects'):
                            feature,radius = access_data[k]
                            if radius == 3.2 and feature.distance(segment) <= outer+7:
                                # The point marks the gate, the reserved opening reaches the road.
                                at = segment.project(feature)
                                foot = segment.interpolate(at)
                                lateral = (feature.x-foot.x)*-dz + (feature.y-foot.y)*dx
                                if lateral*side > 0:
                                    blocked.append(LineString([point(at,0),point(at,(outer+1)*side)]).buffer(radius))
                            else:
                                blocked.append(feature.buffer(radius))
                    for first,last in available_ranges(segment,band,blocked,start,end):
                        first,last = math.ceil(first*4)/4, math.floor(last*4)/4
                        taper = 0 if in_lane else depth*1.5
                        slots = int((last-first-2*taper)/stall)
                        if slots < 1:
                            continue
                        seed = crc32(f'{way}/{i}/{j}/{n}/{side}/{first}'.encode())
                        picks = sorted(range(slots),key=lambda k: crc32(f'{seed}/{k}'.encode()))
                        rows = []
                        rect = Polygon([point(u,v*side) for u,v in (
                            (first+taper,inner),(last-taper,inner),(last-taper,inner+depth),(first+taper,inner+depth))])
                        usable = rect.buffer(-(.08 if in_lane else .14))
                        for slot in picks[:max(1,round(slots*(lane_fill if in_lane else .46)))]:
                            at = (first+last)/2 + (slot-(slots-1)/2)*stall
                            angle = math.degrees(math.atan2(dx,dz))
                            angle += 0 if orientation == 'parallel' else -90*side if orientation == 'perpendicular' else -45*side
                            bearing = round(angle + (180 if side < 0 and orientation == 'parallel' else 0)) % 360
                            qx,qz = (round(v*4) for v in point(at,side*(inner+depth/2)))
                            footprint = parked_footprint(qx,qz,bearing)
                            corners = list(footprint.exterior.coords)
                            if usable.covers(footprint) and all(abs(height(*a)-height(*b)) < .15*math.dist(a,b)
                                                               for a,b in zip(corners,corners[1:])):
                                rows.append([qx,qz,bearing,crc32(f'{qx}/{qz}'.encode()) % 24,0,2])
                        if not rows:
                            continue
                        realm = lane_tiles.setdefault(f'{i}_{j}', {}) if in_lane else tile.setdefault('realm', {})
                        run = [rid,n,side,round(first*4),round(last*4),round(depth*20)]
                        if in_lane:
                            realm.setdefault('runs', []).append(run)
                            counts['measuredCars' if measured else 'nominalCars'] += len(rows)
                        else:
                            realm.setdefault('curbParking', []).append([*run,int(position == 'street_side')])
                        realm.setdefault('parking', []).extend(rows)
                        accepted.append(Polygon([point(u,v*side) for u,v in
                                               ((first,inner+.04),(last,inner+.04),(last,outer),(first,outer))]))
                        counts['cars'] += len(rows)
                        counts[origin+'Cars'] += len(rows)
                        counts['runs'] += 1
                        ways.add(way)
    counts['ways'] = len(ways)
    counts['tiles'] = len(lane_tiles) if in_lane else sum(bool(t.get('realm',{}).get('curbParking')) for t in tiles.values())
    return dict(counts)
