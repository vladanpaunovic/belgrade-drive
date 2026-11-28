"""Mapped building finishes and conservative bare-ground estimates beneath large roofs."""
import math
from functools import lru_cache

import numpy as np
from PIL import ImageColor
from shapely import STRtree
from shapely.geometry import Point, Polygon, box

# Approximate physical finishes for material names and broad OSM colour names.
FINISH = {'concrete':'#b4b1a7','brick':'#ab7964','bricks':'#ab7964','glass':'#a5bfca',
          'wood':'#a78768','steel':'#9ca5aa','metal':'#a4a9a6','tin':'#abaeab',
          'stone':'#b7af9d','sandstone':'#c8b99b','roof_tiles':'#a26e58','tiles':'#a26e58'}
COLOUR = {'red':'#ad6051','black':'#414444','blue':'#63839a','green':'#698063','white':'#ebe9e0'}

# Scenery-only building use and roof form, packed into one optional byte.
USES = {kind:code for code, kinds in enumerate((
    (), ('house','detached','semidetached_house','terrace','bungalow','farm'),
    ('apartments','residential','dormitory'),
    ('retail','commercial','supermarket','hotel'), ('industrial','warehouse','hangar','barn','farm_auxiliary'),
    ('office',), ('garage','garages','shed','roof','service','kiosk','greenhouse'),
)) for kind in kinds}
ROOF_FORMS = {'gabled':1, 'hipped':2, 'half-hipped':2, 'pyramidal':3, 'flat':4, 'shed':5}


def building_form(tags, area):
    use = USES.get(tags.get('building'),0)
    if tags.get('building:material') == 'glass' and use not in {2,4,6}:
        use = 5
    elif use == 1 and area < 24:
        use = 6
    shape = ROOF_FORMS.get(tags.get('roof:shape'),0)
    return use | (shape << 3) | (64 if shape and tags.get('height') else 0)

@lru_cache(maxsize=256)
def finish(colour, material):
    value = (colour or '').strip().lower().replace('_','')
    try:
        rgb = ImageColor.getrgb(COLOUR.get(value,value))
        if len(rgb)==3: return '#%02x%02x%02x' % rgb
    except ValueError:
        pass
    return FINISH.get(material)


def roof_ground(tiles, roads, terrain, core, pilot, step):
    lines = [r[0] for r in {id(r):r for bucket in roads.values() for r in bucket if not r[2]}.values()]
    road_index = STRtree(lines)
    west,east,north,south = core
    protected = box(west,north,east,south).buffer(step).union(pilot.buffer(step))
    grades = {}
    corrected = 0
    for tile in tiles.values():
        for meters,style,ring,*_ in tile['buildings']:
            if meters<8 or style>=4: continue
            xs,zs = zip(*ring)
            if min(max(xs)-min(xs),max(zs)-min(zs))<2*step: continue
            roof = Polygon([(x/2,z/2) for x,z in ring])
            if roof.area<1600 or not roof.is_valid or protected.intersects(roof): continue
            x0,z0,x1,z1 = roof.bounds
            samples = [(x,z) for x in range(math.ceil(x0/step),math.floor(x1/step)+1)
                       for z in range(math.ceil(z0/step),math.floor(z1/step)+1) if roof.contains(Point(x*step,z*step))]
            if not samples: continue
            cx,cz=roof.centroid.coords[0]
            nearby=set()
            for n in range(8):
                a=n*math.pi/4
                probe=Point(cx+math.cos(a)*((x1-x0)/2+32),cz+math.sin(a)*((z1-z0)/2+32))
                line=lines[road_index.nearest(probe)]
                p=line.interpolate(line.project(probe))
                if 14<=roof.distance(p)<=100:
                    nearby.add((round(p.x,1),round(p.y,1)))
            if len(nearby)<4: continue
            points=np.array(sorted(nearby))
            dx,dz=points[:,0]-cx,points[:,1]-cz
            bearings=np.sort(np.arctan2(dz,dx))
            if np.diff(np.r_[bearings,bearings[0]+2*math.pi]).max()>=math.pi: continue
            h=terrain.sample(points[:,0],points[:,1])
            plane=np.column_stack([dx,dz,np.ones_like(dx)])
            fit=np.linalg.lstsq(plane,h,rcond=None)[0]
            if np.hypot(*fit[:2])>.12 or np.max(np.abs(plane@fit-h))>1.8: continue
            coords=np.array(samples)*step
            original=terrain.sample(coords[:,0],coords[:,1])
            targets=(coords-np.array([cx,cz]))@fit[:2]+fit[2]
            changed=False
            for key,old,new in zip(samples,original,targets):
                if 3.5<old-new<=meters+2:
                    grades[key]=min(grades.get(key,new),new)
                    changed=True
            corrected+=changed
    return grades,corrected
