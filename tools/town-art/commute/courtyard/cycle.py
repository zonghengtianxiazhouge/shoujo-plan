"""Two everyday step-through bicycles. The axle lies along X, front wheel toward +Z."""
from math import cos, pi, sin, tau

from mesh import Frame, add, box, mul, pin, pipe, tint, turn

RUBBER = '302f32'
LACQUER = '33424a'
WIRE = '929b99'
SILVER = 'afb7b5'


def frame_ring(batch,corners,r,color):
    for p,q in zip(corners,corners[1:]+corners[:1]):
        pin(batch,p,q,r,color,7)


def band(batch,f,center,radius,wire,color,sections=40):
    # Sweep a rounded section without end caps around the wheel.
    profile=[(-wire*cos(j*pi/4),radius+wire*sin(j*pi/4)) for j in range(9)]
    turn(batch,f(*center),f.x,profile,color,sections,cap=False)


def wheel(m,f,z,paint,front):
    y=.331
    c=f(0,y,z)
    band(m.rubber,f,(0,y,z),.309,.022,RUBBER)
    band(m.steel,f,(0,y,z),.284,.0105,SILVER)
    for s in (-1,1):
        band(m.rubber,f,(s*.019,y,z),.307,.0039,'c1b596' if front else 'aa9a84')
        turn(m.steel,c,mul(f.x,s),[(.031,.018),(.049,.026),(.056,.018)],'8e8b81',10)
    pin(m.steel,f(-.074,y,z),f(.074,y,z),.011,'8d8f8e')
    for i in range(24):
        a=tau*i/24
        s=1 if i%2 else -1
        pin(m.steel,f(s*.036,y+.021*cos(a+s*.72),z+.021*sin(a+s*.72)),
            f(0,y+.28*cos(a),z+.28*sin(a)),.0018,WIRE,4,cap=False)
    # Rolled painted mudguards, with folded edges, open at the tyre.
    a,b=(-1.15,1.76) if front else (-1.89,.99)
    samples=[a+(b-a)*i/21 for i in range(22)]

    def arc(x,r,t):
        return f(x,y+r*cos(t),z+r*sin(t))
    for j in range(21):
        u,v=samples[j:j+2]
        for x,r,X,R in [(-.035,.343,-.026,.355),(-.026,.355,.026,.355),(.026,.355,.035,.343)]:
            m.paint.face([arc(x,r,u),arc(x,r,v),arc(X,R,v),arc(X,R,u)],tint(paint,1.1))
    for s in (-1,1):
        pipe(m.steel,[arc(s*.035,.343,t) for t in samples],.0028,SILVER,5)
        pin(m.steel,f(.057*s,y,z),arc(s*.035,.343,1.25 if front else -1.4),.004,WIRE,6)


def basket(m,f):
    """Bent-wire basket, rolled top, two mounting straps and a little head lamp."""
    for j in range(6):
        u=j/5
        x=.143+.047*u
        z=.112+.032*u
        y=.784+.202*u
        corners=[f(i*x,y,.705+k*z) for i,k in [(-1,1),(1,1),(1,-1),(-1,-1)]]
        frame_ring(m.steel,corners,.008 if j in (0,5) else .0035,LACQUER)
    for j in range(9):
        s=j/4-1
        pipe(m.steel,[f(s*.19,.986,.561),f(s*.143,.784,.593),
                      f(s*.143,.784,.817),f(s*.19,.986,.849)],.0032,LACQUER,5)
    for j in range(1,6):
        s=j/3-1
        pipe(m.steel,[f(-.19,.986,.705+.144*s),f(-.143,.784,.705+.112*s),
                      f(.143,.784,.705+.112*s),f(.19,.986,.705+.144*s)],.0032,LACQUER,5)
    for s in (-1,1):
        pin(m.steel,f(s*.052,.34,.535),f(s*.11,.78,.721),.0065,LACQUER,7)
        pin(m.steel,f(0,.886,.368),f(s*.087,.92,.568),.008,WIRE,7)
    base=f(-.093,.728,.803)
    turn(m.steel,base,f.z,[(-.085,.024),(0,.039),(.009,.038)],LACQUER)
    turn(m.paint,base,f.z,[(.010,.033),(.018,.031),(.023,.012)],'eadcac')


def cycle(m,f,paint,leather,market):
    wheel(m,f,-.53,paint,False)
    wheel(m,f,.535,paint,True)
    hub=f(0,.301,-.09)
    pin(m.paint,hub,f(0,.868,-.24),.021,paint)
    pipe(m.paint,[f(0,.608,-.167),f(0,.507,-.09),f(0,.493,.01),
                  f(0,.519,.078),f(0,.755,.41)],.019,paint)
    pipe(m.paint,[hub,f(0,.325,.029),f(0,.37,.093),f(0,.665,.433)],.021,paint)
    pin(m.paint,f(0,.621,.455),f(0,.913,.354),.029,paint)
    pin(m.steel,f(0,.919,.351),f(0,1.053,.307),.015,SILVER)
    pin(m.steel,f(0,.865,-.24),f(0,.931,-.257),.015,WIRE)
    for s in (-1,1):
        rear=f(s*.058,.331,-.53)
        for q in (hub,f(0,.786,-.222)):
            pin(m.paint,rear,q,.011,paint,7)
        pipe(m.paint,[f(s*.057,.331,.535),f(s*.052,.462,.493),
                      f(s*.044,.604,.448),f(0,.694,.425)],.016,paint)
        # Rack and spring clasp on the rear carrier.
        pin(m.steel,rear,f(s*.077,.737,-.682),.007,WIRE,7)
        pin(m.steel,rear,f(s*.077,.737,-.426),.007,WIRE,7)
        pin(m.steel,f(0,.767,-.228),f(s*.077,.737,-.335),.007,WIRE,7)
        pipe(m.steel,[f(0,1.05,.309),f(s*.158,1.057,.302),f(s*.208,1.08,.274),
                      f(s*.243,1.09,.194),f(s*.271,1.09,.079)],.012,SILVER)
        pin(m.rubber,f(s*.237,1.089,.211),f(s*.272,1.09,.073),.017,leather)
        pipe(m.steel,[f(s*.238,1.085,.219),f(s*.219,1.064,.217),f(s*.212,1.061,.112)],
             .006,LACQUER,6)
        pipe(m.rubber,[f(s*.222,1.063,.212),f(s*.175,.94,.377),
                       f(s*.122,.801,.404),f(s*.035,.654,.435)],.004,RUBBER,6)
        pin(m.steel,add(hub,mul(f.x,.088*s)),f(.093*s,.301+.097*s,-.09+.123*s),.011,'737775')
        box(m.rubber,f,RUBBER,(.134*s,.301+.097*s,-.09+.123*s),(.099,.026,.062),.006)
    for j in range(5):
        z=-.71+j*.091
        pin(m.steel,f(-.078,.737,z),f(.078,.737,z),.005,WIRE,6)
    frame_ring(m.steel,[f(s*.077,.737,z) for s,z in [(-1,-.72),(1,-.72),(1,-.33),(-1,-.33)]],
               .008,SILVER)
    # Rear reflector and a hinged two-leg stand, deployed.
    box(m.paint,f,'a73429',(0,.471,-.861),(.093,.036,.025),.008)
    pipe(m.steel,[f(s*x,y,z) for s,row in [(-1,[(.064,.34,-.53),(.083,.031,-.609),(.119,.009,-.64)]),
                                            (1,[(.119,.009,-.64),(.083,.031,-.609),(.064,.34,-.53)])]
                  for x,y,z in row],.008,LACQUER,8)
    turn(m.paint,hub,f.x,[(.051,.099),(.073,.104),(.081,.092)],tint(paint,.79),24)
    band(m.steel,f,(.081,.301,-.09),.082,.004,WIRE,24)
    box(m.paint,f,paint,(.062,.351,-.32),(.036,.076,.447),.011)
    # Rounded elongated saddle, narrowed towards the nose.
    for y,w,d,z,c in [(.921,.166,.217,-.229,RUBBER),(.945,.19,.18,-.254,leather),(.94,.093,.135,-.138,leather)]:
        box(m.rubber,f,c,(0,y,z),(w,.048,d),.020)
    if market:
        basket(m,f)
    else:
        pin(m.steel,f(0,.729,.418),f(0,.729,.551),.031,LACQUER)
        pin(m.paint,f(0,.729,.55),f(0,.729,.566),.029,'f4dfbc')
        # Weatherproof school satchel clipped onto the carrier.
        box(m.rubber,f,'474559',(0,.845,-.545),(.26,.215,.339),.029)
        box(m.paint,f,'67504a',(0,.945,-.545),(.269,.054,.356),.014)
        for k in (-1,1):
            box(m.rubber,f,leather,(k*.081,.862,-.718),(.027,.16,.01),.003)
            box(m.steel,f,'bea077',(k*.081,.864,-.727),(.037,.028,.009),.002)
        pipe(m.rubber,[f(0,y,z) for y,z in [(.961,-.602),(1.006,-.58),(1.006,-.491),(.961,-.474)]],
             .011,leather,8)
