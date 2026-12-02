"""A continuous mixed-use street from the school junction to the shopping row."""
from math import pi, sin, cos, tau
import numpy as np

from public import INK, CLOUD, HONEY, LAKE, ROSE, frame, hills, label, planting, vending
from town import house, tree

SHOPS = (24,33,42,51)


def setback(x):
    return 1.36 + (.44 if x%2==0 else 0)


def adjust(name, group, p):
    x = p[:,0].mean()
    left = p[:,2].mean()<0
    if name.startswith(("North_home_","South_home_","Garden_")):
        lot = -30+round((x+30)/9)*9
        if (left and lot in SHOPS) or (not left and lot==-21):
            return False
        if not name.startswith("Garden_"):
            p[:,2] += (-1 if left else 1)*setback(lot)
    if not left and (name.startswith(("Pavement","Kerb")) or
                     (name.startswith(("Paving_joint","Drain_slot")) and -23.8 < x < -18.2)):
        return False
    if name.startswith(("Utility_","Insulator")):
        # Keep the pole out of the cafe awning; retain the catenary of the wires.
        p[:,0] += -2+3.43*np.clip((p[:,0]-34)/18,0,1)
    if name.startswith("Street_bench"):
        p[:,1] = .13+.91*p[:,1]
        p[:,2] = 7.95-p[:,2]
    if name.startswith("Bicycle"):
        p[:,1] += .13


def neighbourhood(d):
    hills(d,106,61)
    d.box((0,-.35,0),(306,.31,212),"798350","Outside")
    for s in [-1,1]:
        yaw=pi if s>0 else 0
        if s<0:
            d.box((0,.033,s*5.43),(180,.19,1.9),"b3aa99","Asphalt")
        for i in range(11):
            x=-30+9*i
            if (s<0 and x in SHOPS) or (s>0 and x==-21):
                continue
            width=6.2+.45*(i%3)
            gap=setback(x)
            with frame(d,(x,0,4.75*s),yaw) as f:
                front = -gap
                # Courtyard paving, garden coping, hedge and letterplate.
                f.box((0,.065,front/2),(8.8,.13,gap+.50),"999387","Asphalt")
                f.box((1.14,.889,.097),(3.52,.066,.174),"d2bb94","Stucco")
                for h in [.321,.499,.677]:
                    f.box((1.15,h,.162),(3.51,.009,.006),"90867b")
                f.box((-.32,.702,.176),(.34,.142,.027),LAKE)
                label(f,(-.32,.711,.192),"町 "+str(i+10),.058,CLOUD)
                for j in range(3):
                    planting(f,.18+.62*j,.15,-.441,1.31,1.51-.227*((j+i)%3),.91,j+i)
                # The meter and A/C are mounted, not floating in front of the wall.
                u=.34*width+.13
                for h in np.arange(-.145,.146,.036):
                    a=(.167**2-h*h)**.5
                    f.box((u,.82+h,front+.398),(2*a,.009,.008),"bec5c3")
                v=width*.5-.28
                f.line([(u+.23,.804,front+.17),(v,.804,front+.17),(v,1.32,front+.033)],.041,"c5bba7")
                f.box((-.235,1.67,front+.069),(.204,.35,.16),"a7a492")
                f.box((-.235,1.70,front+.155),(.152,.092,.017),INK)
                f.line([(-.235,1.8,front+.037),(-.235,2.95,front+.037),(-1.42,2.95,front+.037)],.026,"aaa09b")
                f.box((-1.11,1.76,front+.086),(.151,.177,.108),HONEY,"LampCity")
                if i%2:
                    # A tiled gatepost and free-standing postbox.
                    f.box((-2.88,.741,.093),(.35,1.221,.38),"c89271","Stucco")
                    f.box((-2.88,1.37,.08),(.41,.105,.44),INK)
                    f.box((-2.88,.893,.324),(.319,.291,.09),"a64e3d")
                    f.box((-2.88,.975,.375),(.272,.012,.009),INK)
                    label(f,(-2.88,.849,.373),"〒",.081,CLOUD)
                else:
                    for j in range(2):
                        u=-2.93-j*.46
                        f.box((u,.26,.04),(.36,.249,.36),"b96f54","Stucco")
                        planting(f,u,.38,.04,.46,.54,.46,i+j,"ef9dad")
            if i%3!=1:
                tree(d,x-s*4.11,.09,s*5.19,3.71+.641*(i%4),14+i)
        for i,x in enumerate([-85,-76,-67,-58,-49,-40,70,79,87]):
            house(d,x,.035,s*8.95,7.3,5.23+(i%3)*1.46,7.1,i+23,yaw,abs(x)<65)
        # A second row is visible through driveways, along with an uphill district.
        for i in range(18):
            x=-74+9*i
            if s>0 and abs(x+21)<7:continue
            level = .31+.14*(i%4)
            z = s*(22+i%2*1.82)
            d.box((x,level/2-.06,z),(9.0,level+.12,10),"8c8d82","Outside")
            house(d,x,level,z,7.63,6+(i%4)*1.68,7.7,i+49,yaw,False)
    for s in [-1,1]:
        # Return streets, facing houses and a tree line close both vanishing points.
        d.box((s*92.47,-.04,0),(5.12,.078,79),"44496b","Asphalt")
        for j in range(-2,3):
            house(d,s*100,0,j*8.88,7.61,6+abs(j),6.7,j+33,-s*pi/2,False)
        tree(d,s*95.3,0,-3.21,7.52,230+s)


def junction(d):
    for a,b in [(-90,-23.8),(-18.2,90)]:
        d.box(((a+b)/2,.09,2.8),(b-a,.18,.12),"b1ab9a","Stucco")
        d.box(((a+b)/2,.065,3.65),(b-a,.13,1.7),"989797","Asphalt")
    d.box((-21,-.026,25.9),(5.6,.052,46.2),"4a5066","Asphalt")
    for s in [-1,1]:
        d.box((-21+s*3.64,.062,26.75),(1.67,.126,44.5),"bcae97","Asphalt")
        d.box((-21+s*2.82,.081,25.95),(.102,.17,46),"b8b1a9","Stucco")
        for i in range(2):
            house(d,-21+s*8.87,0,32+i*9.48,8,5.61,6.6,21+i,-s*pi/2)
    house(d,-21,0,54.4,11.25,8.54,9,80,pi,False)
    for i in range(8):
        d.box((-23.28+i*.65,.003,3.79),(.355,.004,1.65),CLOUD,"Asphalt")
    with frame(d,(-22.64,.129,-4.09),.57) as f:
        f.line([(0,0,0),(0,2.89,0)],.065,ROSE)
        f.soft((0,2.57,.053),(.70,.70,.098),ROSE,"Studio",1)
        f.soft((0,2.57,.095),(.63,.63,.088),"9bc3d5","Metal",1)
        f.box((0,1.445,.042),(.206,.78,.046),CLOUD)
        label(f,(0,1.448,.067),"高校→",.139,INK,vertical=True)
    for x in [-20,4,28,55.43]:
        with frame(d,(x,.131,-4.15)) as f:
            for j in range(5):
                f.box((0,.49+j*.105,0),(.194,.104,.193),HONEY if j%2 else INK)
            f.box((0,1.51,.092),(.166,.51,.032),LAKE)
            label(f,(0,1.537,.110),"町 2",.106,CLOUD,vertical=True)
            f.line([(0,3.701,0),(0,3.93,.31),(0,3.93,.612)],.035,INK)
            f.box((0,3.922,.66),(.181,.077,.418),INK)
            f.box((0,3.87,.66),(.165,.035,.394),"ffedbb","Lamp")
            for s in [-1,1]:
                f.box((.29*s,5.15,0),(.34,.62,.34),"b7aba2","Metal")
                f.line([(.25*s,5.42,0),(.24*s,5.70,0),(.12*s,5.92,0)],.035,INK)
    vending(d,1.24,.13,-4.59)
    # Curb drains: cast rims, frame and recessed slots.
    for x in range(-29,62,6):
        d.box((x,.007,-2.526),(.422,.015,.30),INK)
        for u in range(7):
            d.box((x-.18+.06*u,.016,-2.526),(.026,.011,.303),"7a7c83")
    with frame(d,(-25.24,.13,4.4),pi) as f:
        for i,c in enumerate([LAKE,INK,ROSE]):
            u=(i-1)*.406
            f.soft((u,.389,0),(.38,.773,.46),"566576","Studio",.174)
            f.box((u,.784,0),(.397,.062,.475),c)
            f.box((u,.61,.232),(.22,.085,.017),INK)
            label(f,(u,.436,.231),"ABC"[i],.117)
    # Notice-board hood and a neighbourhood stamp beside the V2 notes.
    d.box((-3.7,2.031,-4.392),(1.425,.071,.332),INK)
    d.box((-3.7,2.129,-4.404),(.82,.164,.045),LAKE)
    label(d,(-3.7,2.136,-4.379),"住宅街",.121)


def upper(d,x,width,levels):
    with frame(d,(x,3.23,-9.13)) as f:
        h=2.73*levels
        f.box((0,h*.5,0),(width,h,8.42),"d4b891" if x==42 else "dacbc0","Stucco")
        f.box((0,h+.036,0),(width+.22,.28,8.73),INK)
        for i in range(levels):
            y=i*2.73
            f.box((0,y+.042,4.31),(width+.18,.128,.63),CLOUD)
            for j in [-1,0,1]:
                u=j*width*.31
                f.box((u,y+1.311,4.241),(1.916,1.631,.078),INK)
                f.box((u,y+1.304,4.275),(1.806,1.542,.036),"728398","LampCity" if j==1 else "Scenery")
                f.box((u,y+1.314,4.302),(.046,1.56,.048),"cfbfa7")
                f.box((u,y+2.17,4.44),(2.037,.069,.568),INK)
                f.box((u,y+.572,4.51),(1.972,.864,.093),"855f50")
                for hbar in [.263,.412,.561,.71,.859]:
                    f.box((u,y+hbar,4.557),(1.98,.014,.013),"483f43")
                f.box((u,y+1.03,4.512),(2.014,.06,.101),CLOUD)
        f.line([(.485*width,-.02,4.342),(.485*width,h,4.342)],.066,"aa8978")


def flower_shop(d):
    with frame(d,(51.17,.13,-4.79)) as f:
        f.box((0,1.56,-3.57),(7.18,3.13,7.12),"b06551","Stucco")
        for i in [-1,0,1]:
            x=i*2.19
            f.box((x,1.13,.01),(2.15,2.24,.097),"517e7f")
            f.box((x,1.35,.061),(2.025,1.583,.021),"758393","LampCity")
            f.box((x,1.34,.087),(.034,1.611,.055),CLOUD)
            if i:
                f.box((x,.269,.354),(2.17,.536,.667),"986149","WoodX")
                for j in range(6):
                    u=x-.914+j*.352
                    f.box((u,.69,.32),(.297,.312,.271),"875549","Stucco")
                    tint=["ffe4ca","ff92a1","fff070","90b0fe"][j%4]
                    planting(f,u,.823,.326,.39,.31+.184*(j%3),.59,j+87,tint)
                for j in range(5):
                    bouquet(f,x-.873+.407*j,.018,.87,j)
            else:
                f.box((.064,1.155,.116),(.028,.32,.08),INK,"Metal")
        f.quad([(-3.52,2.59,.031),(-3.52,2.19,1.18),(3.52,2.19,1.18),(3.52,2.59,.031)],LAKE)
        f.box((0,2.13,1.18),(7.04,.123,.018),LAKE)
        label(f,(0,2.82,.019),"花屋",.382)


def shopping(d):
    upper(d,33,8.88,2)
    upper(d,42,8,1)
    upper(d,51.17,7.22,1)
    flower_shop(d)
    # The original V2 counters and shelving sit behind these glazed storefronts.
    for x,title,tint in [(23.5,"CORNER MART","217581"),(33,"CAFE",LAKE),(42,"町の書店","9f4843")]:
        if x<30:
            d.box((x,2.989,-4.54),(9.17,.662,.389),"fff6df","LampCity")
            for i,c in enumerate([LAKE,ROSE]):
                d.box((x,3.236-i*.49,-4.333),(9.175,.073,.071),c)
                d.box((x,1.176-i*.09,-4.677),(8.512,.062,.019),c)
            label(d,(x,3.008,-4.326),title,.335,LAKE)
            d.box((x+3.97,2.5,-3.911),(.239,.93,.756),LAKE)
            for s in [-1,1]:
                with frame(d,(x+3.97+s*.125,2.50,-3.911),s*pi/2) as f:
                    label(f,(0,.201,0),"MART",.131,CLOUD,"LampCity")
                    label(f,(0,-.161,0),"7→23",.119,HONEY,"LampCity")
            vending(d,20.12,.13,-4.26)
            for j,(word,c) in enumerate([("ICE","26629c"),("TEA",LAKE),("SALE",ROSE)]):
                u=24.75+j*.54
                d.box((u,1.547,-4.661),(.393,.476,.008),CLOUD)
                d.box((u,1.596,-4.655),(.365,.344,.004),c)
                label(d,(u,1.635,-4.650),word,.070,CLOUD)
                label(d,(u,1.523,-4.650),("水","日","月")[j],.060,HONEY)
                for l in range(3):
                    d.box((u,1.39-l*.022,-4.655),(.266-.046*l,.007,.003),INK)
            continue
        d.box((x,3.141,-4.55),(4.87,.476,.126),tint)
        label(d,(x,3.141,-4.473),title,.343,CLOUD,"LampCity")
        u=x-.65 if x==33 else x-.384
        d.line([(u-.128,1.31,-4.702),(u,1.413,-4.693),(u+.128,1.31,-4.702)],.007,INK)
        d.box((u,1.258,-4.687),(.294,.127,.013),tint)
        label(d,(u,1.253,-4.677),"CAFE" if x==33 else "BOOK",.047)
        # A-frame today's-board. Its chalk strokes remain legible at street height.
        with frame(d,(x-1.927,.13,-4.169),.35) as f:
            for v in [-.278,.278]:
                f.line([(v,0,.084),(v,.907,.084),(v,0,-.261)],.044,"97644b")
            f.box((0,.573,.10),(.592,.734,.041),"bb8357","WoodY")
            f.box((0,.577,.127),(.516,.655,.014),"22434b")
            label(f,(0,.795,.139),"CAFE" if x==33 else "本",.087 if x==33 else .131)
            for j in range(3):
                label(f,(0,.621-j*.101,.139),(["TEA","LATTE","CAKE"] if x==33 else ["NEW","BOOK","PAPER"])[j],
                      .049,HONEY if j==2 else CLOUD)
        for i in range(5):
            # Illustrated cafe specials or new titles on the window display shelf.
            c=[ROSE,LAKE,HONEY,INK,"bf7b74"][i]
            u=x+1.19+i*.314
            v=.81+i%2*.023
            d.box((u,v,-4.92),(.23,.316,.081),c)
            label(d,(u,v+.052,-4.874),"日月水花山"[i],.092)
            d.box((u,v-.067,-4.876),(.194,.015,.01),CLOUD)
        d.box((x+1.80,.626,-4.916),(1.65,.043,.226),"985c43","WoodX")


def street(d):
    neighbourhood(d)
    junction(d)
    shopping(d)
    window_stock(d,"bookstore",42,-10.28)
    window_stock(d,"convenience",23.5,-10.78)


def window_stock(d,shop,x,z):
    """At street distance keep the footprint of the indoor stacks, not the pages."""
    import bpy
    from mathutils import Vector
    for obj in sorted(bpy.data.scenes[shop].objects,key=lambda o:o.name):
        if not any(q in obj.name for q in ("books bay","stock level","refrigerated row")):
            continue
        points=[obj.matrix_world @ Vector(p) for p in obj.bound_box]
        p=np.array([[v.x+x,v.z+.12,-v.y+z] for v in points])
        low,high=p.min(0),p.max(0)
        size=high-low
        a=int(size.argmax())
        n=max(1,round(size[a]/.148))
        size[a]/=n
        u=low+size/2
        for j in range(n):
            c=[CLOUD,LAKE,ROSE,"735575",INK,"cba456"][(j+int(low[1]*13)+j//6)%6]
            h=size[1]*.058*(j%3)
            d.box(u-[0,h/2,0],size*.985-[0,h,0],c,"Scenery")
            u[a]+=size[a]


def bouquet(d,x,y,z,bunch):
    from public import flower
    brown = "c2936f"
    tint = ["ff8898","efdcb4","8dbdfd","f7a270","e78389"][bunch]
    with frame(d,(x,y,z)) as f:
        def point(h,a,r):
            return (r*cos(a),h,r*sin(a))
        for j in range(10):
            a,b=j*tau/10,(j+1)*tau/10
            for h,k,r,s,c in [(0,.31,.10,.139,INK),(.31,.347,.144,.145,LAKE),(.342,.533,.111,.183,brown)]:
                f.quad([point(h,a,r),point(k,a,s),point(k,b,s),point(h,b,r)],c)
        for j in range(18):
            a=j*2.4
            h=.789-.0123*j+.009*sin(2*a)
            r=(.0022*j)**.5
            base=np.array([0.,.305,0.])
            p=np.array(point(h,a,r))
            n=p-base
            side=.05*np.array([-sin(a),.04,cos(a)])
            f.quad([base,.48*n+base+side,p,.48*n+base-side],"568244","Leaf")
            flower(f,p,n/np.linalg.norm(n),.053,tint)
