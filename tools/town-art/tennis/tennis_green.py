"""Keep the original three high-school trees. Raise the first branches over
the playing side and carry the north crown above the fence before it spreads."""
from math import pi,tau,sin,cos
import numpy as np
from tennis_stock import TREES
from nature.gltf import Geometry,local,transform
from nature.meadow import UP,direction
from nature.wood import tube,branch
from nature.transition import twigs
from campus_trees import SUN,PINK,sakura


def grow(row,timber,groups):
    name,x,_,z,yaw=row
    species=int(name[-1])
    blossom=species==2
    outer=species==0
    high=(5.994,6.69,5.396)[species]
    width=(3.16,3.576,3.056)[species]
    rng=np.random.default_rng(27137+119*species)
    start=local(x,z)
    along=direction(yaw)
    drift=direction(yaw+.5*pi)
    tone=np.array([.66,.484,.384] if blossom else [.643,.573,.471])
    root=np.array([start+UP*h+along*a+drift*b for h,a,b in
        ((-.051,0.,0.),(.022,0.,0.),(.113,.003,0.),(.379,-.009,.011),
         (.857,.026,-.014),(1.318,.049,-.025),(1.904,.016,.031),
         (2.383,-.012,.069),(2.913,.092,.033),(3.32,.208,-.123),(3.742,.299,-.186))])
    tube(timber,root,[.206,.198,.182,.164,.15,.144,.131,.118,.109,.088,.057],tone,18)
    for j in range(9):
        ray=direction(yaw+j*tau/9.+rng.uniform(-.071,.087))
        start_radius=.14 if outer else .123
        r=.201+rng.uniform(-.005,.005)
        knot=[start+ray*start_radius+UP*.196,start+ray*(r*.781)+UP*.063,
              start+ray*r-UP*.012]
        tube(timber,knot,(.041,.03 if outer else .024,.012),tone*.824,7)

    def target(p,reserve):
        q=p-start
        r=np.linalg.norm(q[:2])
        q[:2]*=min(1.,(width-reserve*.77)/max(r,.001))
        q[2]=np.clip(q[2],3.063+.321*reserve,high-.394)
        if outer:
            # Swing the low laterals and leaf sockets around the fence.
            low=np.clip((4.89-q[2])*1.52,0.,1.)
            q[1]=max(q[1],-.474-(1.-low)*1.761)
        else:
            # Allow some lateral overhang, but keep low branches back from
            # the western singles stripe and avoid overhanging the umpire.
            q[0]*=.884
            if q[0]>.39 and q[2]<3.907:q[2]+=.371*q[0]
            if blossom and q[0]>.68:q[2]=min(q[2],high-.58)
        return q+start

    for i in range(17 if blossom else 16):
        t=i/(16 if blossom else 15)
        angle=yaw+i*2.399965+rng.uniform(-.309,.321)
        length=width*(.376+.375*sin(pi*t)+.173*(1.-t))*rng.uniform(.727,1.07)
        h=high*(.482+.45*t)+.181*sin(angle*2.)+rng.uniform(-.148,.212)
        p=start+direction(angle)*length+UP*h
        socket=target(p,.109)
        stem=root[min(10,7+int(t*4.))]
        fork=branch(timber,stem,socket,rng.uniform(.046,.079),rng,tone)
        for k in range(3):
            j=fork[2 if k==0 else 3]
            a=angle+(1.14,-.751,.267)[k]+rng.uniform(-.25,.25)
            dest=target(j+direction(a)*rng.uniform(.46,.816)+UP*rng.uniform(-.21,.39),.427)
            if np.linalg.norm(dest-j)<.061:dest[2]+=.131
            path=branch(timber,j,dest,rng.uniform(.019,.041),rng,tone)
            for n in range(3 if blossom else 2+int(i%3==1)):
                s=path[2 if n==0 else 3]
                b=a+(-1.39,.05,1.701)[n]+rng.uniform(-.312,.312)
                end=target(s+direction(b)*rng.uniform(.128,.488)+UP*rng.uniform(-.26,.344),.927)
                if np.linalg.norm(end-s)<.033:end[2]+=.073
                branch(timber,s,end,rng.uniform(.009,.019),rng,tone)
                light=end[2]/high+.068*np.linalg.norm((end-start)[:2])+rng.normal(0.,.074)
                key=0 if light<.735 else 1 if light<.857 else 2 if light<.973 else 3
                size=rng.uniform(.928,1.153)
                groups[blossom][key].append(transform(end,rng.uniform(0.,tau),
                    [size,size*rng.uniform(.927,1.173),size*rng.uniform(.875,1.124)]))


def planting(asset):
    bark=Geometry()
    groups={blossom:[[] for _ in SUN] for blossom in (True,False)}
    for row in TREES:grow(row,bark,groups)
    bark.emit(asset,'TennisTrunks',asset.bark)
    for bloom,name,colors,brush in ((False,'Zelkova',SUN,twigs),(True,'Cherry',PINK,sakura)):
        for i,(poses,tint) in enumerate(zip(groups[bloom],colors)):
            if not poses:continue
            stems,leaves,*petals=brush(5647+i*47,tint)
            stems.emit(asset,'Tennis'+name+'Twigs'+str(i),asset.bark,poses)
            leaves.emit(asset,'Tennis'+name+'Leaves'+str(i),asset.leaf,poses,tilt=.15)
            if petals:petals[0].emit(asset,'Tennis'+name+'Petals'+str(i),asset.petals,poses,tilt=.079)
