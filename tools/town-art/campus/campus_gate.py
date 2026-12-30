"""The main threshold, public notice case and paired copper-capped gate piers."""
from math import cos, pi, sin, tau
from campus_stock import (
    BONE,BRASS,COPPER,CREAM,DEEP,HAZE,INK,JADE,MINT,SEAL,SLATE,STEEL,VERDE,WARM,ZINC,
    Frame,Timber,add,axes,box,mul,pin,pipe,rail,roll,screw,surround,tint,turn,
)

ASHLAR=('dfd1b8','dacbb5','ddcdb8','dbcebb','e1d2be')
GREY=('85867e','81837e','858580','878780')
GATE=Frame((56.,0.,-37.))


def badge(m,f,r):
    """Five folded copper petals adapted from the survey's clock tower crest."""
    turn(m.paint,f.origin,f.z,[(-.11*r,1.01*r),(.007*r,1.01*r),(.032*r,.966*r)],DEEP,48)
    turn(m.brass,f.origin,f.z,[(.027*r,.976*r),(.051*r,.976*r),(.051*r,.937*r),(.027*r,.937*r)],COPPER,48,False)
    for i in range(5):
        a=i*tau/5
        g=roll(f,0,0,.035*r,-a)
        left=g(0,.033*r,.048*r)
        tip=g(0,.854*r,.035*r)
        for s in (-1.,1.):
            path=[left,g(.116*r*s,.192*r,0.),g(.202*r*s,.422*r,.012*r),
                  g(.164*r*s,.628*r,.004*r),tip]
            for u,v in zip(path,path[1:]):
                m.brass.face((u,v,g(0,.43*r,.115*r)),COPPER if s<0 else 'f3dca1',f.z)
    turn(m.brass,f.origin,f.z,[(.036*r,.126*r),(.107*r,.126*r),(.141*r,.094*r)],'e9bb69',20)


def coping(m,f,x,y,z,w,d):
    """Folded verdigris coping with hemmed drip, weather strip and sloped top."""
    rail(m.trim,f,SEAL,(x,y-.008,z),(w-.127,.047,d-.126),.009)
    box(m.paint,f,DEEP,(x,y+.044,z),(w,.082,d),.009)
    box(m.paint,f,VERDE,(x,y+.094,z),(w+.022,.031,d+.018),.006)
    low=[f(x+i*w*.5,y+.105,z+j*d*.5) for i,j in ((-1,-1),(1,-1),(1,1),(-1,1))]
    top=[f(x+i*(w-.214)*.5,y+.157,z+j*(d-.214)*.5) for i,j in ((-1,-1),(1,-1),(1,1),(-1,1))]
    for i in range(4):
        j=(i+1)%4
        m.paint.face((low[i],low[j],top[j],top[i]),'619083',f.y)
    m.paint.face(top,VERDE,f.y)


def pier(m,s):
    x=s*4.738
    f=GATE
    for y,w,h,c in ((.069,1.456,.152,'656664'),(.254,1.413,.207,'7d7d76'),
                    (.389,1.435,.059,'aaa696'),(2.541,1.407,.107,'b5af9e')):
        box(m.ashlar,f,c,(x,y,0),(w,h,w-.057),.013)
    box(m.trim,f,'7f786d',(x,1.456,0),(1.342,2.109,1.291),.008)
    for j in range(10):
        box(m.ashlar,f,m.rng.choice(ASHLAR),(x,.52+j*.207,0),(1.375,.201,1.321),.006)
    coping(m,f,x,2.603,0,1.535,1.481)
    # A dark bronze casting is fixed through a weatherproof backing. Original
    # raised letters kept 12 mm thick and clear of the face by their shank.
    box(m.trim,f,SEAL,(x,1.55,.681),(.638,1.916,.056),.016)
    box(m.brass,f,'795731',(x,1.551,.718),(.612,1.892,.052),.015)
    box(m.paint,f,'443a32',(x,1.551,.756),(.554,1.838,.043),.006)
    surround(m.brass,f,COPPER,x,1.551,.764,.589,1.869,.018,.041,.005)
    surround(m.brass,f,BRASS,x,1.551,.778,.499,1.778,.006,.007,.001)
    for t in (-1.,1.):
        for j in (-1.,1.):screw(m,f,x+.22*t,1.55+j*.861,.778,.013,True)
    # Cast hood with a recessed wash light and rain lip. The diffuser
    # sits 124 mm ahead of the bronze, aimed down and back to the face.
    g=axes(f,x,2.554,.902,pitch=.123)
    rail(m.paint,g,DEEP,(0,.029,-.017),(.624,.038,.146),.006)
    rail(m.metal,g,'8e8c77',(0,.026,-.164),(.617,.027,.154),.004)
    rail(m.opal,g,'ffebc7',(0,.005,0.),(.514,.012,.037),.003)
    rail(m.paint,g,JADE,(0,.013,.048),(.633,.056,.021),.004)
    rail(m.brass,g,BRASS,(0,-.014,.049),(.625,.008,.016),.002)
    for t in (-1.,1.):
        box(m.paint,g,DEEP,(t*.278,.013,-.104),(.038,.056,.256),.004)
        screw(m,g,t*.278,.013,.058,.008,True)
    badge(m,axes(f,x,1.474,-.669,pi),.252)
    # Inner keeper and stay bolts, set in the stone rather than the clear path.
    for y in (.368,1.717):
        g=axes(f,x-s*.683,y,-.453,-s*pi/2)
        box(m.paint,g,JADE,(0,0,.007),(.264,.218,.027),.008)
        for u in (-.081,.081):
            for v in (-.069,.069):screw(m,g,u,v,.021,.014)
        rail(m.metal,g,'929f98',(-.156*s,0,.038),(.298,.069,.052),.004)
        pin(m.paint,g(-.288*s,-.059,.021),g(-.288*s,.059,.021),.036,DEEP,18)
        pin(m.metal,g(-.288*s,.059,.021),g(-.288*s,.076,.021),.021,ZINC,6,smooth=False)


def shutter(m,s):
    """Gate stored open, behind the returns. Rollers sit on a recessed track."""
    f=GATE
    x=s*6.076
    rail(m.metal,f,STEEL,(x,.035,-.788),(4.232,.064,.115),.008)
    rail(m.trim,f,SEAL,(x,.071,-.788),(4.189,.014,.045),.003)
    for k in range(25):
        u=s*(4.124+k*.163)
        rail(m.paint,f,JADE,(u,.988,-.794),(.039,1.588,.055),.003)
    for y,h in ((.218,.123),(.612,.072),(1.811,.104)):
        rail(m.paint,f,DEEP,(x,y,-.794),(4.012,h,.107),.006)
        for o in (-1.,1.):
            rail(m.paint,f,VERDE,(x,y+.018,-.794+.053*o),(3.952,.019,.016),.003)
    for t in (-1.,1.):
        u=x+t*1.983
        rail(m.paint,f,DEEP,(u,1.017,-.794),(.091,1.754,.117),.006)
        box(m.paint,f,VERDE,(u,1.894,-.794),(.107,.041,.129),.006)
        for y in (.222,.621,1.804):screw(m,f,u,y,-.732,.014)
        u=x+t*1.694
        pin(m.trim,f(u,.146,-.832),f(u,.146,-.756),.075,SEAL,20)
        pin(m.metal,f(u,.146,-.848),f(u,.146,-.741),.041,STEEL,16)
        box(m.metal,f,ZINC,(u,.205,-.794),(.21,.102,.108),.008)
    p=x-s*1.983
    box(m.metal,f,ZINC,(p,1.058,-.718),(.085,.318,.038),.006)
    pipe(m.metal,[f(p,y,z) for y,z in ((.934,-.701),(.946,-.657),(.962,-.649),
               (1.147,-.649),(1.165,-.661),(1.171,-.702))],.012,'d8d7c9',10)
    pin(m.brass,f(p,1.277,-.74),f(p,1.277,-.719),.021,COPPER,14)
    rail(m.trim,f,INK,(p-s*.048,1.031,-.791),(.015,1.664,.071),.002)


def postbox(m):
    """Visitor intercom in the existing 310 x 257 mm collision footprint."""
    f=Frame(GATE(3.477,0,-.444))
    turn(m.paint,f.origin,f.y,[(.015,.129),(.066,.129),(.08,.098),(.091,.067),
         (.165,.067),(.185,.053),(.873,.053),(.922,.078),(.953,.078)],DEEP,32)
    turn(m.metal,f.origin,f.y,[(.157,.069),(.183,.069),(.187,.061)],ZINC,28)
    for k in range(4):
        a=(k+.5)*pi/2
        pin(m.metal,f(.097*cos(a),.061,.097*sin(a)),f(.097*cos(a),.077,.097*sin(a)),.012,ZINC,6,smooth=False)
    box(m.paint,f,DEEP,(0,1.102,-.029),(.292,.417,.184),.018)
    box(m.trim,f,SEAL,(0,1.107,.066),(.261,.381,.023),.008)
    box(m.metal,f,'aeb9b6',(0,1.107,.081),(.249,.369,.021),.005)
    box(m.paint,f,VERDE,(0,1.312,-.002),(.308,.029,.255),.009)
    for s in (-1.,1.):
        rail(m.paint,f,VERDE,(s*.142,1.26,.061),(.019,.111,.123),.004)
        for y in (.956,1.257):screw(m,f,.104*s,y,.092,.007)
    box(m.trim,f,'243339',(0,1.216,.096),(.168,.092,.014),.004)
    turn(m.metal,f(0,1.217,.103),f.z,[(0,.038),(.006,.037),(.009,.032)],STEEL,24)
    turn(m.paint,f(0,1.217,.109),f.z,[(0,.028),(.006,.025),(.009,.018)],'172934',24)
    pin(m.metal,f(-.011,1.228,.117),f(-.011,1.228,.119),.0058,'accacb',12)
    pin(m.paint,f(.066,1.216,.103),f(.066,1.216,.108),.0058,'ba6447',12)
    for j in range(5):
        rail(m.trim,f,INK,(0,1.087+.014*j,.094),(.139,.0058,.006),.0019)
    turn(m.trim,f(0,1.011,.09),f.z,[(0,.058),(.009,.058),(.012,.052)],INK,26)
    turn(m.brass,f(0,1.011,.097),f.z,[(0,.046),(.011,.046),(.019,.039),(.022,.025)],COPPER,32)
    turn(m.metal,f(0,1.011,.109),f.z,[(0,.038),(.003,.038),(.003,.034),(.009,.034)],'927953',32,False)
    # Pressed bell symbol on the call key.
    pipe(m.paint,[f(u,1.011+v,.12) for u,v in ((-.013,-.006),(-.009,-.002),(-.008,.007),
         (-.004,.011),(0,.012),(.004,.011),(.008,.007),(.009,-.002),(.013,-.006))],.0013,'725e3f',6)
    rail(m.paint,f,'725e3f',(0,1.005,.12),(.027,.003,.0024),0.)
    pin(m.paint,f(0,1.001,.119),f(0,1.001,.121),.0031,'725e3f',10)
    for k in (-1.,1.):rail(m.brass,f,BRASS,(k*.076,1.011,.093),(.022,.006,.007),0.)


def returns(m,s):
    f=GATE
    width=(8.69 if s<0 else 9.08)-5.398
    x=s*(5.398+width*.5)
    box(m.trim,f,'938779',(x,.91,-.183),(width-.027,1.764,.429))
    box(m.cast,f,'857e74',(x,.143,-.183),(width,.311,.494),.012)
    for j in range(7):
        splits=[0.]+[(.5+j%2*.5+k)*width*.25 for k in range(4-j%2)]+[width]
        for lo,hi in zip(splits,splits[1:]):
            x=s*(5.398+.5*(lo+hi))
            box(m.ashlar,f,m.rng.choice(ASHLAR),(x,.411+j*.204,-.177),(hi-lo-.009,.197,.481),.005)
    coping(m,f,s*(5.398+width*.5),1.758,-.177,width+.048,.61)
    for t in (-1.,1.):
        for y in (.509,1.472):
            x=s*(6.766+t*.907)
            box(m.metal,f,STEEL,(x,y,-.548),(.124,.082,.321),.005)
            pin(m.trim,f(x,y-.044,-.688),f(x,y+.044,-.688),.049,SEAL,16)


def notices(m):
    # Keep the moving-day club papers as separate original objects.
    f=Frame((49.02,0,-36.871))
    box(m.paint,f,JADE,(0,1.557,.008),(2.796,1.454,.086),.011)
    for s in (-1.,1.):
        x=1.401*s
        rail(m.paint,f,DEEP,(x,1.286,.029),(.103,2.317,.157),.006)
        box(m.cast,f,'929083',(x,.258,.021),(.174,.53,.211),.009)
        rail(m.brass,f,BRASS,(x,1.47,.109),(.017,1.857,.015),.003)
    surround(m.wood,f,'bc8e62',0,1.519,.144,2.748,1.278,.037,.11,.006)
    surround(m.paint,f,'4b7470',0,1.517,.199,2.768,1.318,.034,.061,.006)
    for s in (-1.,1.):
        for y in (1.016,1.979):
            x=s*1.302
            box(m.brass,f,BRASS,(x,y,.227),(.121,.065,.013),.003)
            pin(m.metal,f(x+.036*s,y-.044,.239),f(x+.036*s,y+.044,.239),.011,'b5b09a',10)
            screw(m,f,x-.022*s,y,.237,.009)
    box(m.paint,f,DEEP,(0,2.248,.129),(2.821,.182,.098),.009)
    m.letters('gateDiary',f,(-.82,2.161,.175,.82,2.317,.195),'f6ecc7')
    for s in (-1.,1.):
        badge(m,axes(f,.988*s,2.248,.181),.065)
    a=axes(f,0,2.445,.132,0,.113)
    box(m.paint,a,JADE,(0,0,0),(3.107,.113,.71),.012)
    for j in range(11):
        rail(m.paint,a,VERDE,((j-5)*.305,.055,0),(.024,.053,.715),.005)
    rail(m.paint,a,DEEP,(0,-.037,.351),(3.134,.092,.043),.005)
    rail(m.metal,a,'a9b19f',(0,-.064,.176),(2.659,.025,.086),.004)
    rail(m.trim,f,INK,(0,.847,.093),(2.904,.092,.291),.005)
    rail(m.paint,f,VERDE,(0,.856,.245),(2.936,.047,.039),.008)
    rail(m.paint,f,JADE,(0,1.518,.218),(.019,1.231,.029),.002)
    box(m.brass,f,COPPER,(.034,1.186,.241),(.042,.085,.022),.004)
    pin(m.trim,f(.034,1.185,.251),f(.034,1.185,.253),.011,SEAL,14)


def fence(m,x):
    f=Frame((x,0,-37.))
    # A recessed linear mortar course and hand-tooled cap below the pickets.
    box(m.cast,f,'948e81',(0,.243,0),(3.998,.511,.269))
    for j in range(3):
        box(m.cast,f,m.rng.choice(ASHLAR),(.049,.08+j*.173,0),(3.817,.163,.297),.005)
    rail(m.cast,f,'bfb8a6',(0,.554,0),(3.989,.099,.382),.009)
    rail(m.trim,f,'646055',(0,.603,0),(3.998,.019,.312))
    box(m.cast,f,'c7c0b1',(-1.948,.868,0),(.169,1.768,.337),.009)
    box(m.paint,f,VERDE,(-1.948,1.772,0),(.226,.097,.382),.009)
    for y in (.709,1.439,1.548):
        rail(m.paint,f,DEEP,(0,y,0),(3.982,.047,.067),.004)
    for j in range(23):
        u=-1.783+j*.1662
        box(m.paint,f,JADE,(u,1.103,0),(.023,.982,.027))
    for u in (-1.782,.046,1.874):
        rail(m.paint,f,JADE,(u,1.13,0),(.044,1.064,.042),.004)
        box(m.paint,f,VERDE,(u,1.661,0),(.057,.038,.062),.005)


def wicket(m):
    f=Frame((6.,0.,-77.),-pi/2)
    for s in (-1.,1.):
        x=1.786*s
        box(m.cast,f,'a19889',(x,.239,0),(.468,.501,.465),.012)
        box(m.clay,f,'e4d7c0',(x,1.19,0),(.431,1.416,.455),.007)
        coping(m,f,x,1.879,0,.542,.576)
        for j in range(7):
            rail(m.paint,f,JADE,((1.775+j*.191)*s,.899,-.354),(.039,1.674,.052),.003)
        for y in (.178,1.073,1.651):
            rail(m.paint,f,DEEP,(s*2.283,y,-.354),(1.147,.058,.051),.003)
        badge(m,axes(f,x,1.587,.235),.124)
        rail(m.metal,f,STEEL,(0,.017,.039+s*.593),(3.312,.022,.057),.004)
    for j in range(6):box(m.cast,f,'bdb5a6',((j-2.5)*.514,.001,.024),(.508,.034,1.089),.004)


def entrance(m):
    f=GATE
    for s in (-1.,1.):
        pier(m,s)
        returns(m,s)
        shutter(m,s)
        x=46.83 if s<0 else 65.56
        r=Frame((x,0.,-37.))
        box(m.cast,r,'a99f8b',(0,.21,0),(.963,.461,.569),.012)
        box(m.clay,r,'dcccb8',(0,1.021,0),(.949,1.192,.529),.008)
        coping(m,r,0,1.617,0,1.057,.677)
    m.letters('gate',f,(-5,.719,.772,5,2.369,.794),'ffe09e')
    postbox(m)
    notices(m)
    for x in list(range(9,46,4))+list(range(68,97,4)):fence(m,x)
    wicket(m)


def lantern(m,f):
    box(m.paint,f,DEEP,(0,.165,0),(.131,.323,.066),.009)
    for y in (.042,.277):screw(m,f,0,y,.034,.011,True)
    pipe(m.brass,[f(0,.171,.022),f(0,.237,.089),f(0,.251,.114),f(0,.262,.234)],
         .015,BRASS,12)
    p=f(0,0,.234)
    turn(m.paint,p,f.y,[(.022,.078),(.043,.116),(.058,.117),(.081,.093)],DEEP,24)
    turn(m.opal,p,f.y,[(.067,.094),(.183,.119),(.206,.118)],'ffe9b6',32)
    turn(m.paint,p,f.y,[(.185,.149),(.192,.172),(.205,.172),(.21,.149),
         (.24,.081),(.26,.054),(.268,.032)],DEEP,24)
    turn(m.brass,p,f.y,[(.197,.172),(.2,.174),(.204,.172)],COPPER,24,False)
    for k in range(6):
        a=k*pi/3
        pin(m.paint,add(p,(.094*cos(a),.062,.094*sin(a))),
            add(p,(.126*cos(a),.195,.126*sin(a))),.005,JADE,6)


def lights(m):
    from types import SimpleNamespace
    from furniture import lamp
    original=SimpleNamespace(cast=m.cast,steel=m.metal,paint=m.paint,opal=m.opal)
    for s in (-1.,1.):
        lantern(m,Frame((56+s*8.975,1.162,-36.718)))
        lantern(m,Frame((56+s*3.702,2.27,-83.783)))
        for z in (-43.687,-56.997,-70.307):
            lamp(original,Frame((56+s*5.486,0.,z)),False)
