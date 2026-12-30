"""Original Sea Breeze wraps and machine graphics. No packaged fonts or stock labels."""
from functools import lru_cache
from math import sin, cos, tau
from os import environ
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

FONTS = Path(environ.get('COMMUTE_FONTS','C:/Windows/Fonts'))
WHITE, CREAM, INK = '#F8F4E8', '#F6E9BC', '#153749'
RED, TEAL, BLUE = '#C7433B', '#118B8A', '#3076A3'
# Heading, short roman label, ground, secondary, ink, spot, cap, physical sample.
GOODS = (
    ('海風','SODA','#207CA7','#115172',WHITE,'#8FE6D9','F0EFE9','pet'),
    ('清流','WATER','#E4F3F2','#75B9CB','#165F7B','#B7E6E8','438EBD','tall'),
    ('檸檬','LEMON','#F9D449','#EDAB2F','#33593E','#6AA137','629752','pet'),
    ('麦茶','BARLEY','#A5462B','#773B29',WHITE,'#F4BD57','E9B553','tall'),
    ('白桃','PEACH','#F8CCB7','#EE979E','#9F425B','#E86C7E','FFF0DD','pet'),
    ('青庭','ION','#176DB8','#173E81',WHITE,'#83EFE7','FBF5EE','sport'),
    ('海風','SODA','#E44937','#B42927',WHITE,'#FBB865','E9C5A3','can'),
    ('みかん','JUICE','#F49B31','#DE571B',WHITE,'#FFDC44','4F9743','pet'),
    ('珈琲','BLACK','#22232A','#362829','#F7DD9D','#B09358','D7AE62','mini'),
    ('カフェ','LATTE','#F2D9A0','#B87941','#583121','#FFE6A9','ECB362','can'),
    ('珈琲','ROAST','#963631','#60211E','#FFF0CD','#E4AC5F','D8A669','mini'),
    ('ココア','CACAO','#71412A','#48231D',WHITE,'#DC9A4E','DEB15E','can'),
    ('緑茶','SENCHA','#598343','#2E6230',WHITE,'#B6CD77','DFE6AD','tall'),
    ('焙茶','ROAST TEA','#E5BC80','#AE6432','#4A3226','#E59A48','9B5439','pet'),
    ('うめ','PLUM','#AD3855','#8D2743',WHITE,'#F5929D','DEE1C5','can'),
    ('紅茶','MILK TEA','#F4EBD0','#DDA569','#76352C','#A84237','804131','pet'),
)

@lru_cache(maxsize=64)
def face(pt,latin):
    fname = 'NotoSans-Bold.ttf' if latin else 'NotoSansSC-VF.ttf'
    f = ImageFont.truetype(str(FONTS/fname),pt)
    if not latin:
        f.set_variation_by_axes([725])
    return f


def heading(d,x,y,text,pt,c,latin=False,span=None):
    font = face(pt,latin)
    l,t,r,b = d.textbbox((0,0),text,font=font)
    if span and r-l>span:
        font = face(int(pt*span/(r-l)),latin)
        l,t,r,b = d.textbbox((0,0),text,font=font)
    d.text((round(x-(l+r)/2),round(y-(t+b)/2)),text,font=font,fill=c)


def circle(d,x,y,r,c,width=0):
    b = x-r,y-r,x+r,y+r
    if width:
        d.ellipse(b,outline=c,width=width)
    else:
        d.ellipse(b,fill=c)


def wave(d,w,h,level,amplitude,turns,phase,c):
    edge = [(x,level+amplitude*sin(x/w*turns*tau+phase)) for x in range(0,w+2,2)]
    d.polygon([*edge,(w,h),(0,h)],c)


def leaf(d,x,y,angle,r,colour):
    def knot(u,v):
        return x+r*(u*cos(angle)-v*sin(angle)),y+r*(u*sin(angle)+v*cos(angle))
    d.polygon([knot(i/10,sign*.26*sin(i/10*tau*.5)) for sign,seq in
               ((1,range(11)),(-1,range(9,0,-1))) for i in seq],colour)


def wrap(index):
    jp,en,paper,low,ink,spot,_,style = GOODS[index]
    w,h = 1000,488
    im = Image.new('RGB',(w,h),paper)
    d = ImageDraw.Draw(im)
    wave(d,w,h,342,27,2,.9,low)
    wave(d,w,h,366,26,2,1.02,spot)
    wave(d,w,h,374,24,2,1.06,low)
    d.rectangle((0,6,w,11),spot)
    d.rectangle((0,h-13,w,h-5),spot)
    # A narrow seam at the back, product data on one shoulder, recycling
    # pictogram and barcode on the other. Only the front quarter faces out.
    d.rectangle((67,61,231,364),fill=CREAM)
    heading(d,151,99,'海風飲料',32,INK)
    for j in range(6):
        y = 141+j*29
        d.rectangle((80,y,219,y+3),INK)
        d.rectangle((83,y+9,117+int(j*13%29),y+13),INK)
        d.rectangle((154,y+9,207,y+14),INK)
    heading(d,151,332,('190 ml' if style=='mini' else '350 ml' if style=='can' else '500 ml'),26,INK,True)
    d.rectangle((758,191,948,322),fill=WHITE)
    for j in range(33):
        x = 770+5*j
        d.rectangle((x,201,x+(j*13%4),312),INK)
    circle(d,847,117,46,ink,5)
    heading(d,847,118,'缶' if style in ('mini','can') else 'PET',32,ink,style not in ('mini','can'))
    if index in (8,9,10,11):
        d.polygon([(305,0),(693,0),(641,311),(500,387),(361,311)],low)
        d.polygon([(332,22),(667,22),(621,296),(500,357),(384,296)],spot)
        d.polygon([(340,27),(659,27),(613,290),(500,349),(392,290)],paper)
        for j in range(3):
            a = 464+j*36
            d.ellipse((a-16,79,a+16,128),fill=ink)
            d.arc((a-19,75,a+2,134),279,435,paper,3)
        heading(d,500,189,jp,88,ink,span=203)
        heading(d,500,263,en,42,ink,True,191)
        heading(d,500,419,'ROAST  •  06',27,CREAM,True)
    elif index in (2,4,7,14):
        x,y = 534,299
        if index in (2,7):
            circle(d,x,y,79,WHITE)
            circle(d,x,y,71,'#EFC231' if index==2 else '#F48028')
            for j in range(8):
                t = tau*(j+.36)/8
                d.line([(x,y),(x+73*cos(t),y+73*sin(t))],WHITE,6)
            circle(d,x,y,10,WHITE)
        else:
            circle(d,x-19,y,63,spot)
            circle(d,x+21,y,59,spot)
            d.arc((x-33,y-55,x+43,y+39),116,230,paper,6)
        leaf(d,x-13,y-59,-.71,86,'#418051')
        leaf(d,x-13,y-59,-2.88,79,'#427749')
        heading(d,500,88,en,43,ink,True,198)
        heading(d,500,158,jp,88,ink,span=219)
        heading(d,500,427,'UMIKAZE',31,WHITE,True)
    elif index in (3,12,13,15):
        for k in range(5):
            x = 307+78*k
            y = 68+k%3*58
            leaf(d,x,y,(-.83 if k%2 else 2.269),89,spot)
        d.rounded_rectangle((429,30,571,339),radius=63,fill=paper,outline=ink,width=5)
        for j,ch in enumerate(jp):
            heading(d,500,132+107*j,ch,100,ink)
        heading(d,500,423,en,37,WHITE,True,204)
    elif index==5:
        for j in range(5):
            x = 246+64*j
            d.polygon([(x,309),(x+177,39),(x+239,39),(x+112,309)],low)
        d.polygon([(329,216),(655,142),(612,256),(374,273)],spot)
        heading(d,500,101,jp,60,ink)
        heading(d,500,218,en,90,INK,True)
        heading(d,500,312,'SPORTS',42,ink,True)
        heading(d,500,418,'UMIKAZE',36,WHITE,True)
    else:
        for j in range(16):
            circle(d,259+((j*379)%462),74+((j*131)%279),6+((j*23)%22),spot,3)
        circle(d,500,196,139,paper)
        circle(d,500,196,139,ink,6)
        d.arc((394,122,606,272),211,328,ink,6)
        heading(d,500,187,jp,85,ink)
        heading(d,500,263,en,43,ink,True,187)
        heading(d,500,424,'UMIKAZE',37,WHITE,True)
    return im

def palette(cool):
    return (WHITE,INK,TEAL,'#79CACC') if cool else ('#C73E35',WHITE,CREAM,'#F8BE66')


def rear(cool):
    """Lighthouse and breaking waves fill the large blank reverse visible over the net."""
    bg,ink,accent,sun = palette(cool)
    w,h = 1256,1384
    im = Image.new('RGB',(w,h),bg)
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((27,27,w-28,h-28),38,outline=accent,width=6)
    d.rounded_rectangle((38,38,w-39,h-39),32,outline=accent,width=2)
    heading(d,628,148,'U M I K A Z E',86,ink,True)
    heading(d,628,337,'海風サイダー',169,ink)
    heading(d,628,526,'S P A R K L I N G     S O D A',54,accent,True)
    for dx in (-1,1):
        d.line((628+dx*440,518,628+dx*541,518),ink,width=5)
        circle(d,628+dx*412,518,8,ink)
    circle(d,869,897,203,sun)
    for j in range(6):
        x,y = 164+j*105,814-(j%4)*46
        d.line(((x-39,y-17),(x-16,y-13),(x,y),(x+22,y-18),(x+51,y-20)),
               ink,width=7 if j%3 else 4,joint='curve')
    # Pale beacon on the breakwater, with alternating bands and a tiny weathervane.
    d.polygon([(0,1104),(318,1077),(578,1098),(810,994),(953,989),(1256,911),(1256,1384),(0,1384)],INK)
    d.polygon([(759,1028),(793,813),(865,813),(905,1022)],WHITE)
    for j in range(2):
        y = 846+j*81
        d.polygon([(788-14*j,y),(873+14*j,y),(879+14*j,y+38),(781-14*j,y+38)],RED)
    d.rectangle((781,796,880,817),INK)
    d.rectangle((796,746,865,796),INK)
    d.rectangle((804,752,852,791),CREAM)
    d.polygon([(783,746),(828,713),(876,746)],INK)
    d.line((828,702,828,715),INK,5)
    d.rectangle((826,702,862,709),INK)
    d.polygon([(933,959),(972,919),(1020,963)],INK)
    d.rectangle((940,957,1010,999),WHITE)
    d.rectangle((969,971,987,999),TEAL)
    for j,(level,c) in enumerate(((1041,WHITE),(1054,'#68BCBA'),(1123,WHITE),(1136,TEAL),(1216,WHITE),(1229,INK))):
        wave(d,w,h,level,42 if j<2 else 51,1.31,.46+.81*(j//2),c)
    for j in range(26):
        x,y = 60+j*79%(w-105),1134+(j*73)%103
        circle(d,x,y,4+j%9,WHITE,3)
    heading(d,w/2,h-63,'海   風    飲   料',42,WHITE)
    return im


def narrow(cool):
    bg,ink,accent,sun = palette(cool)
    w,h = 744,1384
    im = Image.new('RGB',(w,h),bg)
    d = ImageDraw.Draw(im)
    for k in range(19):
        circle(d,65+k*311%630,99+k*379%1115,11+k*29%55,sun,5)
    circle(d,520,1037,179,sun)
    d.rounded_rectangle((222,54,522,1111),121,fill=bg)
    for j,ch in enumerate('海風サイダー'):
        y=166+166*j
        if ch=='ー':
            d.rounded_rectangle((364,y-69,378,y+67),6,fill=ink)
        else:
            heading(d,w/2,y,ch,158,ink)
    for j,c in enumerate((WHITE,'#6ACAC8',TEAL,INK)):
        wave(d,w,h,1150+j*43,44,1.14,.85+j*.57,c)
    heading(d,372,h-63,'UMIKAZE   SODA',54,WHITE,True)
    return im


def banner(cool):
    bg,ink,accent,sun = palette(cool)
    im = Image.new('RGB',(1256,336),bg)
    d = ImageDraw.Draw(im)
    # Curved soda crest on the left, aligned with the pickup door.
    circle(d,168,165,139,accent)
    circle(d,168,165,131,bg)
    circle(d,168,165,120,ink)
    circle(d,168,165,112,bg)
    for j in range(3):
        d.line([(89+i,161+j*21+13*sin(i/28)) for i in range(159)],ink,width=9)
    circle(d,167,111,26,sun)
    circle(d,221,87,10,accent)
    heading(d,771,114,'海風サイダー',132,ink)
    heading(d,769,251,'U M I K A Z E   S O D A',51,ink,True)
    return im


def notice(size,bg,rows,edge=None):
    w,h=size
    im=Image.new('RGB',(w-24,h-24),bg)
    d=ImageDraw.Draw(im)
    if edge:
        d.rounded_rectangle((5,5,w-30,h-30),17,outline=edge,width=7)
    for y,pt,c,text,latin in rows:
        heading(d,w/2-12,(h-24)*y,text,pt,c,latin,w-54)
    return im


# All graphics have twelve pixels of their own pigment beyond the UV island.
# This isolates the smaller prints across the first four mip levels.
REGIONS = {}
N = 4096


def artwork():
    atlas=Image.new('RGB',(N,N),WHITE)
    def place(name,x,y,im):
        w,h=im.size
        assert x+w+24<=N and y+h+24<=N,name
        frame=(x+12,y+12,w,h)
        REGIONS[name]=frame
        atlas.paste(Image.fromarray(np.pad(np.asarray(im),((12,12),(12,12),(0,0)),'edge')),(x,y))
    for i in range(len(GOODS)):
        place(i,1024*(i%4),512*(i//4),wrap(i))
    for cool in (0,1):
        place('side'+str(cool),2560+768*cool,2048,narrow(cool))
        place('back'+str(cool),1280*cool,2048,rear(cool))
        place('brand'+str(cool),1280*cool,3456,banner(cool))
    for j,(name,c,label) in enumerate((('hot','#CA5234','あたたかい'),('cold',BLUE,'つめたい'))):
        im = Image.new('RGB',(488,156),c)
        d = ImageDraw.Draw(im)
        heading(d,134,78,label,48,WHITE,span=242)
        d.line((265,26,265,129),WHITE,5)
        heading(d,376,75,'¥100',82,WHITE,True,189)
        place(name,2560+512*j,3456,im)
    place('coin',3584,3456,notice((512,180),INK,[(.5,60,WHITE,'10  50  100  500',True)]))
    place('pulse',2560,3636,notice((512,180),'#162D36',[(.5,103,'#FFD977','100',True)]))
    place('cash',3072,3636,notice((512,180),WHITE,[(.5,68,INK,'1000 円札',False)]))
    place('change',3584,3636,notice((512,180),WHITE,[(.5,71,INK,'おつり',False)]))
    place('take',0,3816,notice((896,280),INK,[(.338,84,WHITE,'取 出 口',False),(.756,41,'#82C6C6','PUSH   /   PICK UP',True)]))
    place('contact',896,3816,notice((384,280),TEAL,[(.361,64,WHITE,'IC',True),(.731,43,WHITE,'タッチ',False)],WHITE))
    place('caution',1280,3816,notice((512,280),'#EEEFE4',[
        (.196,49,RED,'注 意',False),(.504,35,INK,'通風口をふさがない',False),(.793,34,INK,'機械にのぼらない',False)],RED))
    place('spec',1792,3816,notice((512,280),WHITE,[
        (.191,41,INK,'UMIKAZE   /   UM-27',True),(.488,36,INK,'100 V  50 / 60 Hz',True),
        (.777,35,INK,'海 風 飲 料',False)],INK))
    place('guide',2304,3816,notice((768,280),WHITE,[
        (.269,61,TEAL,'空き缶・ペットボトル',False),(.705,43,INK,'リサイクルにご協力ください',False)],TEAL))
    for j,code in enumerate(('A-01','A-02','T-01')):
        place(code,3072+336*j,3816,notice((336,280),INK,[
            (.24,34,'#81CCC2','UMIKAZE',True),(.617,88,WHITE,code,True)]))
    return np.asarray(atlas)


def coord(key,u,v):
    x,y,w,h=REGIONS[key]
    return ((x+.5+(w-1)*u)/N,(y+.5+(h-1)*v)/N)
