"""Parking slabs of the two south bank deliveries, built as part of ultra-grain.

Both pads use the axes of the actual drive in plan, not the vehicle's 0.02 rad
parking skew. Red covers the 105 mm lip of roadPaint_39, blue meets the sand
court. Feet follow the two short approach grades in parking-height.ts.
Poured concrete, exposed granite and cast iron are all local originals.
"""
from math import ceil, exp, hypot, pi, sin
from random import Random

import numpy as np

from aggregate import foundry
from court_stock import axes
from dooryard_detail import channel, tile
from dooryard_finish import Chart
from mesh import Frame, Y, dot, mul, sub, tint
from outbuildings import wheel_broom


RED=Frame((-616.74477,0.,135.04558),2.25259)
BLUE=Frame((-643.45957,0.,63.35913),-1.143)
GARNET=Frame((-615.96082,0.,134.43892),2.27259)
DELIVERY=Frame((-644.3708,0.,63.74933),-1.123)
HALF=1.387
BACK=-.788
TOE=-.005
# y, level end, grade end. Stay at least 1.1 m clear of the town carriageway.
PROFILES={RED:(.114,3.237,3.863),BLUE:(.011,3.037,3.330)}
# Maximum displacement of STREET_GRAIN, even with both waves at their peak.
SWAY=hypot(.018+.008,.009)


def footprint(q,f):
    points=np.asarray(q)[:,[0,2]]-np.array(f.origin)[[0,2]]
    return points@np.array([f.x,f.z])[:,[0,2]].T


def thin_wheat(lots,b):
    """Filter after splitting, so unrelated clumps keep the same seed and pose.
    Each clump's envelope includes all awns and leaves in any rotation. Instance
    scale acts only along Y. Retain soil on the field side of the retaining lip.
    """
    x,z=footprint(lots,RED).T
    radius=np.linalg.norm(np.asarray(b.v)[:,[0,2]],axis=1).max()
    gap=np.hypot(np.maximum(abs(x)-HALF,0.),np.maximum.reduce(
        [BACK-z,z-PROFILES[RED][2],np.zeros_like(z)]))
    keep=gap>radius+SWAY+.023
    for f in (GARNET,DELIVERY):
        u,v=footprint(lots[keep],f).T
        pad=np.hypot(np.maximum(abs(u)-.885,0.),np.maximum(abs(v)-1.753,0.))
        assert pad.min()>radius+SWAY+.033
    return lots[keep]


class Surface(Chart):
    """A continuous, subtly polished wheel path. Treads cross joints with the
    1.31 m track of the actual vehicles. Keep the two pads out of texture phase.
    """
    def __init__(self,b,f,car):
        super().__init__(b,f,1.)
        self.car=car

    def face(self,coords,color,outward=None,uv=None,normals=None,**kwargs):
        if outward is Y and len(coords)==8:
            self.pour(coords,color)
            return
        if outward is not None and outward[1]>.54:
            f=self.car
            sign=1. if self.f is RED else -1.
            uv=[]
            for p in coords:
                off=sub(p,f.origin)
                u,v=dot(off,f.x),dot(off,f.z)
                uv.append((.5+sign*u*.684/(.655*3.35),(2.67+v*1.14)/6.58))
        super().face(coords,color,outward,uv,normals,**kwargs)


    def pour(self,coords,color):
        """Grade contact occlusion directly on the slab. Keep the octagonal
        bevel boundary intact and use the actual centres of the parked tyres.
        """
        h=coords[0][1]
        p=footprint(coords,self.f)
        g=self.car
        def project(q):
            rel=sub(q,g.origin)
            x,z=abs(dot(rel,g.x)),abs(dot(rel,g.z))
            enclosure=exp(-(x/.849)**4-(z/1.66)**8)
            wheel=exp(-((x-.655)/.134)**2-((z-1.112)/.133)**2)
            return (1.-.446*enclosure)*(1.-.722*wheel)
        def facet(q):
            self.face(q,color,Y,shades=[project(pt) for pt in q])
        # Regular central grid, plus a fan on each mitred outside edge.
        def knots(x0,x1):
            return np.linspace(x0,x1,1+ceil((x1-x0)/.067))
        x=knots(p[0,0]+.041,p[5,0]-.041)
        z=knots(p[0,1]+.039,p[1,1]-.039)
        grid=[[self.f(u,h,v) for u in x] for v in z]
        for a,b in zip(grid,grid[1:]):
            for i in range(len(x)-1):facet([a[i],b[i],b[i+1],a[i+1]])
        for j,row in enumerate(([a[0] for a in grid],grid[-1],
                                [a[-1] for a in grid[::-1]],grid[0][::-1])):
            left,right=coords[2*j:2*j+2]
            facet([left,right,row[-1]])
            for q,r in zip(row[1:],row):facet([left,q,r])
            facet([right,coords[(2*j+2)%8],row[-1]])


def shoulder(m):
    """Slightly raked foundation with a dark joint bed. No visible bottomless
    cracks even where the flat six panels of the old drive ended in midair.
    """
    f=m.f
    h,stop,_=PROFILES[f]
    def skin(x0,z0,x1,z1,t,c):
        p=[f(x,y,z) for y,x,z in ((-.032,x0,z0),(-.032,x1,z1),(t,x1,z1),(t,x0,z0))]
        m.stone.face(p,c)
    t=h-.005
    a=HALF-.002
    # Upward face. The drain pocket is left below the open grating.
    def shelf(x0,z0,x1,z1,v):
        m.stone.face([f(x,v,z) for x,z in ((x0,z0),(x0,z1),(x1,z1),(x1,z0))],
                     '736e63',Y)
    left,bottom,right,top=m.slot
    shelf(-a,BACK+.002,a,bottom,t)
    shelf(-a,top,a,stop,t)
    shelf(-a,bottom,left,top,t)
    shelf(right,bottom,a,top,t)
    shelf(left,bottom,right,top,h-.016)
    ring=((left,bottom),(left,top),(right,top),(right,bottom))
    for (x,z),(u,v) in zip(ring,ring[1:]+ring[:1]):
        m.stone.face([f(x,t,z),f(u,t,v),f(u,h-.016,v),f(x,h-.016,z)],'5c625c')
    skin(-a,BACK+.002,-a,stop,t,'9e9989')
    skin(a,stop,a,BACK+.002,t,'9e9989')
    skin(a,BACK+.002,-a,BACK+.002,t,'908c82')


def slope(m):
    """Grooved, sloped casting. Teeth are cut in profile and end within flat
    nosing strips. No parts project beyond the drop to the existing sidewalk.
    """
    f=m.f
    h,stop,nose=PROFILES[f]
    def grade(z):
        return h+(TOE-h)*(z-stop)/(nose-stop)
    # Non-flat section is very short on the van's low garage threshold.
    g=np.linspace(stop+.054,nose-.062,10 if f is RED else 4)
    profile=[(stop-.0048,h-.0036),(stop,h)]
    for z in g:
        profile.extend([(z-.0045,grade(z-.0045)),(z-.001,grade(z-.001)-.0021),
                        (z+.001,grade(z+.001)-.0021),(z+.0045,grade(z+.0045))])
    profile.extend([(nose-.008,grade(nose-.008)),(nose,TOE)])
    slots=[(-HALF,-HALF+.112),(-HALF+.112,-.023),(-.023,.023),(.023,HALF-.112),
           (HALF-.112,HALF)]
    for j,(a,b) in enumerate(slots):
        band=(j%2)==0
        panel=m.stone if band else m.slab
        c='92978e' if band else ('c2c0b7' if f is RED else 'c8c2b3')
        for (z,y),(v,t) in zip(profile[:-1],profile[1:]):
            def pt(x,w,k):
                return f(x,k if not band or w<=stop else grade(w),w)
            panel.face([pt(a,z,y),pt(a,v,t),pt(b,v,t),pt(b,z,y)],c,Y)
            if band:
                for x,sgn in ((a,-1.),(b,1.)):
                    if abs(x)==HALF:
                        verts=[pt(x,z,y),pt(x,v,t),f(x,-.032,v),f(x,-.032,z)]
                    else:
                        verts=[]
                        for u,w in ((z,y),(v,t)):
                            verts.append(pt(x,u,w))
                        for u,w in ((v,t),(z,y)):
                            if u>stop and grade(u)-w>.00001:verts.append(f(x,w,u))
                        if len(verts)<3:continue
                    m.stone.face(verts,'837f73',mul(f.x,sgn))
    m.stone.face([f(-HALF,TOE,nose),f(HALF,TOE,nose),f(HALF,-.032,nose),
                  f(-HALF,-.032,nose)],'908c82',f.z)


def panels(m):
    """Two poured tracks and a removable wash channel. Garnet drains alongside
    the higher drive. The van has a narrow cross drain below the front apron.
    Neither grate overlaps a wheel or the old field edge.
    """
    f=m.f
    h,stop,_=PROFILES[f]
    red=f is RED
    rng=Random(25173 if red else 17751)
    def stone(x,z,u,v,colour,r=.003):
        tile(m.stone,f,x,z,u,v,h,tint(colour,rng.uniform(.945,1.04)),r,h-.009)
    def concrete(x,z,u,v):
        c=tint('cbc6b9' if red else 'c9c7be',rng.uniform(.956,1.013))
        tile(m.slab,f,x,z,u,v,h,c,.005,h-.009)
    # The rear bay stops ahead of the outdoor heat exchanger. No wheel stops
    # added to the existing walking area.
    lo,hi=BACK+.004,stop-.006
    x0,z0,x1,z1=m.slot
    intervals=([(lo,.426),(.436,1.361),(1.372,2.618),(2.628,hi)]
               if red else [(lo,.301),(.313,1.228),(1.24,2.712),(2.852,hi)])
    for a,b in intervals:
        stone(-HALF,a,-1.269,b,'9b9788' if red else '929990')
        if red:
            stone(-1.261,a,-1.198,b,'b3a99b')
            concrete(-1.19,a,-.035,b)
            concrete(.035,a,1.113,b)
            stone(1.121,a,1.161,b,'b1aa99')
            stone(1.302,a,HALF,b,'999582')
        else:
            concrete(-1.261,a,-.037,b)
            concrete(.037,a,1.261,b)
            stone(1.269,a,HALF,b,'91968e')
        n=max(1,round((b-a)/.35))
        for j in range(n):
            left=a+(b-a)*j/n
            stone(-.028,left,.028,left+(b-a)/n-.005,'8c8d80' if red else '929892')
    if red:
        step=(z1-z0)/7
        for i in range(7):
            q=axes(f,.5*(x0+x1),0.,z0+step*(i+.5),-.5*pi)
            channel(m,q,step-.005,x1-x0-.005,h-.002,23)
        for a,b in ((lo,z0-.003),(z1+.003,hi)):
            stone(1.17,a,1.293,b,'949084')
    else:
        step=(x1-x0)/5
        for i in range(5):
            q=axes(f,x0+step*(i+.5),0.,.5*(z0+z1))
            channel(m,q,step-.005,z1-z0-.005,h-.002,24)
        for a,b in ((-HALF,x0-.003),(x1+.003,HALF)):
            stone(a,2.718,b,2.846,'91968e')


def verify_floor(m):
    """Nine samples across each tyre patch on the actual exported triangles.
    The AABB checks also bound the new walking surface and the ramp-toe height.
    """
    v=np.array(m.slab.batch.v,dtype=np.float32)
    tri=np.asarray(m.slab.batch.f).reshape(-1,3)
    level,plateau,toe=PROFILES[m.f]
    floor=footprint(v,m.f)
    assert abs(floor[:,0]).max()<=HALF+.00004
    assert floor[:,1].min()>=BACK-.00004 and floor[:,1].max()<=toe+.00004
    contact=tri[(np.abs(v[tri,1]-level)<1.e-6).all(axis=1)]
    a,b,c=floor[contact].transpose(1,0,2)
    def det(x,y):return x[:,0]*y[:,1]-x[:,1]*y[:,0]
    for x in (-.655,.655):
        for z in (-1.112,1.112):
            for u in (-.09,0.,.09):
                for w in (-.065,0.,.065):
                    p=footprint([m.slab.car(x+u,0.,z+w)],m.f)[0]
                    assert ((det(b-a,p-a)<=1.e-7)&(det(c-b,p-b)<=1.e-7)&
                            (det(a-c,p-c)<=1.e-7)).any(),p
    print(m.slab.batch.name,'36 tyre samples at',level,'m. End of ramp',toe)


class Drive:
    def __init__(self,f,slab,stone,iron):
        self.f=f
        self.slot=(1.167,-.66,1.296,3.159) if f is RED else (-1.253,2.718,1.253,2.846)
        self.slab=Surface(slab,f,GARNET if f is RED else DELIVERY)
        self.stone=Chart(stone,f,.67)
        self.iron=Chart(iron,f,.67)
        shoulder(self)
        panels(self)
        slope(self)
        verify_floor(self)


def field_return(model,check):
    """Close only the exposed street edge of this one field beside the ramp.
    Outer and inner arrises are measured from roadPaint_39 triangles 404–411
    in RED drive coordinates. The original yellow edge remains the top. No
    overlay on the walkway and no edits to the source terrain or planting.
    """
    maps={} if check else next(b for b in model.batches if b.name=='FallowSoil').maps
    lip=model.batch('BankFurrowLip',.979,0.,maps,.728)
    for outside,chain in (
            (True,[(-9.63256,3.12772),(-9.59686566,3.47339018),
                   (-9.32384387,3.63838528),(-6.19497903,3.38530207),(.70087109,3.14299177)]),
            (False,[(-9.44482,3.09834),(-9.40914089,3.44401055),
                    (-9.33351780,3.44863328),(-6.20437170,3.19554252),(.68975241,2.95332490)])):
        x0,z0=chain[-2]
        x1,z1=chain[-1]
        # Terminate against the concrete cheek, 4 mm inside its face.
        chain[-1]=(-HALF+.006,z0+(-HALF+.006-x0)*(z1-z0)/(x1-x0))
        run=np.diff(np.array(chain),axis=0)
        lengths=np.linalg.norm(run,axis=1)
        normal=run[:,::-1]*np.array([-1.,1.])/lengths[:,None]
        corners=np.vstack((normal[0],.5*(normal[1:]+normal[:-1]),[0.,1.]))
        corners/=np.sum(corners**2,axis=1)[:,None]
        arc=np.r_[0.,lengths.cumsum()]
        rows=[]
        for i,d in enumerate(lengths):
            n=ceil(d/.082)
            for j in range(n+int(i==len(lengths)-1)):
                t=j/n
                x,z=chain[i]+run[i]*t
                nx,nz=corners[i]*(1.-t)+corners[i+1]*t
                s=arc[i]+t*d
                taper=min(1.,s/.32)
                rough=.62*sin(s*13.23)+.31*sin(s*23.67+1.37)
                warm=.954+.057*sin(s*3.1)+.066*rough
                # The first return sits just outside two small surviving
                # banks. They meet under the lip, never in the exposed face.
                profile=([(0.,.105,'ddd18e'),(.022,.1047,'d5c881'),
                          (.035,.093+.0015*rough,'c7aa74'),(.056,.066+.004*rough,'b39770'),
                          (.085,.032+.005*rough,'a69266'),(.106,.006+.003*rough,'9a9e60'),
                          (.123,-.028,'85885e')] if outside else
                         [(0.,.105,'d2c486'),(-.011,.088+.002*rough,'a3815e'),
                          (-.025,.069,'8f795b')])
                row=[]
                for offset,y,c in profile:
                    d0=offset*(.117+.883*taper)*(1.+.03*rough)
                    q=RED(x+d0*nx,y,z+d0*nz)
                    row.append((q,(s/1.73,(d0+.105-y)/1.73),c,warm))
                rows.append(row)
        for i,(left,right) in enumerate(zip(rows,rows[1:])):
            for j in range(len(left)-1):
                v=[left[j],right[j],right[j+1],left[j+1]]
                # Each edge is wound toward the exposed bank.
                edge=sub(v[1][0],v[0][0])
                out=(-edge[2],0.,edge[0])
                if not outside:out=mul(out,-1.)
                lip.face([a[0] for a in v],v[0][2],out,[a[1] for a in v],
                         shades=[a[3] for a in v])


def parking(model,check=False):
    maps={} if check else wheel_broom()
    granite={} if check else next(b for b in model.batches if b.name=='BathGranite').maps
    stone=model.batch('BankStandKerb',.979,.0,granite,.828)
    metal=model.batch('BankStandDrain',.875,.729,{} if check else foundry(),.82)
    for f,name in ((RED,'GarnetStand'),(BLUE,'ParcelStand')):
        Drive(f,model.batch(name,.987,.0,maps,.865),stone,metal)
    field_return(model,check)
