# /// script
# requires-python = ">=3.11"
# dependencies = ["osmium>=4,<5", "shapely>=2.1,<3"]
# ///
"""Fit bounded, photo-evidenced cross-sections to the current streamed city."""

import argparse
from heapq import heappop, heappush
import gzip
import json
import math
import struct
from base64 import b64decode
from collections import defaultdict
from itertools import pairwise
from pathlib import Path

import osmium
from shapely import LineString, Point, STRtree, box, get_parts, union_all
from shapely.ops import substring

from building_height import PROTECTED_TAGS
from city_projection import xy
from curb_parking import access_radius, fit_curbs, lane_specs, parked_footprint, raster_height, shape

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / 'src'
DATA = ROOT / 'public/data'


def read(path):
    return json.loads(path.read_bytes())


def decode(points):
    return [(x/2, z/2) for x,z in points]


def stamp(points):
    return [[round(x*2),round(z*2)] for x,z in points]


def append(output, key, field, row):
    output[key].setdefault(field, []).append(row)


def source_features(pbf, envelopes):
    # Retain coordinates only in the survey windows, including tile seams.
    bounds = [envelope.bounds for envelope in envelopes]
    points, access, ways = {}, [], {}
    for node in osmium.FileProcessor(pbf, osmium.osm.NODE):
        x,z = xy(node.lon,node.lat)
        if not any(w <= x <= e and n <= z <= s for w,n,e,s in bounds):
            continue
        points[node.id] = (x,z)
        if radius := access_radius(node.tags):
            access.append((Point(x,z),radius))
    feature_filter = osmium.filter.KeyFilter('building','building:part','highway','railway','barrier')
    for way in osmium.FileProcessor(pbf, osmium.osm.WAY).with_filter(feature_filter):
        if len(way.nodes) < 2 or any(node.ref not in points for node in way.nodes):
            continue
        line = LineString([points[node.ref] for node in way.nodes])
        tags = dict(way.tags)
        ways[way.id] = line,tags
        radius = access_radius(tags)
        if tags.get('railway') in {'rail','tram','light_rail'}:
            radius = 9
        if radius:
            access.append((line,radius))
    return ways,access


def tile_indices(key):
    return tuple(map(int,key.split('_')))


def corridor_path(site, tiles):
    anchors = list(map(Point,site['ends']))
    segments = [LineString([a,b]) for raw in tiles.values()
                for _,mode,name,layer,points,heights,*_ in raw['roads']
                if mode == layer == 0 and not heights and name == site['street']
                for a,b in pairwise(decode(points)) if a != b]
    matches = [min(segments,key=point.distance) for point in anchors]
    if any(point.distance(line)>1 for point,line in zip(anchors,matches)):
        raise ValueError(f"Survey endpoints do not meet {site['street']}")
    projected = [line.interpolate(line.project(point)).coords[0] for line,point in zip(matches,anchors)]
    start,end = projected
    graph = defaultdict(list)
    for line in segments:
        a,b = line.coords
        interior = [point for match,point in zip(matches,projected)
                    if line == match and point not in (a,b)]
        coords = sorted({a,b,*interior},key=lambda p:math.dist(a,p))
        for u,v in pairwise(coords):
            length = math.dist(u,v)
            graph[u].append((v,length))
            graph[v].append((u,length))
    queue, distances = [(0,start,[start])], {start:0}
    while queue:
        distance,point,path = heappop(queue)
        if point == end:
            return LineString(path)
        if distance > distances[point]:
            continue
        for other,length in graph[point]:
            cost = distance+length
            if cost < distances.get(other,math.inf):
                distances[other] = cost
                heappush(queue,(cost,other,[*path,other]))
    raise ValueError(f"No continuous mapped road matches {site['street']}")

def city_inputs(path, tiles, barriers, streets, old_lanes, access, size):
    roads, solid, planting = [], [], []
    for key, raw in tiles.items():
        realm = raw.get('realm',{})
        collector = realm.get('collectorFrontages',{})
        scenery = streets.get(key,{})
        for width,mode,_,layer,points,heights,*rest in raw['roads']:
            if layer == 0 and not heights:
                roads.extend((LineString([a,b]),width,mode) for a,b in pairwise(decode(points)) if a != b)
        solid.extend(shape([row[2]]).buffer(.4) for row in raw['buildings'])
        solid.extend(shape(rings,4).buffer(.4) for rings in raw.get('buildingMassing',{}).get('ground',[]))
        solid.extend(shape(rings).buffer(.3) for rings in raw['water'])
        solid.extend(shape(rings).buffer(.25) for _,rings in
                     (*realm.get('surfaces',[]),*realm.get('parkingBays',[]),*scenery.get('surfaces',[])))
        solid.extend(LineString(decode(points)).buffer(.55) for _,points,*_ in
                     (*realm.get('barriers',[]),*collector.get('barriers',[]),*barriers.get(key,[])))
        solid.extend(parked_footprint(x,z,bearing).buffer(.3) for x,z,bearing,variant,*_ in
                     (*realm.get('parking',[]),*old_lanes.get(key,{}).get('parking',[])) if variant >= 0)
        for kind,x,z,*_ in (*raw.get('street',[]),*scenery.get('poles',[])):
            radius = {'crossing':5,'stop':5,'signal':4,'utility':.8,'lamp':.8,'bench':1,'bin':.65}.get(kind)
            if radius:
                solid.append(Point(x,z).buffer(radius))
        left,top = (v*size for v in tile_indices(key))
        planting.extend((left+(word & 2047),top+((word >> 11) & 2047))
                        for word, in struct.iter_unpack('<I',b64decode(raw.get('urbanCanopy',''))))
        planting.extend((x,z) for x,z,*_ in
                        (*raw['trees'],*raw.get('treeRows',[]),*scenery.get('trees',[])))
    blocked = [feature.buffer(min(radius,5)) for feature,radius in access if path.distance(feature)<=19]
    return roads,solid,planting,blocked


def fit_heights(site, path, width, tiles, ways, protected, output):
    unprotected_rings = {}
    for key,raw in tiles.items():
        omitted = set(raw.get('buildingMassing',{}).get('omit',[]))
        for index,(height,style,ring,*details) in enumerate(raw['buildings']):
            if index not in omitted and style < 4 and not (details and details[0]):
                unprotected_rings[tuple(map(tuple,ring))] = key,height
    for way,tags in ways.values():
        if not way.is_closed or tags.get('building') not in {'yes','house','residential','apartments'}:
            continue
        if ({'height','building:levels','roof:shape','roof:levels','roof:height','landmark'} | PROTECTED_TAGS) & tags.keys():
            continue
        ring = stamp(way.simplify(.38).coords[:-1])
        entry = unprotected_rings.get(tuple(map(tuple,ring)))
        if not entry:
            continue
        key,height = entry
        polygon = shape([ring])
        if not polygon.is_valid or protected.intersects(polygon) or not width/2 <= path.distance(polygon) <= width/2+4:
            continue
        center = polygon.centroid
        m = path.project(center)
        if not 5 < m < path.length-5:
            continue
        a,b = [path.interpolate(m+d) for d in (-1,1)]
        right = (b.x-a.x)*(center.y-a.y)-(b.y-a.y)*(center.x-a.x)>0
        limit = site['heightCaps'][int(right)]
        if height > limit:
            output[key].setdefault('heights',{})[','.join(str(v) for p in ring[:2] for v in p)] = [height,limit]


def fit_section(site, path, width, tiles, sources, output, assets, key_at, size, step):
    ways,access,transit = sources
    protected,old_lanes,barriers,streets = assets
    roads,solids,planting,approaches = city_inputs(path,tiles,barriers,streets,old_lanes,access,size)
    nearby = path.buffer(width/2+16)
    roads = [(line,w,mode) for line,w,mode in roads if nearby.intersects(line)]
    blocked = union_all([*approaches,*(solid for solid in solids if nearby.intersects(solid)),
                         *(line.buffer(w/2+(.65 if mode==1 else .4),quad_segs=4) for line,w,mode in roads)])
    heights = {key:raster_height(raw['height'],size,step,*tile_indices(key)) for key,raw in tiles.items()}
    half = width/2

    def ground(point):
        return heights[key_at(*point)](*point)

    def frame(m, side, verge):
        a,b = [path.interpolate(m+d) for d in (-.5,.5)]
        c = path.interpolate(m)
        span = a.distance(b)
        return c.x-(b.y-a.y)/span*(half+verge)*side,c.y+(b.x-a.x)/span*(half+verge)*side

    def pieces(geometry, kind, measure, minimum):
        for key in tiles:
            left,top = (v*size for v in tile_indices(key))
            cell = box(left+.25,top+.25,left+size-.25,top+size-.25)
            for part in get_parts(geometry.intersection(cell)):
                if part.geom_type == kind and getattr(part,measure) >= minimum:
                    yield key,part

    if wall := site.get('wall'):
        first,last = [path.project(Point(end)) for end in wall['ends']]
        edge = substring(path,first,last).offset_curve(wall['side']*(half+wall['setback']),join_style='round')
        bank_edges = []
        for key,line in pieces(edge.difference(blocked.buffer(.57)),'LineString','length',2.4):
            points = stamp(line.simplify(.12).coords)
            fitted = LineString(decode(points))
            if blocked.intersects(fitted.buffer(.31)):
                continue
            append(output,key,'barriers',[9,points,wall['height']])
            bank_edges.append(fitted)

        if bank := wall.get('understory'):
            for row, setback in enumerate(bank['setback']):
                meters = first+bank['spacing']*(.4+row*.5)
                while meters < last:
                    sway = math.sin(meters*1.87)
                    x,z = (round(v*2)/2 for v in frame(meters,wall['side'],setback+sway*.48))
                    center = Point(x,z)
                    width = math.floor(10*min(bank['width']*(1+sway*.12),
                                              2*(blocked.distance(center)-1.35),
                                              2*(edge.distance(center)-.48)))/10
                    low,high = bank['height']
                    height = round(low+(high-low)*(.5+.5*math.cos(meters*2.13)),1)
                    # Allow crowns to meet behind the wall while leaving its breaks and paths open.
                    if width >= 2.65 and any(
                        line.distance(center) <= setback-wall['setback']+.75 for line in bank_edges
                    ):
                        append(output,key_at(x,z),'understory',[x,z,height,width])
                    meters += bank['spacing']

    for band in site.get('bands',[]):
        inside,outside = [(half+d)*band['side'] for d in band['offsets']]
        strip = path.buffer(outside,single_sided=True).difference(path.buffer(inside,single_sided=True))
        for key,poly in pieces(strip.difference(blocked.buffer(.4)),'Polygon','area',2):
            rings = [stamp(ring.coords[:-1]) for ring in (poly.exterior,*poly.interiors)]
            quantized = shape(rings)
            if quantized.is_valid and quantized.area >= 2 and not blocked.intersects(quantized):
                append(output,key,'surfaces',[band['surface'],rings])

    if park := site.get('parking'):
        way,tags = ways[park['way']]
        specs = lane_specs(tags,way,[{**park,'orientation':'parallel'}],False)
        if not specs or tags.get('oneway') not in {'yes','true','1'}:
            raise ValueError(f"Missing compatible one-way parking geometry on {site['street']}")
        # Match to the same quantized directed coordinates used by the map importer.
        identity = site['street'],tuple(map(tuple,stamp(way.coords)))
        targets = {}
        for key,raw in tiles.items():
            if any((name,tuple(map(tuple,points))) == identity for _,_,name,_,points,*_ in raw['roads']):
                targets[tile_indices(key)] = {identity:(park['way'],specs,(None,1))}
        if len(targets) != 1:
            raise ValueError(f"Expected one source way in the streamed tiles for {site['street']}")
        counts = fit_curbs({tile_indices(k):raw for k,raw in tiles.items()},size,step,protected,nearby.buffer(6),
                           targets,[*access,*transit],lane_tiles=output,lane_fill=.88)
        if not counts.get('cars'):
            raise ValueError(f"No usable parking on {site['street']}")

    for tree in site.get('trees',[]):
        meters = tree['spacing']/2
        while meters < path.length-2:
            for setback in tree['setback']:
                x,z = (round(v*2)/2 for v in frame(meters,tree['side'],setback))
                pole = Point(x,z)
                pit = tree.get('pit')
                radius = .28 if pit else .65
                if blocked.distance(pole)<radius or any(math.hypot(px-x,pz-z)<(4 if pit else 3.7) for px,pz in planting):
                    continue
                key = key_at(x,z)
                low,high = tree['height']
                height = round(low+(high-low)*(.5+.5*math.sin(x*2.51+z*3.79)),1)
                append(output,key,'trees',[x,z,height,tree['width']])
                if pit:
                    square = box(x-.32,z-.32,x+.32,z+.32)
                    if not blocked.intersects(square):
                        append(output,key,'surfaces',[7,[stamp(square.exterior.coords[:-1])]])
                planting.append((x,z))
                break
            meters += tree['spacing']

    if utility := site.get('utility'):
        previous = None
        meters = 4
        while meters < path.length-3:
            for setback in utility['setback']:
                x,z = (round(v*2)/2 for v in frame(meters,utility['side'],setback))
                pole = Point(x,z)
                if blocked.distance(pole)<.35 or any(math.hypot(px-x,pz-z)<.85 for px,pz in planting):
                    continue
                a,b = [path.interpolate(meters+d) for d in (-1,1)]
                heading = round(math.degrees(math.atan2(b.y-a.y,b.x-a.x)))
                key = key_at(x,z)
                append(output,key,'poles',['utility',x,z,heading,7.6,utility['side']])
                if previous:
                    wire = LineString([previous,(x,z)])
                    if 3 < wire.length <= utility['spacing']*1.65 and all(
                        (ground(previous)*(1-t)+ground((x,z))*t+6.8-ground(wire.interpolate(t,normalized=True).coords[0])) > 5.2
                        for t in (.2,.4,.6,.8)):
                        append(output,key_at(*wire.centroid.coords[0]),'wires',
                               [[*previous,7.6],[x,z,7.6],utility['lines']])
                previous = x,z
                break
            meters += utility['spacing']


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('pbf', type=Path)
    parser.add_argument('--write', action='store_true')
    args = parser.parse_args()
    surveys = read(Path(__file__).with_name('street-cross-section-survey.json'))['corridors']
    manifest = read(DATA/'city/manifest.json')
    size,step = manifest['tileSize'],manifest['step']

    def key_at(x, z):
        return f'{math.floor(x/size)}_{math.floor(z/size)}'

    envelopes = [LineString(site['ends']).buffer(86).envelope for site in surveys]
    ways,access = source_features(args.pbf,envelopes)
    shapes = json.loads(gzip.decompress((DATA/'transit-fleet.json.gz').read_bytes()))['shapes']
    transit = [(line,4.5) for _,points in shapes if len(points)>1 for line in [LineString(points)]
               if any(envelope.intersects(line) for envelope in envelopes)]
    west,east,north,south = read(DATA/'stari-grad.json')['bounds']
    protected = [box(west-165,north-165,east+165,south+165)]
    for catalog in ('zemun-frontages','town-frontages','corridor-frontages'):
        protected.extend(LineString(face['edge']).buffer(.5) for site in read(SRC/f'{catalog}.json') for face in site['faces'])
    for rows in read(SRC/'mapped-storefronts.json').values():
        protected.extend(LineString(decode([(x,z),(a,b)])).buffer(.5) for x,z,a,b,*_ in rows)
    for catalog in ('landmark-sites','skyline-sites'):
        protected.extend(Point(site['point']).buffer(28) for site in read(SRC/f'{catalog}.json'))
    assets = union_all(protected),*(read(SRC/f'{name}.json') for name in ('curb-lanes','corridor-barriers','corridor-streets'))

    output = {}
    for site,envelope in zip(surveys,envelopes):
        tiles = {key:read(DATA/f'city/{key}.json') for key in manifest['tiles'] if
                 box(*(v*size for v in tile_indices(key)), *((v+1)*size for v in tile_indices(key))).intersects(envelope)}
        path = corridor_path(site,tiles)
        ref = Point(*xy(*next(p['lonlat'] for p in site['photos'] if p['id']==site['reference'])))
        at = path.project(ref)
        a,b = (path.interpolate(at+d) for d in (-1,1))
        heading = math.degrees(math.atan2(b.x-a.x,a.y-b.y))
        if abs((heading-site['heading']+180)%360-180)>12:
            raise ValueError(f"Reversed or mismatched cross-section on {site['street']}")
        raw = tiles[key_at(*path.interpolate(at).coords[0])]
        width = min((LineString(decode(points)).distance(ref),width) for width,mode,name,layer,points,*_ in raw['roads']
                    if mode == layer == 0 and name == site['street'])[1]
        rows = defaultdict(dict)
        local_access = [(geom,r) for geom,r in access if envelope.intersects(geom)]
        fit_section(site,path,width,tiles,(ways,local_access,transit),rows,assets,key_at,size,step)
        if site.get('heightCaps'):
            fit_heights(site,path,width,tiles,ways,assets[0],rows)
        counts = defaultdict(int)
        for key,fields in rows.items():
            if key in output:
                raise ValueError(f"Cross-section surveys share tile {key}")
            output[key] = fields
            for field,values in fields.items():
                counts[field] += len(values)
        print(site['street'], round(path.length,1),'m',len(path.coords)-1,'segments',dict(counts),
              'wall m',round(sum(LineString(decode(points)).length for row in rows.values() for _,points,*_ in row.get('barriers',[])),1),
              'wire m',round(sum(math.dist(a[:2],b[:2]) for row in rows.values() for a,b,_ in row.get('wires',[])),1))
    if args.write:
        (SRC/'street-cross-sections.json').write_text(json.dumps(output,separators=(',',':'),sort_keys=True)+'\n')


if __name__ == '__main__':
    main()
