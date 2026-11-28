"""Fit sparse, inferred stalls to the paved OSM parking polygons already in the tiles."""

import math
from collections import Counter, defaultdict
from zlib import crc32

from shapely import Point, Polygon, STRtree, box, prepare
from shapely.geometry import LineString


def shape(rings):
    outer,*holes = [[(x/2,z/2) for x,z in ring] for ring in rings]
    return Polygon(outer, holes)


def fit_parking(tiles, size, protected):
    counts = Counter()
    parking, obstacles, approaches, roads = [], [], [], []
    owners = [key for key,tile in tiles.items() if any(k == 0 for k,_ in tile.get('realm',{}).get('surfaces',[]))]
    nearby = {(i+di,j+dj) for i,j in owners for di in (-1,0,1) for dj in (-1,0,1)}
    road_rays = defaultdict(set)
    for i,j in sorted(nearby & tiles.keys()):
        tile = tiles[i,j]
        realm = tile.get('realm',{})
        realm.pop('parking', None)
        for kind,rings in realm.get('surfaces',[]):
            if kind == 0:
                parking.append(((i,j), shape(rings)))
            elif kind in {1,2,3,4,5}:
                obstacles.append(shape(rings))
        obstacles.extend(shape([row[2]]).buffer(3) for row in tile['buildings'])
        obstacles.extend(shape(rings) for rings in (*tile['water'], *tile['parks']))
        obstacles.extend(Point(x,z).buffer(.9) for x,z,*_ in (*tile['trees'], *tile.get('treeRows',[]), *realm.get('planting',[])))
        for kind,points in realm.get('barriers',[]):
            obstacles.append(LineString([(x/2,z/2) for x,z in points]).buffer(.77))
        for kind,x,z,*_ in tile.get('street',[]):
            if kind in {'crossing','stop','lamp','signal','bench','bin'}:
                obstacles.append(Point(x,z).buffer(4.5 if kind in {'crossing','stop'} else 1))
        for width,mode,name,layer,points,heights,*_ in tile['roads']:
            line = LineString([(x/2,z/2) for x,z in points])
            # Includes the renderer's maximum 2.15 m sidewalk and a quantization margin.
            roads.append((line, width/2 + (2.45 if mode == 0 else .7)))
            if mode == 0 and layer == 0 and not heights:
                if name:
                    approaches.append(line)
                for a,b in zip(points,points[1:]):
                    a,b = tuple(a),tuple(b)
                    angle = math.atan2(b[0]-a[0],b[1]-a[1])
                    road_rays[a].add(round(angle*8/math.pi)%16)
                    road_rays[b].add((round(angle*8/math.pi)+8)%16)

    obstacles.extend(Point(x/2,z/2).buffer(8) for (x,z),rays in road_rays.items() if len(rays) >= 3)
    obstacles = STRtree(obstacles)
    approaches = STRtree(approaches)
    road_index = STRtree([line for line,_ in roads])
    reserved = defaultdict(list)

    for (i,j),area in parking:
        if not area.is_valid or area.area < 31 or protected.intersects(area):
            continue
        if not len(approaches.query(area, predicate='dwithin', distance=48)):
            continue
        inset = area.intersection(box(i*size+.4,j*size+.4,(i+1)*size-.4,(j+1)*size-.4)).buffer(-.25)
        prepare(inset)
        prepare(area)
        near_roads = [roads[k] for k in road_index.query(area, predicate='dwithin', distance=25)]
        edges = sorted(zip(area.exterior.coords, list(area.exterior.coords)[1:]),
                       key=lambda edge: -math.dist(*edge))
        best = []
        for a,b in edges[:8]:
            length = math.dist(a,b)
            if length < 7:
                break
            dx,dz = ((b[0]-a[0])/length, (b[1]-a[1])/length)
            side = 1 if area.exterior.is_ccw else -1
            nx,nz = -dz*side,dx*side
            # Keep the layout attached to a real perimeter edge, not a clipping seam.
            if (a[0] == b[0] and a[0] % size == 0) or (a[1] == b[1] and a[1] % size == 0):
                continue
            for across,depth,angle,aisle,mark in [
                (2.6,5.2,math.atan2(-nx,-nz),5.7,1),
                (6.2,2.5,math.atan2(dx,dz),3.1,2),
            ]:
                row = []
                slots = min(16, int((length-3)/across))
                for k in range(slots):
                    along = length/2 + (k-(slots-1)/2)*across
                    inset_distance = depth/2+.58
                    x = round((a[0]+dx*along+nx*inset_distance)*4)
                    z = round((a[1]+dz*along+nz*inset_distance)*4)
                    heading = round(math.degrees(angle)) % 360
                    t = math.radians(heading)
                    sx,sz = math.cos(t),-math.sin(t)
                    fx,fz = math.sin(t),math.cos(t)
                    half_width,half_length = (across/2,depth/2) if mark == 1 else (depth/2,across/2)
                    # Test the actual quantized stall (including its painted side stripe).
                    stall = Polygon([(x/4+sx*u+fx*v,z/4+sz*u+fz*v) for u,v in (
                        (-half_width,-half_length),(half_width,-half_length),
                        (half_width,half_length),(-half_width,half_length))])
                    access = Point(x/4+nx*(inset_distance+aisle*.8),z/4+nz*(inset_distance+aisle*.8))
                    if not inset.covers(stall) or not area.covers(access):
                        continue
                    if len(obstacles.query(stall, predicate='intersects')) or any(
                        stall.distance(line) < width for line,width in near_roads
                    ):
                        continue
                    if any(stall.intersection(other).area > .35 for other in reserved[i,j]):
                        continue
                    row.append((x,z,heading,mark,stall,k))
                # Mark only genuine rows. Skips from openings break a row into separate runs.
                if len(row) > len(best):
                    best = row
                if len(best) >= 12:
                    break
            if len(best) >= 12:
                break
        if not best:
            continue
        seed = crc32(area.wkb)
        if len(best) == 1 and seed % 3 == 0:
            continue
        order = sorted(range(len(best)), key=lambda n: crc32(f'{seed}/{n}'.encode()))
        occupied = set(order[:max(1,round(len(best)*.43))])
        slots = {k for *_,k in best}
        rows = tiles[i,j].setdefault('realm',{}).setdefault('parking',[])
        for n,(x,z,heading,mark,stall,k) in enumerate(best):
            variant = crc32(f'{x}/{z}'.encode()) % 24 if n in occupied else -1
            paint = mark if (k-1 in slots or k+1 in slots) and seed % 7 else 0
            if variant < 0 and not paint:
                continue
            rows.append([x,z,heading,variant,paint])
            reserved[i,j].append(stall)
            counts['cars'] += variant >= 0
            counts['paintedStalls'] += paint != 0
        counts['dressedAreas'] += 1
    return dict(counts)
