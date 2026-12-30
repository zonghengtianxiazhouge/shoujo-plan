"""Home1Bend rear garden. Positive x follows the rear wall toward the pole.

All dimensions are metres relative to the outside edge of the existing sill.
Keep the measured public lane and the taller house components unchanged.
"""
from math import pi
from random import Random

import numpy as np
import shapely as sg

from frontage import pad, slab
from mesh import Frame, Y, box, pin
from pavement import read_lane

WASHED=('c6b8a4','c7c0b2','d5cdb9','c8c4b7','cbc8ba','d4c9b9')
BASALT=('878982','97988d','898c84','929487')


def landing(m,f):
    """Dry threshold, a short line of service stones and a drain below the tap."""
    # Set the stone inset just inside the 1.231 m door width. The trellis box
    # starts at x=.665 and projects 124 mm past the existing stair nose.
    beds=[]
    def bedding(x0,z0,x1,z1,c):
        pad(m,f,x0,z0,x1,z1,.0057,c)
        beds.append(sg.box(x0,z0,x1,z1))
    bedding(-.651,.003,.638,.724,'b1a594')
    slab(m,f,-.614,.005,.614,.384,.032,'d1c6b3',bev=.007)
    for a,b,y,c in ((-.598,.104,.028,'c4b9a4'),(.119,.591,.028,'cec1aa')):
        slab(m,f,a,.402,b,.709,y,c,bev=.006)
    # Non-slip nosing interrupts the broad face, with a real inlaid brass screw.
    box(m.iron,f,'686e66',(0.,.016,.393),(1.173,.022,.013),.002)
    for x in (-.535,.535):
        pin(m.steel,f(x,.027,.393),f(x,.0294,.393),.005,'aa976b',8)
    bedding(.638,.14,1.362,.448,'bcb29e')
    bedding(1.362,-.143,3.239,.448,'bcb29e')
    for j in range(4):
        x=.642+.65*j
        slab(m,f,x,.387,x+.641,.448,.018,BASALT[j],bev=.004)
    # Stepping pads from the hose to the existing rain barrel.
    bedding(-3.716,-.127,-.651,.554,'b7ad99')
    for i,(a,b,v) in enumerate(((-3.61,-2.932,.045),(-2.852,-2.195,.072),
                                (-2.103,-1.37,.034))):
        slab(m,f,a,v,b,v+.371,.019+i*.001,WASHED[i],bev=.007)
    for j in range(5):
        x=-3.716+j*.613
        slab(m,f,x,.489,x+.607,.554,.017,BASALT[j%4],bev=.004)
    # The grate catches drips from both tap and nozzle. Four stone cuts
    # surround the inset cast-iron grille; no decal overlaps its opening.
    u=-.959
    f=Frame(f(0.,0.,-.063),axes=(f.x,f.y,f.z))
    for a,b,z0,z1 in ((-.241,-.159,-.104,.319),(.159,.241,-.104,.319),
                      (-.159,.159,-.104,-.052),(-.159,.159,.26,.319)):
        slab(m,f,u+a,z0,u+b,z1,.025,'adac9e',bev=.004)
    box(m.dark,f,'343d3d',(u,.0124,.104),(.314,.012,.309))
    for q in (-1,1):
        box(m.iron,f,'7d837e',(u+q*.148,.020,.104),(.017,.009,.304),.0017)
        box(m.iron,f,'7d837e',(u,.020,.104+.144*q),(.283,.009,.017),.0017)
    for j in range(-4,5):
        box(m.iron,f,'969a90',(u+j*.030,.0209,.104),(.014,.008,.265),.0014)
    for z in (.063,.147):
        box(m.iron,f,'586562',(u,.020,z),(.278,.006,.012))
    return beds


def sweep(f,road):
    """Arc-length stations, leaving the sill square and meeting the lane square."""
    candidate=sg.Point(f(4.90,0.,3.259)[::2])
    line=road.exterior
    t=line.project(candidate)
    def station(d):
        point=line.interpolate(t+d)
        a,b=point.x-f.origin[0],point.y-f.origin[2]
        return np.array([a*f.x[0]+b*f.x[2],a*f.z[0]+b*f.z[2]])
    tangent=station(.54)-station(-.54)
    toward=np.array([tangent[1],-tangent[0]])/np.linalg.norm(tangent)
    if toward[0]<0:toward=-toward
    start=np.array([0.,.724])
    end=station(0.)-.018*toward
    a=start+[0.,1.425]
    b=end-2.189*toward

    def curve(v):
        u=1.-v
        return u**3*start+3.*u*u*v*a+3.*u*v*v*b+v**3*end
    pos=curve(np.linspace(0.,1.,301)[:,None])
    s=np.r_[0.,np.cumsum(np.linalg.norm(np.diff(pos,axis=0),axis=1))]
    def offset(mark,d):
        v=float(np.interp(mark,s,np.linspace(0.,1.,301)))
        u=1.-v
        direction=(a-start)*u*u+(b-a)*2.*u*v+(end-b)*v*v
        length=np.linalg.norm(direction)
        return curve(v)+np.array([direction[1],-direction[0]])*(d/length)
    return s[-1],offset


def stone(batch,f,offset,a,b,left,right,y,c,rim=.006):
    """Sawn, slightly trapezoidal flags follow the measured curve and its bevel."""
    def ring(d):
        return (offset(a+d,left+d),offset(b-d,left+d),
                offset(b-d,right-d),offset(a+d,right-d))
    def lift(p,y):return f(p[0],y,p[1])
    base,cap=ring(0.),ring(rim)
    assert sg.Polygon(base).is_valid
    batch.face([lift(p,y) for p in cap],c,Y,[(x/1.44,z/1.44) for x,z in cap])
    for i in range(4):
        j=(i+1)%4
        p,q=lift(base[i],y-rim),lift(base[j],y-rim)
        side=(p[2]-q[2],0.,q[0]-p[0])
        batch.face([lift(base[i],-.016),lift(base[j],-.016),q,p],c,side,
                   shades=(.41,.41,.78,.78))
        batch.face([p,q,lift(cap[j],y),lift(cap[i],y)],c,Y,shades=(.79,.79,.99,.99))


def approach(m,plan,town):
    (_,x,_,z,a),=[q for q in plan['items'] if q[0]=='house1'
                  and abs(q[1]+166.61129)<.001 and abs(q[3]+155.91253)<.001]
    house=Frame((x,0.,z),a)
    f=Frame(house(-.713,0.,-8.263),a+pi)
    road,_=read_lane(town,east=-167.)
    length,offset=sweep(f,road)
    beds=landing(m,f)
    rng=Random(49318)
    # A broad, washed outer shoulder, closer-set inner coping and lightly
    # staggered flags. Two sets of split stones break the cadence of the walk.
    cuts=np.array([0.,.413,.876,1.323,1.879,2.432,2.887,3.54,4.087,4.596])
    assert .72<length-cuts[-1]<1.55
    cuts=np.r_[cuts,length-.396,length]
    pole=sg.Point(-177.51056,-153.06272)
    for j,(lo,hi) in enumerate(zip(cuts,cuts[1:])):
        outer=-.57
        inner=.539
        border=(offset(lo,outer),offset(hi,outer),offset(hi,inner),offset(lo,inner))
        beds.append(sg.Polygon(border))
        verts=[f(u,.0057,v) for u,v in border]
        patch=sg.Polygon([(p[0],p[2]) for p in verts])
        assert patch.is_valid and patch.distance(road)>.011 and patch.distance(pole)>.507
        m.pebble.face(verts,'ac9f88',Y,[(u/1.305,v/1.305) for u,v in border],
                      shades=(.91,.91,.95,.95))
        if j==len(cuts)-2:
            # Dropped transition to the original white road edge, held back
            # from it by a narrow grass joint.
            stone(m.curb,f,offset,lo+.005,hi,-.563,.533,.020,'c7c2b6')
            continue
        u=lo+rng.uniform(.011,.024)
        v=hi-rng.uniform(.011,.022)
        left=-.415+rng.uniform(-.038,.021)
        right=.411+rng.uniform(-.032,.019)
        height=.022+rng.uniform(-.002,.002)
        if j in (3,7):
            split=.087 if j==3 else -.11
            stone(m.cast,f,offset,u,v,left,split-.008,height,rng.choice(WASHED))
            left=split+.008
        stone(m.cast,f,offset,u,v,left,right,height,rng.choice(WASHED))
        stone(m.curb,f,offset,lo+.004,hi-.004,.472,.537,.0188,
              rng.choice(BASALT),.004)
        if j in (0,1,8,9):
            stone(m.curb,f,offset,lo+.004,hi-.004,-.566,-.512,.017,
                  rng.choice(BASALT),.0035)
    # Sink only the exposed gravel edges. No internal vertical seams.
    outline=sg.orient_polygons(sg.union_all(beds),exterior_cw=True)
    assert outline.geom_type=='Polygon' and not outline.interiors
    ring=list(outline.exterior.coords)
    for (x,z),(u,v) in zip(ring,ring[1:]):
        p,q=f(x,.0057,z),f(u,.0057,v)
        side=(p[2]-q[2],0.,q[0]-p[0])
        w=np.hypot(x-u,z-v)/1.305
        m.pebble.face([f(x,-.022,z),f(u,-.022,v),q,p],'999181',side,
                      [(0.,.021),(w,.021),(w,0.),(0.,0.)],
                      shades=(.53,.53,.86,.86))
