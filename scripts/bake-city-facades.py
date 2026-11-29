# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow==13.0.0"]
# ///
"""Bake original window, entrance and cladding patterns for the streamed city."""
from math import cos, sin, tau
from pathlib import Path
from random import Random

from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont, ImageOps


SIZE = 256
PAD = 8
ROW = 128
ROOT = Path(__file__).resolve().parents[1]
PLASTER = ImageOps.autocontrast(Image.open(ROOT/'public/textures/stucco.jpg').convert('L').resize((640,640)))
HERITAGE = Image.open(ROOT/'public/textures/heritage-facades.webp').convert('RGB')
MODERN = Image.open(ROOT/'public/textures/modern-facades.webp').convert('RGB')
# House, historic plaster, interwar, concrete slab, brick infill, office, service, blind wall.
MATERIALS = [(212,203,184), (217,205,182), (205,204,191), (215,212,198),
             (196,151,128), (119,145,154), (180,177,163), (199,193,178)]


def tone(rgb, factor):
    return tuple(max(0,min(255,round(value*factor))) for value in rgb)


def architectural_crop(source, box, size):
    # Coordinates are on a 640-pixel-wide contact sheet. Sample from the original artwork.
    ratio = source.width / 640
    crop = source.crop(tuple(round(v * ratio) for v in box)).resize(size, Image.Resampling.LANCZOS)
    return ImageEnhance.Color(crop).enhance(.68)

# Course and jambs stay inside each crop so adjoining bays read as one elevation.
# Bands, open loggia, ground panel, entry, two shop bays, framed bay and altered loggia.
SLAB_COURSES = [(427,270,567,337), (54,52,163,111), (83,339,130,426), (131,339,212,426),
                (1,155,88,220), (90,155,211,220), (83,220,130,274), (54,105,163,164)]
BRICK_COURSES = [(481,42,588,100), (473,96,639,157), (427,155,492,218), (496,155,574,218)]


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
        frame = random.choice([(240,233,215),(172,173,149),(181,143,112),(239,234,226)])
        shape = d.rounded_rectangle if arch else d.rectangle
        radius = {'radius':(r-l)//5,'corners':(True,True,False,False)} if arch else {}
        shape((l-9,t-8,r+10,b+7),fill=stone,**radius)
        shape((l-7,t-8,r+5,b+4),fill=light,**radius)
        shape((l-2,t-2,r+3,b+3),fill=(64,60,52),**radius)
        shape((l,t,r,b),fill=(46,54,55),**radius)
        for x in range(l+5,r-4,4):
            rect(x,t+8,x+3,b-4,random.choice([(100,118,122),(96,109,113),(105,117,125),(118,123,121)]))
        d.polygon([(l+6,t+8),(r-6,t+8),(r-6,t+22),(l+6,t+(b-t)//2)],fill=(137,155,164))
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
            blind = random.choice([(194,185,151),(156,165,142),(196,188,168)])
            bottom = random.choice([t+(b-t)//3,t+(b-t)*2//3,b-1])
            rect(l+3,t+5,r-3,bottom,blind)
            for y in range(t+8,bottom,6):
                rect(l+3,y,r-3,y,tone(blind,.83))
        x = (l+r)//2
        rect(x-2,t+5,x+2,b-1,frame)
        if not door:
            rect(l+4,t+30,r-4,t+33,frame)
            if b-t > 100 and random.random() < .48:
                curtains = random.choice([(198,188,162),(202,191,178),(167,160,141)])
                rect(l+9,t+37,l+16,b-7,curtains)
                rect(r-18,t+37,r-9,b-7,tone(curtains,.88))
            rect(l-11,b+3,r+11,b+9,light)
            rect(l-9,b+9,r+11,b+15,dark)

    def display():
        paint = [(74,79,73),(101,78,61),(75,82,87),(102,94,79)][family % 4]
        rect(13,89,243,225,tone(paint,.64))
        if row == 4:
            for i, x in enumerate((21,94,167)):
                rect(x,99,x+67,215,tone((65,80,85),1+i*.09))
                rect(x+3,100,x+63,146+i*11,(102,119,121))
                rect(x+3,189,x+62,211,(93,90,81))
            rect(20,158,235,161,tone(paint,1.23))
        else:
            rect(21,100,235,219,(140,136,122))
            for y in range(105,219,8):
                rect(21,y,235,y+2,(99,101,94))
        rect(13,221,243,225,stone)

    def low_rise():
        historic = family == 1
        alternate = row in (1,6,7)
        ground = row >= 2
        if historic:
            joint(5,12)
            rect(3,17,16,224,stone)
            rect(6,17,10,218,light)
        if ground:
            rect(0,214,255,255,tone(base,.73 if alternate else .67))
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
            opening(61,49,192,177,shutter=True)
            for x in (34,194):
                paint = (105,130,103) if row % 2 else (148,106,78)
                rect(x,47,x+26,175,paint)
                for y in range(54,174,8):
                    rect(x+3,y,x+23,y+2,tone(paint,.68))
        else:
            opening(22,59,98,169)
            opening(153,59,229,169)
        if not ground and alternate:
            rect(41,186,216,195,stone)
            rect(45,195,211,208,dark)

    if family == 4:
        for y in range(14,256,15):
            d.line((0,y,255,y),fill=tone(base,.90))
            for x in range(((y//15)%2)*19,256,38):
                d.line((x,y-14,x,y),fill=tone(base,.91))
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
        display()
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
    if family == 7 and 1 <= row <= 7:
        image = mapped_shop(row)
    elif family == 3:
        image = architectural_crop(MODERN, SLAB_COURSES[row], (SIZE,SIZE))
    elif family in (1, 2) and row in (0, 1, 2, 6):
        if family == 1:
            upper = [(0,19,81,86), (222,225,302,282)]
            lower = [(0,84,81,148), (222,283,302,348)]
        else:
            upper = [(217,17,304,86), (428,16,522,86)]
            lower = [(219,145,303,216), (428,147,521,216)]
        source = (lower if row >= 2 else upper)[int(row in (1,6))]
        image = architectural_crop(HERITAGE, source, (SIZE,SIZE))
    elif family == 4 and row < len(BRICK_COURSES):
        image = architectural_crop(MODERN, BRICK_COURSES[row], (SIZE,SIZE))
    else:
        image = draw_facade(family,row)
        if family == 1 and row in (3,7):
            source = (587,234,632,291) if row == 3 else (556,227,598,291)
            image.paste(architectural_crop(HERITAGE, source, (62,196)), (160,55))
    return padded(image, SIZE, ROW)


def padded(image, width, height):
    # Repeat the edge pixels into the gutter so sampled mips stay inside the tile.
    inner = image.resize((width-2*PAD,height-2*PAD),Image.Resampling.LANCZOS)
    image = Image.new('RGB',(width,height))
    for y in range(height):
        source = min(inner.height-1,max(0,y-PAD))
        for x in range(width):
            image.putpixel((x,y),inner.getpixel((min(inner.width-1,max(0,x-PAD)),source)))
    return image


def house_swatch(art):
    """Original artwork based on the plaster, brick and openings in the credited surveys."""
    rng = Random(985 + art)
    if art < 2:
        image = Image.new('RGB', (SIZE,SIZE))
        if art == 0:
            grain = PLASTER.crop((16,28,144,156))
            tile = Image.new('L', (SIZE,SIZE))
            for x, y, flip_x, flip_y in [(0,0,False,False),(128,0,True,False),
                                          (0,128,False,True),(128,128,True,True)]:
                keep = ImageOps.mirror(grain) if flip_x else grain
                tile.paste(ImageOps.flip(keep) if flip_y else keep,(x,y))
            image.putdata([tone((215,209,195),.79 + .32*g/255 +
                .065*sin(tau*(i%SIZE)/SIZE)*cos(tau*(i//SIZE)/SIZE))
                for i,g in enumerate(tile.get_flattened_data())])
        else:
            d = ImageDraw.Draw(image)
            for row in range(16):
                y = row*16
                for col in range(12):
                    x = col*SIZE//12 + (row%2)*10
                    next_x = (col+1)*SIZE//12 + (row%2)*10
                    clay = tone((187,139,105),rng.uniform(.95,1.07))
                    for shift in (0,-SIZE):
                        d.rectangle((x+shift,y,next_x-1+shift,y+15), fill=(176,155,128))
                        d.rectangle((x+1+shift,y+1,next_x-2+shift,y+13),fill=clay)
                        d.line((x+2+shift,y+2,next_x-2+shift,y+2),fill=tone(clay,1.13))
            image.putdata([tone(rgb,rng.uniform(.96,1.04)) for rgb in image.get_flattened_data()])
        return padded(image,128,128)

    surrounds = {
        2:(172,158,137), 3:(199,195,183), 4:(163,158,143),
        5:(145,125,102), 6:(108,98,84), 7:(143,132,116),
    }
    image = Image.new('RGB',(SIZE,SIZE),surrounds[art])
    d = ImageDraw.Draw(image)

    def rect(l,t,r,b,color):
        d.rectangle((l,t,r,b),fill=color)

    def glazing(l,t,r,b,panes,frame,blind=0):
        rect(l-5,t-6,r+5,b+5,(58,55,47))
        rect(l,t,r,b,frame)
        for i in range(panes):
            x = l + round(i*(r-l)/panes)+7
            end = l + round((i+1)*(r-l)/panes)-7
            glass = rng.choice([(58,72,75),(66,76,80),(86,94,91),(73,85,91)])
            rect(x,t+9,end,b-7,glass)
            d.polygon([(x,t+9),(end,t+9),(end,t+18),(x,t+(b-t)//2)],fill=tone(glass,1.35))
            if blind and i != panes-1:
                rect(x,t+9,end,t+blind,(178,175,161))
                for y in range(t+15,t+blind,8):
                    rect(x,y,end,y+1,(151,150,140))

    if art <= 4:
        frame = (220,219,202) if art == 3 else (168,150,118) if art == 2 else (212,206,186)
        rect(0,0,255,13,tone(surrounds[art],.78))
        # Retain the recessed frames, reflections and curtains of the existing atlas
        # inside differently proportioned openings. The wall around them is fitted separately.
        left, right = (49,206) if art == 2 else (16,239)
        glazing(left,18,right,228,2 if art == 2 else 1,frame)
        window = {2:(16,14,47,35),3:(303,9,339,34),4:(242,258,266,300)}[art]
        image.paste(architectural_crop(MODERN,window,(right-left-11,194)),(left+6,24))
        if art == 2:
            for x in (4,210):
                rect(x,12,x+40,230,(65,71,60))
                rect(x+3,16,x+37,225,(103,119,95))
                for y in range(24,220,10):
                    rect(x+5,y,x+35,y+2,(70,85,65))
        elif art == 3:
            rect(19,19,235,43,(179,175,156))
            for y in (23,29,35,41):
                rect(20,y,234,y,(119,119,105))
        rect(4,233,251,248,(204,196,176))
        rect(4,249,251,255,(114,108,96))
    elif art == 5:
        rect(16,9,239,249,(86,72,58))
        rect(32,18,223,249,(120,85,64))
        glazing(55,35,201,105,1,(159,133,106))
        for y in (124,183):
            rect(57,y,198,y+48,(92,64,49))
            rect(63,y+5,192,y+43,(126,92,68))
        rect(183,151,210,155,(191,175,145))
        rect(7,246,247,255,(159,152,133))
    else:
        rect(9,10,246,247,(60,54,48))
        rect(26,29,231,242,(95,83,69))
        d.polygon([(9,10),(247,10),(221,38),(32,51)],fill=(43,41,37))
        if art == 6:
            glazing(107,39,216,246,1,(179,166,145),102)
            rect(115,159,207,247,(128,114,97))
            rect(120,167,136,171,(193,181,152))
            rect(30,84,77,157,(73,70,61))
            rect(7,244,246,255,(145,137,117))
        else:
            image.paste(architectural_crop(MODERN,(64,105,148,158),(235,225)),(11,19))
    image.putdata([tone(rgb,rng.uniform(.965,1.035)) for rgb in image.get_flattened_data()])
    return padded(image,128,128)


def mapped_shop(kind):
    # A mapped use can get category lettering. An inferred entrance has a blank lintel.
    letter, paint, goods = [
        ('PEKARA', (107,59,37), (196,151,88)),
        ('MARKET', (66,92,67), (171,132,83)),
        ('', (50,57,67), (168,111,100)),
        ('', (77,83,89), (126,135,127)),
        ('KAFE', (93,51,45), (159,122,90)),
        ('APOTEKA', (43,99,76), (176,185,158)),
        ('', (76,83,81), (144,142,124)),
    ][kind-1]
    rng = Random(2107+kind)
    image = Image.new('RGB', (SIZE,SIZE), (198,183,161))
    d = ImageDraw.Draw(image)
    d.rectangle((0,225,255,255),fill=(112,107,98))
    d.rectangle((9,43,247,248),fill=tone(paint,.51))
    d.rectangle((13,48,242,86),fill=paint)
    d.line((13,48,242,48),fill=tone(paint,1.4),width=3)
    if letter:
        d.text((128,66),letter,fill=(242,231,202),font=SIGN_FONT,anchor='mm')
    d.rectangle((17,96,161,218),fill=(40,53,54))
    d.rectangle((171,94,239,251),fill=tone(paint,.75))
    d.rectangle((182,103,229,210),fill=(55,71,74))
    if kind in (1,2,4,6):
        for y in (151,182,211):
            for x in range(26,150,14):
                d.rectangle((x,y-rng.randrange(9,23),x+rng.randrange(6,11),y),fill=tone(goods,rng.uniform(.62,1.18)))
            d.line((21,y+2,156,y+2),fill=(130,112,92),width=3)
    elif kind == 3:
        for x in (46,100,131):
            d.rounded_rectangle((x-9,138,x+8,196),radius=5,fill=tone(goods,rng.uniform(.8,1.3)))
    elif kind == 5:
        d.ellipse((36,176,139,189),fill=(155,124,94))
        d.line((87,187,87,217),fill=(109,85,67),width=7)
        for x in (42,121):
            d.line((x,170,x,216),fill=(134,104,78),width=7)
    d.polygon([(21,101),(157,101),(157,110),(21,166)],fill=(107,125,129))
    d.polygon([(185,106),(227,106),(185,143)],fill=(114,135,136))
    for x in (16,86,158,175,233):
        d.line((x,96,x,219 if x<170 else 250),fill=tone(paint,1.52),width=4)
    d.rectangle((181,217,228,244),outline=tone(paint,1.15),width=2)
    d.line((211,191,224,191),fill=(203,183,142),width=3)
    d.rectangle((12,218,165,241),fill=tone(paint,.91))
    return image


SIGN_FONT = ImageFont.load_default(size=22)
atlas = Image.new('RGB',(SIZE*8,ROW*8))
for family in range(8):
    for row in range(8 if family in (0,1,2,3,4,7) else 6):
        atlas.paste(facade(family,row),(family*SIZE,row*ROW))
# The bottom two rows of the office and service columns were unused by the renderer.
for art in range(8):
    atlas.paste(house_swatch(art),(SIZE*5+art%4*128,ROW*6+art//4*128))
atlas.save(ROOT/'public/textures/city-facades.webp',quality=91,method=6)
