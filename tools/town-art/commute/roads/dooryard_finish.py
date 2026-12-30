"""West lane, 2026-12-29. Original metric scans synthesized for the five dooryards.

The street aggregate sieve supplies fragment identity and four periodic borders.
Here a shallow bed of washed chert has its own levels, rather than scaling down
the asphalt, and the doorway and poured slabs have two distinct finishes.
"""
import numpy as np

from aggregate import Aggregate, blur, foundry, pixels
from mesh import cross, dot, sub, unit


def gravel():
    """1.68 m field of rounded crushed chert, sand fines and exposed quartz."""
    a=Aggregate(1.68,1536,761301)
    chip,edge,grade,polish,warm=a.sieve(((61000,2.9,6.5),(22300,6.1,11.3),
                                           (9400,10.8,16.3),(2350,15.4,24.4)))
    fines=a.noise(a.n)
    scatter=a.noise(437)
    wear=a.noise(42)
    drift=.70*a.noise(6)+.21*a.noise(16)+.15*wear
    grain=.46*scatter+.39*fines+.28*a.noise(171)
    buried=np.clip(.76*drift+.35*wear+.26*scatter-.26,0,1)
    face=blur(chip,.53)*(1.-.42*buried)
    void=np.clip(-.27*grain-.14*wear-.11*polish-.56*chip+.13,0.,1.)
    crystal=blur(np.maximum(grade-.52,0.)*face,.57)
    light=(190.+16.*face+18.6*grade+5.1*polish-20.5*edge-26.*void+
           11.3*grain+3.9*drift+2.9*wear+5.2*crystal+5.*buried)
    hue=6.7*warm+1.9*wear+1.65*drift+4.31*buried-3.1*crystal
    albedo=pixels(np.dstack((light+hue,light+.24*hue,light-1.93-.72*hue)))
    # Relief measured in millimetres. Polished surfaces, wet-retaining pits
    # and pale fragments have distinct but correlated roughness values.
    height=blur(1.26*face+.244*polish+.137*grade-.51*edge-.68*void+.131*grain,.74)
    rough=np.clip(218.-32.*face-10.*polish-5.*grade+21.*edge+8.1*grain+7.*wear,137.,248.)
    return a.maps('Washed chert',albedo,height,rough)


def slate():
    """Fine flame-finished entry stones with low-contrast grain and mica seams."""
    a=Aggregate(1.48,1280,761302)
    warp=a.noise(11)*.59+a.noise(37)*.33
    quartz=a.noise(343)
    fleck=a.noise(a.n)
    body=a.noise(21,54)
    vein=a.noise(4,10)+.21*body+.09*warp
    ribbon=np.exp(-np.square(vein/.117))
    flake=blur(np.clip(.53*quartz+.45*fleck+.21*body-.743,0,1),.62)
    mica=blur(np.clip(-.42*quartz-.65*fleck+.16*warp-.82,0,1),.58)
    tooling=.3*a.noise(9,438)+.27*a.noise(471,23)
    light=221.+5.2*warp+3.7*vein+3.2*body+6.4*ribbon+8.1*quartz+7.6*fleck+36.*flake-65.*mica+3.6*tooling
    hue=1.88*body+1.36*warp+1.09*quartz
    color=pixels(np.dstack((light+hue,light+.33*hue,light-1.75-.63*hue)))
    height=blur(.088*fleck+.12*quartz+.093*body-.37*mica+.24*flake+.071*tooling,.63)
    rough=np.clip(174.+8.72*warp+8.31*quartz+9.65*fleck-26.*mica-8.2*ribbon+9.72*tooling,123.,234.)
    return a.maps('Flamed granite',color,height,rough)


def mortar():
    """A floated, broom-finished exterior screed, with pores in the cement skin."""
    a=Aggregate(.985,896,761303)
    chips,edge,grade,exposed,warm=a.sieve(((12300,2.,5.),(1460,5.,8.)))
    fleck=a.noise(a.n)
    sand=a.noise(311)
    brush=.69*a.noise(9,593)+.49*a.noise(21,219)
    chalk=.52*a.noise(6)+.32*a.noise(17)+.24*a.noise(81)
    pit=blur(np.clip(.67*fleck-.41*sand-.24*chalk-1.17,0.,1.),.83)
    light=(217.+8.3*chalk+5.6*sand+4.5*fleck+4.83*brush-97.*pit-3.*edge+
           5.9*grade+5.4*exposed)
    hue=1.8*warm+.83*chalk
    color=pixels(np.dstack((light+hue,light,light-2.18-hue)))
    height=blur(.074*chips+.072*grade+.095*brush+.068*sand-.881*pit+.057*fleck,.53)
    rough=np.clip(197.+8.6*chalk+4.71*sand+8.8*brush+32.*pit-8.7*exposed,149.,243.)
    return a.maps('Broomed screed',color,height,rough)


class Chart:
    """Keep UVs in plot space. Tiny fittings must also fit the ray cache UV16."""
    def __init__(self,batch,f,pitch):
        self.batch=batch
        self.f=f
        self.pitch=pitch

    def face(self,coords,color,outward=None,uv=None,normals=None,**kwargs):
        if uv is None:
            axes=(self.f.x,self.f.y,self.f.z)
            i,j=(0,2)
            n=outward if outward is not None else unit(cross(sub(coords[1],coords[0]),sub(coords[2],coords[0])))
            if abs(n[1])<.57:
                i=2 if abs(dot(n,axes[0]))>abs(dot(n,axes[2])) else 0
                j=1
            pts=[sub(p,self.f.origin) for p in coords]
            uv=[(dot(p,axes[i])/self.pitch,dot(p,axes[j])/self.pitch) for p in pts]
        self.batch.face(coords,color,outward,uv,normals,**kwargs)


def stock(model,draft):
    return [(model.batch('Door'+name,rough,metal,{} if draft else fn(),strength),pitch)
        for name,rough,metal,fn,strength,pitch in (
            ('Gravel',1.,0.,gravel,.82,1.68),
            ('Mortar',.99,0.,mortar,.9,.985),
            ('Slate',.98,0.,slate,.85,1.48),
            ('Iron',.91,.73,foundry,.86,.67))]


class Tracks(Chart):
    """Reuse the adjacent parking screed chart with HomeHill03's actual tyre pose."""
    def face(self,coords,color,outward=None,uv=None,normals=None,**kwargs):
        f=self.f
        local=[sub(p,f.origin) for p in coords]
        if outward is None:
            super().face(coords,color,outward,uv,normals,**kwargs)
            return
        z=[dot(p,f.z)-2.461 for p in local]
        x=[dot(p,f.x)+2.576-.02*t for p,t in zip(local,z)]
        uv=[(.5-u/3.35,(2.67+1.14*v)/6.58) for u,v in zip(x,z)]
        super().face(coords,color,outward,uv,normals,**kwargs)
