"""A trimmed school lawn with worn edges, shade-loving tufts and blossom drift."""
from math import cos, pi, sin, tau

import cv2
import numpy as np
import shapely as sg

from court_finish import Surface
from nature.gltf import Geometry,local,transform
from nature.lawn import runners
from nature.meadow import UP,direction,sod_blades

BED=-.0025
PALETTE=((.245,.33,.125),(.183,.314,.112),(.171,.292,.099),
         (.122,.242,.092),(.142,.256,.116),(.189,.304,.098))


def backing():
    """Centimetre grass fibres, real-scale thatch and soft soil in the gaps."""
    cv2.setNumThreads(1)
    a=Surface(1152,1152,63161)
    rng=a.rng
    x,y=a.x,a.y
    nap=.023*a.grain(6)+.018*a.grain(16)
    mixed=a.grain(199,82,dy=nap*.46)+.763*a.grain(87,279,dx=nap*.64)
    thatch=np.zeros_like(x)
    # Each stroke describes a single pressed blade. Draw over the seam,
    # letting the low relief blend with the physically upright blades above.
    for i in range(29500):
        u,v=rng.integers(0,1152,2)
        angle=cos(tau*v/1152)*.89+sin(tau*u/1152)*.63+rng.normal(.2,.62)
        scale=rng.uniform(8.,27.)
        dx,dy=round(scale*cos(angle)),round(scale*sin(angle))
        d=rng.uniform(-1.08,.917)
        for s in (0,-1152,1152) if u<28 or u>=1124 else (0,):
            for t in (0,-1152,1152) if v<28 or v>=1124 else (0,):
                cv2.line(thatch,(u+s,v+t),(u+s+dx,v+t+dy),d,1+i%2,cv2.LINE_8)
    grain=.39*a.grain(643)+.28*a.grain(1152)
    dry=np.clip(.3*a.grain(12)+thatch-.33,0.,1.)
    variation=6.*mixed+21.*thatch+11.*grain+2.7*a.grain(37)
    light=222.+variation
    high=.123*mixed+.217*thatch+.083*grain
    return a.maps('Clipped rye',(light+17.*dry,light+6.-7.*dry,light+2.-21.*dry),
                  high,221.+13.*mixed+17.*dry+5.*grain)


def zone(m):
    # Orthogonal turf islands bounded exactly by the fifteen joined slabs.
    # The narrow gate extension stops at the original public footpath.
    plots=sg.union_all([sg.box(7.52,-83.91,103.345,-37.08),
                        sg.box(46.208,-37.12,50.417,-35.258),
                        sg.box(61.583,-37.12,65.792,-35.258),
                        sg.box(96.134,-99.438,103.345,-82.2),
                        sg.box(12.104,-107.208,103.345,-98.165)])
    keep=sg.union_all([m.paved,sg.box(51.89,-40.102,60.11,-34.5),
            sg.box(50.032,-37.712,61.968,-36.12)])
    p=sg.simplify(sg.difference(plots,keep),.00001)
    assert p.is_valid and sg.intersection(p,m.paved).area<.0001
    sg.prepare(p)
    return p


def color(sites,x,z):
    # The broad tonal changes are rooted in the plot, not repeated in the
    # texture. Interpolate the autumn thatch and worn root zone in linear RGB.
    t=.354*np.sin(.718*x+z*.417)+.321*np.sin(.571*x-z*.553)+.252*np.cos(x*1.627+z*1.574)
    v=.418*np.cos(x*2.198+z*1.628)+.303*np.sin(x*1.264-z*1.814)
    damp=np.zeros_like(x)
    bare=np.zeros_like(x)
    for name,u,_,w,a in sites:
        if u>110 or w< -108:continue
        trunk=name.startswith('tree')
        if not (trunk or name.startswith('hedge') or name=='bench'):continue
        near=(abs(x-u)<3.5)&(abs(z-w)<3.5)
        dx,dz=x[near]-u,z[near]-w
        if trunk:
            r=dx*dx+dz*dz
            weight=.269*np.exp(-.426*r)+.401*np.exp(-2.144*r)
            soil=.937*np.exp(-1.258*r)
        else:
            along=dx*cos(a)-dz*sin(a)
            across=dx*sin(a)+dz*cos(a)
            r=across**2+np.maximum(abs(along)-.732,0.)**2
            weight=.471*np.exp(-2.838*r)
            soil=(.638 if name=='bench' else .712)*np.exp(-3.17*r)
        damp[near]=np.maximum(damp[near],weight)
        bare[near]=np.maximum(bare[near],soil)
    # Keep the grove's change of colour restrained where it meets the field
    # boundary. Slight ochre wear at the two seats and the walk edges.
    verge=np.exp(-4.*(abs(x-56.)-4.111)**2)*((z>-71.157)&(z<-37.144))
    edge=np.exp(-1.7*(z+98.11)**2)
    soil=np.clip(bare+.19*verge+.34*edge+.098*v,0.,1.)[:,None]
    h=(1.-.78*damp+.059*v+.071*t)[:,None]
    green=[.213,.331,.128]+t[:,None]*[.039,.034,-.007]
    return h*(green*(1.-soil)+[.287,.224,.134]*soil)


def blanket(m):
    p=m.turf=zone(m)
    threshold(m)
    turf=m.stock('Turf',.987,0.,{} if m.draft else backing(),.816,scale=(2.36,2.36))
    def knots(a):
        q=np.unique(a)
        return np.r_[np.concatenate([np.linspace(s,t,int(np.ceil((t-s)/.373)),endpoint=False)
                                      for s,t in zip(q,q[1:])]),q[-1]]
    corner=sg.get_coordinates(p)
    xs,zs=[knots(c) for c in corner.T]
    active=sg.contains_xy(p,(xs[1:]+xs[:-1])[None,:]*.5,(zs[1:]+zs[:-1])[:,None]*.5)
    cells=np.argwhere(active)
    idx=cells[:,0]*len(xs)+cells[:,1]
    faces=(idx[:,None,None]+np.array([[0,len(xs),1],[1,len(xs),1+len(xs)]]))
    used,reverse=np.unique(faces.ravel(),return_inverse=True)
    x,z=xs[used%len(xs)],zs[used//len(xs)]
    col=color(m.sites,x,z)
    tint=np.clip(col,.001,1.)
    h=x*0.+BED
    v=np.column_stack([x,h,z,x*0.,x*0.+1.,x*0.,(x+.315*z)/2.36,
                       (z-.315*x)/2.36,tint,x*0.+1.])
    turf.v=v.tolist()
    turf.f=reverse.tolist()
    area=np.sum(np.diff(xs)[None,:]*np.diff(zs)[:,None]*active)
    assert abs(area-p.area)<.001,(area,p.area)
    print(f'{area:.2f} m2 below the school turf, {len(cells)} graded patches.')


def cover(asset,m):
    rng=np.random.default_rng(965311)
    zones=m.turf
    allowed=zones.buffer(-.109,join_style='mitre')
    # Trim the lawn at metal runners and gate cabinets. Leave the original
    # footway outside the gate uncovered.
    skip=[sg.box(45.,-35.626,67.,-34.11),sg.box(15.75,-98.58,96.25,-98.),sg.box(95.905,-98.59,96.427,-83.715),
          sg.box(45.,-38.79,67.,-36.715),
          sg.box(50.004,-37.681,62.022,-34.122)]
    for name,x,_,z,a in m.sites:
        if name=='bench':
            skip.append(sg.Polygon([(x+u*cos(a)+v*sin(a),z+v*cos(a)-u*sin(a))
                               for u,v in ((-1.,-.46),(-1.,.376),(1.,.376),(1.,-.46))]))
        if name.startswith('tree'):skip.append(sg.Point(x,z).buffer(.309))
    allowed=allowed.difference(sg.union_all(skip))
    sg.prepare(allowed)
    points=[]
    for x0,z0,x1,z1,rate in (
        (7.53,-107.208,103.345,-34.85,4.08),
        (36.5,-71.11,71.5,-38.16,4.65),
        (47.1,-71.15,64.9,-35.11,23.37),
        (70.59,-107.21,98.167,-98.12,25.44),
        (15.83,-105.17,70.59,-98.12,4.49),
        (7.63,-44.86,45.18,-38.16,4.93)):
        q=rng.uniform([x0,z0],[x1,z1],(int((x1-x0)*(z1-z0)*rate),2))
        points.append(q[sg.contains_xy(allowed,*q.T)])
    p=np.concatenate(points)
    x,z=p.T
    shade=np.zeros(len(p))
    for name,u,_,v,a in m.sites:
        if not name.startswith(('tree','hedge')) or u>110 or v<-108:continue
        near=(abs(x-u)<2.5)&(abs(z-v)<2.5)
        r=(x[near]-u)**2+(z[near]-v)**2
        shade[near]=np.maximum(shade[near],np.exp(-r*(.744 if name.startswith('tree') else 1.938)))
    w=.427*np.cos(2.914*x+3.841*z)+.372*np.cos(3.117*z-2.89*x)
    w+=rng.normal(0.,.303,len(x))
    ids=np.clip(np.floor(1.613+.848*w+shade*3.796),0,4).astype('i')
    ids[(rng.random(len(x))<.077)&(shade<.53)]=5
    size=rng.uniform(.916,1.436,len(x))
    height=rng.uniform(.819,1.643,len(x))*(1.+.183*w+.168*shade)
    angle=1.48*np.sin(x*.877)+.989*np.cos(z*1.317)+rng.normal(0.,1.735,len(x))
    groups=[[] for _ in PALETTE]
    for i,(u,v) in enumerate(p):
        s=size[i]
        groups[ids[i]].append(transform(local(u,v)+UP*(BED-.001),angle[i],[s,s,height[i]]))
    for k,poses in enumerate(groups):
        blade=sod_blades(15542+k,PALETTE[k],k==5)
        runners(blade,PALETTE[k],8127+k)
        blade.emit(asset,'Quadrangle'+str(k),asset.lawn,poses,tilt=.601)
    drift(asset,m,rng)


def drift(asset,m,rng):
    """Shallow drifts collect below the flowering trees and against the kerb."""
    g=Geometry()
    for name,x,_,z,_ in m.sites:
        if name!='tree2':continue
        sign=1. if x<56 else -1.
        for k in range(22):
            grass=k%3==0
            X=x+sign*(rng.uniform(.368,1.73) if grass else 2.483+rng.random()**2*1.178)
            Z=z+rng.normal(.126,1.331)
            for j in range(rng.integers(6,17)):
                u,v=X+rng.normal(0.,.144),Z+rng.normal(0.,.156)
                if grass:
                    if not sg.contains_xy(m.turf,u,v):continue
                    height=BED+.004
                else:
                    d=abs(u-56.)
                    if d>=3.949 or abs(d-3.693)<.203 and min(
                            abs(v+41.211+i*6.655) for i in range(5))<.357:continue
                    height=.0158
                p=local(u,v)+UP*height
                a=rng.uniform(0.,tau)
                r=rng.uniform(.014,.037)
                d,w=direction(a)*r,direction(a+pi/2)*r*.531
                lip=p+d+UP*r*.081
                c=np.array([.943,.642,.606])*rng.uniform(.811,1.087)
                g.add([p,p+d*.57-w,lip-.58*w,lip-.174*d,lip+.58*w,p+d*.57+w],
                      [(0,1,2),(0,2,3),(0,3,4),(0,4,5)],[c*.79,c,c,c*.93,c,c])
    g.emit(asset,'ScatteredPetals',asset.petals)


def threshold(m):
    """Physical border around the two gardens flanking the public gate."""
    from campus_stock import Frame,Y as UP_WORLD,box,rail
    rng=np.random.default_rng(26727)
    for side in (-1.,1.):
        f=Frame((56.,0.,-37.))
        # A small anti-slip landing to read the raised names from. Course
        # lines continue off the edge of the existing public paving apron.
        x=4.842
        box(m.trim,f,'79786e',(side*x,-.005,1.243),(1.486,.019,1.149))
        for j in range(3):
            for i in range(3):
                color=('aba99b','b8b3a3','aba794','bebbab')[rng.integers(4)]
                box(m.ashlar,f,color,(side*(x+(j-1)*.492),-.001,1.182+(i-1)*.339),
                    (.487,.029,.334),.004)
        # Slot drain with cast lids and a reveal at the garden corner.
        z=1.593
        rail(m.trim,f,'3a4340',(side*x,.006,z),(1.476,.012,.139),.002)
        for j in range(2):
            u=side*(x+(j-.5)*.73)
            for k in range(19):
                rail(m.metal,f,'7b837d',(u+(k-9)*.0379,.014,z),(.023,.009,.104),.002)
            for t in (-1.,1.):
                rail(m.metal,f,'687872',(u,.014,z+t*.057),(.721,.013,.015),.002)
        box(m.cast,f,'8b8a7f',(side*x,-.002,1.744),(1.479,.034,.137),.004)
        # Continue the ledge around the planting pocket. The chamfered end
        # blocks return to the fence, hiding both ends of the lawn cut.
        left,right=5.583,9.792
        center=(left+right)*.5
        width=right-left
        rail(m.trim,f,'64635b',(side*center,-.009,1.742),(width,.047,.13),.004)
        for k in range(9):
            u=side*(left+(k+.5)*width/9)
            c=rng.choice(('aeaa94','b6ad95','a29b89','b8b398'))
            box(m.cast,f,str(c),(u,-.001,1.742),(width/9-.006,.059,.143),.007)
        for t in (left+.037,right-.037):
            for k in range(3):
                box(m.cast,f,'a59e8b',(side*t,-.003,.435+k*.496),(.083,.06,.488),.006)
        # A thin band of crushed quartz. Rounded chips are solid and sit down
        # in their bed, leaving the soil of the existing flower boxes intact.
        rail(m.cast,f,'897863',(side*center,-.007,1.551),(width-.136,.031,.241),.003)
        for j in range(449):
            u=side*rng.uniform(left+.11,right-.11)
            v=rng.uniform(1.453,1.648)
            w=rng.uniform(.012,.042)
            h=rng.uniform(.006,.016)
            a=rng.uniform(0.,tau)
            pts=[f(u+w*cos(a+i*tau/6),.007,v+w*.687*sin(a+i*tau/6)) for i in range(6)]
            color=str(rng.choice(('998265','a9957c','b5a38a','8a7d6e','bbae99','c4b296')))
            for i,p in enumerate(pts):
                m.cast.face([p,pts[(i+1)%6],f(u+.176*w,.008+h,v-.231*w)],color,UP_WORLD)
