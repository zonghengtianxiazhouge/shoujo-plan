"""The school, its track and the roof terrace above the west wing."""
from math import cos, sin, pi, tau
from random import Random
import numpy as np

from public import INK, CLOUD, HONEY, ROSE, LAKE, frame, garden, hills, label, planting, waterpoint
from town import house, tree


def adjust(name, group, p):
    if name.startswith(("DistantRoof","Roof_View_","SideCity","Stairwell_Identification",
                        "Gate_East_","Gate_West_","Folded_school_gate","School_entry_", "HazyCampus",
                        "SchoolBoundaryTrees","TracksideShade","DistantWindbreak",
                        "Campus_gate_announcements_paper","AthleticsHall")):
        return False
    if "_GalvanisedMesh" in name or "_TubularPostsAndRails" in name:
        p[:,1] = .32+.854*(p[:,1]-.32)
    if name.startswith(("Campus_board","Campus_gate","Campus_notice")):
        p[:,2] += .26


def clock_face(d,x,y,z,r):
    with frame(d,(x,y,z)) as f:
        f.soft((0,0,0),(r*2.18,r*2.18,.18),INK,"Studio",1)
        f.soft((0,0,.079),(r*2,r*2,.085),CLOUD,"Studio",1)
        for i in range(12):
            u,v = sin(i*tau/12)*r,cos(i*tau/12)*r
            f.line([(.92*u,.92*v,.114),(.78*u,.78*v,.114)],r*.045,INK)
        # ClockHour/ClockMinute are pivoted and driven by the game clock.
        for length,thick,h,batch in [(.55,.077,.134,"ClockHour"),(.76,.045,.160,"ClockMinute")]:
            f.box((0,length*r*.5,h),(r*thick,length*r,.018),INK,batch)


def academy(d,x,y,z,n,floors,depth,yaw=0, entrance=False):
    """Two-sided school block. 3.35m floors, 4m structural bays."""
    w,h = n*4,3.35*floors
    with frame(d,(x,y,z),yaw) as a:
        a.box((0,h*.5,0),(w,h,depth),"dac8aa","Stucco")
        a.box((0,.38,0),(w+.20,.76,depth+.14),"998f84","Stucco")
        a.box((0,h+.24,0),(w+.53,.48,depth+.57),INK)
        a.box((0,h+.40,0),(w+.56,.45,depth+.64),CLOUD,"Stucco")
        a.box((w*.29,h+1.38,0),(4,2.4,4),"c7b89f","Stucco")
        for s in (-1,1):
            with frame(a,(0,0,depth*s*.5),0 if s==1 else pi) as f:
                for j in range(n+1):
                    u = 4*j-w*.5
                    f.box((u,h*.5,.12),(.24,h,.27),CLOUD,"Stucco")
                for floor in range(floors):
                    v = 3.35*floor
                    f.box((0,v+2.88,.23),(w+.16,.17,.68),CLOUD)
                    f.box((0,v+2.76,.056),(w-.1,.18,.13),"847c83")
                    for j in range(n):
                        u = (j+.5)*4-.5*w
                        low = .14 if floor==0 and j in (0,n-1) else .88
                        f.box((u,v+low,.137),(3.62,.068,.3),"a9a7a7")
                        f.box((u,v+(2.704+low)/2,.070),(3.55,2.704-low,.13),"474858")
                        for side in [-1,1]:
                            k = u+.864*side
                            lit = (floor+int(x)+j//2)%5==2
                            batch = "LampCity" if lit else "Scenery"
                            f.quad([(k-.837,v+low+.06,.14),(k+.837,v+low+.06,.14),
                                    (k+.837,v+2.639,.14),(k-.837,v+2.639,.14)],"91a9b7",batch)
                            glass = f.batches[batch][-1]
                            glass[[0,1,3],6:9] *= [.19,.22,.33]
                            glass[[2,4,5],6:9] *= [.85,.91,1]
                            if (floor+j+side)%4==0:
                                f.box((k-.61,v+1.57,.15),(.32,1.25,.015),"929cac","Scenery")
                            f.box((k,v+(2.22+low)/2,.16),(.035,2.22-low,.045),"acaca7","Scenery")
                            if low<.2:
                                f.box((k,v+.24,.18),(1.69,.15,.04),"626577")
                                f.line([(k+.68,.94,.16),(k+.68,.94,.207),
                                        (k+.68,1.32,.207),(k+.68,1.32,.16)],.026,CLOUD,"Metal")
                        f.box((u,v+2.22,.16),(3.47,.049,.067),"c8c1ab","Scenery")
                for u in (-.5*w+.14,.5*w-.14):
                    f.line([(u,.11,.47),(u,h,.47),(u,h,.25)],.103,"ab9e94")
        # Glazed staircases break up the ends of the long classroom wings.
        for s in (-1,1):
            with frame(a,(s*w/2,0,0),s*pi/2) as f:
                for j in range(floors):
                    v = 3.35*j
                    f.box((0,v+1.91,.03),(depth*.5,1.67,.073),"61768b")
                    f.box((0,v+2.84,.22),(depth*.57,.14,.48),CLOUD)
                    for i in range(-1,2):
                        f.box((depth*i*.125,v+1.91,.078),(.055,1.72,.05),"ccc8b2")
        if entrance:
            with frame(a,(-w/2+4,0,depth/2)) as f:
                f.box((0,2.88,1.47),(7.48,.35,2.98),INK)
                f.box((0,2.99,1.53),(7.59,.28,3.14),CLOUD)
                f.box((0,.072,1.28),(7.35,.14,2.56),"c5b49c","Asphalt")
                for s in [-1,1]:
                    f.box((s*3.3,1.41,2.31),(.28,2.75,.28),"816258")
                    f.box((s*1.89,2.681,1.45),(1.52,.037,.12),CLOUD,"LampCity")
                with frame(f,(-3.448,1.43,2.31),-pi/2) as sign:
                    sign.box((0,0,0),(.199,.636,.025),LAKE)
                    label(sign,(0,.104,.016),"A",.138)
                    label(sign,(0,-.124,.016),"←",.115)
                f.box((0,h*.5+1.65,.34),(3.15,h-1.79,.59),"a36957","Stucco")
                f.box((0,h+.83,.36),(3.38,.21,.75),CLOUD)
                clock_face(f,0,h-1.11,.65,1.14)


def roof_track(d):
    with frame(d,(64,-12.36,5)) as f:
        u = np.linspace(0,pi,31)
        a = np.r_[u,u+pi,0.]
        s = np.r_[np.ones(len(u)),-np.ones(len(u)),1]
        def oval(r):
            return np.stack([r*np.cos(a),np.zeros(len(a)),42.195*s+r*np.sin(a)],axis=-1)
        outer,inner = oval(46.26),oval(36.5)
        for i in range(len(outer)-1):
            f.quad([inner[i],inner[i+1],outer[i+1],outer[i]],"ad6255","Asphalt")
        f.box((0,-.038,0),(98,.046,181),"658157","Grass")
        for n in range(9):
            track = oval(36.5+n*1.22)+[0,.023,0]
            f.line(track,.063,CLOUD,"Scenery")
        for s in (-1,1):
            f.line([(-33*s,.016,52*s),(33*s,.016,52*s),(33*s,.016,-52*s)],.11,CLOUD,"Scenery")
            f.line([(-3.66,.012,52*s),(-3.66,2.44,52*s),(3.66,2.44,52*s),(3.66,.012,52*s)],.109,CLOUD)
        f.line([(-33,.016,0),(33,.016,0)],.11,CLOUD,"Scenery")
        f.line([(9.15*sin(t),.016,9.15*cos(t)) for t in np.linspace(0,tau,30)],.11,CLOUD,"Scenery")


def rooftop(d):
    hills(d,116,96,-13)
    roof_track(d)
    # A continuous town floor prevents gaps between rooftops at oblique angles.
    d.box((0,-12.59,0),(284,.37,242),"878382","Outside")
    academy(d,-27,-12.4,10,11,3,10,pi/2)
    academy(d,-1,-12.4,33,9,3,12,pi)
    rng = Random(883)
    for row,z in enumerate([-22,-35,-51,-67,-83]):
        level = -12.4+max(0,row-1)*1.91
        d.box((-37,level-4,z),(100,8,12.6),"858982","Outside")
        for i in range(10):
            x = -82+i*10 + rng.uniform(-.6,.6)
            height = rng.uniform(5.45,7.48)+(4.16 if (row+3*i)%7==0 else 0)
            if (row,i) in ((2,2),(2,7),(4,6)):
                academy(d,x,level,z,2,4,8)
                continue
            near = row<2 and x>-49
            house(d,x,level,z+rng.uniform(-.62,.62),rng.uniform(6.6,8.4),height,
                  rng.uniform(6,7.5),21*row+i,pi/2 if i%4==0 else 0,near)
            if near and i%3==1:
                tree(d,x+4.5,level,z+4.6,6.4,25+i)
    for i in range(8):
        house(d,-48,-12.4,-9+i*10,7,6+i%4,9,i+13,pi/2,False)
    for i in range(8):
        house(d,-38+i*9,-12.4,61,8,8+i%4,9,i+31,pi,False)
    # Slender relay mast on the ridge; cross bracing stays readable at dusk.
    d.box((-79,-8,-91),(12,10,5),"61616d","Outside")
    with frame(d,(-79,-3,-91)) as a:
        for i in range(8):
            h = i*2.24
            w = 1.82-i*.176
            color = ROSE if i%2 else CLOUD
            for side in range(4):
                with frame(a,(0,h,0),pi*side/2) as f:
                    p = (w,0,w)
                    q = (w-.176,2.24,w-.176)
                    f.line([p,q],.137,color,"Outside")
                    f.line([p,(-w,0,w),q],.074,color,"Outside")
        a.line([(0,16.24,0),(0,22.23,0)],.24,CLOUD,"Outside")
        a.soft((0,22.3,0),(.42,.46,.42),ROSE,"Lamp",1)
    # Telephone lines run in the gap between the first two rows.
    for x in range(-70,13,20):
        d.line([(x,-12.4,-28),(x,-2.5,-28)],.19,INK,"Outside")
        d.line([(x,-2.91,-28.67),(x,-2.91,-27.33)],.094,INK,"Outside")
        if x<10:
            for dz in (-.46,.46):
                d.line([(x+20*t,-2.84-2.4*t*(1-t),-28+dz) for t in np.linspace(0,1,8)],
                       .022,INK,"Outside")
    # Canopy, pull handle, closer and lit door plate.
    d.box((-6.89,2.51,-.98),(1.64,.095,.82),"476379","Metal")
    d.box((-6.89,1.53,-1.288),(.36,.18,.029),LAKE)
    label(d,(-6.89,1.535,-1.27),"屋上",.108)
    d.box((-6.60,2.02,-1.264),(.26,.075,.067),"909894","Metal")
    d.line([(-6.58,2.06,-1.23),(-6.84,2.12,-1.07),(-6.95,2.21,-1.30)],.012,INK,"Metal")
    d.line([(-6.52,1.13,-1.296),(-6.52,1.13,-1.23),(-6.52,.96,-1.23),(-6.52,.96,-1.296)],
           .025,INK,"Metal")
    # Shallow service locker with an inset, weatherproof warning triangle.
    d.box((-5.43,.523,-1.119),(.776,.947,.371),"acafa8","Stucco")
    d.box((-5.43,.53,-.928),(.712,.883,.019),"e3dbc7","Metal")
    d.line([(-5.19,.51,-.91),(-5.19,.51,-.854),(-5.19,.639,-.854),(-5.19,.639,-.91)],.018,INK,"Metal")
    with frame(d,(-5.46,.689,-.915)) as a:
        for scale,v,c in [(1,0,INK),(.81,.002,HONEY)]:
            p=[(scale*u,scale*h,v) for u,h in [(-.146,-.123),(.146,-.123),(0,.135),(0,.135)]]
            a.quad(p,c)
        a.box((0,.011,.005),(.017,.081,.004),INK)
        a.box((0,-.06,.005),(.017,.018,.004),INK)
    for x,z in [(2.66,-4.25),(-3.17,-3.81)]:
        for j in range(4):
            planting(d,x-.47+j*.316,.461,z,.46,.435-j*.031,.371,j,["ef9281","ffdab0"][j%2])
    # Bolted sectional water tank. Feet and braces transfer weight to the slab.
    with frame(d,(7.71,.034,3.52)) as f:
        for u in (-1,1):
            for v in (-1,1):
                f.box((u*.99,.09,v*.99),(.28,.18,.28),"8f8582","Stucco")
                f.box((u*.99,.555,v*.99),(.072,.92,.072),INK,"Metal")
                f.line([(u*.99,.21,v*.99),(u*.99,.98,-v*.99)],.035,INK)
        f.box((0,1,0),(2.34,.088,2.34),INK,"Metal")
        f.soft((0,2.06,0),(2.21,2.07,2.21),"b8b5a4","Studio",.065)
        for i in range(4):
            with frame(f,(0,0,0),i*pi/2) as b:
                for u in (-.52,.52):
                    for v in (1.56,2.57):
                        b.soft((u,v,1.095),(.991,.945,.072),"ede4c7")
                        b.soft((u,v,1.121),(.65,.612,.092),"ede4c7","Studio",1)
        for s in (-1,1):
            f.line([(-1.285,.16,.25*s),(-1.285,3.39,.25*s),(-.91,3.39,.25*s),
                    (-.91,3.075,.25*s)],.039,INK,"Metal")
            f.line([(1.14,1.25,.23*s),(1.32,1.25,.23*s),(1.32,.15,.23*s),
                    (2.95,.15,.23*s),(2.95,.15,-8.68)],.084,"8b8e92","Metal")
        for h in np.arange(.32,3.2,.25):
            f.line([(-1.285,h,-.25),(-1.285,h,.25)],.026,INK,"Metal")
        f.soft((0,3.12,0),(.75,.18,.75),"737779","Metal")


def announcements(d):
    """Club notices: track meet, book fair, opening times and study schedule."""
    with frame(d,(-5.32,1.56,107.465)) as f:
        for i,(title,tint) in enumerate([("RUN","e78a61"),("本","478988"),("OPEN","c9b08f"),("学","a78783")]):
            x=-.742+.49*i
            y=[-.012,.109,.077,-.02][i]
            f.box((x,y,0),(.427,.613,.012),CLOUD)
            f.box((x,y+.085,.008),(.383,.351,.004),tint)
            label(f,(x,y+.155,.012),title,.064 if len(title)>1 else .104)
            if i==0:
                for j in range(3):
                    f.line([(x-.17,y-.069+j*.028,.013),(x+.17,y+.002+j*.028,.013)],.011,CLOUD)
            elif i==1:
                for s in [-1,1]:
                    f.quad([(x,y-.06,.012),(x+s*.114,y-.04,.012),
                            (x+s*.114,y+.069,.012),(x,y+.047,.012)],CLOUD)
            else:
                label(f,(x,y+.018,.012),"07→19" if i==2 else "A B C",.046)
            for j in range(5):
                f.box((x-.01*j,y-.13-j*.029,.009),(.36-.041*j,.006,.004),INK)
            f.soft((x,y+.282,.014),(.022,.022,.021),ROSE)
        f.box((-.35,-.322,.003),(.25,.188,.013),HONEY)
        label(f,(-.35,-.323,.013),"←",.108,INK)


def gate(d):
    from public import flowering_tree
    d.box((9.51,.003,103.04),(13.42,.042,8.04),"b6afa0","Asphalt")
    d.box((5.01,-.026,109.13),(2.66,.068,4.36),"adaea1","Asphalt")
    d.box((-5.2,-.041,108.41),(3.28,.094,2.8),"c8beaa","Asphalt")
    for x,w in [(-10.13,14.66),(3.32,.97),(11.68,11.40)]:
        d.box((x,.459,107),(w,.926,.37),"ad7d69","Stucco")
        d.box((x,.936,107),(w+.05,.099,.43),CLOUD)
        for h in [.22,.49,.77]:
            d.box((x,h,107.187),(w,.011,.007),"7f615e")
        for u in np.arange(x-w/2+.08,x+w/2,.205):
            d.box((u,1.243,107),(.025,.54,.036),INK)
        d.box((x,1.512,107),(w,.041,.044),INK)
    d.box((-2.58,1.19,107.328),(.28,1.06,.033),INK)
    label(d,(-2.58,1.19,107.347),"高等学校",.186,CLOUD,vertical=True)
    d.box((2.58,1.04,107.313),(.291,.115,.024),INK)
    label(d,(2.58,1.04,107.331),"南口",.069)
    d.box((2.58,1.375,107.313),(.291,.348,.024),LAKE)
    label(d,(2.58,1.375,107.331),"校",.188,HONEY)
    # Both leaves rest OPEN along -Z. batch.glb stores their independent
    # transforms at the hinge. Rotation about world Y by s*pi/2 closes each.
    for s,name in [(-1,"CampusGateL"),(1,"CampusGateR")]:
        with frame(d,(s*2.28,0,106.91)) as f:
            for y in [.355,1.331]:
                f.box((.018*s,y,0),(.081,.122,.087),"665e5d")
            for z in [0,-2.248]:
                f.box((0,.859,z),(.051,1.445,.047),INK,name)
            for y,h in [(1.557,.054),(1.413,.038),(.281,.253)]:
                f.box((0,y,-1.115),(.047,h,2.241),INK,name)
            for i in range(1,15):
                f.box((0,.944,-.15*i),(.021,1.176,.024),"354457",name)
            f.box((0,.828,-2.157),(.071,.309,.136),"856555",name)
            f.line([(-s*.035,.769,-2.158),(-s*.097,.769,-2.158),
                    (-s*.097,.904,-2.158),(-s*.035,.904,-2.158)],.02,HONEY,name)
    announcements(d)
    # Visitor check-in at the pedestrian gate, clear of the school entry route.
    with frame(d,(7.66,0,105.54),-pi/2) as g:
        g.box((0,1.252,0),(2.2,2.49,2.83),"d6c2aa","Stucco")
        g.box((0,2.44,0),(2.57,.19,3.45),INK)
        g.box((0,2.54,0),(2.56,.125,3.43),CLOUD)
        for yaw,w,z in [(0,1.77,1.42),(pi/2,2.35,1.107)]:
            with frame(g,(0,0,0),yaw) as a:
                a.box((0,1.592,z),(w,1.05,.05),"758796","LampCity")
                for i in [-.5,0,.5]:
                    a.box((i*w,1.592,z+.035),(.044,1.098,.045),INK)
                a.box((0,1.061,z+.091),(w+.11,.076,.258),INK)
    for x in [-1.80,-1.20,-.60,0,.60,1.20,1.80]:
        d.box((x,-.052,114.60),(.31,.008,6.48),CLOUD,"Asphalt")
    for x,z,h in [(-3.89,103.68,7.26),(-6.84,97.3,8.2),(4.22,97.37,8.59),(17.84,103.8,9.26)]:
        flowering_tree(d,x,0,z,h,round(z))
    garden(d,-3.7,0,103.75,0,-.67,4,288)
    garden(d,-3.7,0,98.75,0,-.67,10,310)
    for s in [-1,1]:
        with frame(d,(s*2.58,1.92,107)) as f:
            f.box((0,.015,0),(.31,.10,.31),INK)
            f.box((0,.175,0),(.27,.23,.27),CLOUD,"LampCity")
            f.box((0,.302,0),(.39,.046,.39),INK)
    garden(d,4.01,0,98.21,0,-.79,11,303)
    garden(d,-7.41,0,107.67,-.59,0,10,704)
    garden(d,6.82,0,107.67,.69,0,8,147)
    # A sprinkling of fallen petals at the sides of the paved walk.
    rng = Random(39)
    for _ in range(295):
        x = (3.10-rng.random()**2*2.17)*rng.choice([-1,1])
        z = rng.uniform(94,108)
        d.quad([(x,.026,z),(x+.024,.026,z+.014),(x+.036,.027,z),(x+.012,.026,z-.012)],
               "f4a6b1","Scenery")
    waterpoint(d,-3.80,.025,100.24,pi/2)


def ball_court(d,x,z):
    with frame(d,(x,0,z)) as f:
        f.box((0,.016,0),(17,.035,30),"568786","Asphalt")
        def mark(points):
            f.line([(i,.03,j) for i,j in points],.054,CLOUD)
        mark([(-7.5,-14),(7.5,-14),(7.5,14),(-7.5,14),(-7.5,-14)])
        mark([(-7.5,0),(7.5,0)])
        mark([(1.8*cos(t),1.8*sin(t)) for t in np.linspace(0,tau,28)])
        for s in (-1,1):
            mark([(-2.45,s*14),(-2.45,s*8.2),(2.45,s*8.2),(2.45,s*14)])
            mark([(6.62*cos(t),s*(12.43-6.62*sin(t))) for t in np.linspace(0,pi,22)])
            with frame(f,(0,.033,s*14),0 if s<0 else pi) as a:
                a.box((0,.612,-.712),(.34,1.19,.31),LAKE)
                a.line([(0,0,-.712),(0,3.54,-.712),(0,3.54,1.16)],.103,INK)
                a.box((0,3.425,1.166),(1.8,1.05,.06),CLOUD)
                a.line([(.29,3.052,1.201),(.29,3.511,1.201),(-.29,3.511,1.201),
                        (-.29,3.052,1.201),(.29,3.052,1.201)],.04,INK)
                a.box((0,3.025,1.28),(.081,.036,.17),ROSE)
                def rim(t,r=.24,h=3.05):
                    return (r*cos(t),h,1.588+r*sin(t))
                a.line([rim(t) for t in np.linspace(0,tau,21)],.024,ROSE)
                for t in np.arange(12)*tau/12:
                    a.line([rim(t),rim(t+.48,.135,2.67),rim(t+.96)],.008,CLOUD)


def trackside(d):
    from public import bench
    d.box((47.92,.006,2.55),(3.07,.039,39.08),"baa898","Asphalt")
    for z in [-13,-3,7,17]:
        # Safe handrails on each deck return to the aisle and terrace.
        for s in (-1,1):
            h=z+4.05*s
            d.line([(50.59,.23,h),(50.59,1.05,h),(53.59,2.23,h),(53.59,1.20,h)],.054,INK,"Metal")
        d.line([(53.9,1.14,z-4),(53.9,2.23,z-4),(53.9,2.23,z+4),(53.9,1.14,z+4)],.059,INK)
        with frame(d,(53.86,2.06,z),-pi/2) as f:
            f.box((0,0,0),(2.86,.41,.012),LAKE,"Fabric")
            label(f,(0,.014,.011),"高等学校  TEAM",.184)
        d.box((51.04,4.19,z),(.27,.077,2.1),CLOUD,"LampCity")
    for z in [-8.5,2,12]:
        bench(d,49.08,.025,z,-pi/2)
    waterpoint(d,49.24,.025,14.4,-pi/2)
    with frame(d,(49.04,.025,8.52),-pi/2) as f:
        for s in (-1,1):
            f.line([(.57*s,.047,-.18),(.57*s,.88,-.18),(.57*s,.88,.18),(.57*s,.047,.18)],.027,INK)
        for v in (.12,.48,.84):
            for u in [-.083,.083]:
                f.line([(-.58,v,u),(.58,v,u)],.025,INK)
            for u in [-.394,-.142,.124,.378]:
                tint = "bf5d35" if v>.47 else CLOUD
                f.soft((u,v+.085,0),(.238,.238,.238),tint,"Studio",1)
                f.line([(u+.12*sin(t),v+.085,.12*cos(t)) for t in np.linspace(0,tau,15)],.004,INK)
    for i in range(4):
        with frame(d,(47.96,.024,4.27+i*.33)) as f:
            f.box((0,.016,0),(.263,.032,.263),INK)
            for j in range(4):
                with frame(f,(0,0,0),pi*j/2) as side:
                    def q(k,s):
                        w=.106-.091*k
                        return (s*w,.029+k*.43,w)
                    for k,l,c in [(0,.6,ROSE),(.6,.71,CLOUD),(.71,1,ROSE)]:
                        side.quad([q(k,-1),q(k,1),q(l,1),q(l,-1)],c)
    house(d,57,0,-27,9,3.12,7,5,-pi/2,True)
    # Keep the full paved rectangle beyond lane 8, and clear of the campus walk.
    with frame(d,(-35.6,0,93.11),pi/2) as f:
        ball_court(f,0,0)


def field(d):
    hills(d,108,142)
    academy(d,31,0,94,12,4,10,0,True)
    academy(d,56,0,53,14,3,10,-pi/2)
    academy(d,-59,0,-10,18,4,9,pi/2)
    # Enclosed bridge joining the two main buildings above a shaded walk.
    with frame(d,(53,0,85)) as f:
        for h in [3.29,6.28]:
            f.box((0,h,0),(3.67,.26,8.04),CLOUD,"Stucco")
        for x in (-1.63,1.63):
            f.box((x,4.78,0),(.12,2.78,7.98),"758ba4")
            f.box((x,3.86,0),(.17,.89,7.98),"bd9779")
            for z in range(-4,5):
                f.box((x,4.78,z),(.22,2.77,.075),CLOUD)
    d.box((-24.96,.01,103.6),(43.6,.028,3.25),"ae9f8f","Asphalt")
    d.box((-52.26,.009,93.07),(2.81,.021,22.14),"b6a497","Asphalt")
    d.box((-49.63,.011,103.6),(5.29,.027,3.26),"b6a497","Asphalt")
    trackside(d)
    gate(d)
    rng = Random(42)
    for x in range(-55,61,10):
        tree(d,x,-.01,-93-rng.random()*6,rng.uniform(7,13),x+81)
    for i in range(14):
        x = 79 if i%2 else -75
        house(d,x,-.089,-102+(i//2)*11,8,6+i%4,7,22+i,-pi/2,False)
    for x in range(-62,51,9):
        house(d,x,-.054,126,7.31,6+abs(x)%4,7.22,x+107,pi,abs(x)<14)
    for x in [-55,55]:
        for z in [-86,-68,-55,36,47,66,74]:
            if x<0 or z<0:
                tree(d,x,0,z,rng.uniform(8,10),z+129)
    for x,z in [(-13,101),(-18,99),(-32,82),(-15,89),(23,84),(32,81),(59,-17),(59,9),
                (-6,92),(3.48,89),(-42,81),(46.9,38),(47,50),(47.1,61)]:
        tree(d,x,0,z,rng.uniform(7,10),round(x+248))
