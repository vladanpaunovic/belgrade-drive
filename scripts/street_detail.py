"""Fit mapped street furniture to the game's road widths during the offline import."""
import math
from collections import Counter, defaultdict

from shapely import STRtree
from shapely.geometry import LineString, Point
from shapely.ops import polygonize, unary_union


def marked(tags):
    return (tags.get('highway') == 'crossing' or tags.get('crossing') in
            ('marked','traffic_signals','zebra','uncontrolled','pelican','toucan')) and not (
        tags.get('crossing') in ('unmarked','informal','no') or tags.get('crossing:markings') in ('no','surface'))


def stop_fields(tags,name):
    return [tags.get('shelter'),name(tags),tags.get('ref') or '',tags.get('bench'),tags.get('bin')]


def clear_curb(x,z,dx,dz,shelter,margin,road,roads,nearby):
    same_level = [(roads[k][0],roads[k][1]/2+margin)
                  for k in nearby if bool(roads[k][2])==bool(road[2])]
    ends = (-2.3,0,2.3) if shelter else (0,)
    for back in (0,2,4,6,9,12,16,20):
        for side in (0,.75,1.5):
            px,pz = x-dx*back-dz*side,z-dz*back+dx*side
            probes = [Point(px+dx*u,pz+dz*u) for u in ends]
            if all(line.distance(q)>=clearance for line,clearance in same_level for q in probes):
                return px,pz
    return None


class StreetDetail:
    def __init__(self, pilot, core, size):
        self.skip = {kind:{item['id'] for item in pilot[group]} for kind,group in (
            ('crossing','crossings'),('signal','signals'),('stop','stops'),('turn','arrows'))}
        self.pilot_stop_points = [item['point'] for item in pilot['stops']]
        self.pilot_ring = set(map(int,pilot['ring']))
        self.core = core['bounds']
        self.core_crossings = {tuple(round(c) for c in p) for p in core['crossings']}
        self.size = size
        self.points = []
        self.connected = {}
        self.platform_ways = []
        self.shelters = []
        self.turns = []
        self.rings = []
        self.tile_roads = defaultdict(list)

    def node(self, ident, tags, x, z, name):
        highway = tags.get('highway')
        amenity = tags.get('amenity')
        if amenity=='shelter' and tags.get('shelter_type')=='public_transport':
            self.shelters.append(Point(x,z))
        kinds = []
        if marked(tags):
            kinds.append('crossing')
        if highway == 'traffic_signals' or tags.get('crossing') == 'traffic_signals':
            kinds.append('signal')
        if highway == 'bus_stop' or (tags.get('public_transport') == 'platform' and tags.get('bus') == 'yes'):
            kinds.append('stop')
        if highway == 'street_lamp':
            kinds.append('lamp')
        if amenity in ('bench','waste_basket'):
            kinds.append('bench' if amenity == 'bench' else 'bin')
        west,east,north,south = self.core
        for kind in kinds:
            if ident in self.skip.get(kind,()): continue
            if west<=x<=east and north<=z<=south:
                if kind in ('lamp','bench','bin'): continue  # Already dressed by the central map.
                if kind == 'crossing' and any((round(x)+i,round(z)+j) in self.core_crossings
                        for i in range(-2,3) for j in range(-2,3)): continue
            if kind in ('signal','crossing'): self.connected[x,z]=None
            extra = stop_fields(tags,name) if kind=='stop' else []
            if kind=='crossing' and tags.get('crossing:markings') in ('lines','dashes','ladder'):
                extra=[tags.get('crossing:markings')]
            self.points.append((kind,x,z,extra,tags.get('traffic_signals:direction')=='backward'))

    def platform_way(self, tags, coords, name):
        line=LineString(coords)
        if tags.get('shelter_type')=='public_transport':
            self.shelters.append(line.centroid)
            return
        bus_platform = tags.get('bus') == 'yes' or (tags.get('highway') == 'platform' and tags.get('bus') != 'no')
        if bus_platform and not tags.get('railway') and tags.get('location') != 'underground':
            self.platform_ways.append((line,stop_fields(tags,name)))

    def way(self, ident, tags, line, width, level, tile_keys):
        if tags.get('layer','0') not in ('0','') and not level: return
        road = (line,width,level)
        for key in tile_keys: self.tile_roads[key].append(road)
        for coord in line.coords:
            if coord in self.connected and (not self.connected[coord] or self.connected[coord][1]<width):
                self.connected[coord]=road
        if tags.get('junction') == 'roundabout' and ident not in self.pilot_ring:
            self.rings.append((line,width))
        if ident in self.skip['turn'] or line.length < 12: return
        oneway = tags.get('oneway') in ('yes','1','true','-1') or tags.get('junction')=='roundabout'
        for backward in (False,True):
            direction = 'backward' if backward else 'forward'
            turns = tags.get('turn:lanes:'+direction)
            if oneway:
                if backward: continue
                turns = tags.get('turn:lanes') or (tags.get('turn:lanes:backward') if tags.get('oneway')=='-1' else turns)
            if not turns: continue
            lanes = turns.split('|')
            if len(lanes)>8 or not any(token in turns for token in ('through','left','right')): continue
            # Right-hand traffic. Directional lanes on a two-way road occupy its right half.
            dist = min(14,line.length*.4)
            at = dist if backward else line.length-dist
            p,dx,dz = self.frame(line,at)
            if backward: dx,dz = -dx,-dz
            span = width if oneway else width/2
            offset = 0 if oneway else width/4
            self.turns.append(('turn',p.x-dz*offset,p.y+dx*offset,dx,dz,
                               [round(span,1),turns],self.grade(road,at)))

    @staticmethod
    def frame(line,at):
        p = line.interpolate(at)
        a,b = line.interpolate(max(0,at-1)),line.interpolate(min(line.length,at+1))
        length = math.hypot(b.x-a.x,b.y-a.y) or 1
        return p,(b.x-a.x)/length,(b.y-a.y)/length

    @staticmethod
    def grade(road,at):
        line,_,level = road
        return round(level[0]+(level[1]-level[0])*at/line.length,2) if level else None

    def finish(self, tiles, playable):
        size = self.size
        counts = Counter()
        def place(kind,x,z,dx,dz,args,y=None):
            x,z=round(x,1),round(z,1)
            tile=tiles.get((math.floor(x/size),math.floor(z/size)))
            if tile is None or not playable.covers(Point(x,z)): return
            row = [kind,x,z,round(math.degrees(math.atan2(dz,dx))),*args]
            tile.setdefault('street',[]).append(row if y is None else [*row,{'y':y}])
            counts[kind]+=1
        for turn in self.turns: place(*turn)

        # Some platforms are mapped as both a platform way and a stop node.
        stop_nodes = [Point(x,z) for kind,x,z,_,_ in self.points if kind=='stop']
        stop_nodes.extend(Point(*r) for r in self.pilot_stop_points)
        node_index = STRtree(stop_nodes)
        for line,args in self.platform_ways:
            if not len(node_index.query(line,predicate='dwithin',distance=6)):
                p=line.interpolate(.5,normalized=True)
                self.points.append(('stop',p.x,p.y,args,False))
        shelter_index=STRtree(self.shelters)
        furniture={k:STRtree([Point(x,z) for kind,x,z,_,_ in self.points if kind==k]) for k in ('bench','bin')}
        by_cell = defaultdict(list)
        for feature in self.points:
            by_cell[math.floor(feature[1]/size),math.floor(feature[2]/size)].append(feature)
        for (i,j),features in by_cell.items():
            if (i,j) not in tiles: continue
            # Include adjacent roads so that stops and crossings at tile seams fit the same carriageway.
            roads = list({id(r):r for a in range(i-1,i+2) for b in range(j-1,j+2)
                          for r in self.tile_roads[a,b]}.values())
            tree = STRtree([r[0] for r in roads])
            for kind,x,z,args,backward in features:
                p = Point(x,z)
                if not playable.covers(p): continue
                if kind=='stop':
                    roof,label,ref,bench,bin_tag=args
                    covered=roof=='yes' or (roof is None and len(shelter_index.query(p,predicate='dwithin',distance=7))>0)
                    seat=(bench=='yes' or (covered and bench!='no')) and not len(furniture['bench'].query(p,predicate='dwithin',distance=4))
                    bin_at_stop=bin_tag=='yes' and not len(furniture['bin'].query(p,predicate='dwithin',distance=4))
                    args=[int(covered),label,ref]
                    flags=int(seat)+2*int(bin_at_stop)
                    if flags!=int(covered): args.append(flags)
                road=self.connected.get((x,z)) if kind in ('signal','crossing') else None
                if road is None:
                    idx=tree.nearest(p)
                    road=roads[idx] if idx is not None else None
                dx,dz,y = 1,0,None
                if road:
                    line,width,_ = road
                    at = line.project(p)
                    foot,dx,dz = self.frame(line,at)
                    gap = foot.distance(p)
                    if kind in ('crossing','signal') and gap>width/2+2: continue
                    if kind=='stop' and gap>38: continue
                    side = -dz*(x-foot.x)+dx*(z-foot.y)
                    if kind in ('signal','stop'):
                        # Centerline signal nodes specify the controlled approach, not the pole footing.
                        if (abs(side)>.8 and side<0) or (abs(side)<=.8 and backward):
                            dx,dz = -dx,-dz
                        offset = max(abs(side),width/2+(1.8 if kind=='stop' and args[0] else .65))
                        x,z = foot.x-dz*offset,foot.y+dx*offset
                        # At junctions the first lateral offset can land inside the cross street.
                        # Walk back along the approach to the first clear section of curb.
                        shelter=kind=='stop' and args[0]
                        margin=1.2 if shelter else .30
                        nearby=tree.query(Point(x,z),predicate='dwithin',distance=40)
                        position = clear_curb(x,z,dx,dz,shelter,margin,road,roads,nearby)
                        if not position: continue
                        x,z=position
                    if kind=='crossing':
                        x,z,args = foot.x,foot.y,[round(width,1),*args]
                    if gap<width/2+4: y = self.grade(road,at)
                elif kind in ('crossing','signal','stop'): continue
                place(kind,x,z,dx,dz,args,y)
        if self.rings:
            tree = STRtree([r[0] for r in self.rings])
            for ring in polygonize(unary_union([r[0] for r in self.rings])):
                if not 50<ring.area<25000: continue
                widths=[self.rings[k][1] for k in tree.query(ring.boundary,predicate='intersects')]
                curb=ring.buffer(-max(widths)/2-.15)
                if curb.geom_type!='Polygon' or curb.area<8: continue
                p=curb.representative_point()
                nearby_roads=self.tile_roads[math.floor(p.x/size),math.floor(p.y/size)]
                if any(road.intersects(curb) for road,_,_ in nearby_roads): continue
                outline=[[round(a,1),round(b,1)] for a,b in list(curb.simplify(.35).exterior.coords)[:-1]]
                place('island',p.x,p.y,1,0,[outline])
        return dict(sorted(counts.items()))
