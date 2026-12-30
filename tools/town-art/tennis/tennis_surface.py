"""Continuous acrylic sheets. Court marks, root grilles and drains are cut into
the surface itself, so sight lines down the pitch never traverse offset decals."""
from math import cos,pi,sin,tau
import numpy as np
from tennis_stock import (BED,COURTS,MID,PITS,Frame,Y,box,mul,add,pin,rail,
                          rgb,turn,IRON,INK,ZINC,NICKEL,JADE)

RUN=9.8705
END=19.7115
PIT=.558
SINGLE=4.115
DOUBLE=5.485
PAINT=.0255
BASE=11.885
SERVICE=6.401


def knots(span,edges,length):
    p=sorted({round(q,6) for q in [*edges,-span,span]})
    return np.r_[np.concatenate([np.linspace(x,y,int(np.ceil((y-x)/length)),endpoint=False)
                               for x,y in zip(p,p[1:])]),p[-1]]


def surface(m,origin):
    west=origin==COURTS[0]
    width=SINGLE if west else DOUBLE
    trees=[(x-origin,z-MID) for x,z in PITS] if west else []
    xcuts=[-.026,.026,0.]
    zcuts=[-.036,.036,0.]
    for s in (-1,1):
        for x in ((SINGLE,) if west else (SINGLE,DOUBLE)):
            xcuts.extend([s*(x-PAINT),s*(x+PAINT)])
        xcuts.extend([s*k for k in (6.318,6.387,6.445,8.052,8.253,8.485)])
        zcuts.extend([s*k for k in (SERVICE-.025,SERVICE+.025,BASE-.0415,BASE+.0415,
                                    11.727,.539,.662)])
        xcuts.extend([-7.796+s*d for d in (.32,.428,.503)])
        zcuts.extend([2.041+s*d for d in (.576,.69,.832)])
    for x,z in trees:
        for k in (-1.,1.):
            xcuts.append(x+PIT*k)
            zcuts.append(z+PIT*k)
    for x,z in m.balls:
        for a in (-.064,-.028,-.011,0.,.011,.028,.064):
            xcuts.append(x+a)
            zcuts.append(z+a)
    xx=knots(RUN,xcuts,.42)
    zz=knots(END,zcuts,.463)
    a=(xx[1:]+xx[:-1])[None,:]*.5
    b=(zz[1:]+zz[:-1])[:,None]*.5
    ax,az=np.abs(a),np.abs(b)
    field=(ax<width)&(az<BASE)
    borders=(ax<width+PAINT)&(np.abs(az-BASE)<.0415)
    sides=(np.abs(ax-SINGLE)<PAINT)&(az<BASE)
    if not west:sides|=(np.abs(ax-DOUBLE)<PAINT)&(az<BASE)
    service=(ax<SINGLE)&(np.abs(az-SERVICE)<.025)
    centre=(ax<.026)&((az<SERVICE)|((az>11.727)&(az<BASE)))
    lines=borders|sides|service|centre
    # A subtle second roll in the two service boxes. No graphic gradients
    # are painted over the line work or the original activity positions.
    shade=np.where(lines,3,np.where(field,np.where((ax<SINGLE)&(az<SERVICE),2,1),0))
    for x,z in trees:shade[(abs(a-x)<PIT)&(abs(b-z)<PIT)]=-1
    iz,ix=np.where(shade>=0)
    i=iz*len(xx)+ix
    quad=i[:,None]+np.array([0,len(xx),len(xx)+1,1])
    pairs=quad*4+shade[iz,ix,None]
    refs,mapback=np.unique(pairs.ravel(),return_inverse=True)
    tone=refs%4
    v=refs//4
    x,z=xx[v%len(xx)],zz[v//len(xx)]
    seed=origin*1.411
    # Low contrast weathering and roller streaks, independent of the tile.
    roll=.023*np.sin(2.7*x+.047*z)+.017*np.sin(.757*x+.187*z+seed)
    roll+=.029*np.sin(x*1.04-.946*z)*np.sin(z*1.987+seed)
    ripple=.023*np.cos(x*3.576+z*1.17)*np.sin(z*.681+seed)
    shade=1.+roll+ripple
    ax,az=abs(x),abs(z)
    perimeter=np.minimum(RUN-ax,END-az)
    rim=np.exp(-perimeter*5.59)
    shade-=.175*rim+.073*np.exp(-perimeter*.78)
    # The team splits at the entrance, so polish fades to either side of
    # the gate rather than forming a rectangular strip of another colour.
    walk=np.exp(-(ax/(1.12+.42*(END-az)))**2)*np.exp(-((az-17.45)/3.38)**2)
    shade+=.069*walk+.022*np.cos(1.716*x+seed)*walk
    # Worn start positions at the baseline and rare, broad pivot scuffs.
    use=np.exp(-((az-11.994)/1.28)**2)*np.exp(-((ax-1.019)/2.73)**2)
    use+=.456*np.exp(-((az-5.97)/1.828)**2)*np.exp(-((ax-2.193)/1.783)**2)
    fade=use*(.887+.254*np.cos(x*3+z)+.123*np.cos(z*5.-x))
    shade+=fade*.168
    shade-=.18*np.exp(-((ax-6.39)/.169)**2-(z/.131)**2)
    shade-=.15*np.exp(-((ax-8.312)/.429)**2-((z-2.041)/1.05)**4)
    shade-=.075*np.exp(-((x+7.796)/.556)**2-(z/.619)**4)
    shade-=.25*np.exp(-((ax-8.312)/.155)**2-((np.abs(z-2.041)-.69)/.122)**2)
    shade-=.27*np.exp(-((np.abs(x+7.796)-.428)/.097)**2-((az-.539)/.083)**2)
    for u,vv in m.balls:
        shade-=.703*np.exp(-((x-u)/.026)**2-((z-vv)/.026)**2)
    for tx,tz in trees:
        shade-=.171*np.exp(-((x-tx)/1.157)**2-((z-tz)/1.14)**2)
    colors=np.array([rgb(c) for c in ('538b78','467c9c','487f9e','fff9e9')])
    col=colors[tone]*np.where(tone==3,.957-.028*fade,shade)[:,None]
    col+=np.where(tone[:,None]==3,0.,np.array([.019,.012,.004])*fade[:,None])
    h=BED+.00138*np.clip((width+.127-ax)*4.,0.,1.)*np.clip((BASE+.141-az)*4.,0.,1.)
    # A wrapping coat across the infield and sidelines with a shared physical
    # pitch. The vertex sequence is identical on either side of every seam.
    uv=np.column_stack(((x+.119*np.sin(z*.467)+origin)/1.78,(z+.11*np.sin(x*.589))/1.78))
    h[(tone==3)]=BED+.00138
    # Max shared height for points where white faces and acrylic meet.
    top=np.zeros(len(xx)*len(zz))
    np.maximum.at(top,v,h)
    h=top[v]
    vertices=np.column_stack((x+origin,h,z+MID,np.tile(Y,(len(x),1)),uv,col,np.ones(len(x))))
    vertices,f=scuffs(vertices,mapback.reshape(-1,4),origin)
    area=np.sum(np.diff(xx)[ix]*np.diff(zz)[iz])
    assert abs(area-4*(RUN*END-len(trees)*PIT*PIT))<1.e-5
    b=m.acrylic
    b.f.extend((f+len(b.v)).ravel().tolist())
    b.v.extend(vertices.tolist())


def tree_grate(m,x,z):
    """Split root grille with a mineral infill, quadrant seams and flush keepers."""
    f=Frame((x,0.,z))
    def point(t,r,h):
        u,v=cos(t),sin(t)
        d=r if r>0. else -r/max(abs(u),abs(v))
        return f(u*d,h,v*d)
    def segment(b,col,r,h,s,k,t,u):
        v=[point(t,r,h),point(t,s,k),point(u,s,k),point(u,r,h)]
        b.face(v,col,Y)
    for j in range(96):
        t=j*tau/96
        u=(j+1)*tau/96
        segment(m.cast,'735b42',.144,.016,.294,.017,t,u)
        segment(m.paint,'455859',.294,.017,.303,.021,t,u)
        segment(m.paint,'607471',.303,.021,.324,.021,t,u)
        # The five millimetres between grille and well expose the old
        # campus slab at a grazing angle unless the recesses have walls.
        segment(m.trim,'253439',.324,.016,.476,.016,t,u)
        mid=(t+u)*.5
        for r,sign in ((.324,1.),(.393,-1.),(.406,1.),(.476,-1.)):
            wall=[point(t,r,.016),point(t,r,.021),point(u,r,.021),point(u,r,.016)]
            m.trim.face(wall,'354746',(sign*cos(mid),0.,sign*sin(mid)))
        segment(m.paint,'536664',.476,.021,.492,.021,t,u)
        segment(m.paint,'445451',.492,.021,.499,.019,t,u)
        segment(m.cast,'858d83',.499,.019,-PIT+.022,.019,t,u)
        segment(m.paint,'415455',-PIT+.022,.019,-PIT,.019,t,u)
        for a,b in ((.324,.393),(.406,.476)):
            segment(m.paint,'667b75',a,.021,b,.021,t+.012,u-.012)
            for phi,sign in ((t+.012,-1.),(u-.012,1.)):
                side=[point(phi,a,.016),point(phi,a,.021),point(phi,b,.021),point(phi,b,.016)]
                m.trim.face(side,'354746',(-sign*sin(phi),0.,sign*cos(phi)))
        segment(m.paint,'455856',.393,.021,.406,.021,t,u)
    for s in (-1,1):
        for v in (-1,1):
            turn(m.metal,f(s*.433,.019,v*.433),Y,[(0,.021),(.003,.017)],ZINC,10)
            pin(m.trim,f(s*.433,.021,v*.433),f(s*.433,.023,v*.433),.008,INK,6)


def slab(b,f,c,u,v,x,z,h=BED):
    b.face([f(i,h,j) for i,j in ((u,v),(x,v),(x,z),(u,z))],c,Y)


def channel(m):
    """A single slotted channel along the natural joint between original slabs."""
    f=Frame((26.42,0.,MID))
    w=10.-RUN
    for s in (-1,1):
        slab(m.trim,f,'3c4d4a',s*w,-END,s*(w-.011),END)
        slab(m.cast,f,'939c95',s*(w-.011),-END,s*.0895,END)
        slab(m.metal,f,ZINC,s*.0895,-END,s*.0785,END,.0196)
    for j in range(40):
        a=-END+2*END*j/40.
        b=-END+2*END*(j+1)/40.
        corners=[(-.0785,a),(-.0785,b-.006),(.0785,b-.006),(.0785,a)]
        tone=('93a09c','889391','8d9996','8c9896')[j%4]
        m.drain.face([f(x,.0198,z) for x,z in corners],tone,Y,[(0,0),(1,0),(1,1),(0,1)])
        slab(m.trim,f,'3c4847',-.0785,b-.006,.0785,b)
        for s in (-1,1):
            pin(m.metal,f(.0837*s,.0182,a+.061),f(.0837*s,.0208,a+.061),.0053,IRON,8)


def perimeter(m):
    """Sleeved expansion joints and split footsills on the former grass gaps.
    None of the four openings has a raised rail or a crossing overhead bar."""
    f=Frame((26.42,0.,MID))
    for s in (-1,1):
        x=s*(RUN+10.)
        slab(m.trim,f,'4b5e54',x,-END,x+s*.011,END)
        for j in range(32):
            a=-END+2*END*j/32.
            b=-END+2*END*(j+1)/32.
            slab(m.cast,f,('899c91','94a29a','84968c')[j%3],x+s*.011,a,x+s*.1295,b-.005)
            slab(m.trim,f,'48564e',x+s*.011,b-.005,x+s*.1295,b)
        slab(m.trim,f,'405751',-20.,END*s,20.,(END+.012)*s)
        for j in range(40):
            a=-20.+j
            b=a+1.
            col=('9ea7a1','a6aca5','949e96','a4aa9f')[j%4]
            if -12.<=a<-8.:col='a8b8ac'
            slab(m.cast,f,col,a,(END+.012)*s,b-.005,s*19.972)
            slab(m.trim,f,'51625e',b-.005,(END+.012)*s,b,s*19.972)
        slab(m.paint,f,'677c72',-20.,s*19.972,20.,s*20.)
        for val in (-1,1):
            # Rolled edges down to the original campus pad. No overlapping caps.
            x,z=s*20.,val*20.
            m.cast.face([f(x,-.011,0.),f(x,BED,0.),f(x,BED,z),f(x,-.011,z)],'737e72',mul(f.x,s))
            m.cast.face([f(0.,-.011,z),f(0.,BED,z),f(x,BED,z),f(x,-.011,z)],'737e72',mul(f.z,val))


def ground(m):
    for x in COURTS:surface(m,x)
    for x,z in PITS:tree_grate(m,x,z)
    channel(m)
    perimeter(m)
    fallen_petals(m)


def scuffs(vertices,quads,origin):
    """Local heel arcs on the approach and behind the baselines. Subdivide a
    few actual floor polygons, retaining their exact four boundary segments.
    No new layer, repeated footprint tile or break in the normal map."""
    q=vertices[quads]
    dx=q[:,2,0]-q[:,0,0]
    dz=q[:,2,2]-q[:,0,2]
    x,z=np.abs(q[:,:,[0,2]].mean(1)-[origin,MID]).T
    valid=(dx>.216)&(dz>.238)&(np.ptp(q[:,:,1],1)<.00001)&(q[:,:,8].max(1)<.37)
    demand=.237*np.exp(-((z-12.34)/1.147)**2-(x/3.43)**2)
    demand+=.071*np.exp(-((z-5.948)/1.121)**2-(x/3.89)**2)
    demand+=.12*np.exp(-((z-16.87)/1.946)**2-(x/1.835)**2)
    demand+=.14*np.exp(-((z-1.319)/1.44)**2-((x-6.13)/1.076)**2)
    rng=np.random.default_rng(int(8577*origin))
    mark=valid&(rng.random(len(q))<demand)
    faces=quads[~mark][:,[0,1,2,0,2,3]].reshape(-1,3)
    patch=quads[mark]
    if not len(patch):return vertices,faces
    n=17
    v,u=np.mgrid[0:n,0:n].reshape(2,-1)/(n-1)
    u=.043+.914*u
    v=.043+.914*v
    weights=np.column_stack(((1.-u)*(1.-v),(1.-u)*v,u*v,u*(1.-v)))
    pts=weights@q[mark]
    # A turned heel leaves a thin crescent with skips in the deposit. A
    # little pale dust gathers on one edge. Most of the court stays clean.
    def draw(a,b):return rng.uniform(a,b,(len(patch),1))
    angle=draw(-pi,pi)
    side=np.cos(angle)*(u-.5)+np.sin(angle)*(v-.5)
    run=np.cos(angle)*(v-.5)-np.sin(angle)*(u-.5)
    arc=draw(-1.194,1.194)*side**2+draw(-.11,.11)
    wave=(run-arc)/draw(.039,.075)
    fade=(1.-(2.*u-1.)**6)*(1.-(2.*v-1.)**6)
    blur=np.exp(-(side/draw(.154,.332))**4)
    skip=.739+.118*np.sin(draw(57.,83.)*side)+.114*np.cos(run*38.+side)
    use=draw(.153,.326)*fade*blur*skip
    stain=np.exp(-wave**2)+.532*np.exp(-((wave-1.84)/.548)**2)
    dust=.372*np.exp(-((wave+.96)/.64)**2)
    pts[:,:,8:11]*=(1.-use*(stain-dust))[:,:,None]
    iv,iu=np.mgrid[0:n-1,0:n-1]
    grid=(iv*n+iu).ravel()[:,None]+[0,n,n+1,0,n+1,1]
    ids=np.arange(n*n).reshape(n,n)
    idx=[]
    start=len(vertices)
    for outer in patch:
        idx.extend((grid+start).reshape(-1,3))
        for j,edge in enumerate((ids[:,0],ids[-1,:],ids[::-1,-1],ids[0,::-1])):
            a=outer[j]
            idx.append((a,outer[(j+1)%4],start+edge[-1]))
            idx.extend((a,start+k,start+l) for k,l in zip(edge[1:],edge))
        start+=n*n
    return np.vstack((vertices,pts.reshape(-1,12))),np.vstack((faces,idx))


def fallen_petals(m):
    """A small windrow on the runoff, swept clear of the singles line."""
    rng=np.random.default_rng(512719)
    x,z=PITS[-1]
    for i in range(96):
        u=rng.normal(-.391,.677)
        v=rng.normal(.18,.739)+.17*u
        if max(abs(u),abs(v))<PIT+.047 or u>.623:continue
        a=rng.uniform(-pi,pi)
        f=Frame((x+u,BED,z+v),a)
        radius=rng.uniform(.009,.016)
        c=('dab7b1','e7c0c4','ecdad3','deabae','efd5cb')[i%5]
        points=[f(radius*r,h,radius*t) for r,h,t in
                ((-.983,.0008,.018),(-.24,.001,-.496),(.546,.0023,-.622),
                 (.91,.0032,-.385),(.773,.0021,.0),(.906,.004,.439),(.407,.0038,.607),
                 (-.397,.002,.372))]
        for a,b in zip(points,points[1:]+points[:1]):
            m.cloth.face([f(.0,.0019,.0),a,b],c,Y)
