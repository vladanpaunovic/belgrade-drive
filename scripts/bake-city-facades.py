# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow==13.0.0"]
# ///
"""Bake original window, entrance and cladding patterns for the streamed city."""
from pathlib import Path
from random import Random

from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps


SIZE = 256
PAD = 8
ROW = 128
ROOT = Path(__file__).resolve().parents[1]
PLASTER = ImageOps.autocontrast(Image.open(ROOT/'public/textures/stucco.jpg').convert('L').resize((640,640)))
MODERN = Image.open(ROOT/'public/textures/modern-facades.webp')
# Reuse individual bays from the bundled art at one storey per sample.
BAYS = {
    (2,0): (MODERN,(445,88,604,173)),
    (2,1): (MODERN,(462,373,589,528)),
    (3,0): (MODERN,(8,361,103,468)),
    (3,1): (MODERN,(102,88,258,177)),
    (3,2): (MODERN,(8,567,105,694)),
    (3,3): (MODERN,(225,568,343,698)),
    (4,0): (MODERN,(804,89,973,174)),
    (4,1): (MODERN,(710,171,812,252)),
    (4,2): (MODERN,(703,254,817,359)),
    (4,3): (MODERN,(849,250,985,359)),
}
# House, historic plaster, interwar, concrete slab, brick infill, office, service, blind wall.
MATERIALS = [(212,203,184), (217,205,182), (205,204,191), (186,182,170),
             (196,151,128), (119,145,154), (180,177,163), (199,193,178)]


def tone(rgb, factor):
    return tuple(max(0,min(255,round(value*factor))) for value in rgb)


def draw_facade(family, row):
    random = Random(377 + family*73 + row*317)
    base = MATERIALS[family]
    if family <= 1:
        base = tone(base, 1.08)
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
        frame = random.choice([(220,219,205),(165,158,144),(177,151,129),(208,193,173)])
        shape = d.rounded_rectangle if arch else d.rectangle
        radius = {'radius':(r-l)//5,'corners':(True,True,False,False)} if arch else {}
        shape((l-9,t-8,r+10,b+7),fill=stone,**radius)
        shape((l-7,t-8,r+5,b+4),fill=light,**radius)
        shape((l-2,t-2,r+3,b+3),fill=(64,60,52),**radius)
        shape((l,t,r,b),fill=(46,54,55),**radius)
        for x in range(l+5,r-4,4):
            rect(x,t+8,x+3,b-4,random.choice([(75,90,96),(71,83,89),(77,91,97),(74,87,95)]))
        d.polygon([(l+6,t+8),(r-6,t+8),(r-6,t+18),(l+6,t+(b-t)//2)],fill=(101,117,123))
        if door:
            timber = random.choice([(115,79,58),(88,103,90),(122,104,83)])
            rect(l+5,t+10,r-5,b-4,timber)
            rect(l+10,t+18,r-10,t+58,(65,79,82))
            for y0,y1 in [(t+70,t+103),(t+111,b-13)]:
                if y0 >= y1:
                    continue
                rect(l+11,y0,r-11,y1,tone(timber,.69))
                rect(l+13,y0+3,r-13,y1-3,tone(timber,.91))
            rect(r-19,t+(b-t)//2+9,r-10,t+(b-t)//2+13,(184,171,139))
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
            rect(l-11,b+3,r+11,b+9,light)
            rect(l-9,b+9,r+11,b+15,dark)

    def shopfront():
        colors = [(63,91,81),(112,68,48),(72,82,97),(111,99,73)]
        paint = colors[(family+row)%len(colors)]
        rect(5,45,250,246,tone(paint,.7))
        rect(9,55,246,243,paint)
        rect(14,51,242,89,tone(paint,1.32))
        rect(14,86,242,92,tone(paint,.68))
        labels = [('PEKARA','RADNJA'),('OPTIKA','KAFE'),('MARKET','SERVIS')]
        text = labels[family%3][row-4]
        d.text((128,70),text,fill=(245,224,179),font=SIGN_FONT,anchor='mm',stroke_width=1)
        rect(15,99,163,217,(42,57,57))
        rect(176,99,241,250,tone(paint,.60))
        rect(183,105,234,219,(62,76,75))
        d.polygon([(20,104),(154,104),(20,158)],fill=(104,124,126))
        if row == 4:
            for y in (175,195,211):
                rect(20,y,156,y+3,(126,105,77))
                for x in range(24,150,16):
                    rect(x,y-10,x+9,y,random.choice([(157,127,86),(120,127,104),(183,149,107)]))
            rect(191,139,223,156,(171,155,116))
        else:
            rect(20,110,157,213,(144,137,119))
            for y in range(112,213,8):
                rect(20,y,157,y+2,(94,99,93))
        for x in (15,85,160,175,238):
            rect(x,94,x+4,238,tone(paint,1.55))
        rect(18,156,158,160,paint)
        rect(177,222,238,246,paint)
        rect(187,188,198,191,(183,174,149))
        rect(5,249,251,255,stone)

    def low_rise():
        historic = family == 1
        alternate = row in (1,6,7)
        ground = row >= 2
        if historic:
            joint(5,12)
            rect(3,17,16,224,stone)
            rect(6,17,10,218,light)
        if ground:
            rect(0,214,255,255,tone(base,.70))
            for y in (220,240):
                rect(0,y,255,y+1,tone(base,.54))
                for x in range(10 if y==220 else 49,256,54):
                    rect(x,y,x+1,y+19,tone(base,.56))
            rect(0,213,255,216,light)
        if row in (3,7):
            opening(35,71,106,151,shutter=alternate)
            opening(161,53,222,251,arch=historic and not alternate,door=True)
            rect(227,103,243,121,tone(base,.75))
            rect(229,107,240,117,(199,195,175))
        elif historic:
            for x in (43,150):
                opening(x,51 if ground else 38,x+62,173,arch=not alternate,shutter=alternate)
        elif alternate:
            opening(35,59,101,171,shutter=True)
            opening(151,59,217,171)
        else:
            opening(53,54,203,176)
            for x in (33,207):
                rect(x,56,x+15,179,(109,112,99) if not ground else (129,121,104))
                for y in range(60,179,7):
                    rect(x+2,y,x+13,y+1,(88,91,80))
        if not ground and alternate:
            rect(41,186,216,195,stone)
            rect(45,195,211,208,dark)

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
    if 4 <= row <= 5 and family not in (5,6,7):
        shopfront()
    elif family <= 1:
        low_rise()
    elif family == 5:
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
    pixels = image.get_flattened_data()
    image.putdata([tone(rgb,.86 + .17*n/255 + .09*g/255 + random.uniform(-.023,.023))
                   for rgb,n,g in zip(pixels,mottling.get_flattened_data(),grains.get_flattened_data())])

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


SIGN_FONT = ImageFont.load_default(size=22)
atlas = Image.new('RGB',(SIZE*8,ROW*8))
for family in range(8):
    for row in range(8 if family < 2 else 6):
        atlas.paste(facade(family,row),(family*SIZE,row*ROW))
atlas.save(ROOT/'public/textures/city-facades.webp',quality=91,method=6)
