# /// script
# requires-python = ">=3.11"
# dependencies = ["shapely>=2.1,<3", "ijson>=3.4,<4"]
# ///
"""Fit inferred garden edges on settled secondary and tertiary roads from shipped tiles."""

import argparse
from array import array
from base64 import b64decode
from collections import Counter, defaultdict
from dataclasses import dataclass
from functools import lru_cache
import gzip
import json
import math
from pathlib import Path
import struct

import ijson
from shapely import STRtree, LineString, Point, Polygon, box, make_valid, union_all


ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'public/data'
CLASSES = {115: 'secondary', 120: 'tertiary'}
# Preserve the existing renderer's widest sidewalk, including its kerb.
SIDEWALK = 2.85


def read(path):
    return json.loads(path.read_text())


def tile_key(x, z, size):
    return f'{math.floor(x/size)}_{math.floor(z/size)}'


def tile_origin(key, size):
    return tuple(int(index)*size for index in key.split('_'))


def road_classes(path, size):
    """Keep compact coordinates and only index the routable collector segments."""
    with gzip.open(path) as source:
        names = list(ijson.items(source, 'names.item'))
        source.seek(0)
        nodes = array('f', (n for point in ijson.items(source, 'nodes.item', use_float=True) for n in point))
        source.seek(0)
        result = defaultdict(list)
        for name, direction, weight, way in ijson.items(source, 'ways.item'):
            if weight not in CLASSES or (direction and way[0] == way[-1]):
                continue
            for i, j in zip(way, way[1:]):
                a, b = nodes[i*2:i*2+2], nodes[j*2:j*2+2]
                if a == b:
                    continue
                entry = (tuple(a), tuple(b), names[name], weight)
                for x in range(math.floor((min(a[0],b[0])-1)/size), math.floor((max(a[0],b[0])+1)/size)+1):
                    for z in range(math.floor((min(a[1],b[1])-1)/size), math.floor((max(a[1],b[1])+1)/size)+1):
                        result[f'{x}_{z}'].append(entry)
    return result


def decoded(points, scale=2):
    return [(x/scale, z/scale) for x,z in points]


def stamp(points):
    return [[round(2*x), round(2*z)] for x,z in points]


def polygon(rings, scale=2):
    shape = Polygon(decoded(rings[0],scale), [decoded(ring,scale) for ring in rings[1:]])
    return shape if shape.is_valid else make_valid(shape)


def nearby(index, shape, distance):
    return index.query(shape, predicate='dwithin', distance=distance)


def hits(index, shape, distance):
    return bool(len(nearby(index,shape,distance)))


@dataclass
class Road:
    line: LineString
    half: float
    name: str
    mode: int
    ground: bool
    weight: int

    @property
    def reserve(self):
        return self.half + (.8 if self.mode == 1 else SIDEWALK)


def collector_class(line, name, segments, index):
    votes = Counter()
    for fraction in (.2,.5,.8):
        point = line.interpolate(fraction, normalized=True)
        matches = [k for k in nearby(index,point,.75) if segments[k][2] == name]
        if matches:
            best = min(matches, key=lambda k:(index.geometries[k].distance(point),k))
            votes[segments[best][3]] += 1
    return next((weight for weight,count in votes.items() if count >= 2),0)


def yard_home(row, shape):
    height, style, _, *detail = row
    landmark = detail[0] if detail else None
    use = detail[2] & 7 if len(detail) > 2 else 0
    return (not landmark and style < 4 and 3.6 <= height <= 11.8 and use <= 2 and
            shape.geom_type == 'Polygon' and 32 <= shape.area <= (300 if use == 1 else 245))


def protected_frontages(surveyed, authored):
    west,east,north,south = read(DATA/'stari-grad.json')['bounds']
    # Keep the close-up map, height blend, and separate Ušće survey.
    areas = [box(west-165,north-165,east+165,south+165)]
    areas.extend(box(*site['bounds']).buffer(25) for site in read(ROOT/'src/usce-blocks.json'))
    for name in ('town','zemun','corridor'):
        for site in read(ROOT/f'src/{name}-frontages.json'):
            areas.extend(LineString(face['edge']).buffer(11) for face in site['faces'])
    for building in read(ROOT/'src/photo-frontages.json')['buildings'].values():
        for edge in building:
            x,z,a,b = map(float,edge.split(','))
            areas.append(LineString([(x,z),(a,b)]).buffer(11))
    for key,catalog in surveyed.items():
        # Keep the authored block between its observed street edges and utility line.
        edges = [polygon(rings) for _,rings in catalog.get('surfaces',())]
        edges.extend(LineString(decoded(points)) for _,points,*_ in authored.get(key,()))
        edges.extend(Point(x,z) for _,x,z,*_ in catalog.get('poles',()))
        areas.append(union_all(edges).convex_hull.buffer(6))
    return areas


def terrain(raw, left, top, size, step):
    heights = tuple(n[0]*.1 for n in struct.iter_unpack('<h',b64decode(raw['height'])))
    stride = size//step+1

    def height(x, z):
        u = max(0,min(stride-1,(x-left)/step))
        v = max(0,min(stride-1,(z-top)/step))
        i, j = min(int(u),stride-2), min(int(v),stride-2)
        s, t = u-i, v-j
        a = j*stride+i
        b,c,d = heights[a+1],heights[a+stride],heights[a+stride+1]
        return heights[a]+(b-heights[a])*s+(c-heights[a])*t if s+t <= 1 else d+(c-d)*(1-s)+(b-d)*(1-t)

    return height


def land_class(raw, left, top, size):
    ground = b64decode(raw['cover'][0]) if raw.get('cover') else b''
    stride = size//24+2

    def sample(x,z):
        i = int((z-top)/24+1)*stride+int((x-left)/24+1)
        return (ground[i//4] >> (i%4*2)) & 3 if ground else 0

    return sample


def viewport(key, size, navigation, surveyed, shops, authored, nearby_tiles):
    left,top = tile_origin(key,size)
    margin = box(left-90,top-90,left+size+90,top+size+90)
    lanes, homes, solids, crowns = [], [], [], []
    approaches = defaultdict(set)
    for other,tile in nearby_tiles:
        realm = tile.get('realm',{})
        catalog = surveyed.get(other,{})
        nav = navigation.get(other,())
        nav_index = STRtree([LineString([a,b]) for a,b,*_ in nav])
        for width,mode,name,layer,points,elevated,*extra in tile['roads']:
            line = LineString(decoded(points))
            if not margin.intersects(line):
                continue
            ground = not layer and not elevated
            actual_lanes = (extra[0] or 0) if extra else 0
            eligible = ground and mode == 0 and 7.4 <= width <= 11 and actual_lanes <= 3
            weight = collector_class(line,name,nav,nav_index) if eligible else 0
            lanes.append(Road(line,width/2,name,mode,ground,weight))
            if ground and mode != 1 and width >= 4.7:
                for a,b in zip(points,points[1:]):
                    if a != b:
                        approaches[tuple(a)].add(tuple(b))
                        approaches[tuple(b)].add(tuple(a))
        omitted = set(tile.get('buildingMassing',{}).get('omit',()))
        for index,row in enumerate(tile['buildings']):
            if index in omitted:
                continue
            shape = polygon([row[2]])
            if not margin.intersects(shape):
                continue
            solids.append(shape)
            if yard_home(row,shape):
                homes.append((shape,other == key))
        solids.extend(polygon(rings,4) for rings in tile.get('buildingMassing',{}).get('ground',[]))
        solids.extend(polygon(rings) for rings in (*tile['water'], *tile['parks']))
        solids.extend(polygon(rings) for _,rings in (*realm.get('surfaces',()), *realm.get('parkingBays',()),
                                                    *catalog.get('surfaces',())))
        solids.extend(LineString(decoded(points)).buffer(2.6) for _,points,*_ in
                      (*realm.get('barriers',()), *authored.get(other,())))
        solids.extend(LineString(decoded(points,100)).buffer(1.6) for _,points,*_ in tile.get('tramTracks',()))
        solids.extend(LineString(decoded([[x,z],[a,b]])).buffer(9) for x,z,a,b,*_ in shops.get(other,()))
        for kind,x,z,*_ in (*tile.get('street',()), *catalog.get('poles',())):
            radius = {'stop':15,'signal':10,'crossing':8,'utility':1.1,'lamp':1.1,'bench':1.4,'bin':1.1}.get(kind,0)
            if radius:
                solids.append(Point(x,z).buffer(radius))
        for rid,vertex,side,start,end,depth,*_ in realm.get('curbParking',()):
            width,_,_,_,coords,*_ = tile['roads'][rid]
            (a,b),(c,d) = decoded(coords[vertex:vertex+2])
            length = math.hypot(c-a,d-b)
            if not length:
                continue
            dx,dz = (c-a)/length,(d-b)/length
            # Reserve the sidewalk behind the parking strip as well as the strip.
            solids.append(Polygon([(a+t*dx-side*s*dz,b+t*dz+side*s*dx)
                                  for t,s in ((start/4,width/2),(end/4,width/2),
                                  (end/4,width/2+depth/20+SIDEWALK),(start/4,width/2+depth/20+SIDEWALK))]))
        for qx,qz,heading,variant,*_ in realm.get('parking',()):
            if variant >= 0:
                solids.append(Point(qx/4,qz/4).buffer(3.1))
        for x,z,*_ in (*tile['trees'], *tile.get('treeRows',())):
            location = Point(x,z)
            solids.append(location.buffer(.55))
            crowns.append(location.buffer(2.8))
        for x,z,_,width in catalog.get('trees',()):
            solids.append(Point(x,z).buffer(.55))
            crowns.append(Point(x,z).buffer(width/2))
        crowns.extend(Point(x,z).buffer(1.7 if shrub else 3)
                      for x,z,*shrub in realm.get('planting',()))
        x0,z0 = tile_origin(other,size)
        for (word,) in struct.iter_unpack('<I',b64decode(tile.get('urbanCanopy',''))):
            location = Point(x0+(word&2047),z0+((word>>11)&2047))
            solids.append(location.buffer(.55))
            crowns.append(location.buffer((word>>27)/2+.5))
    solids.extend(Point(x/2,z/2).buffer(9) for (x,z),connections in approaches.items() if len(connections) >= 3)
    return lanes, homes, STRtree(solids), STRtree(crowns)


@dataclass
class Yard:
    road: Road
    x: float
    z: float
    dx: float
    dz: float
    side: int
    edge: float
    span: float
    own: bool

    def point(self, along, inward):
        return (self.x + along*self.dx - self.side*inward*self.dz,
                self.z + along*self.dz + self.side*inward*self.dx)


def address(home, own, lanes, roads):
    center = home.centroid
    # The host has to beat the local streets as well as other collectors.
    nearest = sorted((home.distance(lanes[k].line)-lanes[k].half,k)
                     for k in nearby(roads,home,31) if lanes[k].ground and
                     lanes[k].mode != 1 and lanes[k].half >= 2.35)
    for _,k in nearest:
        road = lanes[k]
        if not road.weight:
            return None
        distance = road.line.project(center)
        foot = road.line.interpolate(distance)
        a = road.line.interpolate(max(0,distance-3))
        b = road.line.interpolate(distance+3)
        length = a.distance(b)
        if length < 2:
            continue
        dx,dz = (b.x-a.x)/length,(b.y-a.y)/length
        ox,oz = center.x-foot.x,center.y-foot.y
        if abs(ox*dx+oz*dz) > 2.2:
            continue
        side = 1 if oz*dx-ox*dz > 0 else -1
        projected = [((x-foot.x)*dx+(z-foot.y)*dz, ((z-foot.y)*dx-(x-foot.x)*dz)*side)
                     for x,z in home.exterior.coords]
        edge = min(v for _,v in projected)
        if not road.half+2.8 <= edge <= road.half+24:
            return None
        span = max(u for u,_ in projected)-min(u for u,_ in projected)
        return Yard(road,foot.x,foot.y,dx,dz,side,edge,span,own)


def settled(yard, yards, points, index):
    others = 0
    foot = Point(yard.x,yard.z)
    for k in nearby(index,foot,43):
        other, point = yards[k],points[k]
        if other is yard or other.road.name != yard.road.name or other.road.weight != yard.road.weight:
            continue
        # Compare world normals so reversed ways and bends can support the same side.
        align = yard.dx*other.dx+yard.dz*other.dz
        cross = (point.y-yard.z)*yard.dx-(point.x-yard.x)*yard.dz
        if align*yard.side*other.side >= .65 and abs(cross) < 13 and point.distance(foot) > 3.5:
            others += 1
    return others


def fit_tile(key, size, step, raw, navigation, protected, surveyed, shops, authored, nearby_tiles, coverage):
    lanes, homes, solids, crowns = viewport(key,size,navigation,surveyed,shops,authored,nearby_tiles)
    roads = STRtree([road.line for road in lanes])
    yards = [yard for home,own in homes if (yard := address(home,own,lanes,roads))]
    points = [Point(yard.x,yard.z) for yard in yards]
    evidence = STRtree(points)
    left,top = tile_origin(key,size)
    inset = box(left+3,top+3,left+size-3,top+size-3)
    height = terrain(raw,left,top,size,step)
    cover = land_class(raw,left,top,size)
    accepted, planting_sites = [], []
    result, counts = defaultdict(list), defaultdict(Counter)

    def free(shape, gap, road_gap, neighbor_gap=1.35):
        if not inset.covers(shape) or not coverage.covers(shape):
            return False
        if hits(protected,shape,gap) or hits(solids,shape,gap) or any(shape.distance(s) < neighbor_gap for s in accepted):
            return False
        return all(shape.distance(lanes[k].line) >= lanes[k].reserve+road_gap for k in nearby(roads,shape,18))

    for yard in yards:
        if not yard.own:
            continue
        # One aligned neighbor is enough for street-facing homes close to the curb.
        # Deep or unnamed ribbons need two, leaving isolated houses and fields open.
        half = yard.road.half
        depth = yard.edge-half
        if settled(yard,yards,points,evidence) < (2 if depth > 15 or not yard.road.name else 1):
            continue
        street = f'{CLASSES[yard.road.weight]} · {yard.road.name or "(unnamed)"}'
        approach = LineString([yard.point(0,half+2.8),yard.point(0,yard.edge-.7)])
        if hits(solids,approach,.05) or hits(protected,approach,0):
            # Explicit parallel footways are in the road index. Other occupied frontage takes precedence.
            continue
        offset = half+min(7.4,max(3.65,depth*.40))
        entry_edge = half+3
        for k in nearby(roads,Point(yard.x,yard.z),yard.edge+1):
            path = lanes[k]
            if path.mode != 1 or not path.ground:
                continue
            at = path.line.project(Point(yard.x,yard.z))
            p = path.line.interpolate(at)
            a = path.line.interpolate(max(0,at-2))
            b = path.line.interpolate(at+2)
            along = (p.x-yard.x)*yard.dx+(p.y-yard.z)*yard.dz
            cross = ((p.y-yard.z)*yard.dx-(p.x-yard.x)*yard.dz)*yard.side
            if abs(along) < 2 and half < cross < yard.edge and abs((b.x-a.x)*yard.dx+(b.y-a.y)*yard.dz) >= .8*a.distance(b):
                offset = max(offset,cross+path.reserve+1)
                entry_edge = max(entry_edge,cross+path.reserve+.4)
        if offset+.85 > yard.edge:
            continue
        front = yard.point(0,offset)
        if not inset.covers(Point(*front)) or cover(*front) in (1,3):
            continue
        seed = (round(yard.x)*73856093) ^ (round(yard.z)*19349663)
        span = min(9,max(4.1,yard.span*.55+1.6))
        rise = height(*yard.point(0,min(offset+5,yard.edge)))-height(*yard.point(0,offset-1))
        wall = None
        if yard.edge-offset >= 1.7:
            for hand in (1 if seed&1 else -1, -1 if seed&1 else 1):
                ends = stamp([yard.point(-hand*span,offset),yard.point(hand*(span-3.5),offset)])
                line = LineString(decoded(ends))
                grade = abs(height(*line.coords[0])-height(*line.coords[1]))/line.length if inset.covers(line) else 1
                if grade > .24 or any(cover(*p) in (1,3) for p in line.coords) or not free(line,.85,.75):
                    continue
                if rise >= .59:
                    style, extra = 6, [round(min(1.15,max(.58,rise*.86)),2)]
                elif rise >= .35:
                    style, extra = 8, []
                else:
                    choices = (3,4,4,6,5) if depth <= 10 else (4,6,5,5,3)
                    style = choices[seed%len(choices)]
                    if style == 5 and hits(crowns,line,.8):
                        style = 4
                    extra = []
                result['barriers'].append([style,ends,*extra])
                counts[street][f'barrier {style}'] += 1
                accepted.append(line)
                wall = hand
                break
        if wall:
            hand = wall
            # The apron starts beyond the outer footway edge and leaves the gap passable.
            start = max(entry_edge,offset-3.2)
            end = min(yard.edge-.85,offset+7)
            apron = stamp([yard.point(hand*u,v) for u,v in
                           ((span-2.65,start),(span-.3,start),(span-.3,end),(span-2.65,end))])
            pad = polygon([apron])
            if not pad.is_empty and all(cover(*p) not in (1,3) for p in decoded(apron)) and free(pad,.35,.1,.45) and \
                    abs(height(*yard.point(hand*(span-1.5),end))-height(*yard.point(hand*(span-1.5),start))) < (end-start)*.17:
                result['surfaces'].append([5,[apron]])
                counts[street]['aprons'] += 1
                accepted.append(pad)

        hand = -(wall or (1 if seed&1 else -1))
        planting_sites.append((yard,street,offset,span,hand,seed))

    # Plant after fitting access and boundaries so a speculative crown cannot erase either.
    for yard,street,offset,span,hand,seed in planting_sites:
        depth = yard.edge-yard.road.half
        radius = min(3.3,max(2.1,depth*.22))
        planted = False
        if depth >= 8 and seed%3:
            for u in (hand*span*.48, -hand*span*.52):
                p = tuple(map(round,yard.point(u,offset+2.8)))
                point = Point(*p)
                if free(point,radius,.8*radius) and not hits(crowns,point,radius+.45) and cover(*p) not in (1,3):
                    crown_height = round(6.7+min(1.8,depth*.08)+(seed>>4)%5*.33,1)
                    result['planting'].append([*p,0,crown_height,round(radius*2,1)])
                    counts[street]['canopy trees'] += 1
                    accepted.append(point.buffer(radius))
                    planted = True
                    break
        if not planted and offset+2.5 <= yard.edge:
            p = tuple(map(round,yard.point(hand*span*.45,offset+1.45)))
            point = Point(*p)
            if free(point,1.05,.84) and not hits(crowns,point,1.5) and cover(*p) not in (1,3):
                result['planting'].append([*p,1])
                counts[street]['shrubs'] += 1
                accepted.append(point.buffer(1.05))

    return dict(result), {street:dict(count) for street,count in sorted(counts.items())}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--city', type=Path, default=DATA/'city')
    parser.add_argument('--tiles', nargs='+', help='Process a subset for inspection')
    parser.add_argument('--write', action='store_true', help='Update the shipped tile files')
    parser.add_argument('--inventory', type=Path, help='Write counts by tile and street as JSON')
    args = parser.parse_args()
    manifest = read(args.city/'manifest.json')
    size,step = manifest['tileSize'],manifest['step']
    keys = set(manifest['tiles'])
    if args.tiles and not set(args.tiles) <= keys:
        parser.error('Unknown tile key')
    nav = road_classes(args.city/'navigation-roads.json.gz',size)
    coverage = union_all([polygon(rings) for rings in manifest['coverage']])
    surveyed = read(ROOT/'src/corridor-streets.json')
    authored = read(ROOT/'src/corridor-barriers.json')
    protected = STRtree(protected_frontages(surveyed,authored))
    shops = read(ROOT/'src/mapped-storefronts.json')
    inventory, totals = {}, Counter()

    @lru_cache(maxsize=12)
    def load(key):
        return read(args.city/f'{key}.json')

    for key in args.tiles or manifest['tiles']:
        raw = load(key)
        rows, counts = {}, {}
        if key in nav and raw['buildings']:
            left,top = tile_origin(key,size)
            adjacent = [tile_key(left+a*size,top+b*size,size) for a in (-1,0,1) for b in (-1,0,1)]
            near = [(other,load(other)) for other in adjacent if other in keys]
            rows, counts = fit_tile(key,size,step,raw,nav,protected,surveyed,shops,authored,near,coverage)
        previous = raw.get('realm',{}).get('collectorFrontages',{})
        if args.write and rows != previous:
            realm = raw.setdefault('realm',{})
            if rows:
                realm['collectorFrontages'] = rows
            else:
                realm.pop('collectorFrontages',None)
                if not realm:
                    raw.pop('realm')
            path = args.city/f'{key}.json'
            temp = path.with_suffix('.tmp')
            temp.write_text(json.dumps(raw,ensure_ascii=False,separators=(',',':'))+'\n')
            temp.replace(path)
        if counts:
            inventory[key] = counts
            totals.update({field:len(values) for field,values in rows.items()})
    if args.inventory:
        args.inventory.write_text(json.dumps(inventory,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps({'tiles':len(inventory), **totals}))


if __name__ == '__main__':
    main()
