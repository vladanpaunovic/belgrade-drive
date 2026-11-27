# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "trimesh>=4.6", "pillow>=11", "shapely>=2"]
# ///
"""Bake the surveyed Ušće junction into independently loadable street blocks."""
import argparse
import base64
import json
import math
from collections import defaultdict
from functools import cache
from pathlib import Path

import numpy as np
import trimesh
from PIL import Image, ImageDraw, ImageFont
from shapely.geometry import LineString
from shapely.ops import polygonize

ROOT = Path(__file__).resolve().parents[1]
CITY = ROOT / 'public/data/city'
DATA = json.loads((ROOT / 'scripts/usce-survey.json').read_text())
blocks = defaultdict(lambda: {'pieces': [], 'signs': [], 'solids': []})


@cache
def height_grid(i, j):
    raw = json.loads((CITY / f'{i}_{j}.json').read_text())
    return np.frombuffer(base64.b64decode(raw['height']), dtype='<i2').reshape(33, 33)


def ground(x, z):
    i, j = math.floor(x / 1536), math.floor(z / 1536)
    u, v = (x % 1536) / 48, (z % 1536) / 48
    col, row = int(u), int(v)
    a, b, c, d = height_grid(i, j)[row:row+2, col:col+2].flatten().astype(float)
    u, v = u-col, v-row
    return .1 * (a+(b-a)*u+(c-a)*v if u+v <= 1 else d+(c-d)*(1-u)+(b-d)*(1-v))


def cell(point):
    return blocks[tuple(math.floor(c/128) for c in point)]


def paint(block, mesh, rgb):
    # glTF vertex colors are linear, while the palette is specified in sRGB.
    channels = trimesh.visual.color.hex_to_rgba(rgb)[:3] / 255
    linear = np.where(channels <= .04045, channels/12.92, ((channels+.055)/1.055)**2.4)
    mesh.visual.vertex_colors = [*np.rint(255*linear).astype(int), 255]
    block['pieces'].append(mesh)


def frame(feature):
    x, z = feature['point']
    dx, dz = feature['alignment']
    return lambda along, across, up: [x+dx*along+dz*across, ground(x,z)+up, z+dz*along-dx*across]


def box(block, point, along, across, y, length, width, height, color):
    mesh = trimesh.creation.box(extents=[length, height, width])
    mesh.vertices = [point(along+a, across+c, y+b) for a,b,c in mesh.vertices]
    mesh.invert()  # The street frame reverses the local Z axis.
    paint(block, mesh, color)


def panel(block, vertices, color):
    mesh = trimesh.Trimesh(vertices=vertices, faces=[[0,1,2],[2,3,0]], process=False)
    if mesh.face_normals[0][1] < 0:
        mesh.invert()
    paint(block, mesh, color)


def solid(block, point, along, across, length, width):
    corners = [point(along+a*length/2, across+c*width/2, 0) for a,c in [(-1,-1),(1,-1),(1,1),(-1,1)]]
    block['solids'].append([[round(x,2),round(z,2)] for x,_,z in corners])


def stripes():
    for f in DATA['crossings']:
        at, block = frame(f), cell(f['point'])
        count = max(2, round((f['width']-.5)/.94))
        for stripe in range(count):
            offset = (stripe+.5-count/2)*.94
            corners = [at(a,offset+b,0) for a,b in [(-1.55,-.24),(1.55,-.24),(1.55,.24),(-1.55,.24)]]
            panel(block, [[x,ground(x,z)+.204,z] for x,_,z in corners], '#ded9bf')
    for f in DATA['arrows']:
        block, at = cell(f['point']), frame(f)
        turns = f['turns']
        for lane, directions in enumerate(turns):
            center = (.5-(lane+.5)/len(turns))*f['width']
            def stripe(points):
                vertices = [at(a,center+c,0) for a,c in points]
                panel(block, [[x,ground(x,z)+.21,z] for x,_,z in vertices], '#dfdac6')
            stripe([(-2,-.12),(1,-.12),(1,.12),(-2,.12)])
            for turn in directions.split(';'):
                if turn == 'through':
                    stripe([(.55,-.48),(1.9,0),(.55,.48),(.7,0)])
                else:
                    side = 1 if turn == 'left' else -1
                    stripe([(-.55,0),(.27,side*.69),(.47,side*.55),(-.27,0)])
                    stripe([(-.07,side*.74),(.7,side*.94),(.58,side*.32),(.37,side*.56)])


def island():
    ring, = polygonize([LineString(line) for line in DATA['ring'].values()])
    # The map records carriageway centrelines. Derive the inside curb from lane width.
    curb = ring.buffer(-4.45, join_style='mitre')
    x,z = curb.centroid.coords[0]
    block = cell([x,z])
    points = list(curb.exterior.coords)
    def vertex(p, lift, fraction=1):
        px, pz = x+(p[0]-x)*fraction, z+(p[1]-z)*fraction
        return [px,ground(px,pz)+lift,pz]
    for a,b in zip(points,points[1:]):
        panel(block,[vertex(a,.12),vertex(b,.12),vertex(b,.34),vertex(a,.34)],'#a6a294')
        panel(block,[vertex(a,.34),vertex(b,.34),vertex(b,.34,.92),vertex(a,.34,.92)],'#c2b7a3')
        mesh = trimesh.Trimesh(vertices=[vertex(a,.34,.92),vertex(b,.34,.92),vertex([x,z],.48)],
                               faces=[[0,1,2]], process=False)
        if mesh.face_normals[0][1] < 0:
            mesh.invert()
        paint(block,mesh,'#768551')


def stops(font_path):
    font = ImageFont.truetype(font_path, 42)
    for f in DATA['stops']:
        dx,dz = f['alignment']
        foot_x,foot_z = f['centerline']
        offset = max(f['width']/2+1.8, math.dist(f['point'],f['centerline']))
        center = [foot_x+dz*offset,foot_z-dx*offset]
        at, block = frame({**f,'point':center}), cell(center)
        def part(*args):
            box(block,at,*args)
        part(0,0,.15,7.3,2.8,.23,'#b4afa2')
        part(0,0,2.74,5.3,2.1,.14,'#485355')
        part(0,-.99,2.69,5.3,.09,.18,'#b74339')
        for x in [-2.4,0,2.4]:
            part(x,.78,1.48,.08,.08,2.52,'#586669')
            solid(block,at,x,.78,.09,.09)
        for x in [-.95,.95]:
            part(x,.32,.47,.12,.40,.40,'#56605d')
        for z in [.1,.29,.48]:
            part(0,z,.73,2.65,.16,.08,'#98724e')
        part(0,.61,1.03,2.65,.075,.27,'#98724e')
        solid(block,at,0,.34,2.65,.59)
        if f['bin']:
            part(3,.36,.66,.46,.48,.83,'#4f5952')
            solid(block,at,3,.36,.46,.48)
        # Original sign layout with OSM stop name and platform reference.
        image = Image.new('RGB',(512,88),'#204968')
        draw = ImageDraw.Draw(image)
        draw.rectangle((426,0,512,88),fill='#f0e4c9')
        draw.text((12,43),f['name'],font=font,anchor='lm',fill='white',stroke_width=0)
        draw.text((468,43),f['ref'],font=ImageFont.truetype(font_path,30),anchor='mm',fill='#233a4b')
        verts = [at(a,-1.066,y) for a,y in [(-2.4,2.44),(2.4,2.44),(2.4,3.02),(-2.4,3.02)]]
        sign = trimesh.Trimesh(vertices=verts,faces=[[0,1,2],[2,3,0]],process=False)
        mat = trimesh.visual.material.PBRMaterial(baseColorTexture=image,doubleSided=True,metallicFactor=0,roughnessFactor=1)
        sign.visual = trimesh.visual.TextureVisuals(uv=[[0,0],[1,0],[1,1],[0,1]],material=mat)
        block['signs'].append(sign)


def signals():
    for f in DATA['signals']:
        at, block = frame(f), cell(f['point'])
        side = -f['width']/2-.55
        box(block,at,0,side,1.9,.1,.1,3.6,'#697272')
        solid(block,at,0,side,.12,.12)
        box(block,at,0,side,3.42,.28,.35,.92,'#252a2a')
        for i,color in enumerate(['#7d3731','#7c6338','#354c46']):
            box(block,at,-.148,side,3.68-i*.26,.035,.19,.19,color)


def skyline(font):
    # Original elevations over measured OSM footprints. The grid represents glazed bays.
    image = Image.new('RGB',(1024,512),'#33474e')
    draw = ImageDraw.Draw(image)
    for tower, floors in enumerate([25,22]):
        x0 = tower*256
        for floor in range(floors):
            y = round(floor*512/floors)
            for bay in range(18):
                x = round(bay*256/18)
                tint = round(12*math.sin(bay*.66+tower)+8*math.cos(floor*.45+bay*.34))
                sky = round(20*(1-floor/floors))
                rgb = (43+tint+sky,65+tint+sky+7*tower,72+tint+sky+8*tower)
                draw.rectangle((x0+x+1,y+1,x0+round((bay+1)*256/18)-1,round((floor+1)*512/floors)-2),fill=rgb)
            draw.line((x0,y+2,x0+255,y+2),fill='#82999e')
        draw.rectangle((x0,0,x0+255,6),fill='#49545c')
    for section in [2,3]:
        x = section*256
        draw.rectangle((x,0,x+255,511),fill='#a49993')
        for row in range(8):
            for bay in range(10):
                dx=x+bay*26
                col = ['#b0a39c','#ada39c','#aca098'][(row+bay)%3]
                draw.rectangle((dx,row*44,min(x+255,dx+24),row*44+40),fill=col)
        for bay in range(16):
            dx=x+bay*16
            draw.rectangle((dx,354,dx+13,508),fill='#365157')
            draw.line((dx,420,dx+13,420),fill='#8a9b9c',width=4)
        if section == 3:
            label = Image.new('RGB',(512,128),'#812e31')
            ImageDraw.Draw(label).text((256,64),'UŠĆE',anchor='mm',font=ImageFont.truetype(font,98),fill='#f3efeb')
            image.paste(label.resize((256,512),Image.Resampling.LANCZOS),(x,0))
    image.save(ROOT/'public/textures/landmarks/usce-fronts.webp',quality=90)


def bake(font):
    skyline(font)
    island()
    stripes()
    signals()
    stops(font)
    directory = CITY / 'usce'
    directory.mkdir(exist_ok=True)
    manifest = []
    for (i,j), block in sorted(blocks.items()):
        scene = trimesh.Scene()
        scene.add_geometry(trimesh.util.concatenate(block['pieces']),node_name='Street details')
        for sign in block['signs']:
            scene.add_geometry(sign)
        name = f'{i}_{j}'
        (directory/f'{name}.glb').write_bytes(scene.export(file_type='glb'))
        bounds = scene.bounds[:,[0,2]].flatten().round(1).tolist()
        manifest.append(dict(name=name,bounds=bounds,solids=block['solids']))
    (ROOT/'src/usce-blocks.json').write_text(json.dumps(manifest,separators=(',',':'))+'\n')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--font',default='DejaVuSans.ttf',help='TrueType font with Serbian Cyrillic support')
    bake(parser.parse_args().font)
