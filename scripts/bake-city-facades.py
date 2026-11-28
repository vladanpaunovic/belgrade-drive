# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow>=11"]
# ///
"""Bake original window, entrance and cladding patterns for the streamed city."""
from pathlib import Path
from random import Random

from PIL import Image, ImageDraw, ImageFilter, ImageOps


SIZE = 256
PAD = 8
ROW = 160
ROOT = Path(__file__).resolve().parents[1]
PLASTER = ImageOps.autocontrast(Image.open(ROOT/'public/textures/stucco.jpg').convert('L').resize((640,640)))
MODERN = Image.open(ROOT/'public/textures/modern-facades.jpg')
HERITAGE = Image.open(ROOT/'public/textures/heritage-facades.jpg')
# Reuse individual bays from the bundled art at one storey per sample.
BAYS = {
    (1,0): (HERITAGE,(373,115,455,241)),
    (1,1): (HERITAGE,(506,386,592,475)),
    (1,2): (HERITAGE,(588,567,682,696)),
    (1,3): (HERITAGE,(485,565,559,699)),
    (1,4): (HERITAGE,(357,564,483,698)),
    (2,0): (MODERN,(445,88,604,173)),
    (2,1): (MODERN,(462,373,589,528)),
    (2,4): (MODERN,(359,256,541,351)),
    (3,0): (MODERN,(8,361,103,468)),
    (3,1): (MODERN,(102,88,258,177)),
    (3,2): (MODERN,(8,567,105,694)),
    (3,3): (MODERN,(225,568,343,698)),
    (4,0): (MODERN,(804,89,973,174)),
    (4,1): (MODERN,(710,171,812,252)),
    (4,2): (MODERN,(703,254,817,359)),
    (4,3): (MODERN,(849,250,985,359)),
    (4,4): (MODERN,(545,254,691,355)),
}
# House, historic plaster, interwar, concrete slab, brick infill, office, service, blind wall.
MATERIALS = [(212,203,184), (217,205,182), (205,204,191), (186,182,170),
             (196,151,128), (119,145,154), (180,177,163), (199,193,178)]


def tone(rgb, factor):
    return tuple(max(0,min(255,round(value*factor))) for value in rgb)


def draw_facade(family, row):
    random = Random(377 + family*73 + row*317)
    base = MATERIALS[family]
    image = Image.new('RGB',(SIZE,SIZE),base)
    d = ImageDraw.Draw(image)
    light = tone(base,1.15)
    dark = tone(base,.66)
    stone = tone(base,.91)

    def rect(l,t,r,b,fill):
        d.rectangle((l,t,r,b),fill=fill)

    def joint(y, height=7):
        rect(0,y,255,y+height,tone(base,.75))
        rect(0,y,255,y+2,light)

    def opening(l,t,r,b,*,arch=False,door=False,shutter=False):
        frame = random.choice([(179,176,163),(133,131,116),(149,134,113),(199,190,172)])
        shape = d.rounded_rectangle if arch else d.rectangle
        radius = {'radius':(r-l)//5,'corners':(True,True,False,False)} if arch else {}
        shape((l-6,t-5,r+8,b+6),fill=dark,**radius)
        shape((l-3,t-3,r+3,b+2),fill=tone(light,.91),**radius)
        shape((l,t,r,b),fill=(49,59,63),**radius)
        for x in range(l+5,r-4,4):
            rect(x,t+8,x+3,b-4,random.choice([(75,90,96),(71,83,89),(77,91,97),(74,87,95)]))
        d.polygon([(l+6,t+8),(r-6,t+8),(r-6,t+18),(l+6,t+(b-t)//2)],fill=(101,117,123))
        if door:
            rect(l+5,t+(b-t)//2,r-5,b-3,(96,83,68))
            rect(r-17,t+(b-t)//2+12,r-10,t+(b-t)//2+15,(171,161,138))
        elif shutter:
            blind = random.choice([(156,151,124),(126,132,119),(177,171,155)])
            bottom = random.choice([t+14,t+(b-t)//2,b-1])
            rect(l+3,t+5,r-3,bottom,blind)
            for y in range(t+8,bottom,6):
                rect(l+3,y,r-3,y,tone(blind,.83))
        x = (l+r)//2
        rect(x-2,t+5,x+2,b-1,frame)
        if not door:
            rect(l+4,t+30,r-4,t+33,frame)
            rect(l-10,b+2,r+10,b+7,light)
            rect(l-9,b+7,r+9,b+10,dark)

    if family == 4:
        for y in range(14,256,15):
            d.line((0,y,255,y),fill=tone(base,.90))
            for x in range(((y//15)%2)*19,256,38):
                d.line((x,y-14,x,y),fill=tone(base,.91))
    elif family == 3:
        joint(11,15)
        joint(238,15)
        rect(12,0,15,255,stone)
        rect(242,0,245,255,dark)
    elif family in (1,2):
        joint(13 if family == 1 else 6,9)
        if family == 1:
            rect(0,20,15,229,stone)
            rect(5,20,8,231,light)
        if family == 2 and row != 3:
            rect(43,21,52,224,stone)
            rect(195,21,205,224,stone)
    elif family == 6:
        for x in range(4,256,13):
            rect(x,0,x+1,255,tone(base,.89))
        joint(15,9)
        joint(241,12)

    if row >= 2 and family not in (5,6):
        rect(0,226,255,255,dark)
        joint(221)
    if family == 5:
        rect(0,21,255,217,(76,99,111))
        for x in range(4,256,62):
            w = random.choice([.9,1,1.07,1.15])
            rect(x+2,24,x+59,212,tone((93,118,130),w))
            if random.random() > .45:
                rect(x+2,89,x+59,208,tone((119,136,140),w))
                for y in range(94,212,8):
                    rect(x+2,y,x+59,y,tone((102,119,122),w))
            rect(x,12,x+3,227,(149,158,154))
        joint(216,30)
        if row == 3:
            opening(67,45,189,255,door=True)
    elif family == 6:
        if row == 3:
            rect(30,60,226,255,(77,81,76))
            rect(37,65,219,255,(122,124,116))
            for y in range(71,255,9):
                rect(37,y,219,y+2,(104,107,100))
        else:
            opening(39,62,217,118)
    elif family == 7:
        if row == 1:
            rect(182,67,212,83,stone)
            for y in range(69,84,3):
                rect(185,y,209,y,(111,108,96))
    elif row >= 4 and family != 7:
        band = [(104,117,104),(137,95,68),(107,111,121),(148,118,77)][family%4]
        rect(8,51,248,77,band)
        rect(8,76,248,80,tone(band,.68))
        opening(21,90,154,225)
        opening(172,90,237,255,door=True)
        if row == 5:
            rect(19,92,156,227,(131,127,111))
            for y in range(94,223,7):
                rect(21,y,154,y+1,(103,103,91))
        else:
            for x,y in [(42,183),(57,160),(108,188),(127,177)]:
                rect(x,y,x+10,218,(118,115,97))
            rect(175,116,230,140,(137,134,115))
    elif row == 3:
        opening(32,64,112,178,shutter=True)
        opening(152,55,223,255,arch=family==1,door=True)
    elif family == 3:
        if row == 1:
            rect(25,30,231,218,(102,100,89))
            rect(35,38,221,211,(131,127,112))
            opening(52,54,202,183,shutter=True)
            rect(27,167,228,212,(151,146,129))
            for x in range(35,226,12):
                rect(x,173,x+2,209,(111,112,102))
            rect(25,165,231,170,(96,101,93))
        else:
            opening(36,58,218,179,shutter=True)
            if row == 0:
                rect(187,181,222,206,(172,172,160))
                for y in range(184,203,4):
                    rect(192,y,217,y,(124,126,118))
    elif family == 2:
        opening(58,47,194,185,shutter=row == 1)
        joint(199,10)
    elif family == 1:
        for x in (47,145):
            opening(x,50,x+64,186,arch=row == 0,shutter=row == 1)
        joint(208,9)
    else:
        opening(57,59,198,182,shutter=row != 0)
        if family == 4 and row == 1:
            joint(187,14)

    # Multi-scale grime and surface grain are baked into the same color map.
    mottling = Image.new('L',(16,16))
    mottling.putdata([random.randrange(256) for _ in range(16*16)])
    mottling = mottling.resize(image.size,Image.Resampling.BICUBIC).filter(ImageFilter.GaussianBlur(3))
    offset_x,offset_y = random.randrange(384),random.randrange(384)
    grains = PLASTER.crop((offset_x,offset_y,offset_x+SIZE,offset_y+SIZE))
    pixels = list(image.getdata())
    image.putdata([tone(rgb,.86 + .17*n/255 + .09*g/255 + random.uniform(-.023,.023))
                   for rgb,n,g in zip(pixels,mottling.getdata(),grains.getdata())])

    return image


def facade(family, row):
    if (family,row) in BAYS:
        source, bounds = BAYS[family,row]
        image = source.crop(tuple(round(value*source.height/700) for value in bounds))
    else:
        image = draw_facade(family,row)
    # Repeat the edge pixels into the gutter so sampled mips stay inside the tile.
    inner = image.resize((SIZE-2*PAD,ROW-2*PAD),Image.Resampling.LANCZOS)
    image = Image.new('RGB',(SIZE,ROW))
    for y in range(ROW):
        source = min(inner.height-1,max(0,y-PAD))
        for x in range(SIZE):
            image.putpixel((x,y),inner.getpixel((min(inner.width-1,max(0,x-PAD)),source)))
    return image


atlas = Image.new('RGB',(SIZE*8,1024))
for family in range(8):
    for row in range(6):
        atlas.paste(facade(family,row),(family*SIZE,row*ROW))
atlas.save(ROOT/'public/textures/city-facades.webp',quality=86,method=6)
