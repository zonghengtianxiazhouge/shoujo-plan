"""Zelkova allee, sheltered maples and flowering trees at the plan roots."""
from math import cos, pi, sin, tau

import numpy as np
from nature.gltf import Geometry, local, transform, unit
from nature.meadow import direction, UP
from nature.transition import twigs
from nature.wood import branch, leaf, spray, tube

HEIGHT=(6.651,7.201,6.024,8.338)
WIDTH=(3.291,3.759,3.439,4.125)
TRUNK=(.154,.173,.166,.189)
SUN=((.154,.311,.642),(.244,.447,.723),(.414,.634,.814),(.681,.846,.884))
PINK=((.744,.301,.357),(.944,.474,.481),(.991,.615,.613),(1.,.761,.708))
LIGHTS=[local(x,z) for x in (50.514,61.486) for z in (-43.687,-56.997,-70.307)]
LIGHTS.extend(local(121.614,z) for z in (-56.567,-92.771,-128.975,-165.179,-201.383))


def blossom(flowers,p,normal,radius,tone,rng):
    """Five notched, shallow cups drawn from a warm calyx up to a pale rim."""
    u=unit(np.cross(normal,UP if abs(normal[2])<.91 else direction(0.)))
    v=np.cross(normal,u)
    phase=rng.uniform(0,tau)
    white=np.array([1.,.967,.939])
    for i in range(5):
        a=phase+i*tau/5.
        d=(u*cos(a)+v*sin(a))*rng.uniform(.86,1.08)*radius
        w=(u*sin(a)-v*cos(a))*.518*radius
        curl=normal*radius*rng.uniform(.14,.354)
        q=p+curl
        color=tone*rng.uniform(.914,1.062)
        lip=color*.696+white*.304
        flowers.add([p,q+d*.636-w,q+d*.976-w*.447,q+d*.883-curl*.277,
                     q+d*.976+w*.447,q+d*.636+w],[(0,2,1),(0,3,2),(0,4,3),(0,5,4)],
                     [color*[.767,.415,.58],color,lip,lip,lip,color])
    h=p+normal*radius*.181
    flowers.add([p+radius*.209*(u*cos(a)+v*sin(a)) for a in (0.,2.094,4.189)]+[h],
                [(0,1,3),(1,2,3),(2,0,3)],[[.854,.431,.149]]*3+[[1.,.821,.316]])


def sakura(seed,tone):
    """Pendant floral spurs on arched branches, with emerging bronze leaves."""
    rng=np.random.default_rng(seed)
    stems,leaves,flowers=Geometry(),Geometry(),Geometry()
    for i in range(9):
        a=i*2.399+rng.uniform(-.255,.255)
        d,w=direction(a),direction(a+pi/2)
        reach=d*rng.uniform(.329,.606)+UP*rng.uniform(-.247,.249) if i else UP*.381+d*.077
        bend=UP*rng.uniform(.026,.174)+w*rng.uniform(-.144,.137)
        knots=np.linspace(0.,1.,8)
        curve=np.outer(knots,reach)+np.outer(4.*knots*(1.-knots),bend)
        tube(stems,curve,np.linspace(.009,.001,len(curve)),[.564,.394,.371],4)
        for j,p in enumerate(curve[1:]):
            out=direction(a+(-1)**j*rng.uniform(.532,1.42))
            side=np.cross(UP,out)
            if j%3==0:
                length=rng.uniform(.082,.141)
                leaf(leaves,p,(out+UP*rng.uniform(-.49,.59))*length,
                     side*.358*length,UP*.021,
                     np.array([.516,.438,.337])*rng.uniform(.834,1.062),rng.integers(3))
            axis=unit(out+UP*rng.uniform(-1.056,1.026))
            spur=p+axis*rng.uniform(.026,.057)
            for k in range(2+(j+i)%2):
                n=unit(axis*.712+(UP*cos(k*2.399+j)+side*sin(k*2.399+j))*.967)
                q=spur+n*.032
                # A thin folded pedicel, backed by sepals at the junction.
                w0=side*.0021
                flowers.add([p-w0,p+w0,spur-w0,spur+w0,q-w0,q+w0],
                            [(0,1,2),(2,1,3),(2,3,4),(4,3,5)],[.286,.12,.082])
                blossom(flowers,q,n,rng.uniform(.027,.046),np.array(tone),rng)
    return stems,leaves,flowers


def shape(p,origin,high,radius,lantern,margin):
    """Leave daylight over the lanterns and clear the north windows."""
    q=(p-origin).copy()
    q[:2]*=min(1.,(radius-margin*.53)/max(.01,np.linalg.norm(q[:2])))
    q[2]=np.clip(p[2],2.73+.142*margin,high-.295)
    q+=origin
    if lantern is not None:
        r=np.linalg.norm((q-lantern)[:2])
        # Split the lower branches on either side of each lamp. Higher
        # shoots form a bridge above its glazed crown.
        if r<.54+margin and q[2]<4.978+.48*margin:
            q[2]=4.978+.48*margin+(1.-r/(.54+margin))*.173
    if origin[0]<local(99.,0.)[0] and origin[1]>local(0.,-98.)[1]:
        q[1]=max(q[1],local(0.,-98.514)[1]+margin*.778)
        q[1]=min(q[1],local(0.,-125.172)[1]-margin*.979)
    if origin[0]>local(229.,0.)[0] and any(abs(origin[1]-local(0.,z)[1])<1. for z in (-78.,-182.)):
        q[0]=max(q[0],local(226.416,0.)[0]+margin*1.132)
    return q


def tree(row,index,trunks,groups):
    name,x,_,z,yaw=row
    species=int(name[-1])
    high,radius=HEIGHT[species],WIDTH[species]
    pit=z==-75.683
    main=x in (49.816,62.184)
    bloom=species==2
    near=main or pit
    palette='Cherry' if bloom else 'Avenue' if near else 'Garden'
    rng=np.random.default_rng(17443+index*137)
    base=local(x,z)
    lantern=next((l for l in LIGHTS if np.linalg.norm(l-base)<2.321),None)
    track=x==119.483 and z==-101.306
    origin=base+UP*(.069 if pit else .021 if track else -.012 if z==-121.726 or x>110 else -.003)
    first=len(trunks.p)
    previous=[len(group) for group in groups[palette]]
    tangent=direction(yaw)
    drift=direction(yaw+1.716)
    tone=np.array([.642,.47,.386] if bloom else [.587,.55,.493])*rng.uniform(.884,1.16)
    for i in range(8):
        a=yaw+i*tau/8.+rng.uniform(-.138,.138)
        reach=direction(a)
        length=rng.uniform(.44,.835) if pit else rng.uniform(.296,.449) if track else rng.uniform(.369,.647)
        curve=np.array([origin+reach*.092+UP*.352,origin+reach*.201+UP*.089,
                  origin+reach*length*.758+direction(a+pi/2)*.044+UP*.014,
                  origin+reach*length-UP*.051])
        tube(trunks,curve,[.073,.081,.036,.011],tone*[.829,.812,.72],7)
    knee=2.206+rng.uniform(-.104,.15)
    leader=np.array([origin+UP*h+drift*u+tangent*v for h,u,v in (
        (-.083,.0,0.),(.074,.0,0.),(.287,.009,.009),(.798,.023,.005),
        (1.622,.041,-.015),(knee,.056,.013),(knee+.432,.118,-.044),
        (knee+.914,.132,-.145),(knee+1.476,.247,-.067))])
    radii=TRUNK[species]*np.array([1.619,1.436,1.145,.98,.91,.946,.789,.631,.398])
    tube(trunks,leader,radii,tone,15 if near else 12)
    count=19 if bloom else 17 if near else 14
    for j in range(count):
        level=j/(count-1)
        a=yaw+j*2.39996+rng.uniform(-.31,.31)
        radial=direction(a)
        # Height bands overlap. Asymmetric twins branch before the ends,
        # leaving legible spaces between the lower limbs from player height.
        arm=(.642+.113*sin(pi*level)-.405*level**3)*radius*rng.uniform(.77,1.158)
        h=high*(.483+.424*level)+.217*sin(2.*a+yaw)+rng.uniform(-.164,.214)
        p=origin+drift*(.167+.221*level)+radial*arm+UP*h
        root=leader[5+min(3,j*4//count)]
        end=shape(p,base,high,radius,lantern,.11)
        fork=branch(trunks,root,end,rng.uniform(.059,.091),rng,tone)
        # Keep each terminal socket attached. Every fan has a slightly
        # different size, sun exposure, tip direction and amount of sag.
        for k in range(4 if near else 3):
            if k==3 and not bloom and rng.random()<.33:continue
            joint=fork[(2,2,3,1)[k]]
            angle=a+(-.975,.959,.028,1.762)[k]+rng.uniform(-.228,.236)
            target=joint+direction(angle)*rng.uniform(.419,.823)+UP*rng.uniform(-.19,.562)
            tip=shape(target,base,high,radius,lantern,.514)
            twig=branch(trunks,joint,tip,rng.uniform(.024,.043),rng,tone)
            for v in range(2+int(bloom or (near and rng.random()<.49))):
                start=twig[2 if v==0 else 3]
                aim=angle+(-1.328,.322,1.675)[v]+rng.uniform(-.397,.396)
                reach=direction(aim)*rng.uniform(.145,.532)
                q=shape(start+reach+UP*rng.uniform(-.254,.423),base,high,radius,lantern,1.051)
                if np.linalg.norm(q-start)<.036:q[2]+=.081
                branch(trunks,start,q,rng.uniform(.011,.02),rng,tone)
                light=q[2]/high+.061*np.linalg.norm((q-base)[:2])+rng.normal(0.,.071)
                dye=0 if light<.715 else 1 if light<.848 else 2 if light<.989 else 3
                size=rng.uniform(.846,1.179)*(1.097 if not near or bloom else 1.)
                groups[palette][dye].append(transform(q,rng.uniform(0.,tau),
                    [size,size*rng.uniform(.834,1.19),size*rng.uniform(.815,1.253)]))

    if lantern is not None:
        # A leader can bow towards a lamp even if both tips clear it. Pull the
        # branch back over the root, including all attached terminal sockets.
        away=unit(origin-lantern)
        away[2]=0.
        def halo(p):
            h=p[:,2]
            side=np.linalg.norm((p-lantern)[:,:2],axis=1)
            k=np.clip((1.164-side)/.687,0.,1.)*np.clip((5.385-h)/.664,0.,1.)
            push=unit(p-lantern-UP*h[:,None]+away*.15)
            p+=(k*k*(3.-2.*k)*.596)[:,None]*push
        for p in trunks.p[first:]:halo(p)
        for prev,group in zip(previous,groups[palette]):
            for m in group[prev:]:halo(m[None,:3,3])


def grove(asset,sites):
    trunks=[Geometry() for _ in range(3)]
    groups={k:[[] for _ in SUN] for k in ('Avenue','Garden','Cherry')}
    for i,row in enumerate(r for r in sites if r[0].startswith('tree')):
        section=1 if row[1]==119.483 else 2 if row[1]==229.514 else 0
        tree(row,i,trunks[section],groups)
    for name,stems in zip(('SchoolTrunks','WestStand','EastStand'),trunks):
        stems.emit(asset,name,asset.bark)
    for key,colors,brush in [('Avenue',SUN,spray),('Garden',SUN,twigs),('Cherry',PINK,sakura)]:
        for i,(poses,color) in enumerate(zip(groups[key],colors)):
            parts=brush(40173+53*i,color)
            parts[0].emit(asset,key+'Sprigs'+str(i),asset.bark,poses)
            parts[1].emit(asset,key+'Leaves'+str(i),asset.leaf,poses,tilt=.134)
            if brush==sakura:
                parts[2].emit(asset,key+'Blossom'+str(i),asset.petals,poses,tilt=.087)
