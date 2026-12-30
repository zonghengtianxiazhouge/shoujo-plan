"""Plants for the original sixteen indoor blue ceramic pots only."""
from random import Random

from craft import *


GLAZES = (0x436D77,0x6D9184,0x487588,0x3F6D6C,0x5C858D)
LEAVES = ((0x437348,0x587940,0x74883E,0x457757,0x526935),
          (0x376551,0x346552,0x658649,0x6B8F66,0x537F5C),
          (0x48714E,0x60723D,0x7D8D52,0x5A8353,0x497046))


def vessel(q,r,h,k):
    col = GLAZES[k%5]
    # Saucers, a tapered foot, rolled lip and recessed soil.
    profile = [(0,.676),(.021,.878),(.058,.973),(.11,.997),(.12,.949),
               (.101,.791),(.088,.692),(.137,.648),(.206,.679),(.721,.93),
               (.843,.937),(.867,.983),(.927,.991),(.968,.932),(.97,.864),
               (.932,.81),(.744,.817)]
    lathe(q,[(y*h,v*r) for y,v in profile],col,'clay',20,True)
    for y,w in ((.031,.924),(.809,.942)):
        lathe(q,[(y*h,r*w),((y+.028)*h,r*(w+.005))],PAPER,'clay',20)
    column(q,0,.809*h,0,.814*r,.037*h,0x49392A,'slate',20)
    for j in range(5):
        a = j*2.39+.318
        oval(q,.611*r*cos(a),.848*h,.611*r*sin(a),.067*r,.024*h,.046*r,
             0x9A7655,'stone',7,4)


def limb(m,start,direction,length,rise,droop,width,c):
    """The leaf is curved along and across the stem. Its UV follows the midrib."""
    fwd = (cos(direction),0,sin(direction))
    side = cross(fwd,Y)
    grid = []
    for j in range(9):
        t = j/8
        reach = t*length
        y = t*rise-droop*t*t
        w = (.079+.921*sin(pi*t)**.647)*width*(1.183-.317*t)
        tip = add(start,add(mul(fwd,reach),mul(Y,y)))
        row = []
        for s in (-1,0,1):
            pt = add(tip,add(mul(side,s*w),mul(Y,-abs(s)*w*.321+s*t*w*.237)))
            row.append((pt,.731+t*.327+(s==0)*.057))
        grid.append(row)
    uv = {pt:(.5+.477*(i-1),j/8) for j,row in enumerate(grid) for i,(pt,_) in enumerate(row)}
    # frame.patch computes the normals from the actual curled surface.
    m.patch(grid,c,'foliage',uv.__getitem__)
    return grid


def plant(q,k,mini=False,vanity=False):
    rng = Random(642*k+1291)
    r,h = (.058,.107) if mini else (.063,.114) if vanity else (.079,.144)
    vessel(q,r,h,k)
    tall = k%3==0
    canopy = .129 if mini else (.182 if vanity else .286 if tall else .236)
    span = .073 if mini else .104 if vanity else .174
    palette = LEAVES[k%3]
    root = (0,h*.817,0)
    n = 8 if mini else 12
    for j in range(n):
        t = (j+.214)/n
        a = j*2.40123+.12*k
        L = span*(1-.529*t)
        s = .43*L
        d = a+rng.uniform(-.31,.31)
        def pt(v):
            u = t*.743+.238
            return (s*cos(d)*v**1.362, h*.981+canopy*u*v, s*sin(d)*v**1.362)
        stem = [root,pt(.321),pt(.673),pt(1)]
        path(q,stem,.00135 if mini else .0021,0x658345,'fabric',5)
        for idx,(base,dr) in enumerate(((stem[2],-.974),(stem[-1],.177))):
            tilt = .26+.819*t
            length=L*(.492 if idx==0 else .576)
            rise = length*tilt
            droop = length*(.938-.613*t)
            w = length*(.298 if tall else .404)
            patch = limb(q,base,d+dr,length,rise,droop,w,
                         tone(rng.choice(palette),.915+.148*t))
            for row in patch:
                for (x,y,z),_ in row:
                    if mini:
                        assert -.082<x<.082 and -.086<z<.086 and .09<y<.264
                    if vanity:
                        assert x<.112 and y<.396


def foliage(f):
    for j,(x,y,z,a) in enumerate(f.items['potBlue']):
        mini = f.index==3 and abs(z-.58)<.002
        vanity = f.index==2 and abs(z+.827)<.002
        if mini:
            # The baked proxy was centred on a side stile and extended through the
            # next board. Shift the *contents* of this bay 51 mm within its timber.
            x -= .051
            z += .018
        if vanity:
            x += .034
        plant(f.root.yaw((x,y,z),a),f.index*10+j,mini,vanity)
