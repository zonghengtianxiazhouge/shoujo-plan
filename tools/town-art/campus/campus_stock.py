"""Aoniwa High outdoor stock. World axes Y-up, a local frame faces +Z."""
from math import cos, sin
from pathlib import Path
from random import Random
import sys

import numpy as np

HERE=Path(__file__).resolve().parent
sys.path[:0]=[str(HERE.parent/'commute/roads'),str(HERE.parent/'classroom'),str(HERE.parent/'commute')]
from wing import DATA,parts,wing
from mesh import Batch,Frame,Model,X,Y,Z,add,box,cross,dot,mul,pin,pipe,rgb,sub,tint,turn,unit
from court_stock import axes
from planters import Timber
import court_finish
import campus_finish

WORLD=Frame((0.,0.,0.))
OUTHOUSE=Frame((56.,0.,-84.))
INK='273940'
SEAL='293538'
JADE='336260'
DEEP='274947'
VERDE='4d7871'
MINT='829f97'
PALE='eedec7'
COPPER='dcba76'
BRASS='b68a50'
BONE='efebd9'
ZINC='a2afac'
SLATE='697679'
HAZE='bfbeb2'
CREAM='eae5d7'
STEEL='849394'
WARM=('c1885d','a9714e','b88353','a46948','c39166','b5764c')


class Stock(Batch):
    """Consistent physical texture density on structural faces and their returns."""
    def __init__(self,*args,scale=(.72,.72),**kwargs):
        super().__init__(*args,**kwargs)
        self.scale=scale

    def face(self,coords,color,outward=None,uv=None,normals=None,shades=None,alpha=None):
        if uv is None and self.maps:
            n=outward or cross(sub(coords[1],coords[0]),sub(coords[2],coords[0]))
            k=max(range(3),key=lambda i:abs(n[i]))
            w,h=self.scale
            if k==1:uv=[(x/w,z/h) for x,_,z in coords]
            elif k==0:uv=[(z/w,-y/h) for _,y,z in coords]
            else:uv=[(x/w,-y/h) for x,y,_ in coords]
        super().face(coords,color,outward,uv,normals,shades,alpha)


class Campus(Model):
    def __init__(self,draft=False):
        super().__init__()
        self.rng=Random(543992)
        self.draft=draft
        self.layout=wing()
        self.windows=[]
        self.originals={'schoolWing':self.layout}
        def texture(fn,*args):
            return {} if draft else fn(*args)
        dye=texture(court_finish.powder,False)
        brushed=texture(court_finish.powder,True)
        self.paint=self.stock('Coating',.59,.17,dye,.85)
        self.enamel=self.stock('Lacquer',.395,.293,dye,.52)
        self.metal=self.stock('Alloy',.53,.59,brushed,.78)
        self.brass=self.stock('Bronze',.476,.71,brushed,.54)
        self.clay=self.stock('Porcelain',.885,0.,texture(campus_finish.ceramic),.94,scale=(1.8,1.35))
        self.cast=self.stock('Cast',.937,0.,texture(campus_finish.cast),.94,scale=(1.12,1.12))
        self.ashlar=self.stock('Ashlar',.884,0.,texture(campus_finish.ashlar),.905,scale=(1.5,1.125))
        self.wood=self.stock('Cedar',.822,0.,texture(court_finish.cedar),.77)
        self.pavers=self.stock('Flags',.954,0.,texture(campus_finish.footway),.93,scale=(4.8,3.6))
        self.trim=self.stock('Weatherstrip',.809,0.)
        self.opal=self.stock('Opal',.41,0.,glow=[1.,.845,.582])
        self.glass=self.stock('Glass',.185,0.,texture(campus_finish.float_glass),.58,scale=(2.13,1.42))
        self.canopy=self.stock('Canopy',.428,0.,texture(court_finish.awning),.56)
        for mat,opacity in ((self.glass,.255),(self.canopy,.45)):
            mat.material.update(alphaMode='BLEND',doubleSided=True)
            mat.material['pbrMetallicRoughness']['baseColorFactor']=[1.,1.,1.,opacity]

    def stock(self,name,*a,**kw):
        q=Stock('Campus'+name,*a,**kw)
        self.batches.append(q)
        return q

    def letters(self,model,frame,bounds,color,offset=(0.,0.,0.),batch=None):
        """Reuse only the existing cast lettering. New fascia is independent."""
        if model not in self.originals:self.originals[model]=parts(model)
        d=self.originals[model]
        x,y,z=d['centre'].T
        x0,y0,z0,x1,y1,z1=bounds
        keep=((x>x0)&(x<x1)&(y>y0)&(y<y1)&(z>z0)&(z<z1))
        idx=d['tri'][keep[d['piece']]]
        assert len(idx)>70,(model,bounds)
        target=batch or self.brass
        for tri in d['p'][idx].tolist():
            pts=[add(frame(x,y,z),offset) for x,y,z in tri]
            n=cross(sub(pts[1],pts[0]),sub(pts[2],pts[0]))
            if dot(n,n)<1.e-17:continue
            target.face(pts,color)


def rail(b,f,c,mid,size,r=.002):
    """An actual extruded section. Only the four long arrises are radiused."""
    if not r:
        box(b,f,c,mid,size)
        return
    i=max(range(3),key=lambda k:size[k])
    j=(i+1)%3;k=(i+2)%3
    a,h,d=(size[t]*.5 for t in (i,j,k))
    assert min(h,d)>r>0,(size,r)
    p=f(*mid)
    axis,u,v=[(f.x,f.y,f.z)[q] for q in (i,j,k)]
    loop=((-h+r,-d),(h-r,-d),(h,-d+r),(h,d-r),(h-r,d),(-h+r,d),(-h,d-r),(-h,-d+r))
    rows=[[add(add(p,mul(axis,side*a)),add(mul(u,y),mul(v,z))) for y,z in loop] for side in (-1,1)]
    b.face(rows[0],c,mul(axis,-1))
    b.face(rows[1],c,axis)
    for m,(y,z) in enumerate(loop):
        n=(m+1)%8
        dy,dz=loop[n][0]-y,loop[n][1]-z
        b.face((rows[0][m],rows[0][n],rows[1][n],rows[1][m]),c,add(mul(u,dz),mul(v,-dy)))


def roll(f,x,y,z,a):
    return Frame(f(x,y,z),axes=(add(mul(f.x,cos(a)),mul(f.y,sin(a))),
                                 add(mul(f.y,cos(a)),mul(f.x,-sin(a))),f.z))


def screw(m,f,x,y,z,r=.009,brass=False):
    b,c=(m.brass,COPPER) if brass else (m.metal,'c9cdc1')
    p=f(x,y,z)
    turn(b,p,f.z,[(-.003,r),(.001,r),(.32*r,.67*r)],c,10)
    box(m.trim,f,'58564e',(x,y,z+.347*r),(.9*r,.155*r,.09*r))


def surround(b,f,c,x,y,z,w,h,t,d,r=.002):
    for s in (-1,1):
        rail(b,f,c,(x+s*(w-t)*.5,y,z),(t,h,d),r)
        rail(b,f,c,(x,y+s*(h-t)*.5,z),(w-2*t,t,d),r)


def fluorescent(m,f):
    """Surface-mounted weatherproof fixture centred at the original light source."""
    rail(m.paint,f,DEEP,(0,.014,0),(1.417,.084,.281),.009)
    rail(m.metal,f,ZINC,(0,-.018,0),(1.403,.053,.276),.007)
    rail(m.trim,f,SEAL,(0,-.045,0),(1.364,.018,.247),.004)
    rail(m.opal,f,'f3f0da',(0,-.064,0),(1.339,.054,.228),.018)
    for s in (-1,1):
        box(m.paint,f,'b7c2b5',(.677*s,-.045,0),(.042,.082,.25),.009)
        for x in (-.462,0.,.462):
            box(m.metal,f,'b0b4ad',(x,-.038,s*.129),(.053,.076,.019),.005)
    for z in (-.077,.077):
        rail(m.metal,f,'abb2a6',(0,-.092,z),(1.343,.009,.007),0.)
