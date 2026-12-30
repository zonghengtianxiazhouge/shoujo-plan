"""Interior bays, solar control and ventilation for the west school wings."""
from math import pi, cos, sin
import random

from workshop import tone, tube, rivet
from printing import illustration

BLUE=0x355963
SEAL=0x394c51
GREY=0x94a29e
SPINES=(0x49666d,0xb37849,0x6c8477,0xc9b688,0x814c3e,0x425671,0xdbc5a6)
BIRCH=0xc79865


def venetian(p,w,h,n,tint):
    # Crown slightly above the aperture, stepped folded slats and weighted rail.
    # Independent inner blade edges stay 60 mm behind the sash mechanism.
    y=h/2+.041
    p.box(0,y,-.246,w+.092,.091,.081,0x957757,'trim',bevel=.006)
    p.box(0,y-.044,-.232,w+.027,.011,.046,SEAL,'enamel')
    for k in range(n):
        f=p.tilt((0,y-.088-.068*k,-.26),-.23 if n<10 else -.061)
        f.section(0,0,0,w-.046,[(-.027,.025),(-.014,.006),(.021,-.028),(.03,-.03),
                                 (.022,-.016),(.003,.011),(-.019,.028)],
                  tone(tint,.957+.055*cos(k*1.6)),'enamel')
    bar=y-.054-n*.068
    p.box(0,bar,-.259,w-.035,.026,.067,tone(tint,.821),'enamel',bevel=.003)
    for x in (-w*.338,w*.338):
        for z in (-.221,-.3):
            p.box(x,(y+bar-.014)*.5,z,.017,y-bar-.022,.005,0x90775f,'fabric')
    if n<10:
        x=.464*w
        tube(p,[(x,y-.018,-.223),(x-.003,y-.814,-.216),
                (x-.015,y-.836,-.216),(x-.025,y-.813,-.216),(x-.023,y-.015,-.223)],
             .003,0xab9070,'fabric',6)
        p.box(x-.012,y-.801,-.216,.028,.083,.019,0x5a4b43,'enamel',bevel=.004)


def drape(p,w,h,tint,mirror):
    # The curtains are drawn into an off-centre tie, with a weighted sewn hem.
    p.pipe((-w*.537,h*.5+.062,-.332),(w*.537,h*.5+.062,-.332),.013,0xaeb1a8,'metal')
    for side in (-1,1):
        x=side*w*.525
        p.box(x,h*.5+.062,-.291,.035,.041,.102,0x868a80,'metal',bevel=.003)
        p.pipe((x-.023,h*.5+.062,-.332),(x+.023,h*.5+.062,-.332),.023,BLUE,'enamel',n=10)
        back=side<0
        width=w*(.31 if mirror==back else .18)
        cuts=27
        def path(u,v):
            tie=1.-min(1.,abs((v-.391)*2.36))**1.23
            fall=.113*sin(v*pi)-.344*tie
            flutter=2*pi*(u*3.17+fall*.054+v*.035*side)
            x=side*(w*.5+.013-(width-.06-(width*.41)*tie)*u)
            # The free hem stays above the oak cap even at the wave trough.
            y=(v-.5)*h+.037+.008*v+.013*cos(flutter*1.05)*(1-v)**7
            z=-.322+(.039+.01*(1-v)-.019*tie)*cos(flutter)-.027*tie
            return (x,y,z),(.894+.081*cos(flutter)+.058*v)
        for i in range(5):
            x=side*(w*.5+.013-(width-.06)*(i+.5)*.2)
            p.box(x,h*.5+.044,-.332,.024,.063,.018,0xbbaf90,'metal')
        grid=[[path(k/cuts,j/10.) for k in range(cuts+1)] for j in range(11)]
        p.patch(grid,tint,'curtain')
        tube(p,[r[0] for r in grid[0]],.0045,tone(tint,.851),'fabric',6,False)
        tube(p,[r[-1][0] for r in grid],.0043,tone(tint,.92),'fabric',6,False)
        edge=path(1,.391)[0]
        # A wide strap passes around the gathered folds, not through them.
        x0=side*(w*.5+.013)
        x1=edge[0]-.016*side
        outline=[]
        for x,s in ((x0,side),(x1,-side)):
            for k in range(7):
                a=pi*k/6
                outline.append((x+.031*s*sin(a),-.348+.042*side*s*cos(a)))
        loop=[[((x,edge[1]+dy,z),.84+.12*(z+.348)/.042)
               for x,z in outline+[outline[0]]] for dy in (-.033,.033)]
        p.patch(loop,tone(tint,.68),'fabric')
        p.box(x0,edge[1],-.296,.027,.036,.106,0x826951,'metal',bevel=.003)


def sun_break(p,w,h):
    # Cantilevered three-blade sunshade over a bay. The gap behind the
    # blades allows the original lintel and its rainwater hood to remain.
    y=h/2+.127
    for x in (w*.417,-w*.417):
        p.box(x,y-.022,.236,.029,.043,.461,GREY,'metal',bevel=.003)
        tube(p,[(x,y+.144,.038),(x,y+.155,.092),(x,y+.008,.448)],
             .009,0x778580,'metal',8)
        p.box(x,y+.145,.012,.058,.107,.034,0x819d93,'enamel')
    for j in range(3):
        f=p.tilt((0,y+.014,.27+.078*j),.225)
        f.box(0,0,0,w+.142,.028,.078,tone(0x76938d,.902+.039*j),'enamel',bevel=.004)
    p.box(0,y-.012,.46,w+.183,.07,.019,BLUE,'enamel',bevel=.003)


def shade(put,p,end,code):
    w,h,key=(2.56,1.883,'Gable') if end else (2.249,1.752,'Side')
    i=code%17
    if i in (1,4,6,8,9,11,15):
        n=5 if i in (4,8,9) else 10 if i in (1,11) else 17
        hue=(0xb5c4b8 if n==17 else 0xd3ceb2 if n==10 else 0xcdb495)
        put(key+'Blind'+str(n),p,venetian,w,h,n,hue)
    elif i in (2,5,7,10,14,16):
        mode=i%2
        put(key+'Curtain'+str(mode),p,drape,w,h,0xb2c8c6 if mode else 0xe7d7b2,mode)
    if i in (0,3,5,9,14):
        put(key+'Brise',p,sun_break,w,h)


def louvre(p):
    p.box(0,0,.032,2.664,1.39,.103,0x303e41,'enamel',bevel=.008)
    p.rim(0,0,.068,2.73,1.471,.071,.114,BLUE,'enamel',.005)
    p.rim(0,0,.114,2.613,1.355,.016,.035,0x8b9b90,'metal',.002)
    for j in range(12):
        f=p.tilt((0,.589-j*.107,.112),.474)
        f.box(0,0,0,2.59,.022,.128,0x83a29d,'enamel',bevel=.003)
        f.box(0,0,.062,2.586,.037,.009,0x779388,'enamel',bevel=.002)
    for x in (-.635,.635):
        p.box(x,0,.087,.028,1.332,.052,0x67847f,'enamel')


def rotor(p,r):
    # A dark intake well, five swept impeller blades, two rolled guards and
    # independent grille spokes. +Z is outward, metres relative to the surround.
    p.pipe((0,0,-.047),(0,0,-.032),r,0x263439,'rubber',n=28)
    for i in range(5):
        f=p.roll((0,0,-.027),2*pi*i/5)
        grid=[]
        for k in range(5):
            v=k*.25
            row=[]
            for j in range(4):
                u=(j/3-.5)*(.42+.28*v)+.53*v**1.6
                rho=r*(.19+.725*v-.028*(j/3-.5)**2)
                row.append(((rho*cos(u),rho*sin(u),.004+.015*j/3*(.561+.432*v)),.62+.34*j/3))
            grid.append(row[::-1])
        f.patch(grid,0x899494,'enamel')
    p.pipe((0,0,-.032),(0,0,-.002),r*.178,0x738280,'metal',n=16)
    for ratio,wire in ((.98,.008),(.856,.005),(.591,.004),(.31,.004)):
        pts=[(r*ratio*cos(a*pi/16),r*ratio*sin(a*pi/16),.014) for a in range(33)]
        tube(p,pts,wire,0x82938d,'metal',6,False)
    for i in range(10):
        f=p.roll((0,0,.008),pi*i/10)
        f.pipe((-r,0,0),(r,0,0),.0036,0x98a296,'metal',n=5,caps=False)
    p.pipe((0,0,.008),(0,0,.024),r*.108,0x87958d,'metal',n=12)


def exhaust(p):
    for x in (-.69,.69):
        p.box(x,0,.013,.067,1.334,.112,0x707872,'metal',bevel=.003)
    p.box(0,0,.087,1.837,1.203,.152,0xd3d2ba,'enamel',bevel=.018)
    p.rim(0,0,.167,1.799,1.164,.022,.017,0xa3a88f,'enamel',.003)
    rotor(p.local((-.291,0,.203)),.493)
    p.box(.561,0,.171,.51,1.078,.021,0xaab1a1,'enamel',bevel=.006)
    for j in range(8):
        p.box(.56,.382-j*.069,.191,.397,.019,.016,0x4d5f64,'enamel',bevel=.003)
    p.box(.56,-.337,.184,.392,.157,.015,BLUE,'enamel',bevel=.003)
    for j in range(3):
        p.box(.55,-.304-j*.034,.194,.25-.034*j,.009,.01,0xc4b79b,'enamel')
    tube(p,[(.917,-.211,.091),(1.138,-.211,.091),(1.171,-.227,.091),
            (1.192,-.263,.091),(1.192,-.721,.091),(1.192,-.749,.054),(1.192,-.754,-.052)],
         .025,0x948a76,'enamel')
    for x in (-.828,.828):
        for y in (-.526,.526):rivet(p,x,y,.163,.009)


def under_sill(p):
    p.box(0,0,.036,.857,.451,.099,0xd4cfb8,'enamel',bevel=.012)
    rotor(p.local((-.164,0,.124)),.196)
    p.box(.23,0,.091,.312,.366,.028,0xb7bdb0,'enamel',bevel=.006)
    p.box(.227,.113,.108,.231,.086,.012,BLUE,'enamel',bevel=.002)
    for k in range(5):
        p.box(.231,.003-k*.031,.108,.239,.008,.017,0x647472,'enamel')
    for x in (-.279,.288):
        p.box(x,-.235,.048,.079,.026,.151,0x68746d,'metal',bevel=.003)
        tube(p,[(x,-.234,.095),(x,-.259,.024),(x,-.263,-.007)],.009,0x858c83,'metal',8)
    for s in (-1,1):
        tube(p,[(.417,-.094+s*.026,.04),(.526,-.094+s*.026,.04),
                (.558,-.117+s*.026,.04),(.563,-.187+s*.026,.04),
                (.563,-.206+s*.026,-.011)],.009,0x667372,'enamel',7)


def ceiling(p):
    p.box(0,.068,0,1.448,.128,.256,0x93978a,'metal',bevel=.006)
    p.box(0,.003,0,1.518,.078,.338,0x9caca7,'enamel',bevel=.006)
    for z in (-.069,.069):
        p.pipe((-.692,-.061,z),(.692,-.061,z),.023,0xe0d7c2,'tube',n=8)
        for x in (-.706,.706):
            p.box(x,-.055,z,.048,.066,.059,0xe3debe,'enamel',bevel=.004)


def cabinet(p,mode):
    rng=random.Random(823+mode)
    p.box(0,.031,.214,1.684,.062,.369,0x544d43,'trim')
    p.box(0,1.091,.042,1.715,2.091,.058,0x68523f,'trim')
    for x in (-.831,0,.831):
        p.box(x,1.114,.223,.052,2.132,.421,0xa5774b,'birch',bevel=.004)
    for y in (.101,.773,1.115,1.457,1.799,2.141):
        p.box(0,y,.223,1.695,.042,.432,0xa87d54,'birch',bevel=.004)
    for j in range(4):
        x=(j-1.5)*.412
        p.box(x,.421,.427,.406,.616,.044,0x9c7655,'trim',bevel=.006)
        p.box(x+(.118 if j%2==0 else -.118),.614,.451,.097,.028,.026,0xbeb095,'metal')
    for y in (.794,1.136,1.478,1.82):
        for sx in (-1,1):
            x=sx*.419-.373
            if (int(y*10)+sx+mode)%4==0:
                for j in (0,1):
                    xx=sx*.419-.185+j*.37
                    p.box(xx,y+.127,.238,.349,.254,.314,0xabb4a1,'paper',bevel=.003)
                    p.box(xx,y+.154,.397,.133,.076,.008,0xf2e5bf,'paper')
                    p.box(xx,y+.196,.403,.061,.011,.005,BLUE,'enamel')
                continue
            for j in range(rng.randint(5,8)):
                w=rng.uniform(.056,.091)
                if x+w>sx*.419+.381:break
                h=rng.uniform(.222,.297)
                v=.377+rng.uniform(-.015,.022)
                p.box(x+w*.5,y+h*.5,v-.13,w-.003,h,.26,rng.choice(SPINES),'fabric',
                      shade=[.703,.739,.988,.99])
                p.plane(x+w*.5,y+.066,v+.001,w-.012,.017,0xe7daae,'paper')
                x+=w


def desk(p,mode):
    # Low reading tables with joinery, stationery and a bent tubular chair.
    p.box(0,.717,0,1.604,.057,.696,BIRCH,'birch',bevel=.009)
    p.box(0,.627,-.134,1.511,.127,.35,0x976b4e,'trim')
    for sign in (-1,1):
        for s in (-1,1):
            p.box(.714*sign,.352,.277*s,.054,.704,.054,0x62767b,'enamel',bevel=.004)
        p.box(sign*.242,.432,-.65,.033,.864,.033,0x4e676a,'enamel')
        p.box(sign*.242,.214,-.331,.033,.428,.033,0x4e676a,'enamel')
    p.box(0,.454,-.478,.542,.052,.452,0xb17b4c,'trim',bevel=.007)
    p.box(0,.831,-.639,.538,.219,.045,0xc9975a,'birch',bevel=.009)
    for j in range(3+mode):
        p.box(.398,.776+j*.061,-.018,.352,.061,.248,SPINES[j+mode],'fabric',bevel=.003)
    cup=p.local((-.39,.745,.137))
    cup.pipe((0,0,0),(0,.139,0),.057,0x58767c,'enamel',n=10)
    for j in range(4):
        cup.pipe((-.032+.02*j,.13,0),(-.044+.031*j,.253-.019*j,.023*sin(j)),
                 .005,SPINES[j],'birch',n=5)
    if mode==0:
        p.box(-.442,.758,-.18,.217,.025,.188,0x4a665d,'enamel',bevel=.007)
        tube(p,[(-.456,.76,-.21),(-.473,1.109,-.217),(-.449,1.187,-.215),
                (-.317,1.212,-.188),(-.203,1.174,-.143)],.011,0x929789,'metal',8)
        p.pipe((-.227,1.162,-.151),(-.227,1.182,-.151),.111,0x6e8a74,'enamel',n=14)


def cork(p,variant):
    c=(0x35615b,0xb49471,0x596e7a)[variant]
    p.box(0,0,.041,2.217,1.148,.067,c,'chalk' if not variant else 'fabric')
    p.rim(0,0,.079,2.262,1.193,.047,.046,0x9c774c,'birch',.005)
    if variant==0:
        p.box(0,-.534,.126,2.124,.039,.141,0x997658,'trim')
        p.box(-.423,-.49,.147,.169,.056,.062,0xa67a55,'birch')
        p.box(-.423,-.5,.147,.169,.037,.067,SEAL,'fabric')
        for j in range(4):
            p.box(-.277+j*.068,-.502,.142,.055,.015,.02,0xeae3cc,'paper')
    else:
        for j in range(5):
            f=p.roll(((j-2)*.398,.061+.086*cos(j*7),.079),.033*sin(j*3.2))
            c=SPINES[(j+2*variant)%len(SPINES)]
            f.box(0,0,0,.324,.469,.007,0xefe6c7,'paper')
            f.box(0,.151,.006,.234,.031,.005,c,'print')
            f.box(0,.017,.005,.239,.174,.004,c,'print')
            for k in range(3):
                f.box(0,-.092-k*.038,.007,.161+.023*k,.012,.004,SEAL,'print')


def gallery(p,variant):
    # Physical oak frame, a linen mount and a landscape from the same four
    # school prints used over the reading desks. No new text or extra atlas.
    p.box(0,0,.018,.962,.973,.046,0xece3cd,'paper')
    p.rim(0,0,.037,1.023,1.034,.042,.066,0x946649,'trim',.004)
    illustration(p,0,.017,.045,.823,variant)
    for side in (-1,1):
        x=side*.344
        p.box(x,.662,.017,.011,.342,.016,0xae966e,'metal')
        p.box(x,.825,.027,.031,.038,.043,0x997140,'brass')
    p.box(0,-.428,.046,.197,.045,.009,0xb99664,'brass')


def classroom_rails(p):
    # Rails face the glazing. No plaster panel is added behind a side window.
    p.box(0,2.944,-3.468,13.042,.066,.081,0x9b8062,'trim')
    p.box(0,2.904,-3.447,13.024,.015,.069,0x776248,'metal')
    p.box(0,3.277,-3.418,13.065,.119,.164,0xb9b09c,'wall')
    p.box(0,3.204,-3.39,13.061,.039,.107,0x9d9c8c,'enamel')
    for x in (-3.9345,3.9345,-6.602,6.602):
        p.box(x,2.944,-1.85,.211,.069,3.192,0x9a7754,'trim')
        p.box(x,3.267,-1.798,.231,.192,3.157,0xb1ac94,'wall')
    for x in (-2.623,0,2.623):
        p.box(x,3.38,-1.831,.028,.033,3.214,0xb2b5a6,'enamel')


def end_room(p):
    # The last pair of windows look into the cross room, beyond the central
    # spine. Its usable depth stops 2.72 m behind the front apron.
    p.box(0,1.746,-2.783,12.972,3.345,.121,0xc9beab,'wall')
    p.box(0,.137,-2.706,12.956,.148,.048,0x966946,'trim')
    p.box(0,2.95,-2.704,12.955,.053,.081,0x916e4d,'trim')
    p.box(0,3.27,-2.653,12.975,.139,.167,0xbfb59e,'wall')
    p.box(0,3.188,-2.632,12.945,.037,.112,0x8f907b,'enamel')
    for x in (-6.424,-3.061,0,3.061,6.424):
        p.box(x,1.73,-2.695,.088,3.251,.079,0xb8a889,'wall')
        p.box(x,3.377,-1.444,.047,.039,2.445,0xb2b5a6,'enamel')
    # A suspended projection screen rolled up above the chalkboard.
    p.box(0,2.785,-2.651,4.913,.16,.165,0x849689,'enamel',bevel=.008)
    p.box(0,2.703,-2.606,4.778,.041,.041,0x485855,'rubber')
    p.box(0,2.653,-2.607,4.651,.087,.016,0xd0c8ac,'fabric')
    p.box(0,2.598,-2.611,4.693,.032,.031,0x846849,'trim',bevel=.004)
    for x in (-2.047,2.047):
        p.box(x,2.811,-2.655,.063,.174,.196,0xb7b39b,'metal')


def dress_end(put,p,variant):
    put('EndRoom',p,end_room)
    for x in (-4.387,0,4.387):
        put('Ceiling',p.local((x,3.26,-1.415)),ceiling)
    for side in (-1,1):
        mode=int(side>0)^variant
        put('Shelves'+str(mode),p.local((4.316*side,.0725,-2.676)),cabinet,mode)
        put('Table'+str(mode),p.local((3.954*side,.0725,-1.088)),desk,mode)
        board=variant+1 if mode else 0
        put('Board'+str(board),p.local((1.371*side,1.813,-2.73)),cork,board)
        art=2*variant+mode
        put('Landscape'+str(art),p.local((5.853*side,2.126,-2.721)),gallery,art)


def dress(put,p,i,sign):
    for floor in (0,3.59):
        f=p.local((0,floor,0))
        put('Rails',f,classroom_rails)
        # Hang the prints on opposing solid partition faces. They are visible
        # at a true oblique viewing angle, especially on approach from court.
        for side in (-1,1):
            for direction in (-1,1):
                wall=f.yaw((3.9345*side+.057*direction,2.119,-1.961),direction*pi/2)
                code=(i+sign+int(side>0)+2*int(direction>0)+int(floor>0))%4
                put('Landscape'+str(code),wall,gallery,code)
        for j in (-2,0,2):
            put('Ceiling',f.local((j*2.623,3.26,-1.938)),ceiling)
        for j in range(-2,3):
            key=(sign+2*i+3*j+(3 if floor else 0))%7
            x=j*2.623
            if key in (0,1,4):
                mode=key%2
                put('Shelves'+str(mode),f.local((x,.0725,-3.497)),cabinet,mode)
            else:
                mode=key%3
                put('Board'+str(mode),f.local((x,1.839,-3.499)),cork,mode)
            if (j+i+sign)%4!=0:
                mode=key%2
                put('Table'+str(mode),f.local((x,.0725,-1.193)),desk,mode)
    # Backed by solid masonry below the sill. Outermost point stays inside
    # the existing 6.905 m footprint, leaving both paths to the west clear.
    put('Fan',p.local(((i-2)*2.623,.652,0)),under_sill)
