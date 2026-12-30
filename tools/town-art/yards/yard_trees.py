"""Home-scale trees. Every crown is pruned at its actual eaves and utility pole."""
from math import cos, pi, sin, tau
import numpy as np

from campus_trees import HEIGHT, WIDTH, PINK, SUN, sakura
from nature.gltf import Geometry, transform
from nature.meadow import direction, UP
from nature.wood import branch, spray, tube


def planted(h,station,stems,sets,index):
    name,u,_,v,yaw=station
    wood=name.startswith("treeWood")
    kind=0 if wood else int(name[-1])
    bloom=kind==2
    height=HEIGHT[kind]
    width=WIDTH[kind]
    rng=np.random.default_rng(18471+index*1037)
    tone=np.array([.653,.488,.387] if bloom else [.617,.588,.54])*rng.uniform(.878,1.103)
    groups=sets['Cherry' if bloom else 'Zelkova']
    axis=direction(h.yaw)
    side=direction(h.yaw-pi/2.)
    base=h.at(u,0.,v)
    near=abs(u+5.611)<.01 and abs(v-1.154)<.01
    pole=h.index==2 and near
    lamp=h.index==0 and near
    if pole:height=5.664
    if not near:width*=.839
    if wood:height=5.623;width=2.34
    if not near and h.index==1 and v>5.:height=5.632
    wall=(3.23,4.698,4.231,4.568)[h.index]
    eave=(1.404,1.806,1.635,1.472)[h.index]

    # Work in each lot's local coordinates for pruning. Preserve whole
    # twigs in the light gaps instead of cutting off arbitrary leaf tips.
    def fit(p,r):
        x=(p-base)@axis+u
        z=(p-base)@side+v
        y=np.clip(p[2],2.58+r*.331,height-.56*r-.125)
        if near:
            if pole:
                if z>1.102-r or x< -6.08:
                    x=min(x,-5.985-r)
                else:z=min(z,.997-r)
            if lamp:
                # Keep the low canopy on the garden side of the lantern
                # and give higher forks a continuous arc over the lampshade.
                front=2.691-.731*r+.877*np.clip((y-4.431-.529*r)/.78,0.,1.)
                if z>front-.4:z=front-.4+.4*np.tanh((z-front+.4)/.4)
            # Side eaves and balconies. Sweep the branch along whichever
            # face of the inflated rectangle is closest to its natural tip.
            dx=x+wall+r
            dz=eave+r-z
            if min(dx,dz)>0.:
                if dx<dz:x-=dx+r*.041
                else:z+=dz+r*.047
        else:
            # Rear window: the lower crown does not block the resident's
            # field of view. The trunk is still registered at its true root.
            y=max(y,3.12+.4*r)
            if h.index==0 and v< -9.:
                z=min(z,-9.747-r)
            if h.index==1:
                if v>5.:
                    z=max(z,8.578+r)
                    if np.hypot(x-7.75,z-8.03)<.746+r:y=max(y,4.971+.55*r)
                elif u<0:x=min(x,-4.849-r)
            if h.index==0 and u>10.:
                x=max(x,10.067+r)
            if h.index==2 and u< -6.:
                x=np.clip(x,-11.111+r,-6.347-r)
        return h.at(x,y,z)

    # Distance to Rina's pole is only .33 m. Narrow the root flare on
    # that side and run the leader away from the service cables.
    shift=(-.192 if pole else -.089)*axis+(-.438 if pole else .076)*side
    root=base-UP*.036
    for j in range(9):
        angle=h.yaw+j*tau/9.+rng.uniform(-.163,.163)
        out=direction(angle)
        length=rng.uniform(.347,.507)
        if near and out@axis>.39:length=min(length,.283)
        if pole and out@side>-.32:continue
        curve=[root+out*.073+UP*.287,root+out*.158+UP*.115,
               root+out*length*.763+UP*.048,root+out*length-UP*.026]
        tube(stems,curve,[.062,.062,.036,.013],tone*.831,8)
    root_width=.133 if pole else .174 if bloom else .181
    leader=np.array([base+UP*y+shift*t+axis*k for y,t,k in (
        (-.082,0.,0.),(.026,0.,0.),(.189,.071,.0),(.576,.217,.016),
        (1.234,.528,-.026),(1.736,.816,-.049),(2.191,1.21,-.023),
        (2.713,1.74,-.154),(3.234,1.961,-.081),(3.83,2.073,-.108))])
    radii=np.array([1.11,1.08,1.026,.964,.936,.912,.803,.66,.551,.327]) if pole else np.array(
               [1.367,1.253,1.142,1.,.941,.884,.801,.651,.512,.311])
    tube(stems,leader,root_width*radii,tone,16)
    count=(18 if bloom else 16) if near else (12 if wood else 13 if bloom else 14)
    phase=rng.uniform(0.,tau)
    for j in range(count):
        t=j/(count-1)
        angle=h.yaw+phase+2.4*j+rng.uniform(-.32,.32)
        out=direction(angle)
        distance=width*(.618+.081*sin(pi*t)-.379*t**3)*rng.uniform(.832,1.101)
        high=height*(.508+.373*t)+rng.uniform(-.284,.263)
        aim=fit(base+out*distance+UP*high+shift*(1.+t),.139)
        joint=leader[6+min(3,4*j//count)]
        fork=branch(stems,joint,aim,rng.uniform(.058,.084),rng,tone)
        for k in range(4 if near else 3):
            elbow=fork[(2,3,2,1)[k]]
            a=angle+(-.963,.122,1.124,1.693)[k]+rng.uniform(-.223,.251)
            p=elbow+direction(a)*rng.uniform(.411,.762)+UP*rng.uniform(-.176,.469)
            end=fit(p,.373)
            twig=branch(stems,elbow,end,rng.uniform(.026,.039),rng,tone)
            for m in range(3 if bloom or rng.random()<.473 else 2):
                start=twig[3 if m else 2]
                d=direction(a+(-1.112,.29,1.53)[m]+rng.uniform(-.264,.294))
                size=rng.uniform(.906,1.157)
                p=fit(start+d*rng.uniform(.169,.487)+UP*rng.uniform(-.287,.438),.861*size)
                if np.linalg.norm(p-start)<.035:p[2]+=.07
                branch(stems,start,p,rng.uniform(.011,.018),rng,tone)
                exposure=p[2]/height+.048*np.linalg.norm((p-base)[:2])+rng.normal(0.,.079)
                dye=0 if exposure<.69 else 1 if exposure<.839 else 2 if exposure<.987 else 3
                groups[dye].append(transform(p,rng.uniform(0,tau),
                        [size,size*rng.uniform(.846,1.06),size*rng.uniform(.881,1.08)]))


def grove(asset,houses):
    stems=Geometry()
    sets={name:[[] for _ in range(4)] for name in ('Cherry','Zelkova')}
    roots=[(h,row) for h in houses for row in h.rows if row[0].startswith('tree')]
    roots.sort(key=lambda pair:abs(pair[1][1]+5.611)>.01)
    for index,(h,station) in enumerate(roots):
        planted(h,station,stems,sets,index)
    stems.emit(asset,'YardTrunks',asset.bark)
    for key,tone,fn in [('Cherry',PINK,sakura),('Zelkova',SUN,spray)]:
        for j,(swatch,poses) in enumerate(zip(tone,sets[key])):
            if not poses:continue
            parts=fn(34718+67*j,swatch)
            prefix='Yard'+key
            parts[0].emit(asset,prefix+'Spurs'+str(j),asset.bark,poses)
            parts[1].emit(asset,prefix+'Leaves'+str(j),asset.leaf,poses,tilt=.129)
            if fn==sakura:parts[2].emit(asset,prefix+'Blossoms'+str(j),asset.petals,poses,tilt=.094)
