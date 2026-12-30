"""Metric finishes for the street. Relief is stored in millimetres until baking.

Local U follows the board or brush. All masks wrap, including the knot fields,
tool marks and occasional exposed pieces of aggregate. Never bake a key light.
"""
import math

import cv2
import numpy as np

# Full resolution of the original pigment. A finish map describes a footprint,
# so downsampling happens after deriving it from grain, pores or a thread pair.
SIZES = dict(cedar=4096, lime=2048, cast=2048, zinc=2048, tile=2048, brass=1024,
             slate=2048, reed=1024, cotton=1024, coat=1024, pebble=1024)


class Field:
    def __init__(self, kind):
        self.n = n = SIZES[kind]
        self.rng = np.random.default_rng(1709+sum((i+1)*ord(k) for i,k in enumerate(kind)))
        self.x, self.y = np.meshgrid(np.arange(n, dtype='f')/n, np.arange(n, dtype='f')/n)

    def noise(self, w, h=None, x=None, y=None):
        # Bicubic interpolation across the actual edges, with the same phase
        # at every mip scale. Do not stretch four border pixels over the join.
        h = h or w
        tile = self.rng.standard_normal((h, w), dtype=np.float32)
        if w == h == self.n and x is None and y is None:
            return tile
        return cv2.remap(tile, (self.x if x is None else x)*w,
                         (self.y if y is None else y)*h, cv2.INTER_CUBIC,
                         borderMode=cv2.BORDER_WRAP)

    def spots(self, count, radii, squash, angle):
        # Draw across the wrap where necessary. The return value indexes
        # depth in a pore or coverage by a grain, not ambient occlusion.
        n, rng = self.n, self.rng
        im = np.zeros((n,n), 'f')
        for x,y,r,k,a,intensity in rng.uniform(0,1,(count,6)):
            px, py = int(n*x),int(n*y)
            w = int(radii[0]+r*r*(radii[1]-radii[0]))
            h = max(1,round(w*(squash[0]+(squash[1]-squash[0])*k)))
            reach = max(w,h)+1
            for dx in (0, n if px<reach else -n):
                if dx and reach<=px<n-reach:
                    continue
                for dy in (0, n if py<reach else -n):
                    if dy and reach<=py<n-reach:
                        continue
                    cv2.ellipse(im,(px+dx,py+dy),(w,h),angle*(a-.5),0,360,.37+.63*intensity,-1)
        pad = np.pad(im,3,mode='wrap')
        return cv2.GaussianBlur(pad,(7,7),.91)[3:-3,3:-3]


def cedar(f, rough):
    """Quarter-sawn cedar with wandering earlywood, latewood and occluded knots."""
    x,y,q,n = f.x,f.y,f.noise,f.n
    # Vary ring widths without turning the timber into parallel sinusoids.
    bed = y+.0063*q(2,5)+.0026*q(4,12)+.00114*q(9,26)
    knot = np.zeros_like(x)
    bend = np.zeros_like(x)
    for u,v,a,b in ((.25,.19,.063,.024),(.53,.77,.05,.021),(.81,.42,.031,.013),
                    (.19,.579,.024,.009),(.707,.076,.043,.017),(.928,.84,.02,.007)):
        dx,dy=(x-u+.5)%1-.5,(bed-v+.5)%1-.5
        r = (dx/a)**2+((dy+.041*dx)/b)**2
        bend -= dy*.74*np.exp(-r*.58)
        knot += np.exp(-r*4.1)*(.94+.27*np.sin(r*59.))
    bed += bend
    bed += .00038*q(14,80,y=bed)
    phase = bed*113+1.04*q(2,9,y=bed)+.157*q(6,45,y=bed)
    ring = .5-.5*np.cos((2.*math.pi)*phase)
    early = .59*q(3,33,y=bed)+.32*q(7,79,y=bed)+.14*q(23,162,y=bed)
    spine = ring**7*(.69+.21*early)+.62*(.5+.5*np.cos(4.*math.pi*phase))**9
    strand = .67*q(17,467,y=bed)+.39*q(41,932,y=bed)+.21*q(95,1425,y=bed)
    grain = q(n)
    pore = f.spots(3555, (3,25), (.021,.109), 4.3)
    dye = 13.2*early+10.*strand-22.*spine-43.*knot-23.*pore
    color = 237.+dye+2.4*grain
    height = .095*early+.067*strand-.077*spine-.27*pore+.017*grain+.13*knot
    finish = rough+.049*strand-.074*spine+.128*pore+.023*grain-.081*knot
    return color,height,finish,.145*dye


def mineral(f,kind,rough):
    q,n = f.noise,f.n
    strata = .53*q(3)+.32*q(7)+.16*q(18)+.11*q(37)
    grit = .62*q(151)+.404*q(311)+.34*q(744)+.37*q(n)
    if kind=='lime':
        comb = np.tanh(q(7,38)+.31*q(6,89)+.137*grit)
        sand = np.maximum(q(590)-.98,0)
        color = 244+4.5*strata+2.4*comb+3.27*grit-4.6*sand
        relief = .19*strata+.082*comb+.119*grit+.094*sand
        return color,relief,rough+.028*grit+.024*comb,1.84*strata
    if kind=='cast':
        void = f.spots(11830,(1,8),(.47,1.42),360)
        stone = np.clip(q(177)+.67*grit-.56,0,1)
        dust = q(59,41)
        color = 232+9.*strata+6.*grit+4.*dust-38.*void-9.*stone
        relief = .33*strata+.17*grit-.94*void+.085*stone
        return color,relief,rough-.072*stone+.14*void+.031*dust,3.3*dust
    if kind=='slate':
        layer = f.y+.031*strata+.0039*q(31)
        flake = q(15,113,y=layer)
        split = np.tanh(6.1*(flake+.14*grit))
        chip = np.maximum(.0,q(391)-1.16)
        color = 231+9.2*strata+10.6*flake+6.3*grit+6.7*split-31.*chip
        return color,.19*split+.14*grit+.2*flake-.16*chip,rough+.07*split+.026*grit,-3.68*flake
    # Fired ceramic. A gently distorted coat has broad, continuous highlights,
    # interrupted only by occasional pinholes and familiar iron speckles.
    pin = f.spots(1810,(1,4),(.71,1.26),360)
    melt = .74*q(12)+.26*q(36)+.132*q(64)
    relief = .16*melt+.032*grit-.28*pin
    color = 237+9.*strata+6.*melt+2.3*grit-25.*pin
    return color,relief,rough+.046*melt+.027*strata+.23*pin,-4.1*strata

def rolled(f,kind,rough):
    q,n = f.noise,f.n
    brushed = .58*q(3,474)+.37*q(11,277)+.29*q(51,681)
    clouds = .74*q(7)+.39*q(16)+.24*q(44)
    grain = q(n)
    if kind=='brass':
        score = f.spots(870,(5,33),(.01,.04),5.)
        patina = np.maximum(0.,clouds+.23*grain-.63)
        color = 241+5.6*brushed+2.3*grain-12.*score-15.*patina
        relief = .0076*brushed+.0042*grain-.024*score
        return color,relief,rough+.069*brushed+.067*score+.108*patina,2.94*clouds
    if kind=='coat':
        skin = .72*q(93)+.4*q(291)+.13*grain
        return 247+2.*skin+1.4*clouds,.041*skin,rough+.037*skin+.025*clouds,1.7*clouds
    if kind=='pebble':
        # Compressed leather grain in the tread and rubber door stops.
        skin = .42*q(226)+.68*q(93)+.3*grain
        return 238+7.7*skin,.046*skin,rough+.053*skin+.022*clouds,.0
    crystal = np.tanh(q(85)+.47*q(145)+.24*clouds)
    score = f.spots(946,(4,65),(.01,.043),11.)
    color = 245+4.9*brushed+3.4*crystal+2.29*clouds-7.8*score+1.8*grain
    relief = .024*brushed+.013*grain+.025*crystal-.076*score
    return color,relief,rough+.049*brushed+.036*crystal+.032*score+.032*clouds,-1.49*crystal


def woven(f,kind,rough):
    x,y,q,n=f.x,f.y,f.noise,f.n
    reed = kind=='reed'
    warp = 62 if reed else 154
    weft = 18 if reed else 128
    a,b=2*math.pi*(x*weft+.057*q(44,12)),2*math.pi*(y*warp+.079*q(3,43))
    spine=np.cos(a)
    thread=np.sin(b)
    alternate=np.sin(a*.5)*np.cos(b*.5)
    # Use an even period for the alternating intersections at the wrap.
    fibres=.78*q(7,396)+.46*q(n)
    if reed:
        cord=(.5+.5*spine)**32
        pitch = .59*q(3,53)+.35*q(6,104)
        gap = (.5+.5*thread)**5
        value=238.+13.*pitch-45.*gap-24.*cord+5.2*fibres
        height=.29*alternate*cord-.57*gap+.034*fibres+.069*pitch
        return value,height,rough-.093*cord+.037*pitch+.06*gap,2.8*pitch
    weave = (thread+spine)*.43+.48*alternate
    return 243+6.1*weave+3.3*fibres,.071*weave+.017*fibres,rough+.059*weave+.021*fibres,0.


def maps(kind, rough, period):
    cv2.setNumThreads(1)
    f=Field(kind)
    if kind=='cedar':
        color,relief,finish,tint=cedar(f,rough)
    elif kind in ('lime','tile','cast','slate'):
        color,relief,finish,tint=mineral(f,kind,rough)
    elif kind in ('cotton','reed'):
        color,relief,finish,tint=woven(f,kind,rough)
    else:
        color,relief,finish,tint=rolled(f,kind,rough)
    def encode(x):
        return np.rint(np.clip(x,0,255)).astype('uint8')
    rgb=np.stack([encode(color-tint),encode(color),encode(color+tint)],axis=2)
    n=min(f.n,2048)
    if n<f.n:
        relief=cv2.resize(relief,(n,n),interpolation=cv2.INTER_AREA)
        finish=cv2.resize(finish,(n,n),interpolation=cv2.INTER_AREA)
    dx=(np.roll(relief,1,axis=1)-np.roll(relief,-1,axis=1))*(n*.0005/period)
    dy=(np.roll(relief,-1,axis=0)-np.roll(relief,1,axis=0))*(n*.0005/period)
    nz=1/np.sqrt(1+dx*dx+dy*dy)
    normal=np.stack([encode(127.5*(1+c)) for c in (nz*dx,nz*dy,nz)],axis=2)
    orm=np.full((n,n,3),255,dtype='uint8')
    orm[:,:,1]=encode(255.*np.clip(finish,.098,.995))
    return rgb,normal,orm
