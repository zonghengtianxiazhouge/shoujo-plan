"""Periodic compacted asphalt and precast channels, generated in metric units.

The three sieves share the same particle IDs in all maps. A pale exposed face
can be polished, but a deep air void never becomes a shiny bright stone.
"""
from math import tau

import cv2
import numpy as np
from PIL import Image

from finishes import encode

PITCH=2.26
PRECAST=1.29


def blur(field,radius):
    pad=int(radius*4.)+2
    source=cv2.copyMakeBorder(field,pad,pad,pad,pad,cv2.BORDER_WRAP)
    return cv2.GaussianBlur(source,(0,0),radius)[pad:-pad,pad:-pad]


def pixels(x):
    return np.uint8(np.clip(np.rint(x),0,255))


class Aggregate:
    def __init__(self,pitch,n,seed):
        self.n=n
        self.pitch=pitch
        self.mm=1000.*pitch/n
        self.rng=np.random.default_rng(seed)

    def noise(self,w,h=None):
        h=h or w
        rng=self.rng
        a=rng.standard_normal((h,w),dtype='f')
        if w==h==self.n:return a
        t=np.arange(self.n,dtype='f')/self.n
        return cv2.remap(a,*np.meshgrid(w*t,h*t),cv2.INTER_CUBIC,borderMode=cv2.BORDER_WRAP)

    def sieve(self,levels):
        """Rasterise crushed, flat fragments at double sampling before filtering."""
        rng=self.rng
        n=self.n*2
        labels=np.zeros((n,n),dtype='i')
        count=0
        for pieces,diameter_min,diameter_max in levels:
            centers=rng.uniform(0,n,size=(pieces,2))
            radius=rng.uniform(diameter_min,diameter_max,size=(pieces,1))/self.mm
            angles=np.arange(6).reshape(1,-1)*(tau/6)+rng.uniform(-.182,.182,(pieces,6))
            lengths=radius*rng.uniform(.72,1.13,(pieces,6))
            x=lengths*np.cos(angles)
            z=lengths*np.sin(angles)*rng.uniform(.47,1.,(pieces,1))
            turn=rng.uniform(0,tau,(pieces,1))
            c,s=np.cos(turn),np.sin(turn)
            points=np.int32(np.rint(centers[:,None,:]+np.stack([c*x-s*z,s*x+c*z],-1)))
            for i,pt in enumerate(points,count+1):
                cv2.fillConvexPoly(labels,pt,i)
            # Stamp only the particles straddling a boundary a second time.
            for dx,dy in ((n,0),(-n,0),(0,n),(0,-n),(n,n),(-n,n),(n,-n),(-n,-n)):
                r=diameter_max/self.mm*1.17+2.
                cx=centers[:,0]+dx
                cy=centers[:,1]+dy
                mask=(cx>=-r)&(cx<=n+r)&(cy>=-r)&(cy<=n+r)
                for j in np.flatnonzero(mask):
                    cv2.fillConvexPoly(labels,points[j]+np.int32([dx,dy]),int(j)+count+1)
            count+=pieces

        # A thin binder meniscus and chipped edges share a footprint with each
        # fragment. Store the fractional coverage instead of hard 1px outlines.
        def reduce(a):return cv2.resize(a,(self.n,self.n),interpolation=cv2.INTER_AREA)
        coverage=reduce(np.float32(labels!=0))
        edge=reduce(np.float32((labels!=np.roll(labels,1,0))|(labels!=np.roll(labels,1,1))))
        def by_stone():
            values=np.clip(rng.standard_normal(count+1,dtype='f'),-1.91,2.24)
            values[0]=0.
            return reduce(values[labels])
        return coverage,blur(edge,.54),by_stone(),by_stone(),by_stone()

    def maps(self,name,albedo,height,rough,metal=None):
        # Convert the height, in mm, to tangent-space slopes at the actual texel
        # spacing. The glTF loader reverses normalScale.y for derivative tangents.
        def slope(axis):return (np.roll(height,1,axis)-np.roll(height,-1,axis))/(2.*self.mm)
        x,y=slope(1),-slope(0)
        norm=127.5/np.sqrt(1.+x*x+y*y)
        normal=pixels(np.dstack((127.5+x*norm,127.5+y*norm,norm+127.5)))
        orm=np.zeros_like(normal)
        orm[:,:,0]=255
        orm[:,:,1]=pixels(rough)
        if metal is not None:orm[:,:,2]=pixels(metal)
        return {'baseColor':encode(name+' colour',Image.fromarray(albedo)),
                'normal':encode(name+' relief',Image.fromarray(normal),True),
                'metallicRoughness':encode(name+' polish',Image.fromarray(orm))}


def dense_mix():
    # Keep the occasional coarse stone partly buried under two finer passes.
    # The millimetre grain is sampled separately from the 1 cm wear chart.
    a=Aggregate(PITCH,2048,74053)
    stone,rim,grade,exposed,warm=a.sieve(((1770,10.8,16.7),(13200,7.8,12.5),
                                        (61600,4.1,8.7),(176000,1.85,4.4)))
    grit=a.noise(817)
    scale=a.noise(269)
    clusters=a.noise(73)
    fine=blur(a.noise(a.n),.48)
    film=blur(.51*grit+.446*scale+.273*fine,.67)
    # While paving, larger stones trap air at the perimeter. Dust later
    # collects in those pockets; the polished top stays comparatively flat.
    pores=np.clip((-film+.273*clusters+.46*rim-.32*stone-.57)*1.59,0,1)
    worn=np.clip(.66*stone+.257*exposed+.12*scale+.13*clusters-.41*pores,0,1)
    quartz=np.maximum(0.,grade-.594)*worn
    light=(177.3+10.61*stone+12.44*grade+5.1*exposed-10.7*rim-36.*pores+
           5.02*clusters+3.77*scale+3.84*grit+6.7*fine+2.22*a.noise(29)+8.4*quartz)
    hue=warm*5.68+2.43*a.noise(72)+1.88*clusters
    albedo=pixels(np.dstack((light+hue,light+1.86+.31*hue,light+3.79-.58*hue)))
    height=blur(.302*stone+.11*grade+.131*exposed-.182*rim-.532*pores+
                .081*grit+.094*fine+.098*scale+.108*clusters,.63)
    rough=np.clip(204.-43.*worn+9.*rim+26.*pores-7.3*grade+6.64*scale+6.72*clusters,118.,244.)
    return a.maps('Street aggregate',albedo,1.27*height,rough)


def precast():
    a=Aggregate(PRECAST,1280,15490)
    stone,edge,grade,facet,warm=a.sieve(((21800,2.2,5.9),(4590,5.8,12.3)))
    dust=a.noise(a.n)
    chalk=a.noise(59)
    trowel=.71*a.noise(23,257)+.54*a.noise(9,418)
    quarter=a.noise(9)
    salt=np.clip(.53*quarter+.47*chalk+.51*a.noise(113)-.71,0,1)
    pits=blur(np.clip((-.66*dust-.51*a.noise(257)-.14*chalk-1.57)*2.47,0,1),.86)
    pores=np.clip(.57*a.noise(201)+.43*chalk-.82,0,1)
    light=(218.+6.7*quarter+4.96*chalk+3.23*trowel+6.42*dust+9.1*grade+
           6.2*facet-3.84*edge-146.*pits-11.47*pores+11.4*salt)
    warmth=2.59*warm+1.81*quarter+.73*chalk
    color=pixels(np.dstack((light+2.4+warmth,light,light-4.51-warmth)))
    height=blur(.104*stone+.087*grade-.94*pits-.163*pores+.064*dust+.061*trowel,.57)
    rough=np.clip(189.+12.*chalk+10.*quarter+58.*pits-6.*stone-8.*facet+4.1*trowel,135.,243.)
    return a.maps('Curb quartz',color,1.38*height,rough)


def sealant():
    a=Aggregate(PITCH/4.37,512,2587)
    fill=a.noise(28)
    grit=a.noise(142)
    powder=a.noise(512)
    pits=np.clip(-.74*grit-.348*fill+.281*powder-.933,0.,1.)
    light=212.+8.28*grit+8.7*fill+10.1*powder-76.*pits
    color=pixels(np.dstack((light+1.,light+2.,light+3.)))
    height=blur(.29*fill+.136*grit+.055*powder-.68*pits,.63)
    rough=np.clip(143.+16.4*fill+21.*grit+59.*pits+7.4*powder,101.,235.)
    return a.maps('Tar ribbon',color,height,rough)


def foundry():
    """Sand-cast, repeatedly rubbed graphite and old oxides in the recesses."""
    a=Aggregate(.67,768,75472)
    cloud=a.noise(17)
    flakes=a.noise(92)
    dust=a.noise(768)
    scratch=.72*a.noise(11,536)+.39*a.noise(59,742)
    pits=np.maximum(0.,-.462*cloud-.428*flakes+.464*dust-.785)
    oxide=np.clip(.42*a.noise(9)+.45*cloud+.49*flakes+.388*dust-.698,0.,1.)
    bright=np.clip(-.26*cloud-.298*flakes+.71*scratch-.03,0.,1.)
    light=212.+9.*cloud+7.3*flakes+11.9*dust-61.*pits+16.2*bright+5.61*scratch
    color=pixels(np.dstack((light+17.*oxide,light-29.*oxide,light-58.*oxide)))
    height=blur(.052*flakes+.083*dust-.224*pits+.041*scratch+.085*cloud,.497)
    rough=np.clip(165.+53.*pits+65.*oxide+8.3*dust+9.8*cloud-40.3*bright,91.,251.)
    metal=np.clip(245.-52.*pits-162.*oxide-9.*dust,39.,255.)
    return a.maps('Foundry graphite',color,height,rough,metal)
