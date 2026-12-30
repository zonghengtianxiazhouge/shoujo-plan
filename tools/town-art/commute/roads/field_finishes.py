"""Baked clay beneath the river fields and stone apron of the public bath."""
from random import Random

import cv2
import numpy as np
import shapely as sg

from aggregate import Aggregate, pixels, blur
from mesh import Frame, Y, box, tint
from network import remesh

SPA=Frame((-641.04094,0.,102.01587),2.10859)
# Same outline and elevation as the finished surface in commute-layout.ts.
APRON=sg.Polygon([SPA(x,0.,z)[::2] for x,z in ((-5.32,.18),(5.32,.18),(5.32,4.48),(-5.32,4.48))])


def earth_maps():
    a=Aggregate(1.73,1536,663452)
    grains=a.noise(1503)
    soil=a.noise(79)
    small=a.noise(421)
    holes=np.clip(-.5*soil-.46*a.noise(172)-.55,0,1)
    clod=np.clip(.425*small+.27*soil+.51*a.noise(287)-.431,0,1)
    thread=a.noise(12,13)
    straw=np.zeros_like(soil)
    # Broken fibres and grain husks. Repeat both ends across the tile seam.
    for _ in range(3312):
        x,z=a.rng.uniform(0,a.n,2)
        angle=a.rng.uniform(0,6.283)
        length=a.rng.uniform(4.5,42.6)
        dx,dz=np.cos(angle)*length,np.sin(angle)*length
        c=a.rng.uniform(.48,1.)
        w=int(a.rng.integers(1,4))
        for off in (0.,a.n if x+dx<0 else -a.n if x+dx>=a.n else None):
            if off is None:continue
            for dv in (0.,a.n if z+dz<0 else -a.n if z+dz>=a.n else None):
                if dv is None:continue
                cv2.line(straw,(round(x+off),round(z+dv)),(round(x+dx+off),round(z+dz+dv)),float(c),w)
    straw=blur(straw,.71)
    rock=143.+soil*7.+grains*6.95+small*6.5+thread*8.9-24.*holes+22.*clod
    warm=a.noise(44)
    color=pixels(np.dstack((rock+19.+57.*straw+warm*4.,rock+47.*straw,rock-34.+26.*straw)))
    h=blur(.057*grains+.31*small+.94*soil+1.41*straw-1.39*holes+.98*clod,.76)
    return a.maps('Threshed earth',color,h,213.+8.*small-20.*straw+15.*holes)


def dry_floor(model,strips):
    clay=earth_maps()
    union=sg.union_all(strips)
    interior=union.buffer(.179).buffer(-.179)
    # Bare ground showed through a gap between the original pairs of floating
    # furrows. Bridge those gaps with the core and sloping sides of a berm.
    middle=sg.union_all([g for g in sg.get_parts(interior.difference(union)) if g.area>.5])
    for name,g,base in (('FallowSoil',union,'ccad80'),('FallowRidge',middle.buffer(.149).intersection(interior),'c6ad83')):
        body=sg.set_precision(g.difference(APRON).simplify(.004),.002)
        batch=model.batch(name,.986,0.,clay,.761)
        if name=='FallowRidge':
            # Split cells to 8 cm so both banks meet above the original lip.
            x,z=np.mgrid[-705:-583:.32,49:191:.32]
            boxgrid=sg.box(x.ravel(),z.ravel(),x.ravel()+.32,z.ravel()+.32)
            sg.prepare(body)
            body=sg.intersection(body,boxgrid[sg.intersects(body,boxgrid)],grid_size=.001)
        faces=sg.get_parts(sg.constrained_delaunay_triangles(body))
        tri=sg.get_coordinates(faces).reshape(-1,4,2)[:,:3]
        tri=remesh(tri,.083 if name=='FallowRidge' else .69)
        xy=tri.reshape(-1,2)
        x,z=xy.T
        sun=np.sin(.85*x+.66*z)
        glint=np.sin(.941*z-.395*x)
        if name=='FallowRidge':
            d=sg.distance(middle,sg.points(xy))
            rise=np.clip((.15-d)/.046,0.,1.)
            h=.074+rise*(.042+.0027*sun+.0019*np.sin(5.*z-1.94*x))
            factor=.87+.08*glint+.05*sun+.04*rise
        else:
            h=np.full_like(x,.075)
            factor=.823+.05*sun+.07*glint
        # Rebase local UVs for the half-precision transport atlas.
        xyz=np.stack((x,h,z),axis=1).reshape(-1,3,3)
        shade=factor.reshape(-1,3)
        for i,t in enumerate(xyz):
            center=t[0,(0,2)]/1.73
            origin=np.floor(center/4.)*4.
            scalar=t[:,[0,2]]/1.73-origin
            u,v,w=t.astype('f').astype('d')
            if abs((u[0]-v[0])*(v[2]-w[2])-(u[2]-v[2])*(v[0]-w[0]))<1e-9:continue
            batch.face(t,base,Y,scalar,shades=shade[i])


def granite():
    a=Aggregate(.67,1024,356214)
    silica=a.noise(304)
    pits=np.clip(-silica-.912,0.,1.)
    veins=np.clip(a.noise(14,18)*.473+a.noise(93)*.223-.633,0.,1.)
    mica=a.noise(939)
    field=a.noise(51)
    grain=214.+6.*field+8.*mica+10.8*silica+10.*veins-31.*pits
    warmth=2.74*a.noise(33)
    color=pixels(np.dstack((grain+warmth,grain,grain-.91*warmth)))
    h=.034*silica-.064*pits+.029*field+.012*mica+.074*veins
    return a.maps('Yard granite',color,h,168.-19.*silica+.027*grain+54.*pits)


def apron(model):
    # Copper inlay picks out the queue for the original double door. The
    # central step is taller than the finished tiles and remains in place.
    base=model.batch('BathBed',.87)
    pavers=model.batch('BathGranite',.97,0.,granite(),.75)
    metal=model.batch('BathBrass',.384,.792)
    box(base,SPA,'787568',(0.,.037,2.33),(10.626,.147,4.286),.004)
    rng=Random(3713)
    def flags(x0,x1,count,z0,z1,code):
        length=(x1-x0)/count
        for i in range(count):
            center=x0+(i+.5)*length
            if abs(center)+length*.5<1.874 and z1<2.13:continue
            q=tint(code,rng.uniform(.906,1.053))
            box(pavers,SPA,q,(center,.101,(z1+z0)*.5),(length-.005,.034,z1-z0-.005),.00294)
    for j in range(10):
        u=.18+.43*j
        v=u+.43
        for sign in (-1,1):
            dark='68777a' if j==9 else '81908c'
            flags(sign*5.18-.14,sign*5.18+.14,1,u,v,dark)
            for a,b,n,tint0 in ((1.63,5.04,5,'c9beb0' if j<9 else 'a29787'),
                                (1.433,1.63,1,'60726d'),(0.,1.433,2,'d3c6af')):
                flags(min(sign*a,sign*b),max(sign*a,sign*b),n,u,v,tint0)
            if j>=4:
                box(metal,SPA,'b89c65',(sign*1.529,.1187,u+.215),(.012,.0039,.409),.0011)
    # The outer course returns to the old walking height in a local bevel.
    for i in range(16):
        x=-5.32+.665*(i+.5)
        box(pavers,SPA,tint('838481',rng.uniform(.9,1.085)),(x,.002,4.542),(.66,.126,.119),.009)
    # Box projection in metres is continuous at neighbouring slabs. Offset
    # the tile origin before quantising the reflection and shadow coordinates.
    v=np.asarray(pavers.v)
    v[:,6:8]-=np.floor(v[:,6:8].mean(0))
    pavers.v=v
