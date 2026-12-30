"""Serrata, yellow lacecap, liriope, star jasmine and potted mopheads."""
from math import cos, pi, sin, tau

import numpy as np

from yard_hardscape import LEVEL
from campus_beds import brush, mophead, GREEN, PALETTE
from campus_trees import blossom
from nature.gltf import Geometry, transform, unit
from nature.herbage import sickle
from nature.hydrangea import broadleaf, floret, shoot
from nature.meadow import UP, direction
from nature.planting import hosta, groundcover, azalea
from nature.wood import tube


def goldens(seed,tone):
    """Cupped sterile florets on hinged stems around a warm, tighter centre."""
    rng=np.random.default_rng(seed)
    petals,leaves,stems=Geometry(),Geometry(),Geometry()
    stem=-UP*.077
    shoot(stems,leaves,-UP*.331,-UP*.204+direction(.57)*.041,stem,
          rng.uniform(0,tau),np.array([.269,.419,.624]),rng,True)
    normal=unit(UP+direction(pi*.5)*rng.uniform(.37,.63))
    left=direction(0.)
    front=np.cross(normal,left)
    # The outer row is larger and not rotationally aligned with the row
    # behind it. No solid sphere is used as a core.
    for j in range(38):
        t=j/37.
        a=j*2.39996+rng.uniform(-.09,.09)
        radial=left*cos(a)+front*sin(a)
        q=normal*(.079-.105*t)+radial*(.121*np.sqrt(t))
        n=unit(normal*(1.04-1.247*t)+radial*np.sqrt(t))
        joint=q*.631+stem*.31
        p=q+normal*rng.uniform(-.014,.012)
        tube(stems,[stem,joint,p],[.0026,.0019,.0011],[.661,.673,.294],5)
        tint=np.array(tone)*rng.uniform(.91,1.069)
        if j<8:tint=tint*.656+np.array([.976,.799,.308])*.344
        floret(petals,p,n,rng.uniform(.024,.032)+t*.011,tint,rng)
    for i in range(5):
        a=i*tau/5.+.381
        d=direction(a)
        broadleaf(leaves,stem,d*.143-UP*.058,direction(a+.5*pi)*.047,UP*.036,
                  np.array([.291,.444,.549])*rng.uniform(.822,1.044),i%3)
    return stems,leaves,petals


def liriope(seed):
    """Arching ribbons, paler along the outside of the crown."""
    rng=np.random.default_rng(seed)
    blades=Geometry()
    for j in range(29):
        t=j/28
        a=j*2.4+rng.uniform(-.34,.34)
        root=direction(a)*rng.uniform(.005,.043)-UP*.005
        tint=np.array([.182,.321,.083] if j%7 else [.351,.422,.131])*rng.uniform(.84,1.12)
        sickle(blades,root,a,rng.uniform(.154,.242)*(1.-.621*t),
               .041+.192*t,rng.uniform(.005,.011),
               rng.uniform(.099,.161)*(1.-.487*t),rng.uniform(-.23,.25),
               rng.uniform(-.911,.86),tint)
    return blades


def vine(h,side,rng,stems,leaf,buds):
    """Thin tubular stems wind around two wire supports. Pair each flower with a node."""
    start=h.at(4.984*side,-.019,.125)
    along=direction(h.yaw-pi*.5)
    toward=-direction(h.yaw)*side
    for j in range(4):
        k=(-1 if j<2 else 1)
        phase=rng.uniform(0,tau)
        high=(1.86,1.51,2.136,1.712)[j]+rng.uniform(-.113,.014)
        pts=[]
        for t in np.linspace(0.,1.,32):
            s=phase+t*13.33
            reach=k*(.194 if j%2==0 else .107)*min(1.,t*3.)+.049*sin(s*.519)
            p=start+along*(reach+.031*cos(s))+toward*(.038+.033*sin(s))+UP*(t*high)
            pts.append(p)
        tube(stems,pts,np.linspace(.008,.002,len(pts)),[.566,.622,.326],6)
        for m,p in enumerate(pts[3:]):
            for sign in (-1.,1.):
                d=unit(along*sign+toward*rng.uniform(.01,.81)+UP*rng.uniform(-.46,.35))
                length=rng.uniform(.086,.159)
                w=unit(np.cross(d,UP))*.337*length
                col=np.array([.252,.364,.506])*(.721+.396*m/28.)*rng.uniform(.79,1.11)
                broadleaf(leaf,p,d*length,w,UP*.031,col,rng.integers(3))
            if m>7 and rng.random()<.156:
                d=unit(toward+along*rng.uniform(-1.,1.)+UP*rng.uniform(.0,.68))
                q=p+d*rng.uniform(.071,.122)
                tube(stems,[p,q],[.0022,.0012],[.626,.682,.387],4)
                blossom(buds,q,d,rng.uniform(.021,.031),np.array([.891,.877,.671]),rng)


def garden_tips(h,side,rng,stems,leaves,petals):
    # A flowering runner fans out over the lowest rung. The upper tiers
    # have separate axial buds, not a straight row of identical leaf pairs.
    along=direction(h.yaw-pi*.5)
    toward=-direction(h.yaw)*side
    origin=h.at(4.984*side,-.022,.125)
    for j in range(8):
        start=origin+along*rng.uniform(-.091,.072)
        high=.421+.163*j+rng.uniform(-.047,.01)
        sign=1 if j%2 else -1
        k=.117+.025*(j%3)
        elbow=start+along*k*sign+UP*high
        tip=elbow+along*sign*rng.uniform(.172,.262)+toward*rng.uniform(.027,.129)
        tip+=UP*rng.uniform(-.019,.147)
        knots=np.linspace(0.,1.,7)
        curve=[start,(start+elbow)*.5+toward*.029,elbow]
        for t in knots[1:]:
            curve.append(elbow*(1.-t)+tip*t+UP*(t*(1.-t)*.325))
        tube(stems,curve,np.linspace(.005,.0017,len(curve)),[.465,.59,.311],5)
        for i,q in enumerate(curve[2:]):
            a=unit(toward+along*rng.uniform(-1.,1.)+UP*((-1.)**i)*.473)
            w=unit(np.cross(a,UP))
            reach=rng.uniform(.073,.145)
            broadleaf(leaves,q,a*reach,w*.338*reach,UP*.034,
                      np.array([.267,.436,.512])*rng.uniform(.826,1.041),rng.integers(3))
        if j%3==2:continue
        for j0 in range(4):
            a=unit(toward+.853*(along*cos(j0*1.569)+UP*sin(j0*1.569)))
            bud=tip+a*rng.uniform(.034,.052)
            tube(stems,[tip,bud],[.0015,.0009],[.529,.592,.341],4)
            blossom(petals,bud,a,rng.uniform(.021,.029),np.array([1.,.917,.749]),rng)


def pot_collar(stems,leaves,root,r,h,rng):
    # Long lower leaves droop independently of the four flower heads.
    for i in range(18):
        a=i*2.3997+rng.uniform(-.156,.192)
        radial=direction(a)
        start=root+radial*.024-UP*.014
        t=i/17.
        tip=start+radial*rng.uniform(.018,.042)+UP*(.095+h*.214*t)
        tube(stems,[start,tip],[.0038,.0021],[.538,.608,.352],5)
        reach=(.727-.236*t)*r*rng.uniform(.781,1.057)
        limb=radial*reach+UP*reach*(.77*t-.32)
        broadleaf(leaves,tip,limb,direction(a+pi*.5)*reach*.415,UP*.347*reach,
                  np.array([.222,.437,.542])*rng.uniform(.658,1.11),rng.integers(3))


def workroom(asset):
    from outbuildings import ANNEX, TROUGHS
    from nature.gltf import local
    poses=[[],[]]
    under=[]
    rng=np.random.default_rng(278061)
    for index,(x,w) in enumerate(TROUGHS):
        count=3+index
        for j in range(count):
            a=x+(j-.5*(count-1))*.287
            u,y,z=ANNEX(a,.268,2.106+rng.uniform(-.033,.036))
            p=local(u,z)+UP*y
            poses[(index+j)%2].append(transform(p,rng.uniform(0,tau),
                              [rng.uniform(.728,.926),.711,rng.uniform(1.063,1.447)]))
            bx,by,bz=ANNEX(a,.268,2.105)
            under.append(transform(local(bx,bz)+UP*by,rng.uniform(0,tau),.638))
    for i,group in enumerate(poses):
        twigs,leaves,flowers=azalea(45307+i,1+i)
        twigs.emit(asset,'YardAzaleaStem'+str(i),asset.bark,group)
        leaves.emit(asset,'YardAzaleaLeaf'+str(i),asset.leaf,group,tilt=.119)
        flowers.emit(asset,'YardAzaleaFlower'+str(i),asset.bud,group,tilt=.077)
    hosta(68647).emit(asset,'YardAzaleaRoot',asset.leaf,under,tilt=.141)


def shrubs(asset,houses):
    rng=np.random.default_rng(64123)
    detail=np.random.default_rng(29176)
    stems,leaves,petals=Geometry(),Geometry(),Geometry()
    tips=[[] for _ in range(8)]
    bushes=[[] for _ in range(4)]
    ground,under,fans=[],[],[]
    def flower(index,p,a,root,r,height=None):
        # Retain a short exposed green stem between the twig and the root,
        # including the smaller potted varieties at the four entrances.
        height=r if height is None else height
        support=p-UP*(.331*height)
        assert support[2]>root[2]+.007,(root,support)
        k=int(index*2+rng.integers(2))
        mid=.53*root+.47*support+direction(a)*min(.034,.5*(support[2]-root[2]))
        t=np.linspace(0.,1.,6)
        path=[root*(1.-u)**2+2.*mid*u*(1.-u)+support*u*u for u in t]
        tube(stems,path,np.linspace(.009,.0042,6),[.564,.583,.368],6)
        if r>.72:
            for j,q in enumerate(path[2:]):
                heading=a+j*2.3997
                size=detail.uniform(.111,.171)
                grow=direction(heading)*size+UP*(.045-.016*j)
                broadleaf(leaves,q,grow,direction(heading+pi/2.)*.396*size,
                         UP*.044,np.array([.242,.398,.593])*detail.uniform(.735,1.),detail.integers(3))
        tips[k].append(transform(p,a,[r,r,height]))
    for h in houses:
        for side in (-1.,1.):
            vine(h,side,rng,stems,leaves,petals)
            garden_tips(h,side,detail,stems,leaves,petals)
        for k,x,ground_y,z,r,high,blooms in h.pottery():
            base=h.at(x,ground_y+.912*high,z)
            pot_collar(stems,leaves,base,r,high,detail)
            for j,(u,y,v) in enumerate(blooms):
                # The sash above the pots at Shiori's house is at .56 m.
                # The step and Rina's posts must remain free at ankle level.
                if h.index==3 and x<0:y=.409+y*.117
                dx=u*(.534 if abs(x-.969)<.01 else .627)
                dz=v*(.621 if h.index!=3 else .523)
                if abs(x-.969)<.01:dx=max(-.026,dx)
                p=h.at(x+dx,y,z+dz)
                a=h.yaw+j*2.3997+rng.uniform(-.461,.363)
                size=rng.uniform(.451,.557) if h.index!=3 or x>0 else rng.uniform(.406,.469)
                rise=min(size,(y-base[2]-.026)/.331)
                flower(k,p,a,base-UP*.016+direction(a)*.034,size,rise)
            under.append(transform(base-UP*.008,h.yaw+rng.uniform(0,tau),r*1.59))
        for name,x,y,z,a in h.rows:
            if name.startswith('hedge'):
                roots=[]
                rear=z< -9.
                for i in range(7):
                    u=x+.234*(i-3)+rng.uniform(-.012,.012)
                    end=(i==0 and x< -4. or i==6 and x>4.) and not rear
                    gate=(i==6 and -2.4<x<-2. or i==0 and 2.<x<2.4) and not rear
                    if gate or end:u-=.109*np.sign(u) if end else -.11*np.sign(u)
                    v=z+rng.uniform(-.079,.057)*(.377 if not rear else 1.)
                    root=h.at(u,-.016 if rear else LEVEL[h.index]-.004,v)
                    roots.append(root)
                    k=int(rng.integers(4))
                    height=rng.uniform(.86,1.02)-(.093 if gate or end else 0.)
                    # The narrow axis faces the returns and entry columns.
                    width=.594 if gate or end else rng.uniform(.856,1.024)
                    angle=h.yaw+(i%2)*pi+rng.uniform(-.126,.126)
                    depth=rng.uniform(.799,.932)*(.848 if not rear else 1.)
                    bushes[k].append(transform(root,angle,[width,depth,height]))
                    if i%2:
                        tuft=h.at(u,-.012 if rear else LEVEL[h.index]-.012,z+(.144 if rear else .059))
                        under.append(transform(tuft,rng.uniform(0,tau),rng.uniform(.655,.836)*(.918 if not rear else 1.)))
            elif name.startswith('hydrangea') and z< -9.:
                p=h.at(x,y,z)
                root=min(roots,key=lambda q:np.linalg.norm(p-q))
                flower(int(name[-1]),p,h.yaw+a,root,rng.uniform(.884,1.016))
            elif name.startswith('hydrangea') and z>2.3:
                u=np.sign(x)*np.clip(abs(x),1.624,4.782)
                v=3.018+(z-3.018)*.821
                p=h.at(u,y+detail.uniform(-.047,.025),v)
                root=min(roots,key=lambda q:np.linalg.norm(p-q))
                flower(int(name[-1]),p,h.yaw+a,root,rng.uniform(.868,1.075))
            elif name.startswith('meadow') and z<0:
                for j in range(5):
                    q=h.at(x+.157*(j-2)+rng.uniform(-.056,.052),-.009,z+rng.uniform(-.077,.068))
                    group=fans if j%2 else ground
                    group.append(transform(q,rng.uniform(0,tau),rng.uniform(.685,.943)))
            elif name.startswith('meadow'):
                # Shift only within the drip so the new drainage grates stay visible.
                station=np.sign(x)*3.219
                for j in range(3):
                    d=x-station+.136*(j-1)+rng.uniform(-.027,.033)
                    if abs(d)>1.2:continue
                    q=h.at(station+d,.025,rng.uniform(3.402,3.526))
                    angle=rng.uniform(0,tau)
                    if j==1 or rng.random()<.22:
                        fans.append(transform(q,angle,rng.uniform(.593,.84)))
                    else:ground.append(transform(q,angle,rng.uniform(.62,.935)))
    from nature.gltf import local
    # Original pink heads and planted axes. The crowns spring directly
    # from soil, including the low first leaves visible beside the street.
    for f,blooms,_ in houses[3].verge:
        roots=[]
        for j in range(7):
            u=(j-3)*.226
            x,y,z=f(u,.102,detail.uniform(-.071,.092))
            root=local(x,z)+UP*y
            roots.append(root)
            bushes[detail.integers(4)].append(transform(root,.087+(j%2)*pi,
                         [detail.uniform(.76,.881),.827,detail.uniform(.81,1.023)]))
            if j%2==0:
                root_x,_,root_z=f(u,.102,.097)
                under.append(transform(local(root_x,root_z)+UP*.102,detail.uniform(0,tau),.648))
        for _,x,y,z,a in blooms:
            center=local(x,z)+UP*y
            root=min(roots,key=lambda p:np.linalg.norm(center-p))
            point=center*.825+root*.175+UP*detail.uniform(.082,.14)
            flower(2,point,a,root,detail.uniform(.872,1.013))
    assert sum(map(len,tips))==195 and sum(map(len,bushes))==133
    stems.emit(asset,'YardBranch',asset.bark)
    leaves.emit(asset,'YardJasmine',asset.leaf,tilt=.122)
    petals.emit(asset,'YardStars',asset.petals,tilt=.088)
    for i,poses in enumerate(bushes):
        stem,leaf=brush(51799+i,GREEN[i])
        stem.emit(asset,'YardLateral'+str(i),asset.bark,poses)
        leaf.emit(asset,'YardBush'+str(i),asset.leaf,poses,tilt=.128)
    for i,poses in enumerate(tips):
        fn=goldens if i<2 else mophead
        stem,leaf,bud=fn(95321+i,PALETTE[i//2][i%2])
        stem.emit(asset,'YardPanicle'+str(i),asset.bark,poses)
        leaf.emit(asset,'YardBracts'+str(i),asset.leaf,poses,tilt=.133)
        bud.emit(asset,'YardCorymb'+str(i),asset.bud,poses,tilt=.086)
    hosta(49116).emit(asset,'YardHosta',asset.leaf,under,tilt=.127)
    groundcover().emit(asset,'YardGround',asset.leaf,ground,tilt=.136)
    liriope(36901).emit(asset,'YardLiriope',asset.lawn,fans,tilt=.08)
    workroom(asset)
