"""A single cut paving survey from the original fifteen intersecting rectangles."""
from math import cos, pi, sin, tau
import numpy as np
import shapely as sg
from campus_stock import (
    BRASS,COPPER,DEEP,INK,MINT,SEAL,SLATE,STEEL,VERDE,WORLD,ZINC,
    Frame,Y,box,parts,pin,rail,screw,tint,turn,
)

HEIGHT=.012
PITS=(18.,34.,43.,69.,79.,84.246)
FLAGS=('ccbfa9','d9cbb5','d3c7b4','d8cdbb','d0c1ad')


def flat(b,poly,h,color):
    if poly.is_empty:return 0.
    triangles=sg.constrained_delaunay_triangles(poly)
    assert abs(triangles.area-poly.area)<1.e-6,(triangles.area,poly.area)
    area=0.
    for tri in triangles.geoms:
        if tri.area<1.e-9:continue
        pts=list(tri.exterior.coords)[:3]
        b.face([(x,h,z) for x,z in pts],color,Y)
        area+=tri.area
    return area


def disk(x,z,r):
    return sg.Polygon([(x+cos(i*tau/96)*r,z+sin(i*tau/96)*r) for i in range(96)])


def tree_box(m,x):
    f=Frame((x,0.,-75.683))
    turn(m.cast,f.origin,Y,[(-.018,1.177),(.069,1.177)],'85644b',48)
    turn(m.trim,f.origin,Y,[(-.011,1.289),(.031,1.356),(.177,1.356),
         (.177,1.197),(.031,1.197)],'685851',48,False)
    for i in range(24):
        a,b=i*tau/24+.002,(i+1)*tau/24-.002
        c=m.rng.choice(('b9ac97','b7aa98','bbae9c','bcae9b'))
        base=[(1.179,a),(1.377,a),(1.377,b),(1.179,b)]
        def loop(h,r):
            return [f((v+(r if v<1.26 else -r))*cos(t),h,
                      (v+(r if v<1.26 else -r))*sin(t)) for v,t in base]
        levels=[loop(.015,.011),loop(.07,.008),loop(.162,.009),loop(.171,.015)]
        for j in range(3):
            for k in range(4):
                n=(k+1)%4
                pts=[levels[j][k],levels[j+1][k],levels[j+1][n],levels[j][n]]
                m.cast.face(pts,tint(c,(.665,.943,1.03)[j]))
        m.cast.face(levels[-1],c,Y)
        # Segmented screwed cedar coping. The end cuts have a real clearance
        # and the grain follows the tangent of each board all around the ring.
        hue=('b87d50','b88153','ad7147','bd895f','aa734c')[(i+round(x))%5]
        a+=.001
        b-=.001
        h=(a+b)/2
        t=Frame(f(1.276*cos(h),.193,1.276*sin(h)),-pi/2-h)
        def piece(coords,n=None,dye=hue):
            uv=[]
            for X,H,Z in coords:
                u,v=X-t.origin[0],Z-t.origin[2]
                uv.append((.238*i+(-u*sin(h)+v*cos(h))/.935,
                           .311*i+(u*cos(h)+v*sin(h)+H-.193)/.267))
            m.wood.face(coords,dye,n,uv)
        levels=[loop(.166,.007),loop(.178,.001),loop(.215,.001),loop(.222,.008)]
        piece(levels[-1],Y)
        for j in range(3):
            for k in range(4):
                n=(k+1)%4
                piece([levels[j][k],levels[j+1][k],levels[j+1][n],levels[j][n]],
                      dye=tint(hue,(.567,.92,1.)[j]))
        for angle in (a+.038,b-.038):
            p=f(1.267*cos(angle),.222,1.267*sin(angle))
            turn(m.metal,p,Y,[(-.003,.008),(.001,.008),(.002,.005)],'908a73',8)
    for k in range(91):
        t=m.rng.uniform(0.,tau);r=m.rng.uniform(.371,1.127)
        a=f(cos(t)*r,.069,sin(t)*r)
        rim=m.rng.uniform(.018,.067)
        pts=[(a[0]+cos(t+j*pi/3)*rim,.0698,a[2]+sin(t+j*pi/3)*rim*.63) for j in range(6)]
        c=m.rng.choice(('7a604d','9e7c58','8b6847','89644a','705240'))
        for j in range(6):
            m.cast.face([pts[j],pts[(j+1)%6],(a[0],.07+rim*.27,a[2])],c,Y)


def inlay(m):
    """Flush terrazzo crest. Cut each wedge and brass divider out of its bed."""
    x,z=56.,-74.342
    outer=disk(x,z,1.282)
    left=outer
    for r,b,c in ((1.254,m.cast,'66685e'),(1.235,m.brass,'bca16d')):
        right=disk(x,z,r)
        flat(b,left.difference(right),HEIGHT,c)
        left=right
    inner=disk(x,z,1.093)
    ring=left.difference(inner)
    for i in range(40):
        angles=[i*tau/40+.004,(i+.5)*tau/40,(i+1)*tau/40-.004]
        cut=sg.Polygon([(x,z)]+[(x+cos(a)*1.3,z+sin(a)*1.3) for a in angles])
        stone=ring.intersection(cut)
        flat(m.cast,stone,HEIGHT,('b9ab90','ada189','b4aa96','c0b498')[i%4])
        ring=ring.difference(cut)
    flat(m.cast,ring,HEIGHT,'766f60')
    left=inner
    for r,b,c in ((1.081,m.cast,'756e5c'),(1.057,m.brass,'e6c279'),
                  (.981,m.cast,'e4d6b7'),(.967,m.cast,'8e886e'),(.947,m.brass,'c1aa76')):
        right=disk(x,z,r)
        flat(b,left.difference(right),HEIGHT,c)
        left=right
    for i in range(5):
        a=i*tau/5
        def uv(u,v):return x+cos(a)*u+sin(a)*v,z+sin(a)*u-cos(a)*v
        for s in (-1.,1.):
            # Folded leaves echo the convex clock medallion. A continuous
            # brass lead strip flows around their edges, flush with the grout.
            half=[uv(0.,.112)]
            for j in range(1,12):
                t=j/12
                half.append(uv(s*.188*sin(pi*t)**.819*(.87+.28*t),.112+.735*t))
            half.append(uv(0.,.847))
            rim=sg.Polygon(half)
            face=rim.buffer(-.009,join_style='mitre')
            flat(m.cast,face,HEIGHT,'ccba8a' if s<0 else 'f3dca0')
            flat(m.brass,rim.difference(face),HEIGHT,'af8955')
            left=left.difference(rim)
    dot=disk(x,z,.089)
    flat(m.cast,left.difference(dot),HEIGHT,'617c76')
    flat(m.brass,dot,HEIGHT,'ceb37a')
    return outer


def channel(m,x,z,w=.305,d=.59):
    f=Frame((x,0,z))
    box(m.trim,f,'343c39',(0,-.008,0),(w,.013,d))
    for u in (-1.,1.):
        rail(m.metal,f,'787f79',(u*(w-.023)*.5,.006,0.),(.025,.018,d),.002)
        rail(m.metal,f,'777d77',(0.,.006,u*(d-.021)*.5),(w-.05,.018,.026),.002)
    for j in range(16):
        rail(m.metal,f,'7b827c',(0,.007,(j-7.5)*(d-.045)/16),(w-.039,.016,.016),.0015)
    for u in (-.073,.073):
        box(m.metal,f,'474f4c',(u,.002,0.),(.012,.014,d-.024))


def joint(m,f):
    # One rail to the same naturally retracted leaves behind the gate piers.
    box(m.trim,f,'716f65',(0,-.008,-.297),(8.05,.022,1.62))
    for j in range(14):
        x=(j-6.5)*.5712
        box(m.cast,f,m.rng.choice(('c1b9a5','c4bca8','bcb6aa')),(x,.002,.034),(.566,.038,.943),.005)
    for s in (-1.,1.):
        rail(m.cast,f,'8e8f86',(0,.006,-.787+s*.173),(8.046,.032,.282),.003)
        rail(m.metal,f,STEEL,(0,.008,-.787+s*.036),(8.046,.033,.023),.002)
    box(m.trim,f,SEAL,(0,.009,-.787),(8.047,.021,.061))
    rail(m.metal,f,ZINC,(0,.021,-.787),(8.036,.013,.019),.003)


def survey(m):
    data=parts('campusPaving')
    boxes=[sg.box(float(a[0]),float(a[2]),float(b[0]),float(b[2])) for a,b in zip(data['lo'][:15],data['hi'][:15])]
    original=sg.union_all(boxes)
    # Close two small turf gaps at the sliding track and at the west wicket.
    court=sg.union_all([original,sg.box(51.97,-37.7,60.03,-36.486),
             sg.box(6.533,-78.52,8.428,-75.48),
             sg.box(16.,-84.,96.,-83.898),sg.box(51.883,-84.,60.117,-82.011)])
    assert original.difference(court).area<1.e-6
    # Boundary faces down to the terrain, not a second underlying ground.
    for ring in sg.get_parts(sg.boundary(sg.orient_polygons(court,exterior_cw=True))):
        points=list(ring.coords)
        for (x,z),(x2,z2) in zip(points,points[1:]):
            m.cast.face([(x,HEIGHT,z),(x2,HEIGHT,z2),(x2,-.022,z2),(x,-.022,z)],'9c968a')
    m.paved=court
    uncut=court.area
    for x in PITS:
        pit=disk(x,-75.683,1.297)
        assert court.covers(pit)
        tree_box(m,x)
        court=court.difference(pit)
    crest=inlay(m)
    assert court.covers(crest)
    court=court.difference(crest)
    joint(m,Frame((56.,0.,-37.)))
    court=court.difference(sg.box(51.979,-38.101,60.021,-36.497))
    # The transverse lines are joints of a lighter stone, not painted stripes.
    materials=[]
    def take(shape,b,c):
        nonlocal court
        q=court.intersection(shape)
        court=court.difference(shape)
        if q.area>1.e-8:materials.append((q,b,c))
    for s in (-1.,1.):
        x=56+s*3.691
        for j in range(5):
            z=-41.211-6.655*j
            channel(m,x,z)
            court=court.difference(sg.box(x-.152,z-.294,x+.152,z+.294))
        for j in range(32):
            z=-38.629-j*1.027
            rail(m.cast,WORLD,m.rng.choice(('a9a491','b0ab9b','a7a395')),
                 (56+s*4.126,.061,z),(.141,.174,1.016),.009)
        x=56+s*3.231
        take(sg.box(x-.031,-71.305,x+.031,-38.1),m.cast,'c19f59')
        x=56+s*3.691
        for k in range(33):
            z=-38.115-k
            take(sg.box(x-.217,z-.977,x+.217,z),m.cast,m.rng.choice(('949184','8c897e','918e85')))
        x=56+s*1.867
        take(sg.box(x-.024,-70.94,x+.024,-38.09),m.cast,'b7ac96')
    for z in [-41.71,-48.365,-55.02,-61.675,-68.33,-77.086]:
        take(sg.box(52.53,z-.098,59.47,z+.098),m.cast,'bcbaa8')
    # Articulate the entry apron and retain the envelope of the movable mat.
    take(sg.box(50.877,-84.005,61.123,-80.077),m.pavers,'bcbcb1')
    take(sg.box(50.714,-84.005,61.286,-79.92),m.cast,'848178')
    take(sg.box(16.,-84.,96.,-82.737),m.cast,'a6a99f')
    take(sg.box(51.95,-71.39,60.05,-37.9),m.pavers,'dfd1ba')
    for s in (-1.,1.):
        x=86.048+s*1.867
        take(sg.box(x-.169,-125.409,x+.169,-98.09),m.cast,'817e75')
        x=86.048+s*2.422
        take(sg.box(x-.095,-125.393,x+.095,-98.09),m.cast,'a4a69d')
    for k in (9,10,3,2,6,1,4):
        take(boxes[k],m.pavers,('cbc5b7' if k in (9,10) else 'd3c6b1' if k==3 else 'bebcaf'))
    materials.append((court,m.pavers,'c0b9ab'))
    expected=sg.union_all([p for p,b,c in materials]).area
    total=sum(flat(b,p,HEIGHT,c) for p,b,c in materials)
    assert abs(total-expected)<1.e-5
    print(f'Court {uncut:.3f} m2, {total:.3f} m2 flagging, remainder inlays, gates, pits and drainage.')
