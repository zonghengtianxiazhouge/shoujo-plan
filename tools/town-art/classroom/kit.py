"""Personal kit on the original outdoor seats, relays and roof garden."""
from math import pi, sin, cos
from workshop import Frame, laminate, tube, rivet, tone, top, poses, retain
from field import hopper, CREAM, IRON, STEEL, TEAL, BLUE, GASKET
from wing import parts


def folded(p,v):
    # Five overlapping training bibs with a rolled front edge, a knitted
    # stripe, a collar return and the same paper number tab.
    for j in range(5):
        x=.014*j-.011*v
        f=p.yaw((x,.052*j,.002*j),.049*sin(j*3.83+v))
        c=0xe9ac45 if j%2 else 0xb94e38
        laminate(f,0,.027,-.014,.387,.057,.309,.02,c,'fabric',.012,4)
        tube(f,[(-.173,.027,.137),(-.127,.029,.145),(.059,.026,.148),(.17,.031,.143)],
             .027,c,'fabric',12)
        tube(f,[(-.173,.023,.163),(-.127,.026,.172),(.09,.024,.174),(.17,.026,.17)],
             .0027,tone(c,.724),'fabric',6)
        f.tilt((-.072,.025,.174),.094).box(0,0,0,.094,.026,.004,0xf0e2ca,'fabric',bevel=.001)
        for s in (-1,1):
            f.box(.159*s,.056,-.007,.013,.004,.279,0xf3d8b2,'fabric')
            tube(f,[(.159*s,.055,.129),(.159*s,.052,.156),(.159*s,.034,.169),
                    (.159*s,.012,.161)],.006,0xf4d9ac,'fabric',6)
        if j==4:
            collar=[(.076*cos(t*pi/16),.059,-.122+.072*sin(t*pi/16)) for t in range(17)]
            tube(f,collar,.009,0xefd292,'fabric',8)
            for k in range(4):
                f.box(-.026+.018*k,.059,.01,.009,.003,.054,0xeed8b3,'fabric')


def duffel(p,v):
    navy=0x344d63
    laminate(p,0,.164,0,.508,.327,.302,.061,navy,'fabric',.022,6)
    laminate(p,0,.029,0,.514,.058,.313,.058,0x223649,'fabric',.012,6)
    laminate(p,0,.319,0,.49,.061,.28,.067,0x425c6b,'fabric',.018,6)
    for s in (-1,1):
        f=p.yaw((0,0,0),pi if s<0 else 0)
        pouch=f.tilt((0,.177,.15),pi/2)
        laminate(pouch,0,0,0,.458,.098,.242,.039,0x29425a,'fabric',.014,6)
        f.box(0,.261,.201,.398,.012,.007,0x91a9ad,'metal',bevel=.002)
        f.box(-.167,.249,.205,.016,.031,.007,STEEL,'metal',bevel=.002)
        for side in (-1,1):
            x=.163*side
            f.box(x,.163,.201,.027,.212,.009,navy,'fabric',bevel=.003)
            tube(f,[(x,.147,.206),(x,.289,.202),(.145*side,.342,.177),
                    (.095*side,.394,.11),(.072*side,.411,.098)],.013,0x668287,'fabric',9)
            rivet(f,x,.111,.205,.004)
        tube(f,[(-.074,.411,.098),(.074,.411,.098)],.018,0x344852,'fabric')
    p.box(0,.168,.203,.252,.064,.014,0x263e50,'fabric',bevel=.004)
    d=parts('clubBag')
    x,y,z=d['centre'].T
    lettering=(abs(x)<.12)&(abs(y-.168)<.031)&(z>.201)
    retain(p,d,lettering[d['piece']],'print')
    tube(p,[(-.215,.347,0),(.212,.347,0)],.006,GASKET,'rubber')
    p.box(.165,.356,0,.056,.01,.021,STEEL,'metal',bevel=.003)


def cups(p,pos,count):
    f=p.local(pos)
    topheight=.127+.011*(count-1)
    hopper(f,0xe6eadd,'paper',0,topheight,.056,.073,18)
    hopper(f,0xb0b9b3,'paper',topheight,.037,.069,.056,18)
    tube(f,[(0,.035,0),(0,.038,0)],.059,0xb0b9b3,'paper',18)
    for j in range(count):
        h=.127+.011*j
        tube(f,[(0,h-.005,0),(0,h,0)],.073+.002*j/count,CREAM,'paper',18,False)


def cooler(p,v):
    hopper(p,0x4b7690,'enamel',.021,.391,.158,.141,24)
    for y in (0,.359):
        tube(p,[(0,y,0),(0,y+.043,0)],.16,0xe2e5da,'enamel',24)
    for h,r in ((.404,.161),(.434,.116)):
        tube(p,[(0,h-.006,0),(0,h+.02,0)],r,0x4b6680,'rubber',24)
    tube(p,[(0,.171,.142),(0,.171,.21)],.029,CREAM,'enamel',10)
    tube(p,[(0,.119,.208),(0,.206,.208)],.022,CREAM,'enamel',10)
    tube(p,[(0,.192,.208),(0,.217,.208)],.017,0xc3493b,'enamel',10)
    p.box(0,.223,.201,.036,.012,.052,0xc3493b,'enamel',bevel=.003)
    for s in (-1,1):
        p.box(s*.152,.284,0,.063,.096,.082,CREAM,'enamel',bevel=.008)
        rivet(p,s*.167,.282,.041)
    cups(p,(-.277,0,.059),7)


def water(p,v):
    laminate(p,0,.052,0,.838,.105,.477,.047,GASKET,'rubber',.008)
    laminate(p,0,.637,0,.875,1.137,.521,.046,0xd6d7cd,'enamel',.013,6)
    laminate(p,0,1.19,0,.872,.052,.524,.048,0xe1e4d8,'enamel',.008,6)
    p.box(0,.904,.259,.631,.459,.043,0x253e4e,'rubber',bevel=.011)
    p.rim(0,.909,.276,.654,.48,.02,.037,STEEL,'metal',.004)
    p.box(0,.346,.261,.718,.326,.024,IRON,'rubber',bevel=.005)
    for j in range(8):
        f=p.tilt((0,.204+j*.04,.272),.659)
        f.box(0,0,0,.708,.01,.052,0x819092,'metal',bevel=.003)
    for s in (-1,1):
        x=.138*s
        c=0xcb6049 if s<0 else 0x65a4bb
        p.box(x,1.026,.309,.123,.119,.064,CREAM,'enamel',bevel=.008)
        p.box(x,1.048,.347,.086,.063,.023,c,'rubber',bevel=.006)
        tube(p,[(x,.914,.343),(x,.993,.343)],.018,STEEL,'metal',14)
        tube(p,[(x,.908,.343),(x,.926,.343)],.022,IRON,'metal',14)
        tube(p,[(x,.909,.343),(x,.913,.343)],.012,0x122530,'rubber',14)
        p.box(x,.961,.332,.053,.071,.022,0xabbab8,'metal',bevel=.004)
        for y in (.12,1.141):rivet(p,.376*s,y,.261,.005)
    laminate(p,0,.681,.314,.736,.051,.247,.027,0x7c8d8d,'metal',.006)
    top(p,0,.7069,.34,.639,.142,GASKET,'rubber')
    for k in range(22):
        p.box((k-10.5)*.028,.709,.339,.014,.008,.15,STEEL,'metal')
    cups(p,(-.286,1.217,.027),8)


def kit(scene):
    for name,fn in (('waterStation',water),('teaBucket',cooler),('bibs',folded),('clubBag',duffel)):
        p=Frame()
        fn(p,0)
        places=[]
        for x,y,z,a in poses(name):
            if name in ('bibs','clubBag'):
                # The original club kit may be on a seat, table or the ground.
                if x==142.421:y=.542
                elif abs(x-126.81)<.02:y=.39
                elif x==132.08 or x==132.087:y=.455
                elif y<.05:y=.02
                else:y-=.004
            elif name=='teaBucket':y=.021 if x==127.52 else y-.004
            elif name=='waterStation':y=.02
            places.append((x,y,z,a))
        scene.placed[name]=len(places)
        scene.send('Track_'+name,p,places)
