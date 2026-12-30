"""Student stations. Keep the desk, writing and pelvis anchors in a common frame."""
from math import pi, sin, cos, sqrt
import random

from workshop import Frame, tone, tube, laminate, rivet, top

STEEL=0x859897
SOLE=0x36454b
BOLT=0xb7c2c0
HONEY=(0xe7b271,0xe9b36f,0xe5ac6c,0xe8b97b,0xe0a86c)
SPINES=(0x486683,0xb97052,0xdab36b,0x82a6a1,0x325151,0xefdfb5,0x8a554f)


def book(p,x,y,z,w,h,d,c):
    """Sewn exercise book lying flat, spine on its left."""
    p.box(x,y+h*.5,z,w-.008,h-.005,d-.01,0xffedc9,'paper')
    for y0 in [y+.0016,y+h-.0016]:
        p.box(x,y0,z,w,.0032,d,c,'fabric')
    p.box(x-w/2+.002,y+h*.5,z,.006,h,d-.001,tone(c,.87),'fabric',bevel=.002)
    p.box(x+.012,y+h+.0005,z-.036,w*.56,.001,d*.29,0xe5d7b5,'paper')
    for q in (-1,1):
        p.box(x+.012,y+h+.0013,z-.036+q*.017,w*.419,.0007,.0025,0x867a63,'print')


def student_desk(p,v):
    # The open tray sits between the rails, with a pressed return at the front.
    timber=HONEY[v]
    laminate(p,0,.727,0,.673,.036,.471,.029,timber,bevel=.0045,steps=7,
             shift=(v*.165,.384*v),edge=0xba8251)
    laminate(p,0,.705,0,.665,.008,.465,.027,0x945b3a,bevel=.0018)
    laminate(p,0,.700,0,.652,.004,.446,.026,0x795542,'rubber',.001)
    p.box(0,.565,-.011,.548,.013,.372,0x819390,'enamel',bevel=.003)
    p.box(0,.569,.174,.544,.021,.011,0xa4b5ae,'enamel',bevel=.003)
    p.box(0,.631,-.193,.54,.125,.012,0x667975,'enamel')
    # Recessed stamp, front stiffeners and the folded hem.
    rear=p.yaw((0,0,0),pi)
    for k in (-1,1):
        rear.box(k*.137,.632,.201,.219,.026,.007,0x91a39f,'enamel',bevel=.003)
    # Embossed manufacturer's plate on the tray centre.
    rear.box(0,.631,.201,.046,.035,.004,0xc3b799,'metal',bevel=.001)
    rear.box(0,.631,.204,.031,.021,.003,0x37555a,'enamel',bevel=.001)
    for i in (-1,0,1):
        rear.box(i*.006,.631,.206,.003,.011-.004*abs(i),.001,0xe5ca98,'brass')
    for s in (-1,1):
        x=s*.281
        p.box(s*.265,.634,-.01,.011,.127,.367,0x81928f,'enamel',bevel=.003)
        p.box(x,.686,-.007,.053,.025,.397,STEEL,'enamel',bevel=.004)
        tube(p,[(x,.029,-.203),(x,.029,.201)],.020,STEEL)
        for k in (-1,1):
            foot=p.yaw((x,0,.196*k),0 if k>0 else pi)
            tube(foot,[(0,.029,-.025),(0,.029,.024)],.0285,SOLE,'rubber')
            tube(foot,[(0,.029,-.031),(0,.029,-.024)],.022,0xabb7ad,'metal',10,False)
            foot.box(0,.006,0,.044,.012,.05,SOLE,'rubber',bevel=.003)
        # Telescopic upright, with adjustment holes and a short brace at the top.
        tube(p,[(x,.034,.056),(x,.287,.012)],.018,0xaeb9b3,'metal')
        tube(p,[(x,.253,.018),(x,.687,-.062)],.022,STEEL)
        tube(p,[(x,.245,.019),(x,.271,.015)],.024,0x535f5e,'rubber')
        tube(p,[(x,.364,-.004),(x,.665,.151),(x,.686,.154)],.013,STEEL)
        side=p.yaw((x,0,0),s*pi/2)
        for k in range(3):
            y=.126+k*.041
            tube(side,[(s*(.174*y-.062),y,.016),(s*(.174*y-.062),y,.0186)],
                 .00355,0x465657,'rubber',8)
        rivet(side,s*-.009,.311,.021,.0073)
        rivet(side,s*.057,.666,.021,.0068)
        # Rounded coat hook hidden under the overhang; the existing satchel's
        # handle rests on this hook, not on a floating horizontal rod.
        if s>0:
            tube(p,[(x,.687,.054),(.31,.678,.054),(.318,.656,.054),(.324,.645,.054),
                    (.337,.645,.054),(.342,.657,.054)],.0059,0xd4d9c8,'metal')
    y=.572
    rng=random.Random(682+v)
    for j in range(2+(v%2)):
        h=.025+(j==0)*.004
        t=p.yaw((-.037+rng.uniform(-.011,.011),0,.009),rng.uniform(-.057,.061))
        book(t,0,y,0,.258+.014*(2-j),h,.296-.016*j,SPINES[(v+j*3)%7])
        y+=h+.002
    for j in range(2):
        x=.19-.036*j
        tube(p,[(x,.581,.137),(x,.581,-.116)],.009,0x526876 if j else 0xc8a166,'enamel',9)
        tube(p,[(x,.581,.105),(x,.581,.142)],.0104,SOLE,'rubber',9)


def backrest(p,w,h,d,c,curve,r,mat='birch',n=18):
    """Compound pressed plywood, softened corners, sealed edges and a curved rear.
    Local front and back surfaces share an arc, so fasteners follow the laminate.
    """
    def halfheight(x):
        rem=max(0,abs(x)-w*.5+r)
        return h*.5-r+sqrt(max(0.,r*r-rem*rem))
    def arc(x):return -curve*(x/(w*.5))**2
    xs=([-w*.5+r*(1-cos(i*pi/10)) for i in range(5)]+
        [-w*.5+r+(w-2*r)*i/n for i in range(n)]+
        [w*.5-r*(1-cos(i*pi/10)) for i in range(5,-1,-1)])
    for sign in (-1,1):
        grid=[]
        for v in (-1,-.7,-.15,.35,.75,1):
            row=[]
            for xx in xs:
                x=sign*xx
                y=halfheight(x)*v
                row.append(((x,y,arc(x)+sign*d*.5),.98-.04*v*v+.03*v))
            grid.append(row)
        p.patch(grid,c,mat,uv=lambda q:(q[0]+.339,-q[1]+.751))
        for a,b in zip(xs,xs[1:]):
            def pt(x,t):return sign*x,sign*halfheight(x),arc(x)+t*d*.5
            # X reversing also reverses the winding of the lower edge.
            line=[pt(a,-1),pt(b,-1),pt(b,1),pt(a,1)]
            p.face(line[::-1],tone(c,.663),mat)
        x=sign*w/2
        edge=halfheight(x)
        p.face([(x,-edge,arc(x)-sign*d*.5),(x,edge,arc(x)-sign*d*.5),
                (x,edge,arc(x)+sign*d*.5),(x,-edge,arc(x)+sign*d*.5)],tone(c,.7),mat)


def class_chair(p,v):
    timber=HONEY[v+1]
    # The seat is 454 mm high. A darker lower veneer is visible below its lip.
    laminate(p,0,.441,.043,.423,.026,.391,.047,timber,bevel=.005,steps=7,
             shift=(.07*v,.322*v),edge=0xbf854f)
    laminate(p,0,.424,.043,.415,.008,.382,.044,0x9c683f,bevel=.002)
    shell=p.tilt((0,.762,.222),.101)
    backrest(shell,.428,.178,.022,timber,.028,.023)
    for s in (-1,1):
        # Bent continuous tubing, feet tucked under the seat, elastomer protectors.
        x=.16*s
        tube(p,[(s*.197,.018,-.19),(x,.355,-.141),(x,.38,-.133),(x,.398,-.12),
                (x,.404,-.101),(x,.404,.115),(x,.397,.135),(x,.38,.148),
                (x,.356,.154),(s*.197,.017,.192)],.0156,STEEL,'enamel',14)
        for k in (-1,1):
            tube(p,[(s*.198,.003,k*.193),(s*.195,.043,k*.188)],.0216,SOLE,'rubber')
            tube(p,[(s*.195,.043,k*.188),(s*.194,.049,k*.187)],.0179,0xa5b2ab,'metal',10,False)
            p.box(x,.415,.114*k,.046,.014,.046,0x556c66,'rubber',bevel=.004)
        tube(p,[(x,.333,-.142),(x,.333,.156)],.0086,0x697f7a)
        tube(p,[(x,.332,.154),(x,.39,.163),(x,.661,.184),(x,.808,.197)],.0153,STEEL)
        tube(p,[(x,.797,.196),(x,.812,.197)],.016,SOLE,'rubber')
        for height in (-.038,.036):
            rivet(shell,x,height,.011-.028*(x/.214)**2,.008)
        rivet(p.yaw((x,.375,.152),s*pi/2),0,0,.013,.005)
    for z in (-.104,.121):
        tube(p,[(-.159,.385,z),(.159,.385,z)],.012,STEEL,'enamel',10,False)


def oak_chair(p,v):
    wood=(0x9e6241,0x915a3d,0x965f3c)[v]
    fabric=(0x57827c,0x5a7a78,0x698a7f)[v]
    laminate(p,0,.396,.046,.443,.034,.386,.037,wood,'trim',.003)
    laminate(p,0,.431,.051,.456,.054,.406,.053,fabric,'fabric',.011,7)
    for s in (-1,1):
        for k in (-1,1):
            tube(p,[(s*.201,.002,k*.18),(s*.166,.395,k*.147)],.022,wood,'trim',12)
            tube(p,[(s*.202,-.009,k*.181),(s*.201,.013,k*.179)],.023,SOLE,'rubber',10)
        tube(p,[(s*.168,.286,.155),(s*.19,.862,.237)],.0215,wood,'trim',14)
        p.box(s*.161,.363,.014,.034,.049,.294,wood,'trim',bevel=.004)
    for j in range(3):
        at=.625+.092*j
        backrest(p.tilt((0,at,.226+j*.014),.135),.388,.071,.026,wood,.023,.013,'trim',12)
    for z in (-.132,.147):
        p.box(0,.357,z,.338,.06,.028,wood,'trim',bevel=.003)


def long_table(p,v,reading):
    if reading:
        laminate(p,0,.7365,0,2.859,.052,1.189,.046,0xd3a56f,'birch',.006)
        laminate(p,0,.698,0,2.805,.025,1.15,.046,0x975e3a,'trim',.003)
        for s in (-1,1):
            for q in (-1,1):
                x,z=s*1.329,q*.519
                p.box(x,.348,z,.077,.698,.079,0x9c6442,'trim',bevel=.007)
                p.box(x,.0015,z,.081,.022,.083,SOLE,'rubber',bevel=.003)
                p.box(x,.12,z,.079,.026,.08,0xac9166,'brass',bevel=.002)
            p.box(s*1.329,.485,0,.051,.045,1.043,0xaa704a,'trim',bevel=.003)
            p.box(0,.648,.493*s,2.621,.08,.042,0xb07a50,'trim',bevel=.004)
        p.box(0,.629,0,2.73,.104,.056,0x9a623a,'trim',bevel=.004)
        return
    laminate(p,0,.7195,0,2.391,.05,.947,.045,0xdab584,'birch',.005)
    laminate(p,0,.686,0,2.367,.018,.929,.035,0xa16d4e,'trim',.003)
    p.box(0,.651,0,1.875,.053,.056,STEEL,'enamel',bevel=.004)
    for s in (-1,1):
        x=s*.913
        tube(p,[(x,.047,0),(x,.683,0)],.042,STEEL,'enamel',16)
        tube(p,[(x,.041,-.413),(x,.041,.413)],.031,0x697977,'enamel',16)
        tube(p,[(x,.052,0),(x,.105,0)],.047,0xa4b8ae,'metal',16)
        p.box(x,.668,0,.106,.021,.732,0x728781,'enamel',bevel=.002)
        for k in (-1,1):
            tube(p,[(x,.041,k*.397),(x,.041,k*.434)],.036,SOLE,'rubber',12)
            tube(p,[(x,.015,k*.377),(x,.03,k*.377)],.029,SOLE,'rubber',12)
    table_caddy(p,v)
    # Real open chopstick pot with a brushed brass binding.
    pot=p.local((-.241,.745,0))
    for s in (-1,1):
        pot.box(.078*s,.073,0,.011,.146,.118,0x88523b,'trim',bevel=.003)
        pot.box(0,.073,.054*s,.145,.146,.01,0x905841,'trim',bevel=.002)
        pot.box(0,.115,.06*s,.167,.011,.003,0xb6945e,'brass')
    pot.box(0,.022,0,.15,.036,.099,0x4c372d,'trim')
    rng=random.Random(729)
    for j in range(18):
        x,z=(j%6-2.5)*.017,(j//6-1)*.022
        tube(pot,[(x,.031,z),(x*1.26,.274+rng.uniform(-.013,.026),1.4*z+rng.uniform(-.01,.01))],
             .0045,0xe2bf86 if j%3 else 0xb57d4d,'birch',7)


def satchel(p,v):
    # A gusseted school bag with padded, piped flap and separate brass catches.
    blue=(0x324968,0x293b50,0x314d64)[v]
    face=p.yaw((0,0,0),pi/2)
    main=face.tilt((0,.196,0),pi/2)
    laminate(main,0,0,0,.318,.138,.373,.036,blue,'fabric',.013,7)
    laminate(face.tilt((0,.146,.071),pi/2),0,0,0,.221,.041,.178,.017,
             tone(blue,1.24),'fabric',.006)
    laminate(face.tilt((0,.305,.074),pi/2),0,0,0,.304,.021,.124,.026,
             tone(blue,1.41),'fabric',.007)
    for s in (-1,1):
        x=.101*s
        face.box(x,.26,.089,.028,.098,.008,0x975d42,'trim',bevel=.002)
        face.rim(x,.274,.096,.038,.029,.005,.005,0xccad71,'brass',.001)
        rivet(face,x,.225,.093,.0036)
        tube(face,[(x,.334,.067),(x,.41,.052),(.037*s,.509,.001),
                   (.014*s,.518,-.021),(0,.517,-.033)],.01,blue,'fabric')
    face.rim(0,.146,.094,.085,.05,.007,.006,0xba9665,'brass',.001)
    face.box(0,.146,.093,.071,.036,.004,0xe9d09d,'paper')
    for k in range(3):
        face.box(.009*k-.012,.144,.0955,.004,.013,.001,0x866e4d,'print')
    for y in (.052,.257,.354):
        tube(face,[(-.143,y,.084 if y>.24 else .067),(.143,y,.084 if y>.24 else .067)],
             .0018,tone(blue,1.82),'fabric',7)


def table_caddy(p,v):
    # Stay between x=-.515 and -.221, outside the six animated food trays.
    f=p.local((-.414,.746,0))
    laminate(f,0,.005,0,.168,.01,.113,.015,0xa47a52,'trim',.002,3)
    for q in (-1,1):
        x=q*.039
        c=0x963e2f if q==1 else 0x3b524f
        tube(f,[(x,.011,0),(x,.099,0)],.031,0xe8dcc4 if q<0 else 0x604637,'ceramic',14)
        tube(f,[(x,.096,0),(x,.116,0)],.032,c,'enamel',14)
        if q>0:
            tube(f,[(x,.105,.017),(x,.111,.047)],.008,c,'enamel',10)
            tube(f,[(x,.116,0),(x,.123,0)],.0125,c,'enamel',12)
            tube(f,[(x,.037,0),(x,.069,0)],.032,0xf2dbb8,'paper',16,False)
        else:
            for j in range(4):
                tube(f,[(x+.009*cos(j*pi*.5),.116,.009*sin(j*pi*.5)),
                        (x+.009*cos(j*pi*.5),.117,.009*sin(j*pi*.5))],
                     .002,0x273a36,'rubber',6)
