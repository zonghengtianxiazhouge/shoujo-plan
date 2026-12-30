"""Original ceramic crests and exterior water heaters at the plan cabinet anchors."""
from math import pi
from model import tone


def disk(p,x,y,z,r,depth,c,mat='metal',n=14):
    p.pipe((x,y,z),(x,y,z+depth),r,c,mat,n=n)


def badge(p,style):
    # Glazed medallions carry abstract plant motifs without inventing a name or address.
    f=style['id']
    color=style['crest']
    brass=0xD8BA78 if f!=1 else 0xCECAAD
    cream=0xF8EBCE
    p.box(0,0,.028,.163,.212,.052,tone(style['frame'],.81),'wood',bevel=.01)
    p.box(0,0,.056,.15,.189,.023,brass,bevel=.005)
    p.box(0,0,.07,.134,.171,.011,color,'clay',bevel=.005)
    disk(p,0,.01,.075,.055,.003,brass,n=32)
    disk(p,0,.01,.078,.051,.003,color,'clay',n=32)
    size=3 if f in (1,3) else 5 if f in (5,7) else 6
    for j in range(size):
        q=p.roll((0,.01,.082),j*2*pi/size)
        if f in (1,3):
            # Three leaves in a swirl.
            q.face([(-.003,.008,0),(.019,.016,0),(.027,.026,0),
                    (.021,.037,0),(.005,.035,0),(-.004,.027,0)],cream,'clay')
            q.face([(-.003,.008,.0004),(.017,.029,.0004),(.002,.021,.0004)],brass)
        elif f in (5,7):
            # A round plum flower.
            disk(q,0,.026,0,.014,.002,cream,n=10)
            q.box(0,.012,.003,.002,.017,.001,brass)
        else:
            # A six-fold hemp leaf.
            q.face([(0,.011,0),(.009,.024,0),(0,.045,0),(-.009,.024,0)],cream,'clay')
            q.face([(0,.011,.0003),(.009,.024,.0003),(0,.045,.0003)],brass)
    disk(p,0,.01,.083,.007,.002,brass,n=12)
    for x in (-.031,0,.031):
        p.box(x,-.061,.078,.021,.004,.003,brass)
    for x in (-.055,.055):
        disk(p,x,.071,.074,.004,.003,brass,n=7)


def heater(p,style):
    """Pressed twin-shell enclosure, flue cap, service plate and two insulated risers."""
    f=style['id']
    body={1:0xBCBFB8,3:0xB9C5C1,5:0xBEBCAF,7:0xB6B5AA,10:0xCDC4B1,11:0xB7BFBF}[f]
    dark=style['trim']
    gold=0xB59964
    # Datum relative to existing airCabinet. Retain the envelope and feed locations.
    p=p.local((style['width']*.446,.612,.201))
    p.box(0,.514,-.17,.302,.883,.089,tone(body,.48),bevel=.007)
    p.box(0,.491,-.063,.344,.945,.139,dark,bevel=.013)
    p.box(0,.491,-.054,.353,.952,.117,tone(body,.84),bevel=.01)
    p.box(0,.491,.064,.355,.966,.126,body,bevel=.014)
    p.box(0,.924,.003,.365,.083,.264,tone(body,1.09),bevel=.012)
    for s in (-1,1):
        side=p.yaw((.177*s,0,.057),s*pi/2)
        for i in range(5):
            side.box(0,.121+i*.034,.002,.085,.017,.005,dark,bevel=.003)
            side.tilt((0,.133+i*.034,.006),-.37).box(0,0,0,.091,.011,.011,body)
        side.box(0,.59,.003,.036,.183,.005,tone(body,1.34))
        side.box(0,.631,.006,.027,.052,.002,dark)
        for y in (.049,.899):
            disk(p,s*.148,y,.125,.008,.004,dark,n=8)
            p.box(s*.148,y,.13,.009,.002,.002,body)
    # Recessed exhaust with rounded canopy, metal louvers, dark inner baffle.
    p.box(0,.794,.129,.326,.164,.027,tone(body,.81),bevel=.009)
    p.box(0,.792,.143,.281,.121,.009,0x373A36,bevel=.004)
    p.box(0,.861,.15,.324,.029,.054,tone(body,1.15),bevel=.007)
    for j in range(4):
        p.tilt((0,.75+j*.026,.156),-.28).box(0,0,0,.277,.011,.037,tone(body,.92),bevel=.004)
    for s in (-1,1):
        p.box(s*.074,.791,.166,.008,.111,.008,dark)
    p.box(0,.659,.128,.32,.005,.004,tone(body,.59))
    p.box(0,.643,.129,.299,.007,.005,tone(body,1.18))
    # Door latch, service decal hierarchy and enamel maker tab.
    p.box(0,.36,.127,.317,.464,.012,tone(body,.86),bevel=.005)
    p.box(0,.36,.134,.299,.445,.012,tone(body,1.08),bevel=.005)
    p.box(-.059,.533,.141,.145,.033,.006,style['crest'],bevel=.003)
    p.box(-.092,.533,.145,.056,.012,.004,0xD0C7A9)
    p.box(.027,.242,.142,.181,.119,.004,0xE2DED1)
    p.box(.027,.286,.145,.17,.016,.003,0xC6834E)
    for j in range(4):
        p.box(.017,.262-j*.017,.145,.141-.018*(j%2),.006,.003,0x736F65)
    disk(p,.12,.412,.139,.012,.006,dark,n=8)
    p.box(.12,.411,.147,.013,.003,.002,body)
    p.box(0,.071,.127,.264,.014,.009,dark,bevel=.003)
    for s in (-1,1):
        x=s*.072
        # Brass unions project below the casing, with colour-coded shutoffs.
        p.pipe((x,.038,0),(x,-.048,0),.021,gold,n=8)
        p.pipe((x,-.019,0),(x,-.043,0),.031,gold,n=6)
        disk(p,x,-.072,.001,.016,.045,dark,n=8)
        p.box(x,-.072,.047,.046,.012,.017,0x94624F if s<0 else 0x577F8C,bevel=.004)
        pts=[(x,-.037,0),(x,-.365,0),(x,-.401,-.018),(x,-.421,-.059),(x,-.421,-.18)]
        for a,b in zip(pts,pts[1:]):
            p.pipe(a,b,.02,dark,n=10)
        for y in (-.141,-.328):
            p.pipe((x,y-.011,0),(x,y+.011,0),.024,tone(body,.82),n=10)
        disk(p,x,-.421,-.15,.047,.036,tone(body,.69),n=12)



def cistern(p,style):
    """Plumbed rainwater collector. Original rainTank axis and contact footprint."""
    from math import atan2, cos, sin
    w,d=style['width'],style['depth']
    p=p.yaw((w*.447,0,-d-.529),pi)
    body={1:0x97ABAD,5:0xA2B5AC,11:0xA7B6B6}[style['id']]
    edge=style['trim']
    gold=0xBB9658
    grey=0x8D928C
    def lathe(profile,c,mat='enamel'):
        rows=[]
        for y,r in profile:
            rows.append([((r*cos(a),y,-r*sin(a)),k)
                         for a,k in ((2*pi*j/32,.887+.094*sin(2*pi*j/32)) for j in range(33))])
        p.patch(rows,c,mat,lambda a:((atan2(-a[2],a[0])%(2*pi))*.385,-a[1]))
    # Cast bearers, recessed bottom plate and radiused moulded shoulder.
    for s in (-1,1):
        x=s*.261
        p.box(x,.028,0,.157,.087,.694,style['base'],'stone',bevel=.011)
        p.box(x,.091,0,.119,.053,.589,edge,bevel=.005)
    p.pipe((0,.097,0),(0,.175,0),.344,edge,n=24)
    lathe([(.129,.344),(.145,.375),(.165,.393),(.197,.405),(.252,.406),
           (.299,.4),(.365,.405),(1.182,.405),(1.256,.407),(1.313,.392),
           (1.347,.362),(1.376,.279),(1.391,.151)],body)
    for y in (.262,.857,1.227):
        lathe([(y-.024,.401),(y-.019,.412),(y-.013,.419),(y+.014,.419),
               (y+.021,.412),(y+.023,.402)],tone(edge,1.44),'metal')
        lathe([(y-.003,.419),(y+.004,.42)],tone(grey,.95),'metal')
    # Low screw lid with vent and grip lugs.
    p.pipe((0,1.373,0),(0,1.416,0),.148,tone(body,.86),'enamel',n=24)
    p.pipe((0,1.412,0),(0,1.447,0),.164,edge,n=28)
    p.pipe((0,1.443,0),(0,1.458,0),.127,tone(edge,1.37),n=24)
    for j in range(12):
        p.yaw((0,1.428,0),j*pi/6).box(0,0,.162,.024,.043,.014,tone(edge,1.41),bevel=.003)
    # Diverter connects to the real downspout on the adjacent return.
    x=-.053*w-.124
    z=-.529-.289
    p.pipe((x,1.582,z),(x,1.807,z),.074,tone(edge,1.27),n=12)
    p.pipe((x,1.772,z),(x,1.799,z),.08,grey,n=12)
    path=[(x,1.698,z),(x,1.686,-.637),(x,1.634,-.149),
          (x+.042,1.617,-.066),(-.337,1.563,-.056),
          (-.277,1.502,-.056),(-.277,1.336,-.056)]
    for a,b in zip(path,path[1:]):
        p.pipe(a,b,.038,tone(edge,1.53),n=10)
    for a in path[1:-1]:
        u,v,r=a
        p.pipe((u,v-.034,r),(u,v+.036,r),.044,tone(edge,1.41),n=10)
    p.pipe((-.277,1.336,-.056),(-.277,1.437,-.056),.065,grey,n=10)
    # Drain cock points to the side, inside the existing service clearance.
    q=p.yaw((0,.417,0),-1.37)
    disk(q,0,0,.394,.061,.054,grey,n=12)
    disk(q,0,0,.448,.041,.039,gold,n=6)
    disk(q,0,0,.484,.028,.104,gold,n=10)
    q.pipe((0,.005,.587),(0,-.077,.587),.026,gold,n=8)
    q.pipe((0,-.072,.587),(0,-.092,.587),.03,edge,n=8)
    q.pipe((0,.009,.52),(0,.084,.52),.011,gold,n=8)
    q.box(0,.084,.52,.083,.018,.024,0xAD6248,bevel=.004)
    # Clipped sight tube with enamel tick marks, riveted service badge.
    q=p.yaw((0,0,0),-.612)
    for y in (.441,1.134):
        disk(q,0,y,.396,.033,.062,edge,n=10)
        q.box(0,y,.452,.064,.054,.051,grey,bevel=.005)
    q.pipe((0,.44,.447),(0,1.14,.447),.015,0x789BA4,'enamel',n=10)
    q.pipe((0,.446,.447),(0,.838,.447),.017,0x567780,'enamel',n=10)
    for j in range(6):
        q.box(.036,.521+.094*j,.412,.026 if j%2 else .044,.009,.023,edge)
    p.box(.024,1.032,.403,.152,.092,.028,edge,bevel=.007)
    p.box(.024,1.032,.418,.127,.068,.007,body,bevel=.002)
    for s in (-1,1):
        disk(p,.024+.054*s,1.032,.419,.005,.005,grey,n=6)
    p.box(.024,1.044,.423,.074,.009,.004,edge)
    p.box(.024,1.022,.423,.053,.007,.004,edge)


def condenser(p,style):
    """Finned case, inset rotor and wire grille within the original service envelope."""
    from math import sin, cos
    rear=style['id']==3
    w=style['width']
    if rear:
        q=p.yaw((w*.21,.031,-style['depth']-.258),pi)
    else:
        q=p.local((-w*.347,.003,.377))
    shell=0xD5D6CA if not rear else 0xCBD3D1
    rail=0x909B97
    inner=0x405051
    for s in (-1,1):
        x=s*.321
        q.box(x,.003,.016,.121,.066,.379,0x928F86,'stone',bevel=.006)
        q.box(x,.055,.007,.093,.056,.337,rail,bevel=.005)
        q.box(x,.079,.002,.139,.019,.348,inner)
    q.box(0,.346,-.01,.874,.531,.334,shell,'enamel',bevel=.018)
    q.box(0,.615,-.003,.885,.042,.358,tone(shell,1.04),'enamel',bevel=.009)
    q.box(0,.104,.154,.818,.047,.035,tone(shell,.86),'enamel',bevel=.006)
    # Turned intake bezel. Grille rings use folded half-round sections to keep
    # the silhouette readable without a high-density lattice of individual rods.
    fan=q.local((-.129,.351,.161))
    disk(fan,0,0,-.011,.233,.021,rail,'enamel',n=24)
    disk(fan,0,0,.009,.219,.006,0x283431,'fabric',n=24)
    for i in range(5):
        a=fan.roll((0,0,.019),i*2*pi/5)
        a.face([(.028,-.016,0),(.123,-.079,.004),(.187,-.047,.012),
                (.198,.004,.014),(.159,.039,.013),(.051,.021,.002)],
               0x667675,'enamel',shade=[.42,.72,.87,1,.81,.44])
    disk(fan,0,0,.018,.046,.029,inner,n=12)
    for i in range(7):
        a=fan.roll((0,0,.048),i*2*pi/7)
        a.box(0,.127,0,.007,.194,.009,rail,'enamel')
    for r in (.077,.119,.161,.202,.226):
        n=16 if r<.12 else 24
        t=.004 if r<.21 else .007
        for i in range(n):
            a=i*2*pi/n
            b=(i+1)*2*pi/n
            for r1,z1,r2,z2 in ((r+t,.051,r,.058),(r,.058,r-t,.051)):
                fan.face([(r1*cos(a),r1*sin(a),z1),(r1*cos(b),r1*sin(b),z1),
                          (r2*cos(b),r2*sin(b),z2),(r2*cos(a),r2*sin(a),z2)],
                         tone(shell,.71),'enamel')
    disk(fan,0,0,.045,.049,.016,rail,'enamel',n=16)
    disk(fan,0,0,.061,.042,.008,shell,'enamel',n=16)
    q.box(.293,.357,.166,.213,.443,.033,tone(shell,.79),'enamel',bevel=.006)
    q.box(.293,.357,.181,.195,.428,.021,shell,'enamel',bevel=.006)
    q.box(.293,.522,.193,.144,.048,.009,style['crest'],'enamel',bevel=.003)
    q.box(.267,.522,.199,.066,.009,.004,tone(shell,.95))
    for i in range(5):
        q.box(.29,.216+i*.024,.192,.114,.01,.003,rail)
    for s in (-1,1):
        disk(q,.293,.36+s*.041,.191,.007,.005,rail,n=6)
        m=q.yaw((s*.436,.373,-.011),s*pi/2)
        for j in range(8):
            m.box(0,.132-j*.04,.002,.227,.016,.004,inner)
            m.tilt((0,.143-j*.04,.006),-.364).box(0,0,0,.227,.012,.014,rail,'enamel')
    # The longer front service run folds back into the wall behind the unit.
    for x in (.227,.288):
        q.pipe((x,.339,-.168),(x,.339,-(.229 if rear else .344)),.017,rail,n=8)
