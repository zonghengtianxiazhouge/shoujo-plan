"""Periodic compacted asphalt and precast channels, generated in metric units.

The three sieves share the same particle IDs in all maps. A pale exposed face
can be polished, but a deep air void never becomes a shiny bright stone.
"""
from math import tau

import cv2
import numpy as np
from PIL import Image

from finishes import encode

PITCH=2.46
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

    def maps(self,name,albedo,height,rough):
        # Convert the height, in mm, to tangent-space slopes at the actual texel
        # spacing. The glTF loader reverses normalScale.y for derivative tangents.
        def slope(axis):return (np.roll(height,1,axis)-np.roll(height,-1,axis))/(2.*self.mm)
        x,y=slope(1),-slope(0)
        norm=127.5/np.sqrt(1.+x*x+y*y)
        normal=pixels(np.dstack((127.5+x*norm,127.5+y*norm,norm+127.5)))
        orm=np.zeros_like(normal)
        orm[:,:,0]=255
        orm[:,:,1]=pixels(rough)
        return {'baseColor':encode(name+' colour',Image.fromarray(albedo)),
                'normal':encode(name+' relief',Image.fromarray(normal),True),
                'metallicRoughness':encode(name+' polish',Image.fromarray(orm))}


def dense_mix():
    a=Aggregate(PITCH,1536,74053)
    stone,rim,grade,exposed,warm=a.sieve(((124000,2.4,5.8),(35900,5.5,11.9),(5400,11.3,20.5)))
    dust=a.noise(a.n)
    grit=a.noise(687)
    scale=a.noise(237)
    clusters=a.noise(68)
    fine=blur(dust,.51)
    binder=blur(.65*grit+.35*scale+.34*fine,.64)
    pores=np.clip((-binder+.33*clusters-.6)*1.29,0,1)
    worn=np.clip(.71*stone+.21*exposed+.17*scale+.095*clusters,0,1)
    # Embedded quartz, warmer crushed rock, and the dark compacted bitumen.
    light=(173.8+14.5*stone+16.4*grade+5.2*exposed-13.4*rim-20.5*pores+
           4.81*clusters+3.96*scale+3.5*grit+6.25*fine+2.32*a.noise(21))
    hue=warm*5.28+1.6*a.noise(78)+1.7*clusters
    albedo=pixels(np.dstack((light+hue,light+2.9+.29*hue,light+6.2-.61*hue)))
    # Recessed binder at chip boundaries; no specular lobe inside the pits.
    height=blur(.412*stone+.135*grade+.116*exposed-.214*rim-.573*pores+
                .098*grit+.127*fine+.12*scale+.119*clusters,.57)
    rough=np.clip(208.-34.*worn+6.*rim+23.*pores-6.8*grade+6.64*scale+5.31*clusters,137.,241.)
    return a.maps('Street aggregate',albedo,1.34*height,rough)


def precast():
    a=Aggregate(PRECAST,768,15490)
    stone,edge,grade,facet,warm=a.sieve(((21800,2.2,5.9),(4590,5.8,12.3)))
    dust=a.noise(a.n)
    chalk=a.noise(59)
    trowel=a.noise(15,142)
    quarter=a.noise(8)
    pits=blur(np.clip((-.72*dust-.43*a.noise(281)-.11*chalk-1.51)*2.86,0,1),.78)
    pores=np.clip((.57*a.noise(206)+.46*chalk-.93),0,1)
    light=(222.+5.31*quarter+4.42*chalk+2.63*trowel+6.5*dust+8.6*grade+
           5.1*facet-3.84*edge-134.*pits-9.7*pores)
    warmth=2.14*warm+1.31*quarter
    color=pixels(np.dstack((light+2.4+warmth,light,light-5.94-warmth)))
    height=blur(.073*stone+.081*grade-.86*pits-.128*pores+.072*dust+.064*trowel,.48)
    rough=np.clip(205.+9.*chalk+6.*quarter+52.*pits-.75*stone-6.1*facet,153.,244.)
    return a.maps('Curb quartz',color,1.52*height,rough)
