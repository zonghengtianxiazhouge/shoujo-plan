"""A loop walk through a softly graded garden with a planted stone court."""
from math import pi, sin, cos, tau
from random import Random
import numpy as np

from public import (INK,CLOUD,HONEY,ROSE,LAKE,frame,lattice,hills,label,
                    waterpoint,flowering_tree,planting,flower,garden)
from detail import rgb
from town import tree, house

# The oval's centreline is the jog path in places.json.
CX,CZ = -2.32,-3.38
RX,RZ = 25.9,15.57


def adjust(name, group, p):
    if name.startswith(("Deciduous_","Distant_grove","Public_lawn","Near_hedge","Far_blue",
                        "Park_entry_plate","Park_entry_letters")):
        return False
    if name.startswith("Unmown_verges"):
        x,y,z=p.T
        margin=np.abs(np.hypot((x-CX)/RX,(z-CZ)/RZ)-1)
        apron=(np.abs(x-.327)<.772)&(np.abs(z-4.44)<1.46)
        p[(margin<.12)|apron,1]=-.017
    if name.startswith("Fountain_"):
        p[:,1]-=.039
    if name.startswith("Promenade_luminaire_3"):
        p[:,2]+=.683


def soil(x,z):
    """Grade away from paved strips only; root trees on this same function."""
    def ease(u):
        t=np.clip(u,0,1)
        return t*t*(3-2*t)
    r=np.hypot((x-CX)/RX,(z-CZ)/RZ)
    gain=ease((np.abs(r-1)-.143)/.24)*ease((np.abs(x)-7.6)/5.4)
    gain*=ease((np.abs(z+3.9)-3.6)/5.6)*ease((36-np.abs(z))/4)
    gain*=ease((45-np.abs(x))/5)*ease((np.abs(z-21)-1.9)/5)
    return gain*(.60+.27*np.cos(x*.24+z*.28)+.32*np.sin(x*.178+z*.06))


def grove():
    trees=[(-6.31,6.34,6.88),(1.3,6.94,6.14),(3.5,2.21,7.87),
           (-8.03,1.96,7.18),(7.34,-7.34,9.13),(-7.51,-7.21,6.26),
           (-3.89,-10.81,6.52),(5.78,-11.69,6.99),(-10.13,4.36,8.57),
           (1.47,17.65,7.91),(-8.65,16.85,7.72),(-7.8,27.2,7.76),(3.17,25.47,7.27)]
    rng=Random(42)
    for _ in range(170):
        x,z=rng.uniform(-42,42),rng.uniform(-32,32)
        r=np.hypot((x-CX)/RX,(z-CZ)/RZ)
        if abs(x)<7 or abs(z+3.89)<2.6 or abs(z-21)<1.4 or abs(r-1)<.24:
            continue
        if all((x-u)**2+(z-v)**2>23 for u,v,h in trees):
            trees.append((x,z,rng.uniform(4.91,10.17)))
    # A looser perimeter grove partly screens the road and low-rise skyline.
    for i in range(14):
        x=-40+i*6.2
        for s in [-1,1]:
            if abs(x)<4.6:
                continue
            z=s*rng.uniform(26.2,34)
            if all((x-u)**2+(z-v)**2>11 for u,v,h in trees):
                trees.append((x,z,rng.uniform(5,10.7)))
        for s in [-1,1]:
            u=s*rng.uniform(35.8,41)
            z=x*.81
            if abs(z-21)>1 and all((u-a)**2+(z-b)**2>9 for a,b,h in trees):
                trees.append((u,z,rng.uniform(4.87,9.18)))
    return trees


def lawn(d,trees):
    z,x=np.meshgrid(np.linspace(-36,36,74),np.linspace(-45,45,93))
    h=soil(x,z)
    xyz=np.stack((x,h,z),axis=-1)
    ux,uz=np.gradient(h)
    n=np.stack((-ux,np.ones_like(h),-uz),axis=-1)
    n/=np.linalg.norm(n,axis=-1,keepdims=True)
    mix=np.clip(.516+.24*np.sin(x*.51+z*.214)+.14*np.cos(x*.294+z*.793)+h*.263,0,1)
    grass=rgb("507e55")+(rgb("a8ad57")-rgb("507e55"))*mix[:,:,None]
    for a,b,c in trees:
        r2=((x-a)**2+(z-b)**2)/c**2
        shade=np.exp(-r2*7)*.41+np.exp(-r2*68)*.43
        grass*=1-shade[:,:,None]*[.83,.83,.53]
    lattice(d,xyz,n,grass,"Grass")
    u=np.linspace(-tau,0,161)
    nx,nz=RZ*np.cos(u),RX*np.sin(u)
    length=np.hypot(nx,nz)
    v=np.array([-1.43,-1.34,-.99,.99,1.34,1.43])[:,None]
    x=CX+RX*np.cos(u)+nx*v/length
    z=CZ+RZ*np.sin(u)+nz*v/length
    height=np.full_like(x,.032)
    height[[0,-1]]=.003
    color=[rgb(q) for q in ("6f6a57","ad9779","dbbd95","dbbd95","ad9779","6f6a57")]
    lattice(d,np.stack((x,height,z),axis=-1),[0,1,0],np.array(color)[:,None],"Asphalt")


def border(d):
    hills(d,68,67)
    for s in [-1,1]:
        d.box((0,-.03,s*39.21),(136,.051,6.3),"444862","Asphalt")
        d.box((s*48.11,-.03,0),(6.2,.051,71.97),"4a5063","Asphalt")
        for j in range(-5,6):
            x=j*10+.33*sin(4*j)
            house(d,x,0,s*(48.2+j%3),7.72,6.124+(j%3)*1.12,7.19,84+j*s,
                  0 if s<0 else pi,s>0 and abs(x)<13)
        for j in range(-3,4):
            house(d,s*56.2,0,10.91*j,8.33,7.8-(j%2)*1.79,8.14,52+j,-s*pi/2,False)
        for j in range(-34,32,3):
            d.box((s*44.87,.392,j+1.5),(.161,.77,3),"897967","Stucco")
            d.box((s*44.87,.788,j+1.5),(.224,.069,3),"d0b89e")
        for v in [-1,1]:
            d.box((v*26,.368,s*35.82),(37.88,.73,.196),"a89e82","Stucco")
            d.box((v*26,.75,s*35.82),(37.91,.081,.261),"bda88b")
    for j in range(-4,5):
        d.box((0,.001,39.13+j*.649),(3.064,.009,.327),CLOUD,"Asphalt")


def bins(d,x,z,yaw=0):
    with frame(d,(x,.01,z),yaw) as b:
        for s in [-1,1]:
            k=s*.178
            b.box((k,.33,0),(.33,.65,.297),LAKE if s>0 else INK)
            b.soft((k,.655,0),(.35,.209,.321),"57756e","Metal")
            b.box((k,.647,.164),(.226,.066,.034),INK)
            b.box((k,.422,.156),(.151,.134,.01),CLOUD)
            b.line([(k,.467,.167),(k+.054,.38,.167),(k-.048,.38,.167),(k,.467,.167)],.009,LAKE)


def entrance(d):
    d.box((-3.06,.007,23.41),(12.76,.027,4.86),"c89577","Asphalt")
    for s in [-1,1]:
        x=-3.663+s*5.56
        d.box((x,.414,21),(6.21,.83,.331),"b99b79","Stucco")
        d.box((x,.873,21),(6.29,.087,.406),CLOUD)
        for v in range(4):
            h=.208*v
            d.box((x,h,21.169),(6.17,.009,.012),"8f7771")
            for i in range(9):
                u=x-2.949+.683*i+.32*(v%2)
                d.box((u,h+.102,21.169),(.012,.207,.012),"8f7771")
        garden(d,x-2.76,0,20,.653,0,9,65+s)
    # Illumination plaque and inset trails map.
    d.box((-.009,.554,21.19),(1.92,.406,.049),LAKE)
    label(d,(-.029,.558,21.217),"町の公園",.274)
    d.box((-1.443,.909,21.249),(.357,.33,.031),INK)
    label(d,(-1.443,.961,21.266),"南口",.112)
    label(d,(-1.443,.834,21.266),"6→22",.054,HONEY)
    with frame(d,(-7.41,1.49,21.29)) as f:
        f.box((0,0,0),(2.27,1.2,.103),INK)
        f.box((0,0,.056),(2.22,1.15,.017),CLOUD)
        f.box((0,.635,0),(2.50,.094,.467),LAKE)
        for i in [-1,1]:
            f.box((i,-1.04,0),(.088,.95,.066),INK)
        f.box((-.379,0,.071),(1.36,1.05,.008),"80ac86")
        f.line([(-.982,.023,.080),(.222,.023,.080)],.023,CLOUD)
        f.line([(-.426,-.476,.080),(-.454,-.299,.080),(-.34,.238,.080),(-.374,.47,.080)],.023,CLOUD)
        f.line([(-.398+.446*sin(t),.019+.285*cos(t),.079) for t in np.linspace(0,tau,26)],.031,CLOUD)
        f.soft((-.436,.023,.088),(.098,.095,.035),"52a6cb","Studio",1)
        f.soft((-.442,-.384,.088),(.074,.072,.036),ROSE,"Studio",1)
        label(f,(.69,.408,.075),"町の公園",.13,INK)
        for j,c in enumerate([LAKE,HONEY,ROSE]):
            h=.186-.157*j
            f.box((.46,h,.071),(.081,.069,.009),c)
            label(f,(.804,h,.076),["北口","川→","南口"][j],.085,INK)
        label(f,(.74,-.39,.076),"06→22",.084,INK)
    bins(d,1.737,21.56)


def court(d):
    # Tessellated border, with copper rosettes below the water jets.
    for i in range(80):
        t= i*tau/80
        def point(a,r,v=.04):
            return (-4.10+r*cos(t+a),v,-3.72+r*sin(t+a))
        d.quad([point(.002,2.79),point(.076,2.79),point(.076,3.012),point(.002,3.012)],
               ["e5cab3","b77b5a","dca88d","c38d6a"][i%4],"Asphalt")
        if not i%2:
            d.quad([point(0,1.471,.485),point(.076,1.471,.485),point(.076,1.471,.346),point(0,1.471,.346)],
                   [LAKE,"c58e54",CLOUD][i%3])
    rng=Random(71)
    # Bubbly crests of smaller streams around the central bronze head.
    for i in range(13):
        t=i*2.4
        r=.129+.012*i
        d.line([(-4.10+r*u*sin(t),1.01+u*(1-u)*(1.93-.06*i),
                 -3.72+r*u*cos(t)) for u in np.linspace(0,1,10)],.015,"afeef3","Jet")
    for _ in range(76):
        t=rng.random()*tau
        p=-4.10+rng.uniform(.04,.27)*sin(t)
        q=-3.72+rng.uniform(.04,.27)*cos(t)
        h=rng.uniform(1.04,1.48)
        d.quad([(p,h,q),(p-.006,h-.014,q),(p,h-.023,q),(p+.006,h-.014,q)],
               "fff4e5","Jet")
    # A light pergola offers shelter beside the drinking point.
    with frame(d,(-10.076,0,-.585)) as a:
        a.box((0,.041,0),(4.45,.091,2.39),"bb997f","Asphalt")
        for s in [-1,1]:
            for u in [-1,1]:
                a.box((1.88*s,1.39,.925*u),(.14,2.67,.14),"8c6053","WoodY")
            a.box((0,2.76,s*.925),(4.55,.188,.14),"98614d","WoodX")
            a.box((1.903*s,2.56,0),(.124,.147,1.91),"75544b","WoodZ")
        for i in range(14):
            a.box((-2.09+i*.32,2.91,0),(.094,.17,2.62),"ae714b","WoodZ")
        waterpoint(a,-1.46,.086,.251,pi)
        from public import bench
        bench(a,.603,.086,.301,pi)
    bins(d,3.62,-9.387,-pi/2)
    with frame(d,(2.04,0,-1.55),-1.03) as a:
        a.box((0,.92,0),(.09,1.84,.09),"846154","WoodY")
        for i,text in enumerate(["北口→","←南口"]):
            a.box((0,1.608-i*.237,.048),(.689,.22,.066),LAKE)
            label(a,(0,1.608-i*.237,.083),text,.157)


# Head positions of these path luminaires are also registered in places.json.
LAMPS = [(1.13,3.04),(-6.74,-1.48),(1.01,25.17),(19.90,-.82),(9.64,6.72),
         (-.35,8.62),(-10.79,7.73),(-19.27,4.34),(-23.89,-.31),(-21.49,-9.43),
         (-14.28,-13.48),(-5.73,-15.21),(6.15,-14.49),(14.63,-11.1),(19.25,-6.8)]


def lanterns(d):
    for x,z in LAMPS:
        with frame(d,(x,soil(x,z),z)) as f:
            f.box((0,.082,0),(.31,.218,.31),"9e8a72","Stucco")
            f.line([(0,.172,0),(0,.927,0)],.121,INK)
            f.line([(0,.87,0),(0,2.625,0)],.077,INK)
            f.box((0,2.634,0),(.222,.056,.222),INK)
            f.box((0,2.778,0),(.216,.276,.216),"ffe8bd","LampCity")
            f.box((0,2.943,0),(.34,.047,.34),INK)
            f.box((0,2.983,0),(.277,.049,.277),"51616a")
            for s in [-.105,.105]:
                for u in [-.105,.105]:
                    f.box((s,2.781,u),(.018,.263,.018),INK)


def park(d):
    trees=grove()
    lawn(d,trees)
    border(d)
    entrance(d)
    court(d)
    lanterns(d)
    for i,(x,z,h) in enumerate(trees):
        y=soil(x,z)-.043
        if i in [0,3,9] or i%7==6:
            flowering_tree(d,x,y,z,h,314+i)
        elif i%3==1:
            # A slender variety with a deeper, more upright crown.
            with frame(d,(x,y,z)) as t:
                tree(t,0,0,0,h,430+i)
                for fragments in t.batches.values():
                    for v in fragments:
                        v[:,[0,2]]*=.61
        else:
            tree(d,x,y,z,h,107+i)
        if i>12:
            planting(d,x,y,z,2.8,1.06,2.1,i)
    garden(d,1.01,0,7.05,.132,-.669,12,535)
    garden(d,4.87,0,-6.89,.407,-.498,13,865)
    garden(d,-.40,0,-9.48,-.67,.32,12,612)
    garden(d,-4.19,0,.59,-.2,.61,13,431)
    garden(d,-4.89,0,2.07,-.14,.62,11,106)
    canopy_tips(d)
    # Fallen blossoms under the flowering trees, drifting onto the gravel.
    leaf_rng=Random(316)
    for a,b,level in [(-6.31,6.34,.025),(-8.03,1.96,.038),(-3.89,-10.81,.037)]:
        for _ in range(155):
            x,z=a+leaf_rng.gauss(1,1.4),b+leaf_rng.gauss(.24,1.23)
            h=level+.004
            d.quad([(x-.017,h,z),(x,h,z+.017),(x+.026,h+.005,z-.022),
                    (x,h,z-.019)],"ffa4aa","Scenery")
    rng=Random(89)
    # Patches of daisies on the turn of the walk, rather than a regular grid.
    for x,z in [(1.18,2.07),(2.15,-.51),(-3.59,1.49),(-.616,-10.118),(-7.66,-6.15),
                (-6.62,18.88),(-1.16,19.531),(-3.92,.06),(2.01,6.418)]:
        for j in range(48):
            angle=rng.random()*tau
            n=np.array([.410*cos(angle),.912,.410*sin(angle)])
            p=np.array([x+rng.gauss(0,.29),rng.uniform(.062,.27),z+rng.gauss(0,.34)])
            q=p-[.044*cos(angle),p[1],.044*sin(angle)]
            side=np.array([.019*cos(angle),0,.019*sin(angle)])
            d.quad([q,(p+q)/2+side,p,(p+q)/2-side],"589441","Leaf")
            flower(d,p,n,.028,["fff0b0","fed483","ffdee4"][j%3])


def canopy_tips(d):
    """Fine leaves grow out of the broad mass at the two close viewing spots."""
    rng=np.random.default_rng(813)
    v=np.concatenate(d.batches["Leaf"]).reshape(-1,3,9)
    p=v.mean(axis=1)
    x,y,z=p[:,:3].T
    selected=(abs(x)<12)&(abs(z)<12)&((y>.1)&(y<.9)|(y>2.7))
    tris=v[selected]
    if not len(tris):
        return
    # Area-weighted barycentric scattering, denser at the small flowering hedges.
    normal=np.cross(tris[:,1,:3]-tris[:,0,:3],tris[:,2,:3]-tris[:,0,:3])
    density=np.linalg.norm(normal,axis=-1)*np.where(tris[:,0,1]<.9,12,1)
    tris=tris[rng.choice(len(tris),10240,p=density/density.sum())]
    weights=rng.dirichlet([1,1,1],len(tris))[:,:,None]
    mid=(tris*weights).sum(axis=1)
    axis=mid[:,3:6]
    t=axis*.83+rng.normal(0,.55,axis.shape)
    s=np.cross(t,rng.normal(0,1,axis.shape))
    mul=np.where(mid[:,1:2]<.9,.056,.115)
    t*=mul/np.linalg.norm(t,axis=-1,keepdims=True)
    s*=mul*.322/np.linalg.norm(s,axis=-1,keepdims=True)
    pts=np.repeat(mid[:,None,:],4,axis=1)
    pts[:,0,:3]-=t*.18
    pts[:,1,:3]+=t*.53+s
    pts[:,2,:3]+=t*1.25
    pts[:,3,:3]+=t*.51-s
    pts[:,:,6:]*=rng.uniform(.75,1.82,(len(tris),1,1))
    d.batches["Leaf"].append(pts[:,[0,1,2,0,2,3]].reshape(-1,9))
