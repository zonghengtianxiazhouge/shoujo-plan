"""The gate borders, blue mopheads, azaleas and the six clear tree pits."""
from math import cos, pi, sin, tau

import numpy as np
from campus_stock import DEEP,Frame,Timber,axes,box,rail
from nature.gltf import Geometry,local,transform,unit
from nature.hydrangea import broadleaf,floret,shoot
from nature.meadow import UP,direction
from nature.planting import azalea,hosta
from nature.wood import tube

PALETTE=(
    ((.949,.473,.129),(.99,.656,.273)),
    ((.259,.374,.864),(.553,.429,.897)),
    ((.892,.377,.452),(.967,.567,.641)),
    ((.811,.833,.628),(.718,.898,.768)),
)
GREEN=((.176,.342,.641),(.228,.386,.609),(.152,.264,.589),(.303,.411,.543))


def edging(m):
    # A low liner sits completely inside the existing hedge footprints.
    # Only the six on paving need a raised masonry edge; here a low stem
    # must not appear to spring out of solid stone.
    for name,x,y,z,a in m.sites:
        if not name.startswith('hedge'):continue
        f=Frame((x,0,z),a)
        if z==-75.042:
            box(m.trim,f,'4d5351',(0.,.057,0.),(1.823,.099,.622),.005)
            box(m.cast,f,'664d35',(0.,.083,0.),(1.729,.079,.521),.005)
            for s in (-1.,1.):
                for i in range(4):
                    box(m.cast,f,('bfb5a3','b7ac9b','bfb29b','bbaf9a')[i],
                        ((i-1.5)*.457,.092,.286*s),(.451,.157,.074),.008)
                box(m.cast,f,'c7bba6',(.877*s,.092,0.),(.08,.157,.498),.008)
        elif z in (-36.148,-36.286):
            box(m.cast,f,'70604a',(0,.018,0),(1.749,.063,.544),.013)
            for s in (-1.,1.):
                rail(Timber(m.wood,f,False),f,'8f684d',(0,.038,.284*s),(1.818,.118,.039),.006)
                rail(m.paint,f,DEEP,(s*.878,.038,0),(.042,.111,.533),.003)
                for t in (-1.,1.):
                    rail(m.paint,f,'42564d',(s*.795,.048,.307*t),(.065,.113,.014),.003)


def brush(seed,tint):
    # Upright with opposed leaves at successive nodes. Lower outward sprays
    # skirt the soil, upper ones shade the stems of the flower heads.
    rng=np.random.default_rng(seed)
    stem,leaf=Geometry(),Geometry()
    for j in range(10):
        t=j/9
        a=j*2.39996+rng.uniform(-.239,.239)
        out=direction(a)*rng.uniform(.87,1.12)*(.304-.229*t)
        high=rng.uniform(.273,.381)+.424*t
        root=direction(a)*.027-UP*.017
        tip=out+UP*high
        middle=(root+tip)*.5+direction(a+.69)*.043
        shoot(stem,leaf,root,middle,tip,a,np.array(tint)*(.69+.427*t),rng)
    return stem,leaf


def mophead(seed,colors):
    rng=np.random.default_rng(seed)
    petals,leaves,stems=Geometry(),Geometry(),Geometry()
    angle=rng.uniform(.141,.388)
    horizontal=direction(0)
    up=UP*cos(angle)+direction(pi/2)*sin(angle)
    right=direction(pi/2)*cos(angle)-UP*sin(angle)
    base=-up*.068
    shoot(stems,leaves,-UP*.331,-UP*.197+horizontal*.031,base,
          rng.uniform(0.,tau),np.array([.227,.402,.672]),rng,True)
    for sign in (-1.,1.):
        broadleaf(leaves,base-up*.028,(horizontal*.119*sign+right*.046-UP*.042),
                  right*.048*sign,UP*.033,np.array([.175,.326,.576]),1)
    count=39
    for j in range(count):
        a=j*2.39996+rng.uniform(-.093,.093)
        h=1.-(j+.5)*1.52/count
        spread=np.sqrt(1.-h*h)
        d=horizontal*cos(a)+right*sin(a)
        n=unit(d*spread+up*h*1.17)
        p=(d*spread+up*h*.854)*rng.uniform(.098,.117)
        hue=np.array(colors)*(.881+.141*h)*rng.uniform(.887,1.042)
        tube(stems,[base,p],[.0024,.0014],[.573,.67,.369],4)
        floret(petals,p,n,rng.uniform(.029,.038),hue,rng)
    return stems,leaves,petals


def shrubs(asset,sites):
    rng=np.random.default_rng(135621)
    tips=[[] for _ in range(8)]
    bushes=[[] for _ in range(4)]
    shrubs=Geometry()
    tuft=[]
    azaleas=[[],[]]
    # Each flower's measured centre and orientation is retained. Connect
    # its plumed upper shoot to a root of the matching hedge or planter.
    for name,x,y,z,a in sites:
        if name.startswith('hedge') or name=='streetPlanter':
            planter=name=='streetPlanter'
            pit=z==-75.042
            gate=z in (-36.148,-36.286)
            soil=.441 if planter else .121 if pit else .048 if gate else -.005
            root=local(x,z)+UP*soil
            axis=direction(a)
            across=direction(a+pi/2.)
            bases=[]
            for i in range(7):
                t=i-3
                q=root+axis*(t*(.17 if planter else .243)+rng.uniform(-.02,.02))
                q+=across*rng.uniform(-.044,.044)
                bases.append(q)
                height=rng.uniform(.242,.312) if planter else rng.uniform(.904,1.082)-soil-.032*abs(t)
                scale=rng.uniform(.512,.569) if planter else rng.uniform(.936,1.102)
                leaf_color=(i+rng.integers(4))%4
                bushes[leaf_color].append(transform(q,a+(i%2)*pi+rng.uniform(-.194,.194),
                    [scale,scale*(.739 if gate else .911),height]))
            if not planter and not pit and not gate and (z==-100.096 or abs(x-56.)<5.3):
                # Existing sheltered borders only. Leave the main walk clear.
                sign=1. if z==-100.096 or x==51.152 else -1.
                if x in (51.152,60.848):sign=1.
                for u in (-.575,.23):
                    q=root+axis*u+across*sign*.329
                    if min(np.linalg.norm(q-local(xx,zz)) for xx in (50.514,61.486)
                            for zz in (-43.687,-56.997,-70.307))<.401:continue
                    tuft.append(transform(q,rng.uniform(0.,tau),rng.uniform(.783,1.04)))
        elif name.startswith('hydrangea'):
            p=local(x,z)+UP*y
            parent=min(bases,key=lambda b:np.linalg.norm(b-p))
            assert np.linalg.norm((p-parent)[:2])<.402
            size=rng.uniform(.847,1.116) if not planter else rng.uniform(.553,.776)
            # On the smallest pot heads the tip assembly starts just
            # below the soil, as it would on a cutting.
            rise=min(size,(y-.44+.027)/.331) if planter else size
            support=p-UP*.331*rise
            if not planter:
                tube(shrubs,[parent-UP*.024,(parent+support)*.5-direction(a)*.026,support],
                     [.011,.008,.005],[.536,.576,.422],5)
            k=2*int(name[-1])+rng.integers(2)
            tips[k].append(transform(p,a,[size,size,rise]))
        elif name.startswith('meadow'):
            pit=y==.061
            p=local(x,z)+UP*(.065 if pit else -.003)
            if pit:
                center=local(x-.48,-75.683)+UP*.064
                phase=rng.uniform(0.,tau)
                for j in range(21):
                    d=direction(phase+2.39996*j)
                    q=center+d*rng.uniform(.486,.862)
                    tuft.append(transform(q,rng.uniform(0.,tau),rng.uniform(.734,1.147)))
                for j in range(6):
                    q=center+direction(phase+tau*j/6.)*.851
                    azaleas[j%2].append(transform(q,rng.uniform(0.,tau),rng.uniform(.884,1.066)))
            else:
                # Nest the lower plants against the tree, not over the walkway.
                if x in (50.804,61.196):
                    p+=(1. if x>56 else -1.)*.344*direction(0.)
                for j in range(10):
                    q=p+direction(2.39996*j)*rng.uniform(.087,.386)
                    if j%4:
                        tuft.append(transform(q,rng.uniform(0.,tau),rng.uniform(.749,1.116)))
                    else:
                        azaleas[j%2 if j else 1].append(transform(q,rng.uniform(0.,tau),rng.uniform(.881,1.151)))
    shrubs.emit(asset,'ShrubRoots',asset.bark)
    for i,poses in enumerate(bushes):
        stems,leaves=brush(14627+i,GREEN[i])
        stems.emit(asset,'Shoots'+str(i),asset.bark,poses)
        leaves.emit(asset,'LaceLeaves'+str(i),asset.leaf,poses,tilt=.123)
    for i,poses in enumerate(tips):
        stems,leaves,petals=mophead(43672+i,PALETTE[i//2][i%2])
        stems.emit(asset,'Panicle'+str(i),asset.bark,poses)
        leaves.emit(asset,'Buds'+str(i),asset.leaf,poses,tilt=.134)
        petals.emit(asset,'Mophead'+str(i),asset.bud,poses,tilt=.086)
    hosta(26631).emit(asset,'Hosta',asset.leaf,tuft,tilt=.145)
    for i,poses in enumerate(azaleas):
        stems,leaves,buds=azalea(87642+i,1+i)
        stems.emit(asset,'AzaleaStem'+str(i),asset.bark,poses)
        leaves.emit(asset,'AzaleaLeaf'+str(i),asset.leaf,poses,tilt=.106)
        buds.emit(asset,'Azalea'+str(i),asset.bud,poses,tilt=.084)
